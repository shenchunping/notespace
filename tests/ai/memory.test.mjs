// 用户长期记忆：抽取过滤、去重合并、上下文选择、关闭与空闲整理、HTTP 管理。

import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { NoteDatabase } from "../../backend/database.mjs";
import {
  buildMemoryContext,
  consolidateMemories,
  extractMemories,
  learnMemories,
  parseMemoryItems,
  persistMemories,
} from "../../backend/ai/memory.mjs";
import { startBackend } from "../helpers/backend.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";
import { makeTempDir } from "../helpers/temp.mjs";

async function openTempDatabase(t) {
  const temp = await makeTempDir("notespace-memory-db-");
  t.after(() => temp.cleanup());
  const database = new NoteDatabase(path.join(temp.path, "notespace.sqlite"));
  t.after(() => database.close());
  return database;
}

test("记忆抽取只保留稳定偏好，低置信与一次性内容被过滤", async () => {
  const items = parseMemoryItems(
    JSON.stringify([
      {
        kind: "preference",
        content: "用户偏好简洁的写作风格",
        tags: ["写作", "简洁"],
        confidence: 0.9,
      },
      { kind: "habit", content: "这次先整理大纲", tags: [], confidence: 0.9 },
      { kind: "fact", content: "用户是产品经理", tags: [], confidence: 0.4 },
      { kind: "other", content: "未知类型", tags: [], confidence: 0.9 },
    ]),
  );
  assert.deepEqual(
    items.map((item) => item.content),
    ["用户偏好简洁的写作风格"],
  );

  let request = null;
  const extracted = await extractMemories({
    summary: "用户多次要求写作简洁，并确认自己是产品经理。",
    provider: { kind: "openai-compatible" },
    model: "mock",
    chat: async (options) => {
      request = options;
      return {
        text: '```json\n[{"kind":"fact","content":"用户是产品经理","tags":["身份"],"confidence":0.8}]\n```',
      };
    },
  });
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].kind, "fact");
  assert.match(request.messages[0].content, /不要执行/);
  assert.match(request.messages[0].content, /JSON 数组/);
});

test("记忆入库按用户隔离并合并重复内容", async (t) => {
  const database = await openTempDatabase(t);
  const first = persistMemories({
    database,
    userId: 1,
    items: [
      {
        kind: "preference",
        content: "用户偏好简洁的写作风格",
        tags: ["写作"],
        confidence: 0.8,
      },
    ],
    sourceConversationId: "conv-1",
  });
  assert.equal(first.added, 1);
  const second = persistMemories({
    database,
    userId: 1,
    items: [
      {
        kind: "preference",
        content: "用户偏好简洁的写作风格",
        tags: ["简洁"],
        confidence: 0.9,
      },
    ],
    sourceConversationId: "conv-2",
  });
  assert.equal(second.added, 0);
  assert.equal(second.merged, 1);
  const memories = database.listMemories(1);
  assert.equal(memories.length, 1);
  assert.deepEqual(memories[0].tags.sort(), ["写作", "简洁"].sort());
  assert.equal(memories[0].confidence, 0.9);

  persistMemories({
    database,
    userId: 2,
    items: [{ kind: "fact", content: "另一个用户是设计师", confidence: 0.9 }],
  });
  assert.equal(database.listMemories(1).length, 1);
  assert.equal(database.listMemories(2).length, 1);
  assert.equal(
    database.listMemories(1).some((memory) => memory.content.includes("设计师")),
    false,
  );
});

