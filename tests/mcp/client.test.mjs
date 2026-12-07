// 外部 MCP 客户端：HTTP/SSE 初始化、工具发现、命名空间、错误与超时。

import assert from "node:assert/strict";
import test from "node:test";
import {
  createMcpClient,
  loadMcpServerTools,
} from "../../backend/ai/mcp-client.mjs";
import { startMockMcpServer } from "../fixtures/mcp/mock-server.mjs";
import { jsonResponse, startMockHttp } from "../helpers/http.mjs";

test("HTTP 客户端 initialize/listTools/callTool", async (t) => {
  const mock = await startMockMcpServer();
  t.after(() => mock.close());
  const client = createMcpClient({ url: mock.url });
  t.after(() => client.close());
  const initialized = await client.initialize();
  assert.equal(initialized.protocolVersion, "2025-06-18");
  assert.equal(initialized.serverInfo.name, "mock-mcp");
  const tools = await client.listTools();
  assert.equal(tools.length, 2);
  const result = await client.callTool("echo", { text: "审批通过" });
  assert.equal(result.structuredContent.args.text, "审批通过");
  assert.match(result.content[0].text, /echo/);
  assert.ok(mock.requests.some((item) => item.message?.method === "initialize"));
  assert.ok(mock.requests.some((item) => item.message?.method === "notifications/initialized"));
});

test("SSE 响应也能解析", async (t) => {
  const mock = await startMockMcpServer({ sse: true });
  t.after(() => mock.close());
  const client = createMcpClient({ url: mock.url });
  t.after(() => client.close());
  await client.initialize();
  const tools = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name), ["echo", "write_thing"]);
  const result = await client.callTool("echo", { n: 1 });
  assert.equal(result.structuredContent.args.n, 1);
});

test("loadMcpServerTools 使用 mcp__<id>__<tool> 命名空间", async (t) => {
  const mock = await startMockMcpServer();
  t.after(() => mock.close());
  const tools = await loadMcpServerTools({
    server: { id: "srv1", transport: "http", url: mock.url },
    secrets: null,
  });
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ["mcp__srv1__echo", "mcp__srv1__write_thing"],
  );
  assert.equal(tools[0].originalName, "echo");
  assert.equal(tools[0].readOnly, true);
  assert.equal(tools[1].readOnly, false);
  assert.equal(tools[0].inputSchema.type, "object");
});

test("服务返回非 2xx 与 JSON-RPC 错误时给出可读错误", async (t) => {
  const failing = await startMockHttp(async (_req, res) => {
    jsonResponse(res, 500, { error: "boom" });
  });
  t.after(() => failing.close());
  const client = createMcpClient({ url: failing.url });
  t.after(() => client.close());
  await assert.rejects(client.initialize(), /MCP 服务返回 500/);

  const mock = await startMockMcpServer();
  t.after(() => mock.close());
  const working = createMcpClient({ url: mock.url });
  t.after(() => working.close());
  await working.initialize();
  await assert.rejects(working.callTool("echo", { __error: true }), /MCP 错误/);
});

test("请求超时转换为可读错误", async (t) => {
  const mock = await startMockMcpServer();
  t.after(() => mock.close());
  const client = createMcpClient({ url: mock.url });
  t.after(() => client.close());
  const original = globalThis.setTimeout;
  globalThis.setTimeout = (callback, delay, ...args) =>
    original(callback, delay === 45000 ? 0 : delay, ...args);
  try {
    await assert.rejects(client.initialize(), /MCP 请求超时/);
  } finally {
    globalThis.setTimeout = original;
  }
});

test("stdio 传输（依赖本机命令，默认跳过）", { skip: "stdio 需要额外可执行 MCP 服务，手工验收" }, () => {});
