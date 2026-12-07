// 测试用 MCP 服务端：实现 initialize、tools/list、tools/call，可选 SSE 响应。

import http from "node:http";

const TOOLS = [
  {
    name: "echo",
    description: "回显参数",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "write_thing",
    description: "模拟非只读工具",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: false },
  },
];

function send(res, status, value, sse) {
  if (sse) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Mcp-Session-Id": "mock-session",
    });
    res.end(`data: ${JSON.stringify(value)}\n\n`);
    return;
  }
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Mcp-Session-Id": "mock-session",
  });
  res.end(JSON.stringify(value));
}

export async function startMockMcpServer({ sse = false } = {}) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString("utf8");
    let message = null;
    try {
      message = text ? JSON.parse(text) : null;
    } catch {
      message = null;
    }
    requests.push({ headers: req.headers, message });
    if (!message || message.jsonrpc !== "2.0") {
      send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
      return;
    }
    if (message.id === undefined) {
      res.writeHead(202, { "Cache-Control": "no-store" });
      res.end();
      return;
    }
    if (message.method === "initialize") {
      send(
        res,
        200,
        {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            protocolVersion: "2025-06-18",
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: "mock-mcp", version: "1.0.0" },
          },
        },
        sse,
      );
      return;
    }
    if (message.method === "tools/list") {
      send(res, 200, { jsonrpc: "2.0", id: message.id, result: { tools: TOOLS } }, sse);
      return;
    }
    if (message.method === "tools/call") {
      const name = message.params?.name;
      const args = message.params?.arguments || {};
      if (args.__error) {
        send(
          res,
          200,
          {
            jsonrpc: "2.0",
            id: message.id,
            error: { code: -32000, message: "mock 工具执行失败" },
          },
          sse,
        );
        return;
      }
      send(
        res,
        200,
        {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            content: [{ type: "text", text: `echo:${JSON.stringify(args)}` }],
            structuredContent: { tool: name, args },
            isError: false,
          },
        },
        sse,
      );
      return;
    }
    send(
      res,
      200,
      {
        jsonrpc: "2.0",
        id: message.id,
        error: { code: -32601, message: `方法不存在：${message.method}` },
      },
      sse,
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}/mcp`,
    requests,
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