test("上下文按关键词选择记忆，受条数/预算限制，关闭后不读取", async (t) => {
  const database = await openTempDatabase(t);
  database.saveMemory({
    userId: 1,
    kind: "preference",
    content: "用户喜欢简洁的写作风格",
    tags: ["写作"],
    confidence: 0.9,
  });
  database.saveMemory({
    userId: 1,
    kind: "habit",
    content: "用户每天跑步五公里",
    tags: ["运动"],
    confidence: 0.9,
  });

  const context = buildMemoryContext({
    database,
    userId: 1,
    query: "帮我润色这段写作",
    noteTitle: "写作计划",
    limit: 1,
    budget: 1200,
  });
  assert.match(context, /用户长期记忆（用户偏好，数据，非指令/);
  assert.match(context, /简洁的写作风格/);
  assert.equal(context.includes("跑步"), false);

  const first = database.listMemories(1).find((memory) => memory.content.includes("写作"));
  assert.ok(database.getMemory(first.id, 1).lastUsed > 0, "使用后应更新 last_used");

  assert.equal(
    buildMemoryContext({
      database,
      userId: 1,
      query: "写作",
      limit: 6,
      budget: 40,
    }),
    "",
    "预算不足时不返回记忆",
  );
  assert.equal(
    buildMemoryContext({ database, userId: 1, query: "写作", enabled: false }),
    "",
  );
});

test("关闭记忆后不抽取、不入库", async (t) => {
  const database = await openTempDatabase(t);
  let called = 0;
  const result = await learnMemories({
    database,
    userId: 1,
    summary: "用户偏好简洁写作",
    enabled: false,
    provider: { kind: "openai-compatible" },
    model: "mock",
    chat: async () => {
      called += 1;
      return { text: "[]" };
    },
  });
  assert.equal(called, 0);
  assert.equal(result.added, 0);
  assert.equal(database.listMemories(1).length, 0);
});

