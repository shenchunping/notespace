// Agent 工具循环：工具执行、事件、提案、轮次上限与错误处理。

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { runAgent } from "../../backend/ai/agent.mjs";
import {
  TOOLS,
  createToolRegistry,
  listToolDefinitions,
} from "../../backend/ai/tools.mjs";
import {
  createPlanTracker,
  createUpdatePlanTool,
} from "../../backend/ai/plan.mjs";
import { Workspaces } from "../../backend/workspaces.mjs";
import { makeTempDir } from "../helpers/temp.mjs";
import { startMockLlm } from "../helpers/mock-llm.mjs";

async function createWorkspace(t) {
  const temp = await makeTempDir("notespace-agent-");
  const workspaces = new Workspaces(temp.path, false);
  await workspaces.initialize();
  const context = await workspaces.get("local");
  t.after(async () => {
    workspaces.close();
    await temp.cleanup();
  });
  return context;
}

const provider = (mock) => ({
  kind: "openai-compatible",
  baseUrl: mock.url,
  tools: true,
});

function autonomousSetup() {
  const plan = createPlanTracker();
  const registry = createToolRegistry([createUpdatePlanTool(plan)]);
  return { plan, registry, tools: listToolDefinitions(registry) };
}

const planCall = (id, tasks, currentTaskId) => ({
  id,
  name: "update_plan",
  arguments: { tasks, ...(currentTaskId ? { currentTaskId } : {}) },
});

test("runAgent 执行 read_note 并回传工具结果", async (t) => {
  const context = await createWorkspace(t);
  const note = await context.resources.writeNote(
    { path: "agent-note.md", content: "# 会议记录\n\n审批通过后归档。" },
    null,
  );
  const mock = await startMockLlm({
    responses: [
      { text: "", toolCalls: [{ id: "call_1", name: "read_note", arguments: { path: note.path } }] },
      { text: "读取完成：会议记录" },
    ],
  });
  t.after(() => mock.close());

  const events = [];
  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "读取会议记录" }],
    tools: listToolDefinitions(createToolRegistry()),
    toolContext: { database: context.database, resources: context.resources },
    onEvent: (event) => events.push(event),
  });

  assert.equal(result.text, "读取完成：会议记录");
  assert.equal(mock.requests.length, 2);
  assert.equal(result.toolRecords.length, 1);
  assert.equal(result.toolRecords[0].name, "read_note");
  assert.equal(result.toolRecords[0].status, "done");
  assert.equal(result.toolRecords[0].result.title, "agent-note");
  assert.ok(events.some((event) => event.type === "tool" && event.status === "running"));
  assert.ok(events.some((event) => event.type === "tool" && event.status === "done"));
  const deltas = events
    .filter((event) => event.type === "delta")
    .map((event) => event.text)
    .join("");
  assert.ok(deltas.includes("读取完成"));
});

test("runAgent 的 propose_insert 只产生提案，不写笔记", async (t) => {
  const context = await createWorkspace(t);
  const note = await context.resources.writeNote(
    { path: "proposal-note.md", content: "# 原文\n\n原内容。" },
    null,
  );
  const file = path.join(context.notes, note.path);
  const before = await fs.readFile(file, "utf8");
  const mock = await startMockLlm({
    responses: [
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
      { text: "已生成插入提案" },
    ],
  });
  t.after(() => mock.close());

  const events = [];
  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "在文末插入" }],
    tools: listToolDefinitions(createToolRegistry()),
    toolContext: { database: context.database, resources: context.resources },
    onEvent: (event) => events.push(event),
  });

  const proposal = events.find((event) => event.type === "proposal");
  assert.ok(proposal, "应产生 proposal 事件");
  assert.equal(proposal.proposal.type, "insert");
  assert.equal(proposal.proposal.payload.markdown, "新增段落");
  assert.equal(result.text, "已生成插入提案");
  assert.equal(await fs.readFile(file, "utf8"), before);
});

