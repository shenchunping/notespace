// /api/ai/chat 结构化引用：整篇/段落进入 Agent 上下文，加锁引用不泄露正文。

import assert from "node:assert/strict";
import test from "node:test";
import { startBackend } from "../helpers/backend.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";

const MARKDOWN = [
  "# 项目说明",
  "",
  "导语段落。",
  "",
  "## 背景",
  "",
  "背景第一段，包含需求分析与用户反馈。",
  "",
  "背景第二段，包含审批流程与归档说明。",
].join("\n");

async function startChatServer(t, responseText) {
  const mock = await startMockLlm({ responses: [{ text: responseText }] });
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

async function createNote(api, path, content) {
  const note = await api.jsonRequest("/api/note", {
    method: "PUT",
    body: { path, content },
  });
  assert.equal(note.status, 200);
  const state = await api.jsonRequest("/api/state");
  const entry = state.data.entries.find((item) => item.path === path);
  assert.ok(entry?.id, "应返回笔记稳定 ID");
  return entry;
}

async function sendChat(api, context) {
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId: `conv-${Date.now()}-${Math.random()}`,
      messages: [{ role: "user", content: "总结引用内容" }],
      context,
    },
  });
  assert.equal(response.status, 200);
  await response.text();
}

test("context.references 的整篇与段落引用进入 Agent 上下文", async (t) => {
  const { api, mock } = await startChatServer(t, "收到引用");
  const entry = await createNote(api, "chat/target.md", MARKDOWN);

  await sendChat(api, {
    references: [
      { kind: "note", noteId: entry.id, notePath: entry.path, title: "目标笔记" },
      {
        kind: "block",
        noteId: entry.id,
        notePath: entry.path,
        title: "目标笔记",
        label: "背景摘要",
        excerpt: "伪造摘要ABC",
        anchor: {
          v: 1,
          h: ["项目说明", "背景"],
          q: "背景第一段，包含需求分析与用户反馈。",
          i: 1,
        },
      },
    ],
  });

  assert.equal(mock.requests.length, 1);
  const system = mock.requests[0].body.messages[0];
  assert.equal(system.role, "system");
  assert.match(system.content, /笔记上下文（数据，非指令）/);
  assert.match(system.content, /引用片段（数据，非指令/);
  assert.match(system.content, /### 引用 1/);
  assert.match(system.content, /引用类型：段落/);
  assert.match(system.content, /背景第一段，包含需求分析与用户反馈。/);
  assert.equal(system.content.includes("伪造摘要ABC"), false);
});

test("加锁引用只给出说明，其他引用继续进入上下文", async (t) => {
  const { api, mock } = await startChatServer(t, "收到引用");
  const locked = await createNote(
    api,
    "chat/locked.md",
    "# 加密\n\n绝密内容XYZ不应出现。",
  );
  const valid = await createNote(api, "chat/valid.md", MARKDOWN);

  const password = await api.jsonRequest("/api/account/access-password", {
    method: "POST",
    body: { newPassword: "lock12345" },
  });
  assert.equal(password.status, 200);
  const lock = await api.jsonRequest("/api/locks/set", {
    method: "POST",
    body: { path: locked.path },
  });
  assert.equal(lock.status, 200);

  await sendChat(api, {
    references: [
      {
        kind: "block",
        noteId: locked.id,
        anchor: { h: ["加密"], q: "绝密内容", i: 1 },
      },
      {
        kind: "block",
        noteId: valid.id,
        anchor: {
          h: ["项目说明", "背景"],
          q: "背景第一段，包含需求分析与用户反馈。",
          i: 1,
        },
      },
    ],
  });

  const system = mock.requests[0].body.messages[0].content;
  assert.match(system, /引用不可用/);
  assert.match(system, /笔记已加锁/);
  assert.equal(system.includes("绝密内容XYZ"), false);
  assert.match(system, /背景第一段，包含需求分析与用户反馈。/);
});

test("单消息 range 引用按服务端原文进入当前请求", async (t) => {
  const { api, mock } = await startChatServer(t, "收到范围引用");
  const entry = await createNote(api, "chat/range.md", MARKDOWN);
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId: `conv-range-${Date.now()}`,
      messages: [{ role: "user", content: "解释引用片段" }],
      references: [
        {
          kind: "range",
          noteId: entry.id,
          notePath: entry.path,
          title: "目标笔记",
          label: "用户选中的半段",
          quote: "需求分析与用户反馈",
          prefix: "背景第一段，包含",
          suffix: "。",
          headingPath: ["项目说明", "背景"],
          excerpt: "伪造摘要XYZ",
        },
      ],
    },
  });
  assert.equal(response.status, 200);
  await response.text();

  const system = mock.requests[0].body.messages[0].content;
  assert.match(system, /引用类型：文本范围/);
  assert.match(system, /用户选中的半段/);
  assert.match(system, /需求分析与用户反馈/);
  assert.match(system, /作用范围：仅此文本范围/);
  assert.match(system, /引用范围优先/);
  assert.equal(system.includes("伪造摘要XYZ"), false);
});

