// /api/ai/chat 的 @Spec 流程：分析、提问、修改、确认执行、取消/停止与普通消息隔离。

import assert from "node:assert/strict";
import test from "node:test";
import { startBackend } from "../helpers/backend.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";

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

async function sendChat(api, body) {
  const response = await api.request("/api/ai/chat", {
    method: "POST",
    body: {
      mode: "agent",
      providerId: "mock-provider",
      model: "mock-model",
      ...body,
    },
  });
  assert.equal(response.status, 200);
  return parseEvents(await response.text());
}

const analysis = (value) => ({ text: JSON.stringify(value) });

const PLAN = {
  requirements: "整理会议记录，提取结论与待办。",
  questions: [],
  tasks: [
    { id: "t1", title: "读取会议记录" },
    { id: "t2", title: "整理结论并输出待办" },
  ],
  message: "已生成计划，请确认后执行。",
};

function toolNames(body) {
  return (body?.tools || []).map((tool) => tool.function?.name || tool.name);
}

test("@Spec 标记触发分析并生成 2–8 个任务，分析阶段不提供工具", async (t) => {
  const { api, mock } = await startChatServer(t, [analysis(PLAN)]);
  const conversationId = "conv-spec-plan";
  const events = await sendChat(api, {
    conversationId,
    messages: [{ role: "user", content: "@Spec 帮我整理会议记录" }],
  });

  const spec = events.find((event) => event.event === "spec");
  assert.ok(spec, "应发送 spec 事件");
  assert.equal(spec.data.phase, "plan");
  assert.equal(spec.data.tasks.length, 2);
  assert.ok(spec.data.planId);
  assert.match(spec.data.requirements, /会议记录/);
  assert.equal(events.some((event) => event.event === "tool"), false);
  assert.equal(events.some((event) => event.event === "proposal"), false);
  assert.ok(events.some((event) => event.event === "done"));

  assert.deepEqual(toolNames(mock.requests[0].body), []);
  assert.doesNotMatch(
    mock.requests[0].body.messages.at(-1).content,
    /@Spec/,
    "发送给模型的需求不应包含命令标记",
  );

  const detail = await api.jsonRequest(`/api/ai/conversations/${conversationId}`);
  assert.equal(detail.data.conversation.specState.phase, "plan");
  assert.equal(detail.data.conversation.specState.tasks.length, 2);
  const user = detail.data.messages.find((message) => message.role === "user");
  assert.equal(user.content, "帮我整理会议记录");
});

test("需求不明确时返回结构化问题并停在 clarify", async (t) => {
  const { api, mock } = await startChatServer(t, [
    analysis({
      requirements: "",
      questions: ["要整理哪篇会议记录？", "希望输出什么格式？"],
      tasks: [],
      message: "请补充目标笔记与输出格式。",
    }),
  ]);
  const conversationId = "conv-spec-clarify";
  const events = await sendChat(api, {
    conversationId,
    messages: [{ role: "user", content: "@Spec 帮我整理一下" }],
  });

  const spec = events.find((event) => event.event === "spec");
  assert.equal(spec.data.phase, "clarify");
  assert.deepEqual(spec.data.questions, [
    "要整理哪篇会议记录？",
    "希望输出什么格式？",
  ]);
  assert.equal(spec.data.tasks.length, 0);
  assert.equal(events.some((event) => event.event === "tool"), false);
  assert.deepEqual(toolNames(mock.requests[0].body), []);

  const detail = await api.jsonRequest(`/api/ai/conversations/${conversationId}`);
  assert.equal(detail.data.conversation.specState.phase, "clarify");
  assert.equal(detail.data.conversation.specState.questions.length, 2);
});

test("待确认阶段普通新消息视为修改需求并更新计划", async (t) => {
  const { api, mock } = await startChatServer(t, [
    analysis({
      requirements: "整理会议记录。",
      questions: ["要整理哪篇会议记录？"],
      tasks: [],
      message: "请指出目标笔记。",
    }),
    analysis({
      ...PLAN,
      requirements: "整理会议记录，输出结论与待办清单。",
    }),
  ]);
  const conversationId = "conv-spec-modify";
  const first = await sendChat(api, {
    conversationId,
    messages: [{ role: "user", content: "@Spec 帮我整理一下" }],
  });
  assert.equal(first.find((event) => event.event === "spec").data.phase, "clarify");

  const second = await sendChat(api, {
    conversationId,
    messages: [{ role: "user", content: "整理 12 月周会记录，输出待办清单" }],
  });
  const spec = second.find((event) => event.event === "spec");
  assert.equal(spec.data.phase, "plan");
  assert.equal(spec.data.questions.length, 0);
  assert.equal(spec.data.tasks.length, 2);
  assert.match(spec.data.requirements, /待办清单/);
  assert.equal(second.some((event) => event.event === "tool"), false);
  assert.deepEqual(toolNames(mock.requests[1].body), []);

  const detail = await api.jsonRequest(`/api/ai/conversations/${conversationId}`);
  assert.equal(detail.data.conversation.specState.phase, "plan");
});