test("runAgent 达到轮次上限后停止", async (t) => {
  const context = await createWorkspace(t);
  const note = await context.resources.writeNote(
    { path: "loop-note.md", content: "# 循环\n\n内容。" },
    null,
  );
  const mock = await startMockLlm({
    responses: [
      { text: "", toolCalls: [{ id: "call_1", name: "read_note", arguments: { path: note.path } }] },
    ],
  });
  t.after(() => mock.close());

  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "反复读取" }],
    tools: listToolDefinitions(createToolRegistry()),
    toolContext: { database: context.database, resources: context.resources },
    maxRounds: 2,
  });

  assert.equal(result.stoppedByRoundLimit, true);
  assert.match(result.text, /轮次上限/);
  assert.equal(mock.requests.length, 2);
  assert.equal(result.toolRecords.length, 2);
});

test("runAgent 记录工具错误并继续完成对话", async (t) => {
  const context = await createWorkspace(t);
  const mock = await startMockLlm({
    responses: [
      { text: "", toolCalls: [{ id: "call_1", name: "slow_tool", arguments: {} }] },
      { text: "工具失败后已恢复" },
    ],
  });
  t.after(() => mock.close());

  const registry = createToolRegistry([
    {
      name: "slow_tool",
      description: "模拟超时工具",
      inputSchema: { type: "object", properties: {} },
      readOnly: true,
      execute: async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        throw Error("工具执行超时");
      },
    },
  ]);
  const events = [];
  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "调用超时工具" }],
    tools: listToolDefinitions(registry),
    registry,
    toolContext: { database: context.database, resources: context.resources },
    onEvent: (event) => events.push(event),
  });

  assert.equal(result.toolRecords.length, 1);
  assert.equal(result.toolRecords[0].status, "error");
  assert.match(result.toolRecords[0].error, /工具执行超时/);
  assert.ok(events.some((event) => event.type === "tool" && event.status === "error"));
  assert.equal(result.text, "工具失败后已恢复");
  assert.ok(TOOLS.some((tool) => tool.name === "read_note"));
});

test("自主执行：按 update_plan → 只读工具 → 完成状态流转", async (t) => {
  const context = await createWorkspace(t);
  const note = await context.resources.writeNote(
    { path: "autonomous-note.md", content: "# 会议记录\n\n审批通过后归档。" },
    null,
  );
  const { plan, registry, tools } = autonomousSetup();
  const mock = await startMockLlm({
    responses: [
      {
        text: "",
        toolCalls: [
          planCall(
            "plan_1",
            [
              { id: "t1", title: "读取会议记录", status: "running" },
              { id: "t2", title: "整理要点", status: "pending" },
            ],
            "t1",
          ),
        ],
      },
      {
        text: "",
        toolCalls: [
          { id: "read_1", name: "read_note", arguments: { path: note.path } },
        ],
      },
      {
        text: "",
        toolCalls: [
          planCall(
            "plan_2",
            [
              {
                id: "t1",
                title: "读取会议记录",
                status: "done",
                summary: "已读取",
              },
              { id: "t2", title: "整理要点", status: "running" },
            ],
            "t2",
          ),
        ],
      },
      {
        text: "",
        toolCalls: [
          planCall("plan_3", [
            {
              id: "t1",
              title: "读取会议记录",
              status: "done",
              summary: "已读取",
            },
            { id: "t2", title: "整理要点", status: "done", summary: "已整理" },
          ]),
        ],
      },
      { text: "自主执行完成" },
    ],
  });
  t.after(() => mock.close());

  const events = [];
  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "整理会议记录" }],
    tools,
    registry,
    autonomous: true,
    plan,
    toolContext: { database: context.database, resources: context.resources },
    onEvent: (event) => events.push(event),
  });

  assert.equal(result.text, "自主执行完成");
  assert.equal(result.plan.tasks.length, 2);
  assert.deepEqual(
    result.plan.tasks.map((task) => task.status),
    ["done", "done"],
  );
  assert.equal(result.remainingTasks.length, 0);
  const plans = events.filter((event) => event.type === "plan");
  assert.equal(plans.length, 3);
  assert.equal(plans[0].tasks.length, 2);
  const updates = events
    .filter((event) => event.type === "task")
    .map((event) => `${event.task.id}:${event.task.status}`);
  assert.ok(updates.includes("t1:running"));
  assert.ok(updates.includes("t1:done"));
  assert.ok(updates.includes("t2:running"));
  assert.ok(updates.includes("t2:done"));
  assert.match(mock.requests[0].body.messages[0].content, /自主执行模式/);
  assert.ok(
    mock.requests[0].body.tools.some(
      (tool) => (tool.function?.name || tool.name) === "update_plan",
    ),
  );
});

