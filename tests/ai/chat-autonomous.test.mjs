// /api/ai/chat 自主执行：autonomous 开关、更高的工具轮次与 plan/task SSE 事件。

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
      conversationId: `conv-${Date.now()}-${Math.random()}`,
      messages: [{ role: "user", content: "整理笔记" }],
      ...body,
    },
  });
  assert.equal(response.status, 200);
  return parseEvents(await response.text());
}

test("autonomous 开启时转发 plan/task 事件并只生成提案", async (t) => {
  const { api, mock } = await startChatServer(t, [
    {
      text: "",
      toolCalls: [
        {
          id: "plan_1",
          name: "update_plan",
          arguments: {
            tasks: [
              { id: "t1", title: "整理笔记", status: "running" },
              { id: "t2", title: "生成写入提案", status: "pending" },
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
          id: "call_1",
          name: "propose_insert",
          arguments: { markdown: "新增段落", position: "end" },
        },
      ],
    },
    { text: "已生成提案，请确认。" },
  ]);

  const events = await sendChat(api, { autonomous: true });
  const plans = events.filter((event) => event.event === "plan");
  const tasks = events.filter((event) => event.event === "task");
  const proposals = events.filter((event) => event.event === "proposal");
  assert.ok(plans.length >= 1, "应转发 plan 事件");
  assert.equal(plans[0].data.tasks.length, 2);
  assert.ok(tasks.length >= 1, "应转发 task 事件");
  assert.ok(
    tasks.some((event) => event.data.task.status === "awaiting_confirmation"),
    "写入提案后任务应为待确认",
  );
  assert.equal(proposals.length, 1);
  assert.equal(proposals[0].data.proposal.type, "insert");
  assert.ok(events.some((event) => event.event === "done"));
  const names = (mock.requests[0].body.tools || []).map(
    (tool) => tool.function?.name || tool.name,
  );
  assert.ok(names.includes("update_plan"), "自主模式应提供 update_plan");
});

test("autonomous 关闭时不提供 update_plan，也不产生计划事件", async (t) => {
  const { api, mock } = await startChatServer(t, [{ text: "普通回答" }]);

  const events = await sendChat(api, { autonomous: false });
  assert.equal(events.some((event) => event.event === "plan"), false);
  assert.equal(events.some((event) => event.event === "task"), false);
  assert.ok(events.some((event) => event.event === "done"));
  const names = (mock.requests[0].body.tools || []).map(
    (tool) => tool.function?.name || tool.name,
  );
  assert.equal(names.includes("update_plan"), false);
});
