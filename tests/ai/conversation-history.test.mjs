// 会话历史：自动标题、按笔记隔离、标题/消息内容搜索、重命名与删除。

import assert from "node:assert/strict";
import test from "node:test";
import { startBackend } from "../helpers/backend.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";

async function startChatServer(t, responses = [{ text: "收到" }]) {
  const mock = await startMockLlm({ responses });
  const api = await startBackend();
  t.after(async () => {
    await api.close();
    await mock.close();
  });
  const provider = await api.jsonRequest("/api/ai/providers", {
    method: "POST",
    body: {
      id: "mock-provider",
      name: "Mock",
      kind: "openai-compatible",
      baseUrl: mock.url,
      models: ["mock-model"],
      enabled: true,
      tools: true,
    },
  });
  assert.equal(provider.status, 200);
  return { api, mock };
}

async function sendMessage(api, { conversationId, notePath, content }) {
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId,
      notePath,
      messages: [{ role: "user", content }],
    },
  });
  assert.equal(response.status, 200);
  return response.text();
}

const listUrl = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value) search.set(key, value);
  const query = search.toString();
  return "/api/ai/conversations" + (query ? `?${query}` : "");
};

test("会话历史：首条消息生成标题，支持搜索、重命名与删除", async (t) => {
  const { api } = await startChatServer(t);

  await sendMessage(api, {
    conversationId: "conv-apple",
    notePath: "a.md",
    content: "关于苹果的写作计划",
  });
  await sendMessage(api, {
    conversationId: "conv-banana",
    notePath: "b.md",
    content: "香蕉采购清单",
  });

  const listA = await api.jsonRequest(listUrl({ notePath: "a.md" }));
  assert.equal(listA.status, 200);
  assert.equal(listA.data.conversations.length, 1);
  const [apple] = listA.data.conversations;
  assert.equal(apple.id, "conv-apple");
  assert.match(apple.title, /关于苹果的写作计划/);
  assert.equal(typeof apple.updated, "number");

  const byTitle = await api.jsonRequest(
    listUrl({ notePath: "a.md", q: "苹果" }),
  );
  assert.deepEqual(
    byTitle.data.conversations.map((item) => item.id),
    ["conv-apple"],
  );

  // 搜索命中消息内容而非标题，且不跨笔记返回。
  const byContent = await api.jsonRequest(listUrl({ q: "收到" }));
  assert.deepEqual(
    byContent.data.conversations.map((item) => item.id).sort(),
    ["conv-apple", "conv-banana"],
  );
  const isolated = await api.jsonRequest(
    listUrl({ notePath: "a.md", q: "收到" }),
  );
  assert.deepEqual(
    isolated.data.conversations.map((item) => item.id),
    ["conv-apple"],
  );

  const renamed = await api.jsonRequest("/api/ai/conversations/conv-apple", {
    method: "PUT",
    body: { title: "苹果写作计划（已重命名）" },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.conversation.title, "苹果写作计划（已重命名）");
  const afterRename = await api.jsonRequest(
    listUrl({ notePath: "a.md", q: "已重命名" }),
  );
  assert.deepEqual(
    afterRename.data.conversations.map((item) => item.id),
    ["conv-apple"],
  );

  const removed = await api.jsonRequest("/api/ai/conversations/conv-apple", {
    method: "DELETE",
  });
  assert.equal(removed.status, 200);
  const detail = await api.jsonRequest("/api/ai/conversations/conv-apple");
  assert.equal(detail.status, 404);
  const remaining = await api.jsonRequest(listUrl({ notePath: "a.md" }));
  assert.equal(remaining.data.conversations.length, 0);
});

test("重命名空标题与不存在会话返回错误", async (t) => {
  const { api } = await startChatServer(t);
  await sendMessage(api, {
    conversationId: "conv-rename",
    notePath: "a.md",
    content: "第一条消息",
  });
  const empty = await api.jsonRequest("/api/ai/conversations/conv-rename", {
    method: "PUT",
    body: { title: "   " },
  });
  assert.equal(empty.status, 400);
  const missing = await api.jsonRequest("/api/ai/conversations/conv-missing", {
    method: "PUT",
    body: { title: "新标题" },
  });
  assert.equal(missing.status, 404);
});

test("AI 生成会话标题，清理引号并标记来源", async (t) => {
  const { api, mock } = await startChatServer(t, [
    { text: "收到" },
    { text: "“水果采购计划”。" },
  ]);
  await sendMessage(api, {
    conversationId: "conv-title-ai",
    notePath: "a.md",
    content: "我想制定一个关于水果采购的长期计划，包含供应商和预算。",
  });

  const generated = await api.jsonRequest(
    "/api/ai/conversations/conv-title-ai/title",
    { method: "POST" },
  );
  assert.equal(generated.status, 200);
  assert.equal(generated.data.conversation.title, "水果采购计划");
  assert.equal(generated.data.conversation.titleSource, "ai");
  assert.equal(mock.requests.length, 2);

  // 已有 AI 标题时直接返回，不重复请求模型。
  const again = await api.jsonRequest(
    "/api/ai/conversations/conv-title-ai/title",
    { method: "POST" },
  );
  assert.equal(again.status, 200);
  assert.equal(again.data.conversation.title, "水果采购计划");
  assert.equal(mock.requests.length, 2);
});

test("手动重命名后 AI 标题不覆盖", async (t) => {
  const { api, mock } = await startChatServer(t, [{ text: "收到" }]);
  await sendMessage(api, {
    conversationId: "conv-title-manual",
    notePath: "a.md",
    content: "这条消息会被手动改名",
  });
  const renamed = await api.jsonRequest(
    "/api/ai/conversations/conv-title-manual",
    { method: "PUT", body: { title: "用户手动标题" } },
  );
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.conversation.titleSource, "manual");

  const generated = await api.jsonRequest(
    "/api/ai/conversations/conv-title-manual/title",
    { method: "POST" },
  );
  assert.equal(generated.status, 200);
  assert.equal(generated.data.conversation.title, "用户手动标题");
  assert.equal(generated.data.conversation.titleSource, "manual");
  assert.equal(mock.requests.length, 1);
});

test("AI 标题生成失败保留临时标题", async (t) => {
  const { api } = await startChatServer(t, [
    { text: "收到" },
    { status: 500, error: "title boom" },
  ]);
  await sendMessage(api, {
    conversationId: "conv-title-fail",
    notePath: "a.md",
    content: "失败时保留临时标题",
  });

  const failed = await api.jsonRequest(
    "/api/ai/conversations/conv-title-fail/title",
    { method: "POST" },
  );
  assert.equal(failed.status, 502);
  assert.match(String(failed.data.error), /title boom|上游服务/);

  const detail = await api.jsonRequest(
    "/api/ai/conversations/conv-title-fail",
  );
  assert.equal(detail.status, 200);
  assert.match(detail.data.conversation.title, /失败时保留临时标题/);
  assert.equal(detail.data.conversation.titleSource, "first_message");
});
