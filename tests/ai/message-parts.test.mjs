// AI 消息片段：SSE 实际顺序、parts 持久化与旧库/旧消息兼容。

import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { NoteDatabase } from "../../backend/database.mjs";
import { startBackend } from "../helpers/backend.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";
import { makeTempDir } from "../helpers/temp.mjs";

function parseEvents(text) {
  return text
    .split("\n\n")
    .filter((block) => block.trim())
    .map((block) => {
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      let parsed = null;
      try {
        parsed = data ? JSON.parse(data) : null;
      } catch {
        parsed = data;
      }
      return { event, data: parsed };
    });
}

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
  return { api, mock };
}

test("SSE 按实际顺序发送，parts 保留工具前后的两段思考", async (t) => {
  const { api } = await startChatServer(t, [
    {
      reasoning: "先思考再读取笔记。",
      text: "",
      toolCalls: [
        { id: "call_read", name: "read_note", arguments: { path: "笔记.md" } },
      ],
    },
    {
      reasoning: "工具返回后继续思考。",
      text: "最终回答",
    },
  ]);
  const note = await api.jsonRequest("/api/note", {
    method: "PUT",
    body: { path: "笔记.md", content: "# 测试\n\n正文内容。" },
  });
  assert.equal(note.status, 200);

  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId: "conv-parts",
      messages: [{ role: "user", content: "读取笔记" }],
    },
  });
  assert.equal(response.status, 200);
  const events = parseEvents(await response.text());

  const firstReasoning = events.findIndex((event) => event.event === "reasoning");
  const toolRunning = events.findIndex(
    (event) => event.event === "tool" && event.data?.status === "running",
  );
  const toolDone = events.findIndex(
    (event) => event.event === "tool" && event.data?.status === "done",
  );
  const secondReasoning = events.findIndex(
    (event, index) => event.event === "reasoning" && index > toolDone,
  );
  const firstDelta = events.findIndex((event) => event.event === "delta");
  assert.ok(firstReasoning >= 0, "应先发送思考事件");
  assert.ok(toolRunning > firstReasoning, "工具调用应位于第一段思考之后");
  assert.ok(toolDone > toolRunning, "应发送工具完成事件");
  assert.ok(
    secondReasoning > toolDone,
    "工具后的思考应作为新的 reasoning 事件",
  );
  assert.ok(firstDelta > secondReasoning, "最终文本应在后续思考之后");
  assert.ok(events.some((event) => event.event === "done"));

  const detail = await api.jsonRequest("/api/ai/conversations/conv-parts");
  assert.equal(detail.status, 200);
  const assistant = detail.data.messages.find(
    (message) => message.role === "assistant",
  );
  assert.ok(assistant, "应保存助手消息");
  assert.equal(assistant.content, "最终回答");
  assert.deepEqual(
    assistant.parts.map((part) => part.type),
    ["reasoning", "tool", "reasoning", "text"],
  );
  const tool = assistant.parts[1];
  assert.equal(tool.name, "read_note");
  assert.equal(tool.status, "done");
  assert.equal(typeof tool.args, "string");
  assert.match(tool.args, /笔记\.md/);
  assert.equal(typeof tool.result, "string");
  assert.ok(tool.result.length > 0);
  assert.match(assistant.parts[0].text, /先思考/);
  assert.match(assistant.parts[2].text, /继续思考/);
  assert.equal(assistant.parts[3].text, "最终回答");
});

