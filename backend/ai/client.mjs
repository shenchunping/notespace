// 统一的上游模型客户端：仅使用 Node 原生 fetch，不引入任何 SDK。
// 三种协议内部统一为 { role, content, toolCalls?, toolCallId?, name? } 消息结构。

// 本地模型生成较慢，默认给足 30 分钟，可通过 AI_REQUEST_TIMEOUT_MS 覆盖。
const REQUEST_TIMEOUT = Number(process.env.AI_REQUEST_TIMEOUT_MS) || 30 * 60 * 1000;
const MAX_ERROR_TEXT = 500;

const joinUrl = (base, suffix) => String(base || "").replace(/\/+$/, "") + suffix;
const text = (value) => (typeof value === "string" ? value : "");

// n_ctx 仅本地推理服务使用，云端 OpenAI 等协议会拒绝未知参数。
function isLocalBaseUrl(baseUrl) {
  try {
    const host = new URL(String(baseUrl || "")).hostname;
    return (
      host === "localhost" ||
      host === "::1" ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /\.local$/i.test(host)
    );
  } catch {
    return false;
  }
}

function requestSignal(signal) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === "function")
    return AbortSignal.any([signal, timeout]);
  return signal;
}

function parseArguments(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function readableError(prefix, body, apiKey) {
  let message = typeof body === "string" ? body : "";
  if (apiKey && message) message = message.split(apiKey).join("***");
  message = message.trim();
  if (message.length > MAX_ERROR_TEXT) message = message.slice(0, MAX_ERROR_TEXT) + "…";
  return Error(`${prefix}${message ? "：" + message : ""}`);
}

async function ensureOk(response, apiKey) {
  if (response.ok) return;
  let detail = "";
  try {
    detail = await response.text();
  } catch {
    detail = "";
  }
  throw readableError(`上游服务返回 ${response.status}`, detail, apiKey);
}

async function* sseEvents(stream) {
  const decoder = new TextDecoder();
  let buffer = "";
  let eventName = "";
  let dataLines = [];
  const flush = () => {
    if (!dataLines.length) {
      eventName = "";
      return null;
    }
    const payload = { event: eventName || "message", data: dataLines.join("\n") };
    eventName = "";
    dataLines = [];
    return payload;
  };
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      let line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (!line) {
        const payload = flush();
        if (payload) yield payload;
        continue;
      }
      if (line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      let value = colon < 0 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") eventName = value;
      else if (field === "data") dataLines.push(value);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    const line = buffer.replace(/\r$/, "");
    const colon = line.indexOf(":");
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") dataLines.push(value);
  }
  const payload = flush();
  if (payload) yield payload;
}

/* ---------------------------------- OpenAI 兼容 ---------------------------------- */

function openAiMessages(messages) {
  return messages.map((message) => {
    if (message.role === "tool")
      return {
        role: "tool",
        tool_call_id: message.toolCallId || "",
        content: text(message.content),
      };
    if (message.role === "assistant" && message.toolCalls?.length)
      return {
        role: "assistant",
        content: text(message.content) || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id || "",
          type: "function",
          function: {
            name: call.name,
            arguments:
              typeof call.arguments === "string"
                ? call.arguments
                : JSON.stringify(call.arguments || {}),
          },
        })),
      };
    return {
      role: message.role === "system" ? "system" : message.role || "user",
      content: Array.isArray(message.content)
        ? message.content
        : text(message.content),
    };
  });
}

function openAiTools(tools) {
  return tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description || "",
      parameters: tool.inputSchema || { type: "object", properties: {} },
    },
  }));
}

function applyOpenAiChunk(state, payload, onDelta, onReasoning) {
  const choice = payload?.choices?.[0];
  if (!choice) return;
  const delta = choice.delta || choice.message || {};
  const reasoning =
    typeof delta.reasoning_content === "string"
      ? delta.reasoning_content
      : typeof delta.reasoning === "string"
        ? delta.reasoning
        : typeof delta.thinking === "string"
          ? delta.thinking
          : "";
  if (reasoning) {
    state.reasoning += reasoning;
    onReasoning?.(reasoning);
  }
  const content = typeof delta.content === "string" ? delta.content : "";
  if (content) {
    state.text += content;
    onDelta?.(content);
  }
  for (const call of delta.tool_calls || []) {
    const index = call.index ?? state.toolOrder.length;
    let entry = state.tools.get(index);
    if (!entry) {
      entry = { id: "", name: "", arguments: "" };
      state.tools.set(index, entry);
      state.toolOrder.push(index);
    }
    if (call.id) entry.id = call.id;
    if (call.function?.name) entry.name = call.function.name;
    if (typeof call.function?.arguments === "string")
      entry.arguments += call.function.arguments;
  }
}

