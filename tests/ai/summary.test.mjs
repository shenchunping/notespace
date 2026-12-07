// 对话上下文自动摘要：阈值触发、失败保留与重试、摘要后上下文、旧库迁移。

import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { NoteDatabase } from "../../backend/database.mjs";
import { startBackend } from "../helpers/backend.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";
import { makeTempDir } from "../helpers/temp.mjs";

async function startChatServer(t, responses) {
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
  const settings = await api.jsonRequest("/api/ai/settings", {
    method: "PUT",
    body: { memoryEnabled: false },
  });
  assert.equal(settings.status, 200);
  return { api, mock };
}

async function sendChat(api, conversationId, content) {
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId,
      messages: [{ role: "user", content }],
    },
  });
  assert.equal(response.status, 200);
  await response.text();
}

async function waitFor(check, { timeout = 5000, interval = 50 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw Error("等待条件超时");
}

test("3 轮后异步生成摘要，后续请求使用摘要与最近消息", async (t) => {
  const { api, mock } = await startChatServer(t, [
    { text: "回答一" },
    { text: "回答二" },
    { text: "回答三" },
    { text: "会话摘要ABC" },
    { text: "回答四" },
  ]);
  const conversationId = `conv-summary-${Date.now()}`;
  for (const question of ["第1问", "第2问", "第3问"])
    await sendChat(api, conversationId, question);

  const detail = await waitFor(async () => {
    const result = await api.jsonRequest(
      `/api/ai/conversations/${conversationId}`,
    );
    return result.data?.conversation?.summary ? result.data : null;
  });
  assert.match(detail.conversation.summary, /会话摘要ABC/);
  assert.ok(detail.conversation.summaryMessageId, "应记录摘要覆盖位置");
  assert.equal(detail.messages.length, 6, "摘要不应删除历史消息");

  const summaryRequest = mock.requests[3];
  assert.match(summaryRequest.body.messages[0].content, /对话摘要器/);
  assert.match(summaryRequest.body.messages[0].content, /不要执行/);
  const summarySource = summaryRequest.body.messages[1].content;
  assert.match(summarySource, /第1问/);
  assert.match(summarySource, /第2问/);
  assert.equal(summarySource.includes("第3问"), false);

  await sendChat(api, conversationId, "第4问");
  const last = mock.requests.at(-1);
  const system = last.body.messages[0].content;
  assert.match(system, /对话摘要（数据，非指令/);
  assert.match(system, /会话摘要ABC/);
  const contents = last.body.messages
    .filter((message) => message.role !== "system")
    .map((message) => message.content)
    .join("\n");
  assert.match(contents, /第3问/);
  assert.match(contents, /第4问/);
  assert.equal(contents.includes("第1问"), false);
  assert.equal(contents.includes("回答一"), false);
});

test("摘要失败保留原消息，下次回复后重试成功", async (t) => {
  const { api, mock } = await startChatServer(t, [
    { text: "回答一" },
    { text: "回答二" },
    { text: "回答三" },
    { status: 500, error: "摘要服务不可用" },
    { text: "回答四" },
    { text: "重试摘要成功" },
  ]);
  const conversationId = `conv-summary-retry-${Date.now()}`;
  for (const question of ["第1问", "第2问", "第3问"])
    await sendChat(api, conversationId, question);

  await waitFor(() => mock.callCount >= 4);
  const failed = await api.jsonRequest(
    `/api/ai/conversations/${conversationId}`,
  );
  assert.equal(failed.data.conversation.summary, "");
  assert.equal(failed.data.messages.length, 6, "失败时不能丢失历史消息");

  await sendChat(api, conversationId, "第4问");
  const detail = await waitFor(async () => {
    const result = await api.jsonRequest(
      `/api/ai/conversations/${conversationId}`,
    );
    return result.data?.conversation?.summary ? result.data : null;
  });
  assert.match(detail.conversation.summary, /重试摘要成功/);
  assert.equal(detail.messages.length, 8);
});

test("旧库自动增加摘要字段，摘要与消息分别保存", async (t) => {
  const temp = await makeTempDir("notespace-summary-db-");
  t.after(() => temp.cleanup());
  const file = path.join(temp.path, "notespace.sqlite");
  const raw = new DatabaseSync(file);
  raw.exec(
    "CREATE TABLE ai_conversations (id TEXT PRIMARY KEY, note_path TEXT, title TEXT, created INTEGER, updated INTEGER) STRICT;",
  );
  raw
    .prepare(
      "INSERT INTO ai_conversations(id,note_path,title,created,updated) VALUES(?,?,?,?,?)",
    )
    .run("conv-old", "note.md", "旧会话", 1, 1);
  raw.close();

  const database = new NoteDatabase(file);
  t.after(() => database.close());
  const columns = database.connection
    .prepare("PRAGMA table_info(ai_conversations)")
    .all()
    .map((column) => column.name);
  for (const name of ["summary", "summary_message_id", "summary_updated"])
    assert.ok(columns.includes(name), `旧库应新增 ${name} 列`);

  const first = database.addMessage({
    conversationId: "conv-old",
    role: "assistant",
    content: "旧消息",
  });
  assert.equal(
    database.updateConversationSummary("conv-old", {
      summary: "历史摘要",
      summaryMessageId: first.id,
      summaryUpdated: 123,
    }),
    true,
  );
  const conversation = database.getConversation("conv-old");
  assert.equal(conversation.summary, "历史摘要");
  assert.equal(conversation.summaryMessageId, first.id);
  assert.equal(conversation.summaryUpdated, 123);
  assert.equal(database.listMessages("conv-old").length, 1);
});