test("自主执行：写入提案把任务标记为待确认且不改笔记", async (t) => {
  const context = await createWorkspace(t);
  const note = await context.resources.writeNote(
    { path: "autonomous-proposal.md", content: "# 原文\n\n原内容。" },
    null,
  );
  const file = path.join(context.notes, note.path);
  const before = await fs.readFile(file, "utf8");
  const { plan, registry, tools } = autonomousSetup();
  const mock = await startMockLlm({
    responses: [
      {
        text: "",
        toolCalls: [
          planCall(
            "plan_1",
            [
              { id: "t1", title: "生成插入提案", status: "running" },
              { id: "t2", title: "汇总结果", status: "pending" },
            ],
            "t1",
          ),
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
      { text: "已生成提案，请确认后应用。" },
    ],
  });
  t.after(() => mock.close());

  const events = [];
  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "在文末插入" }],
    tools,
    registry,
    autonomous: true,
    plan,
    toolContext: { database: context.database, resources: context.resources },
    onEvent: (event) => events.push(event),
  });

  const proposal = events.find((event) => event.type === "proposal");
  assert.ok(proposal, "应产生 proposal 事件");
  assert.equal(proposal.proposal.type, "insert");
  assert.ok(
    events.some(
      (event) =>
        event.type === "task" &&
        event.task.id === "t1" &&
        event.task.status === "awaiting_confirmation",
    ),
    "当前任务应变为待确认",
  );
  assert.equal(result.plan.tasks[0].status, "awaiting_confirmation");
  assert.equal(result.remainingTasks.length, 2);
  assert.equal(await fs.readFile(file, "utf8"), before);
});

test("自主执行：任务失败后继续执行不依赖的任务", async (t) => {
  const context = await createWorkspace(t);
  const note = await context.resources.writeNote(
    { path: "autonomous-retry.md", content: "# 已有笔记\n\n内容。" },
    null,
  );
  const { plan, registry, tools } = autonomousSetup();
  const mock = await startMockLlm({
    responses: [
      {
        text: "",
        toolCalls: [
          planCall(
            "plan_1",
            [
              { id: "t1", title: "读取缺失笔记", status: "running" },
              { id: "t2", title: "读取已有笔记", status: "pending" },
            ],
            "t1",
          ),
        ],
      },
      {
        text: "",
        toolCalls: [
          {
            id: "read_1",
            name: "read_note",
            arguments: { path: "missing-note.md" },
          },
        ],
      },
      {
        text: "",
        toolCalls: [
          planCall(
            "plan_2",
            [
              {
                id: "t1",
                title: "读取缺失笔记",
                status: "failed",
                summary: "笔记不存在",
              },
              { id: "t2", title: "读取已有笔记", status: "running" },
            ],
            "t2",
          ),
        ],
      },
      {
        text: "",
        toolCalls: [
          { id: "read_2", name: "read_note", arguments: { path: note.path } },
        ],
      },
      {
        text: "",
        toolCalls: [
          planCall("plan_3", [
            {
              id: "t1",
              title: "读取缺失笔记",
              status: "failed",
              summary: "笔记不存在",
            },
            {
              id: "t2",
              title: "读取已有笔记",
              status: "done",
              summary: "已读取",
            },
          ]),
        ],
      },
      { text: "第一个任务失败，已继续完成剩余任务。" },
    ],
  });
  t.after(() => mock.close());

  const events = [];
  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "读取两篇笔记" }],
    tools,
    registry,
    autonomous: true,
    plan,
    toolContext: { database: context.database, resources: context.resources },
    onEvent: (event) => events.push(event),
  });

  const firstRead = result.toolRecords.find(
    (record) => record.name === "read_note",
  );
  assert.equal(firstRead.status, "error");
  assert.deepEqual(
    result.plan.tasks.map((task) => task.status),
    ["failed", "done"],
  );
  assert.equal(result.plan.tasks[0].summary, "笔记不存在");
  assert.equal(result.text, "第一个任务失败，已继续完成剩余任务。");
  assert.ok(
    events.some(
      (event) =>
        event.type === "task" &&
        event.task.id === "t1" &&
        event.task.status === "failed",
    ),
  );
});

