// AI 服务商配置、URL 安全、OpenAI 兼容客户端与连接测试。

import assert from "node:assert/strict";
import test from "node:test";
import {
  assertSafeUrl,
  normalizeProvider,
  publicProvider,
} from "../../backend/ai/providers.mjs";
import { chat, listModels, testProvider } from "../../backend/ai/client.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";

test("assertSafeUrl 拒绝危险地址并允许局域网地址", () => {
  for (const value of [
    "http://169.254.169.254/latest",
    "http://100.100.100.200/latest",
    "http://metadata.google.internal/computeMetadata",
    "file:///etc/passwd",
    "http://user:pass@localhost:11434/v1",
    "not a url",
    "",
  ])
    assert.throws(() => assertSafeUrl(value), /Base URL|云元数据/);
  assert.equal(
    assertSafeUrl("http://192.168.1.120:8080/v1/"),
    "http://192.168.1.120:8080/v1",
  );
  assert.equal(
    assertSafeUrl("http://localhost:11434/v1"),
    "http://localhost:11434/v1",
  );
});

test("normalizeProvider 允许空 Key 并规范配置", () => {
  const provider = normalizeProvider({
    name: "本地模型",
    kind: "openai-compatible",
    baseUrl: "http://192.168.1.120:8080/v1",
    models: ["bonsai2-27b", "bonsai2-27b", "  "],
  });
  assert.equal(provider.name, "本地模型");
  assert.deepEqual(provider.models, ["bonsai2-27b"]);
  assert.equal(provider.enabled, true);
  assert.equal(provider.vision, false);
  assert.equal(provider.tools, false);
  assert.throws(
    () => normalizeProvider({ name: "x", kind: "unknown", baseUrl: "http://localhost" }),
    /服务协议/,
  );
});

test("publicProvider 只返回掩码，不泄露密文", () => {
  const secret = "sk-live-1234567890abcdef";
  const row = {
    id: "p1",
    name: "测试",
    kind: "openai-compatible",
    baseUrl: "http://localhost:8080/v1",
    models: [],
    enabled: true,
    vision: false,
    tools: true,
    apiKeySecret: secret,
    created: 1,
    updated: 2,
  };
  const view = publicProvider(row, {
    mask: (value) => `${value.slice(0, 3)}****${value.slice(-4)}`,
  });
  assert.equal(view.hasKey, true);
  assert.equal(view.keyMasked, "sk-****cdef");
  assert.equal(JSON.stringify(view).includes(secret), false);
  const empty = publicProvider({ ...row, apiKeySecret: null });
  assert.equal(empty.hasKey, false);
  assert.equal(empty.keyMasked, "未设置 Key");
});

test("chat 普通 JSON 回复且空 Key 不发送 Authorization", async (t) => {
  const mock = await startMockLlm({ responses: [{ text: "你好，世界" }] });
  t.after(() => mock.close());
  const result = await chat({
    provider: { kind: "openai-compatible", baseUrl: mock.url },
    apiKey: "",
    model: "mock-model",
    messages: [{ role: "user", content: "hi" }],
    stream: false,
  });
  assert.equal(result.text, "你好，世界");
  assert.deepEqual(result.toolCalls, []);
  assert.equal(mock.requests.length, 1);
  assert.equal(mock.requests[0].headers.authorization, undefined);
});

test("chat 解析 SSE 增量", async (t) => {
  const mock = await startMockLlm({ responses: [{ text: "流式输出内容" }] });
  t.after(() => mock.close());
  const deltas = [];
  const result = await chat({
    provider: { kind: "openai-compatible", baseUrl: mock.url },
    apiKey: "sk-test",
    model: "mock-model",
    messages: [{ role: "user", content: "hi" }],
    stream: true,
    onDelta: (text) => deltas.push(text),
  });
  assert.ok(deltas.length >= 2);
  assert.equal(deltas.join(""), "流式输出内容");
  assert.equal(result.text, "流式输出内容");
  assert.equal(mock.requests[0].headers.authorization, "Bearer sk-test");
});

test("chat 解析 tool_calls 参数", async (t) => {
  const mock = await startMockLlm({
    responses: [
      {
        text: "",
        toolCalls: [
          { id: "call_1", name: "read_note", arguments: { path: "笔记.md" } },
        ],
      },
    ],
  });
  t.after(() => mock.close());
  const result = await chat({
    provider: { kind: "openai-compatible", baseUrl: mock.url },
    apiKey: "",
    model: "mock-model",
    messages: [{ role: "user", content: "读取" }],
    stream: true,
  });
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].name, "read_note");
  assert.deepEqual(result.toolCalls[0].arguments, { path: "笔记.md" });
});

test("chat 非 2xx 错误可读且不泄露 Key", async (t) => {
  const mock = await startMockLlm({
    responses: [{ status: 401, error: "invalid api key" }],
  });
  t.after(() => mock.close());
  await assert.rejects(
    chat({
      provider: { kind: "openai-compatible", baseUrl: mock.url },
      apiKey: "sk-secret-value",
      model: "mock-model",
      messages: [{ role: "user", content: "hi" }],
      stream: false,
    }),
    (error) => {
      assert.match(error.message, /上游服务返回 401/);
      assert.equal(error.message.includes("sk-secret-value"), false);
      return true;
    },
  );
});

test("testProvider 在 /models 失败时回退最小聊天", async (t) => {
  const mock = await startMockLlm({
    modelsStatus: 404,
    responses: [{ text: "pong" }],
  });
  t.after(() => mock.close());
  const result = await testProvider({
    provider: { kind: "openai-compatible", baseUrl: mock.url },
    apiKey: "",
    model: "mock-model",
  });
  assert.equal(result.ok, true);
  assert.equal(typeof result.latencyMs, "number");
});

test("testProvider 成功读取 /models", async (t) => {
  const mock = await startMockLlm({ models: [{ id: "bonsai2-27b" }] });
  t.after(() => mock.close());
  const result = await testProvider({
    provider: { kind: "openai-compatible", baseUrl: mock.url },
    apiKey: "",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.models, ["bonsai2-27b"]);
});

test("本地模型服务真实连接（不可达时跳过）", async (t) => {
  const baseUrl = (process.env.AI_BASE_URL || "http://192.168.1.120:8080/v1").replace(
    /\/+$/,
    "",
  );
  const model = process.env.AI_MODEL || "bonsai2-27b";
  let reachable = false;
  try {
    await fetch(`${baseUrl}/models`, { signal: AbortSignal.timeout(2500) });
    reachable = true;
  } catch {
    reachable = false;
  }
  if (!reachable) {
    t.skip(`本地模型服务不可达: ${baseUrl}`);
    return;
  }
  const provider = { kind: "openai-compatible", baseUrl };
  let text = "";
  try {
    const models = await listModels({ provider, apiKey: "" });
    if (!models.length) throw Error("模型列表为空");
    text = models.join(",");
  } catch {
    try {
      const result = await chat({
        provider,
        apiKey: "",
        model,
        messages: [{ role: "user", content: "ping" }],
        stream: false,
        signal: AbortSignal.timeout(10000),
      });
      text = result.text || "";
    } catch (error) {
      assert.fail(`本地模型可达但连接失败：${error.message}`);
    }
  }
  assert.ok(text.length > 0, "本地模型返回内容不能为空");
});