function finishOpenAi(state) {
  const toolCalls = [];
  let seq = 0;
  for (const index of state.toolOrder) {
    const entry = state.tools.get(index);
    if (!entry?.name) continue;
    seq += 1;
    toolCalls.push({
      id: entry.id || `call_${seq}`,
      name: entry.name,
      arguments: parseArguments(entry.arguments),
    });
  }
  return { text: state.text, reasoning: state.reasoning, toolCalls };
}

function emptyOpenAiState() {
  return { text: "", reasoning: "", tools: new Map(), toolOrder: [] };
}

async function openAiChat({ provider, apiKey, model, params = {}, messages, tools, stream, signal, onDelta, onReasoning }) {
  const maxTokens = Number(params?.maxTokens);
  const nCtx = Number(params?.nCtx);
  const body = {
    model,
    messages: openAiMessages(messages),
    stream: !!stream,
    ...(maxTokens > 0 ? { max_tokens: Math.trunc(maxTokens) } : {}),
    ...(nCtx > 0 && isLocalBaseUrl(provider.baseUrl)
      ? { n_ctx: Math.trunc(nCtx) }
      : {}),
    ...(tools?.length ? { tools: openAiTools(tools), tool_choice: "auto" } : {}),
  };
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (stream) headers.Accept = "text/event-stream";
  const response = await fetch(joinUrl(provider.baseUrl, "/chat/completions"), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: requestSignal(signal),
  });
  await ensureOk(response, apiKey);
  const contentType = response.headers.get("content-type") || "";
  const state = emptyOpenAiState();
  if (stream && response.body && contentType.includes("event-stream")) {
    for await (const event of sseEvents(response.body)) {
      if (event.data === "[DONE]") break;
      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        continue;
      }
      applyOpenAiChunk(state, payload, onDelta, onReasoning);
    }
    return finishOpenAi(state);
  }
  const raw = await response.text();
  let payload;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    throw readableError("上游服务返回了无法解析的内容", raw, apiKey);
  }
  applyOpenAiChunk(state, payload, onDelta, onReasoning);
  return finishOpenAi(state);
}

/* ----------------------------------- Anthropic ----------------------------------- */

function anthropicMessages(messages) {
  const systems = [];
  const result = [];
  const push = (role, blocks) => {
    const last = result.at(-1);
    if (last && last.role === role) last.content.push(...blocks);
    else result.push({ role, content: [...blocks] });
  };
  for (const message of messages) {
    if (message.role === "system") {
      if (text(message.content)) systems.push(text(message.content));
      continue;
    }
    if (message.role === "tool") {
      push("user", [
        {
          type: "tool_result",
          tool_use_id: message.toolCallId || "",
          content: text(message.content),
        },
      ]);
      continue;
    }
    if (message.role === "assistant") {
      const blocks = [];
      if (text(message.content)) blocks.push({ type: "text", text: text(message.content) });
      for (const call of message.toolCalls || [])
        blocks.push({
          type: "tool_use",
          id: call.id || "",
          name: call.name,
          input: parseArguments(call.arguments),
        });
      if (blocks.length) push("assistant", blocks);
      continue;
    }
    push("user", [{ type: "text", text: text(message.content) }]);
  }
  return { system: systems.join("\n\n"), messages: result };
}

function anthropicTools(tools) {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description || "",
    input_schema: tool.inputSchema || { type: "object", properties: {} },
  }));
}