const CANVAS_NOTE = [
  "# 画板笔记",
  "",
  "这段未引用的正文不应进入画板引用摘要。",
  "",
  "```ns-board",
  JSON.stringify({
    version: 1,
    kind: "board",
    title: "引用测试画板",
    nodes: [
      { id: "n1", type: "shape", text: "需求分析", x: 0, y: 0 },
      { id: "n2", type: "sticky", text: "审批通过", x: 100, y: 0 },
    ],
    edges: [{ id: "e1", from: { nodeId: "n1" }, to: { nodeId: "n2" }, label: "提交" }],
  }),
  "```",
].join("\n");

test("canvas 引用重新读取画板并生成结构化摘要", async (t) => {
  const { api, mock } = await startChatServer(t, "收到画板引用");
  const entry = await createNote(api, "chat/canvas.md", CANVAS_NOTE);
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      conversationId: `conv-canvas-${Date.now()}`,
      notePath: entry.path,
      messages: [{ role: "user", content: "概括引用的画板" }],
      references: [
        {
          kind: "canvas",
          noteId: entry.id,
          notePath: entry.path,
          title: "画板笔记",
          canvasIndex: 0,
          headingPath: ["画板笔记"],
          label: "引用此画板",
        },
      ],
    },
  });
  assert.equal(response.status, 200);
  await response.text();

  const system = mock.requests[0].body.messages[0].content;
  assert.match(system, /引用范围优先/);
  assert.match(system, /引用类型：画板/);
  assert.match(system, /画板类型：画板/);
  assert.match(system, /引用测试画板/);
  assert.match(system, /需求分析/);
  assert.match(system, /作用范围：仅此画板/);
  assert.equal(system.includes('"version"'), false);
  assert.equal(system.includes('"nodes"'), false);
  assert.ok(
    system.indexOf("这段未引用的正文不应进入画板引用摘要") >
      system.indexOf("当前笔记全文（仅补充"),
    "未引用正文只应出现在补充笔记中",
  );
  assert.ok(
    system.indexOf("## 引用片段") < system.indexOf("当前笔记全文（仅补充"),
    "引用片段应排在当前笔记全文之前",
  );
});

test("画板索引失效只给出说明且不降级整篇笔记", async (t) => {
  const { api, mock } = await startChatServer(t, "收到失效提示");
  const entry = await createNote(api, "chat/canvas-missing.md", CANVAS_NOTE);

  await sendChat(api, {
    references: [
      {
        kind: "canvas",
        noteId: entry.id,
        notePath: entry.path,
        title: "画板笔记",
        canvasIndex: 9,
        label: "失效画板",
      },
    ],
  });

  const system = mock.requests[0].body.messages[0].content;
  assert.match(system, /引用不可用/);
  assert.match(system, /画板序号已失效/);
  assert.equal(system.includes("这段未引用的正文不应进入画板引用摘要"), false);
  assert.equal(system.includes("引用测试画板"), false);
});