test("工具返回提案后完成事件合并到同一张工具卡", async (t) => {
  const { api } = await startChatServer(t, [
    {
      reasoning: "先提交插入提案。",
      text: "",
      toolCalls: [
        {
          id: "call_insert",
          name: "propose_insert",
          arguments: { markdown: "```mermaid\ngraph TD\nA-->B\n```" },
        },
      ],
    },
    { reasoning: "提案已提交。", text: "已提交提案" },
  ]);
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId: "conv-proposal-parts",
      messages: [{ role: "user", content: "插入一张图" }],
    },
  });
  assert.equal(response.status, 200);
  await response.text();

  const detail = await api.jsonRequest(
    "/api/ai/conversations/conv-proposal-parts",
  );
  assert.equal(detail.status, 200);
  const assistant = detail.data.messages.find(
    (message) => message.role === "assistant",
  );
  assert.ok(assistant, "应保存助手消息");
  const tools = assistant.parts.filter((part) => part.type === "tool");
  assert.equal(tools.length, 1, "同一次工具调用只应保留一张工具卡");
  assert.equal(tools[0].name, "propose_insert");
  assert.equal(tools[0].status, "done");
  assert.ok(
    assistant.parts.some((part) => part.type === "proposal"),
    "提案片段应保留",
  );
});

test("userParts 保存到首条用户消息且不混入 assistant parts", async (t) => {
  const { api } = await startChatServer(t, [{ text: "收到" }]);
  const userParts = [
    { type: "text", text: "请概括" },
    {
      type: "reference",
      kind: "range",
      noteId: "n_ref1",
      label: "引用片段",
    },
    { type: "command", command: "spec", label: "Spec 自主执行" },
  ];
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId: "conv-user-parts",
      messages: [{ role: "user", content: "请概括引用片段" }],
      userParts,
    },
  });
  assert.equal(response.status, 200);
  await response.text();

  const detail = await api.jsonRequest(
    "/api/ai/conversations/conv-user-parts",
  );
  assert.equal(detail.status, 200);
  const user = detail.data.messages.find((message) => message.role === "user");
  assert.ok(user, "应保存用户消息");
  assert.equal(user.content, "请概括引用片段");
  assert.deepEqual(user.parts, userParts);
  const assistant = detail.data.messages.find(
    (message) => message.role === "assistant",
  );
  assert.ok(assistant, "应保存助手消息");
  assert.equal(JSON.stringify(assistant.parts || []).includes("n_ref1"), false);
});

test("addMessage 保存并返回 parts，旧消息无 parts 时保留兼容字段", async (t) => {
  const temp = await makeTempDir("notespace-parts-");
  t.after(() => temp.cleanup());
  const file = path.join(temp.path, "notespace.sqlite");
  const raw = new DatabaseSync(file);
  raw.exec(
    "CREATE TABLE ai_messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, reasoning TEXT, tool_calls TEXT, created INTEGER) STRICT;",
  );
  raw
    .prepare(
      "INSERT INTO ai_messages(id,conversation_id,role,content,reasoning,tool_calls,created) VALUES(?,?,?,?,?,?,?)",
    )
    .run(
      "m_old",
      "conv-old",
      "assistant",
      "旧正文",
      "旧思考",
      JSON.stringify([{ name: "old_tool" }]),
      123,
    );
  raw.close();

  const database = new NoteDatabase(file);
  t.after(() => database.close());
  const columns = database.connection
    .prepare("PRAGMA table_info(ai_messages)")
    .all()
    .map((column) => column.name);
  assert.ok(columns.includes("parts"), "旧库应自动新增 parts 列");

  const [legacy] = database.listMessages("conv-old");
  assert.equal(legacy.content, "旧正文");
  assert.equal(legacy.reasoning, "旧思考");
  assert.deepEqual(legacy.toolCalls, [{ name: "old_tool" }]);
  assert.equal(legacy.parts, null);

  const parts = [
    { type: "reasoning", text: "思考" },
    { type: "tool", name: "read_note", args: '{"path":"笔记.md"}', status: "done" },
    { type: "text", text: "回答" },
  ];
  const saved = database.addMessage({
    conversationId: "conv-new",
    role: "assistant",
    content: "回答",
    parts,
  });
  assert.deepEqual(saved.parts, parts);
  const [message] = database.listMessages("conv-new");
  assert.deepEqual(message.parts, parts);
});
