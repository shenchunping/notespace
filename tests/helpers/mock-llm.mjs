// OpenAI 兼容 mock：支持普通 JSON、SSE 流式与 tool_calls，并记录请求头/请求体。

import { jsonResponse, startMockHttp } from "./http.mjs";

function completion(text, toolCalls) {
  const message = { role: "assistant", content: text || null };
  if (toolCalls?.length) {
    message.tool_calls = toolCalls.map((call) => ({
      id: call.id || "call_1",
      type: "function",
      function: {
        name: call.name,
        arguments:
          typeof call.arguments === "string"
            ? call.arguments
            : JSON.stringify(call.arguments || {}),
      },
    }));
  }
  return { choices: [{ index: 0, message, finish_reason: toolCalls?.length ? "tool_calls" : "stop" }] };
}

function writeSse(res, events) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
  });
  for (const event of events) res.write(`data: ${JSON.stringify(event)}\n\n`);
  res.end("data: [DONE]\n\n");
}

function streamEvents(response) {
  const events = [];
  const reasoning =
    typeof response.reasoning === "string" ? response.reasoning : "";
  if (reasoning)
    events.push({
      choices: [{ index: 0, delta: { reasoning_content: reasoning } }],
    });
  const text = typeof response.text === "string" ? response.text : "";
  if (text) {
    const size = Math.max(1, Math.ceil(text.length / 3));
    for (let index = 0; index < text.length; index += size)
      events.push({ choices: [{ index: 0, delta: { content: text.slice(index, index + size) } }] });
  }
  const calls = Array.isArray(response.toolCalls) ? response.toolCalls : [];
  calls.forEach((call, callIndex) => {
    const args =
      typeof call.arguments === "string"
        ? call.arguments
        : JSON.stringify(call.arguments || {});
    const split = Math.max(1, Math.ceil(args.length / 2));
    events.push({
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              {
                index: callIndex,
                id: call.id || `call_${callIndex + 1}`,
                type: "function",
                function: { name: call.name, arguments: args.slice(0, split) },
              },
            ],
          },
        },
      ],
    });
    events.push({
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              { index: callIndex, function: { arguments: args.slice(split) } },
            ],
          },
        },
      ],
    });
  });
  events.push({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
  return events;
}

export async function startMockLlm({
  responses = [{ text: "好的" }],
  models = [{ id: "mock-model" }],
  modelsStatus = 200,
} = {}) {
  const requests = [];
  let index = 0;
  const server = await startMockHttp(async (req, res, bodyText) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname.endsWith("/models")) {
      if (modelsStatus !== 200)
        return jsonResponse(res, modelsStatus, { error: "models unavailable" });
      return jsonResponse(res, 200, { object: "list", data: models });
    }
    if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
      const body = bodyText ? JSON.parse(bodyText) : {};
      requests.push({ headers: req.headers, body });
      const response =
        responses[Math.min(index, responses.length - 1)] || { text: "" };
      index += 1;
      if (response.status) {
        res.writeHead(response.status, {
          "Content-Type": "application/json; charset=utf-8",
        });
        return res.end(JSON.stringify({ error: response.error || "mock error" }));
      }
      if (body.stream)
        return writeSse(res, streamEvents(response));
      return jsonResponse(res, 200, completion(response.text, response.toolCalls));
    }
    return jsonResponse(res, 404, { error: "not found" });
  });
  return {
    url: `${server.url}/v1`,
    get requests() {
      return requests;
    },
    get callCount() {
      return index;
    },
    setResponses(next) {
      responses = next;
      index = 0;
    },
    close: server.close,
  };
}