test("确认后才执行 Agent 工具循环，写入只生成提案且不落盘", async (t) => {
  const { api, mock } = await startChatServer(t, [
    analysis(PLAN),
    {
      text: "",
      toolCalls: [
        {
          id: "plan_1",
          name: "update_plan",
          arguments: {
            tasks: [
              { id: "t1", title: "读取会议记录", status: "running" },
              { id: "t2", title: "整理结论并输出待办", status: "pending" },
            ],
            currentTaskId: "t1",
          },
        },
      ],
    },
    {
      text: "",
      toolCalls: [
        {
          id: "insert_1",
          name: "propose_insert",
          arguments: { markdown: "新增结论", position: "end" },
        },
      ],
    },
    { text: "已生成写入提案，请确认后应用。" },
  ]);

  const created = await api.jsonRequest("/api/note", {
    method: "PUT",
    body: { path: "spec/meeting.md", content: "# 原文\n\n原内容。" },
  });
  assert.equal(created.status, 200);
  const before = await api.jsonRequest("/api/note?path=spec%2Fmeeting.md");

  const conversationId = "conv-spec-execute";
  const first = await sendChat(api, {
    conversationId,
    notePath: "spec/meeting.md",
    messages: [{ role: "user", content: "@Spec 整理会议记录并插入结论" }],
  });
  assert.equal(first.find((event) => event.event === "spec").data.phase, "plan");
  assert.equal(first.some((event) => event.event === "proposal"), false);

  const second = await sendChat(api, {
    conversationId,
    notePath: "spec/meeting.md",
    specAction: "confirm",
    messages: [],
  });
  const specEvents = second.filter((event) => event.event === "spec");
  assert.equal(specEvents[0].data.phase, "executing");
  assert.equal(specEvents.at(-1).data.phase, "done");
  assert.ok(
    second.some(
      (event) =>
        event.event === "tool" &&
        event.data.name === "propose_insert" &&
        event.data.status === "done",
    ),
    "确认后应执行提案工具",
  );
  const proposal = second.find((event) => event.event === "proposal");
  assert.equal(proposal.data.proposal.type, "insert");
  assert.ok(second.some((event) => event.event === "plan"));
  assert.ok(
    specEvents.at(-1).data.tasks.some(
      (task) => task.id === "t1" && task.status === "awaiting_confirmation",
    ),
    "写入任务应标记待确认",
  );

  const after = await api.jsonRequest("/api/note?path=spec%2Fmeeting.md");
  assert.equal(after.data.content, before.data.content, "提案不应写入笔记");

  const detail = await api.jsonRequest(`/api/ai/conversations/${conversationId}`);
  assert.equal(detail.data.conversation.specState.phase, "done");
  assert.ok(
    detail.data.conversation.specState.tasks.some(
      (task) => task.status === "awaiting_confirmation",
    ),
  );
  assert.ok(
    toolNames(mock.requests[1].body).includes("update_plan"),
    "执行阶段应复用任务计划工具",
  );
});

test("取消 Spec 流程不调用工具并保存 cancelled 状态", async (t) => {
  const { api } = await startChatServer(t, [analysis(PLAN)]);
  const conversationId = "conv-spec-cancel";
  await sendChat(api, {
    conversationId,
    messages: [{ role: "user", content: "@Spec 整理会议记录" }],
  });

  const events = await sendChat(api, {
    conversationId,
    specAction: "cancel",
    messages: [],
  });
  const spec = events.find((event) => event.event === "spec");
  assert.equal(spec.data.phase, "cancelled");
  assert.equal(events.some((event) => event.event === "tool"), false);
  assert.equal(events.some((event) => event.event === "proposal"), false);

  const detail = await api.jsonRequest(`/api/ai/conversations/${conversationId}`);
  assert.equal(detail.data.conversation.specState.phase, "cancelled");
});

test("执行达到轮次上限时保留任务并停在 executing", async (t) => {
  const loop = {
    text: "",
    toolCalls: [
      {
        id: "plan_loop",
        name: "update_plan",
        arguments: {
          tasks: [
            { id: "t1", title: "读取会议记录", status: "running" },
            { id: "t2", title: "整理结论并输出待办", status: "pending" },
          ],
          currentTaskId: "t1",
        },
      },
    ],
  };
  const { api } = await startChatServer(t, [
    analysis(PLAN),
    ...Array.from({ length: 12 }, () => loop),
  ]);
  const conversationId = "conv-spec-loop";
  await sendChat(api, {
    conversationId,
    messages: [{ role: "user", content: "@Spec 整理会议记录" }],
  });

  const events = await sendChat(api, {
    conversationId,
    specAction: "confirm",
    messages: [],
  });
  const spec = events.filter((event) => event.event === "spec").at(-1);
  assert.equal(spec.data.phase, "executing");
  assert.equal(spec.data.tasks.length, 2);
  assert.ok(events.some((event) => event.event === "delta"));

  const detail = await api.jsonRequest(`/api/ai/conversations/${conversationId}`);
  assert.equal(detail.data.conversation.specState.phase, "executing");
  assert.equal(detail.data.conversation.specState.tasks.length, 2);
});

test("普通消息不进入 Spec，也不提供 update_plan", async (t) => {
  const { api, mock } = await startChatServer(t, [{ text: "普通回答" }]);
  const conversationId = "conv-spec-normal";
  const events = await sendChat(api, {
    conversationId,
    messages: [{ role: "user", content: "普通问题" }],
  });

  assert.equal(events.some((event) => event.event === "spec"), false);
  assert.equal(events.some((event) => event.event === "plan"), false);
  assert.equal(events.some((event) => event.event === "task"), false);
  assert.ok(events.some((event) => event.event === "done"));
  assert.equal(toolNames(mock.requests[0].body).includes("update_plan"), false);

  const detail = await api.jsonRequest(`/api/ai/conversations/${conversationId}`);
  assert.equal(detail.data.conversation.specState, null);
});