async function anthropicChat({ provider, apiKey, model, params = {}, messages, tools, stream, signal, onDelta, onReasoning }) {
  const converted = anthropicMessages(messages);
  const maxTokens = Number(params?.maxTokens);
  const body = {
    model,
    max_tokens: maxTokens > 0 ? Math.trunc(maxTokens) : 8192,
    messages: converted.messages,
    ...(converted.system ? { system: converted.system } : {}),
    stream: !!stream,
    ...(tools?.length ? { tools: anthropicTools(tools) } : {}),
  };
  const headers = {
    "Content-Type": "application/json",
    "anthropic-version": "2023-06-01",
  };
  if (apiKey) headers["x-api-key"] = apiKey;
  if (stream) headers.Accept = "text/event-stream";
  const response = await fetch(joinUrl(provider.baseUrl, "/v1/messages"), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: requestSignal(signal),
  });
  await ensureOk(response, apiKey);
  const contentType = response.headers.get("content-type") || "";
  if (stream && response.body && contentType.includes("event-stream")) {
    let output = "";
    let reasoning = "";
    const calls = new Map();
    for await (const event of sseEvents(response.body)) {
      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        continue;
      }
      if (payload.type === "content_block_start") {
        const block = payload.content_block;
        if (block?.type === "tool_use")
          calls.set(payload.index, {
            id: block.id || "",
            name: block.name || "",
            arguments: "",
          });
      } else if (payload.type === "content_block_delta") {
        const delta = payload.delta;
        if (delta?.type === "text_delta" && delta.text) {
          output += delta.text;
          onDelta?.(delta.text);
        } else if (delta?.type === "thinking_delta" && delta.thinking) {
          reasoning += delta.thinking;
          onReasoning?.(delta.thinking);
        } else if (delta?.type === "input_json_delta") {
          const call = calls.get(payload.index);
          if (call) call.arguments += delta.partial_json || "";
        }
      }
    }
    const toolCalls = [];
    let seq = 0;
    for (const call of calls.values()) {
      if (!call.name) continue;
      seq += 1;
      toolCalls.push({
        id: call.id || `call_${seq}`,
        name: call.name,
        arguments: parseArguments(call.arguments),
      });
    }
    return { text: output, reasoning, toolCalls };
  }
  const raw = await response.text();
  let payload;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    throw readableError("上游服务返回了无法解析的内容", raw, apiKey);
  }
  let output = "";
  let reasoning = "";
  const toolCalls = [];
  let seq = 0;
  for (const block of payload.content || []) {
    if (block?.type === "text" && block.text) output += block.text;
    if (block?.type === "thinking" && block.thinking) {
      reasoning += block.thinking;
      onReasoning?.(block.thinking);
    }
    if (block?.type === "tool_use") {
      seq += 1;
      toolCalls.push({
        id: block.id || `call_${seq}`,
        name: block.name,
        arguments: parseArguments(block.input),
      });
    }
  }
  if (output) onDelta?.(output);
  return { text: output, reasoning, toolCalls };
}

/* ------------------------------------ Gemini ------------------------------------ */

function geminiMessages(messages) {
  const systems = [];
  const contents = [];
  const push = (role, parts) => {
    const last = contents.at(-1);
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts: [...parts] });
  };
  for (const message of messages) {
    if (message.role === "system") {
      if (text(message.content)) systems.push(text(message.content));
      continue;
    }
    if (message.role === "tool") {
      push("user", [
        {
          functionResponse: {
            name: message.name || "tool",
            response: { result: text(message.content) },
          },
        },
      ]);
      continue;
    }
    if (message.role === "assistant") {
      const parts = [];
      if (text(message.content)) parts.push({ text: text(message.content) });
      for (const call of message.toolCalls || [])
        parts.push({
          functionCall: {
            name: call.name,
            args: parseArguments(call.arguments),
          },
        });
      if (parts.length) push("model", parts);
      continue;
    }
    push("user", [{ text: text(message.content) }]);
  }
  return {
    contents,
    systemInstruction: systems.length
      ? { parts: [{ text: systems.join("\n\n") }] }
      : undefined,
  };
}

function geminiTools(tools) {
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description || "",
        parameters: tool.inputSchema || { type: "object", properties: {} },
      })),
    },
  ];
}

function applyGeminiParts(state, parts, onDelta, onReasoning) {
  for (const part of parts || []) {
    if (typeof part?.text === "string" && part.text) {
      if (part.thought === true) {
        state.reasoning += part.text;
        onReasoning?.(part.text);
      } else {
        state.text += part.text;
        onDelta?.(part.text);
      }
    }
    if (part?.functionCall?.name) {
      state.seq += 1;
      state.toolCalls.push({
        id: `call_${state.seq}`,
        name: part.functionCall.name,
        arguments: parseArguments(part.functionCall.args),
      });
    }
  }
}