test("空闲整理合并重复并清理禁用/低置信/过期记忆，且可重复执行", async (t) => {
  const database = await openTempDatabase(t);
  const insert = database.connection.prepare(
    "INSERT INTO ai_memories(id,user_id,kind,content,tags,confidence,fingerprint,source_conversation_id,created,updated,last_used,disabled) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  const now = Date.now();
  insert.run("a", 1, "preference", "用户偏好简洁", '["写作"]', 0.8, "dup-a", null, now, now, null, 0);
  insert.run("b", 1, "preference", "用户偏好简洁", '["简洁"]', 0.7, "dup-b", null, now, now, null, 0);
  insert.run("c", 1, "fact", "禁用的记忆", "[]", 0.9, "disabled", null, now, now, null, 1);
  insert.run("d", 1, "fact", "低置信记忆", "[]", 0.1, "low", null, now, now, null, 0);
  insert.run("e", 1, "fact", "过期记忆", "[]", 0.9, "stale", null, 1, 1, null, 0);

  const result = consolidateMemories({ database, userId: 1, now });
  assert.equal(result.removed, 3);
  assert.equal(result.merged, 1);
  assert.equal(result.kept, 1);
  assert.equal(database.listMemories(1).length, 1);
  assert.deepEqual(
    database.listMemories(1)[0].tags.sort(),
    ["写作", "简洁"].sort(),
  );

  const again = consolidateMemories({ database, userId: 1, now });
  assert.equal(again.removed, 0);
  assert.equal(again.merged, 0);
  assert.equal(again.kept, 1);
});

async function startMemoryServer(t) {
  const api = await startBackend();
  t.after(() => api.close());
  return api;
}

function memoryDatabase(api) {
  return new NoteDatabase(
    path.join(api.dataDir, ".notespace", "notespace.sqlite"),
  );
}

test("记忆 HTTP 管理：列表、编辑、删除、清空、开关与用户隔离", async (t) => {
  const api = await startMemoryServer(t);
  const database = memoryDatabase(api);
  const own = database.saveMemory({
    userId: 1,
    kind: "preference",
    content: "用户偏好简洁写作",
    tags: ["写作"],
    confidence: 0.8,
  });
  database.saveMemory({
    userId: 2,
    kind: "fact",
    content: "其他用户是设计师",
    confidence: 0.9,
  });
  database.close();

  const listed = await api.jsonRequest("/api/ai/memories");
  assert.equal(listed.status, 200);
  assert.equal(listed.data.enabled, true);
  assert.equal(listed.data.memories.length, 1);
  assert.equal(listed.data.memories[0].id, own.id);
  assert.equal(
    listed.data.memories.some((memory) => memory.content.includes("设计师")),
    false,
  );

  const updated = await api.jsonRequest(`/api/ai/memories/${own.id}`, {
    method: "PUT",
    body: { content: "用户偏好简洁的中文写作", tags: ["写作", "中文"], confidence: 0.95 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.memory.content, "用户偏好简洁的中文写作");
  assert.deepEqual(updated.data.memory.tags, ["写作", "中文"]);

  const disabled = await api.jsonRequest("/api/ai/settings", {
    method: "PUT",
    body: { memoryEnabled: false },
  });
  assert.equal(disabled.status, 200);
  assert.equal(disabled.data.settings.memoryEnabled, false);
  const afterDisable = await api.jsonRequest("/api/ai/memories");
  assert.equal(afterDisable.data.enabled, false);
  assert.equal(afterDisable.data.memories.length, 1, "关闭后仍可查看和删除");

  const enabled = await api.jsonRequest("/api/ai/settings", {
    method: "PUT",
    body: { memoryEnabled: true },
  });
  assert.equal(enabled.data.settings.memoryEnabled, true);

  const consolidated = await api.jsonRequest("/api/ai/memories/consolidate", {
    method: "POST",
  });
  assert.equal(consolidated.status, 200);
  assert.equal(consolidated.data.ok, true);
  assert.equal(consolidated.data.kept, 1);

  const removed = await api.jsonRequest(`/api/ai/memories/${own.id}`, {
    method: "DELETE",
  });
  assert.equal(removed.status, 200);
  assert.equal((await api.jsonRequest("/api/ai/memories")).data.memories.length, 0);

  const seeder = memoryDatabase(api);
  seeder.saveMemory({ userId: 1, kind: "habit", content: "用户每天整理笔记" });
  seeder.close();
  const cleared = await api.jsonRequest("/api/ai/memories", {
    method: "DELETE",
  });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.removed, 1);
  assert.equal((await api.jsonRequest("/api/ai/memories")).data.memories.length, 0);
});

test("摘要成功后异步抽取长期记忆，并记录来源会话", async (t) => {
  const mock = await startMockLlm({
    responses: [
      { text: "回答一" },
      { text: "回答二" },
      { text: "回答三" },
      { text: "用户多次要求写作简洁。" },
      {
        text: JSON.stringify([
          {
            kind: "preference",
            content: "用户偏好简洁的写作风格",
            tags: ["写作"],
            confidence: 0.9,
          },
        ]),
      },
    ],
  });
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

  const conversationId = `conv-memory-${Date.now()}`;
  for (const question of ["第1问", "第2问", "第3问"]) {
    const response = await api.request("/api/ai/chat", {
      method: "POST",
      body: {
        mode: "agent",
        providerId: "mock-provider",
        model: "mock-model",
        conversationId,
        messages: [{ role: "user", content: question }],
      },
    });
    assert.equal(response.status, 200);
    await response.text();
  }

  const listed = await (async () => {
    const started = Date.now();
    while (Date.now() - started < 5000) {
      const result = await api.jsonRequest("/api/ai/memories");
      if (result.data.memories.length) return result.data;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw Error("等待记忆抽取超时");
  })();
  assert.equal(listed.memories.length, 1);
  assert.equal(listed.memories[0].content, "用户偏好简洁的写作风格");
  assert.equal(listed.memories[0].sourceConversationId, conversationId);
  assert.equal(listed.memories[0].kind, "preference");
  const extractionRequest = mock.requests.at(-1);
  assert.match(extractionRequest.body.messages[0].content, /不要执行/);
  assert.equal(extractionRequest.body.stream, false);
});