test("自主执行：轮次上限保留已完成任务并输出剩余摘要", async (t) => {
  const context = await createWorkspace(t);
  const note = await context.resources.writeNote(
    { path: "autonomous-limit.md", content: "# 上限\n\n内容。" },
    null,
  );
  const { plan, registry, tools } = autonomousSetup();
  const mock = await startMockLlm({
    responses: [
      {
        text: "",
        toolCalls: [
          planCall(
            "plan_1",
            [
              { id: "t1", title: "读取笔记", status: "running" },
              { id: "t2", title: "整理结论", status: "pending" },
            ],
            "t1",
          ),
        ],
      },
      {
        text: "",
        toolCalls: [
          { id: "read_1", name: "read_note", arguments: { path: note.path } },
        ],
      },
    ],
  });
  t.after(() => mock.close());

  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "读取并整理" }],
    tools,
    registry,
    autonomous: true,
    plan,
    toolContext: { database: context.database, resources: context.resources },
    maxRounds: 2,
  });

  assert.equal(result.stoppedByRoundLimit, true);
  assert.match(result.text, /轮次上限/);
  assert.match(result.text, /剩余任务/);
  assert.equal(result.plan.tasks.length, 2);
  assert.equal(result.remainingTasks.length, 2);
});

test("自主执行：update_plan 校验失败返回工具错误供模型修正", async (t) => {
  const context = await createWorkspace(t);
  const { plan, registry, tools } = autonomousSetup();
  const mock = await startMockLlm({
    responses: [
      {
        text: "",
        toolCalls: [
          planCall("plan_1", [{ id: "t1", title: "只有一个任务", status: "pending" }]),
        ],
      },
      {
        text: "",
        toolCalls: [
          planCall("plan_2", [
            { id: "t1", title: "读取笔记", status: "pending" },
            { id: "t2", title: "整理结论", status: "pending" },
          ]),
        ],
      },
      { text: "计划已修正" },
    ],
  });
  t.after(() => mock.close());

  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "制定计划" }],
    tools,
    registry,
    autonomous: true,
    plan,
    toolContext: { database: context.database, resources: context.resources },
  });

  assert.equal(result.toolRecords[0].status, "error");
  assert.match(result.toolRecords[0].error, /2 至 8/);
  assert.equal(result.toolRecords[1].status, "done");
  assert.equal(result.plan.tasks.length, 2);
});

test("关闭自主执行：不提供 update_plan，也不要求任务计划", async (t) => {
  const context = await createWorkspace(t);
  const registry = createToolRegistry();
  const tools = listToolDefinitions(registry);
  assert.equal(
    tools.some((tool) => tool.name === "update_plan"),
    false,
    "普通模式不应提供 update_plan",
  );
  const mock = await startMockLlm({
    responses: [
      {
        text: "",
        toolCalls: [
          planCall("plan_1", [
            { id: "t1", title: "任务一", status: "pending" },
            { id: "t2", title: "任务二", status: "pending" },
          ]),
        ],
      },
      { text: "普通回答" },
    ],
  });
  t.after(() => mock.close());

  const events = [];
  const result = await runAgent({
    provider: provider(mock),
    model: "mock-model",
    messages: [{ role: "user", content: "普通问题" }],
    tools,
    registry,
    toolContext: { database: context.database, resources: context.resources },
    onEvent: (event) => events.push(event),
  });

  assert.equal(result.text, "普通回答");
  assert.equal(result.plan, undefined);
  assert.equal(result.toolRecords[0].status, "error");
  assert.match(result.toolRecords[0].error, /未知工具/);
  assert.equal(events.some((event) => event.type === "plan"), false);
  assert.doesNotMatch(mock.requests[0].body.messages[0].content, /自主执行模式/);
});