async function geminiChat({ provider, apiKey, model, params = {}, messages, tools, stream, signal, onDelta, onReasoning }) {
  const converted = geminiMessages(messages);
  const maxTokens = Number(params?.maxTokens);
  const body = {
    ...(converted.systemInstruction
      ? { systemInstruction: converted.systemInstruction }
      : {}),
    contents: converted.contents,
    ...(maxTokens > 0
      ? { generationConfig: { maxOutputTokens: Math.trunc(maxTokens) } }
      : {}),
    ...(tools?.length ? { tools: geminiTools(tools) } : {}),
  };
  const action = stream ? "streamGenerateContent?alt=sse" : "generateContent";
  const url = joinUrl(
    provider.baseUrl,
    `/v1beta/models/${encodeURIComponent(model)}:${action}`,
  );
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers["x-goog-api-key"] = apiKey;
  if (stream) headers.Accept = "text/event-stream";
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: requestSignal(signal),
  });
  await ensureOk(response, apiKey);
  const state = { text: "", reasoning: "", toolCalls: [], seq: 0 };
  const contentType = response.headers.get("content-type") || "";
  if (stream && response.body && contentType.includes("event-stream")) {
    for await (const event of sseEvents(response.body)) {
      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        continue;
      }
      applyGeminiParts(state, payload.candidates?.[0]?.content?.parts, onDelta, onReasoning);
    }
    return { text: state.text, reasoning: state.reasoning, toolCalls: state.toolCalls };
  }
  const raw = await response.text();
  let payload;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    throw readableError("上游服务返回了无法解析的内容", raw, apiKey);
  }
  applyGeminiParts(state, payload.candidates?.[0]?.content?.parts, onDelta, onReasoning);
  return { text: state.text, reasoning: state.reasoning, toolCalls: state.toolCalls };
}

/* -------------------------------- 统一入口与辅助 -------------------------------- */

const ADAPTERS = {
  "openai-compatible": openAiChat,
  anthropic: anthropicChat,
  gemini: geminiChat,
};

export async function chat({
  provider,
  apiKey,
  model,
  params = {},
  messages = [],
  tools = [],
  stream = true,
  signal,
  onDelta,
  onReasoning,
} = {}) {
  if (!provider || typeof provider !== "object") throw Error("缺少 AI 服务商配置");
  const adapter = ADAPTERS[provider.kind];
  if (!adapter) throw Error(`不支持的服务协议：${provider.kind}`);
  if (!model) throw Error("请先选择模型");
  return adapter({
    provider,
    apiKey: apiKey || "",
    model,
    params: params && typeof params === "object" ? params : {},
    messages: Array.isArray(messages) ? messages : [],
    tools: Array.isArray(tools) ? tools : [],
    stream: !!stream,
    signal,
    onDelta,
    onReasoning,
  });
}

export async function listModelItems({ provider, apiKey } = {}) {
  if (!provider || typeof provider !== "object") throw Error("缺少 AI 服务商配置");
  if (provider.kind !== "openai-compatible")
    throw Error("当前协议不支持自动获取模型列表，请手动填写模型名称");
  const headers = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const response = await fetch(joinUrl(provider.baseUrl, "/models"), {
    headers,
    signal: requestSignal(),
  });
  await ensureOk(response, apiKey);
  const raw = await response.text();
  let payload;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    throw readableError("模型列表返回了无法解析的内容", raw, apiKey);
  }
  const positive = (value) => {
    const num = Math.trunc(Number(value));
    return Number.isFinite(num) && num > 0 ? num : undefined;
  };
  const seen = new Set();
  const items = [];
  for (const item of payload.data || []) {
    const id = item?.id;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    const entry = { id };
    const nCtx = positive(
      item.context_length ?? item.max_context_length ?? item.max_model_len,
    );
    if (nCtx) entry.nCtx = nCtx;
    const maxTokens = positive(
      item.top_provider?.max_completion_tokens ??
        item.max_completion_tokens ??
        item.max_output_tokens,
    );
    if (maxTokens) entry.maxTokens = maxTokens;
    items.push(entry);
  }
  return items;
}

export async function listModels({ provider, apiKey } = {}) {
  const items = await listModelItems({ provider, apiKey });
  return items.map((item) => item.id);
}

// 测试连接：优先 /models，失败时回退一次最小聊天。任何失败都转为可读结果。
export async function testProvider({ provider, apiKey, model } = {}) {
  const started = Date.now();
  const candidate = model || provider?.models?.[0] || "";
  try {
    const models = await listModels({ provider, apiKey });
    return { ok: true, latencyMs: Date.now() - started, models };
  } catch (listError) {
    if (!candidate) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: listError?.message || "无法获取模型列表",
      };
    }
    try {
      await chat({
        provider,
        apiKey,
        model: candidate,
        messages: [{ role: "user", content: "ping" }],
        stream: false,
      });
      return { ok: true, latencyMs: Date.now() - started };
    } catch (chatError) {
      const message = chatError?.message || listError?.message || "连接失败";
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: String(message).slice(0, MAX_ERROR_TEXT),
      };
    }
  }
}
