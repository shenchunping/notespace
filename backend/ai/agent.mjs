// 内置 Agent 编排：模型 ↔ 工具循环。只调用工具，不直接写任何文件。

import { chat as clientChat } from "./client.mjs";
import { buildAgentSystemPrompt } from "./context.mjs";
import {
  createToolRegistry,
  executeTool,
  serializeToolResult,
} from "./tools.mjs";

const abortedError = () =>
  Object.assign(Error("请求已取消"), { aborted: true, status: 499 });

function skillToolNames(skills) {
  const enabled = (Array.isArray(skills) ? skills : []).filter(
    (skill) => skill && skill.enabled !== false,
  );
  if (!enabled.length) return null;
  const names = new Set();
  let declared = false;
  for (const skill of enabled)
    for (const name of Array.isArray(skill.tools) ? skill.tools : []) {
      names.add(name);
      declared = true;
    }
  return declared ? names : null;
}

function briefResult(value) {
  try {
    const json = JSON.stringify(value);
    if (typeof json !== "string" || json.length <= 8000) return value;
    return { truncated: true, preview: json.slice(0, 8000) + "…" };
  } catch {
    return { truncated: true, preview: "工具结果无法序列化" };
  }
}

export async function runAgent({
  provider,
  apiKey,
  model,
  params = {},
  messages = [],
  skills = [],
  tools = [],
  context = "",
  onEvent = () => {},
  maxRounds = 6,
  signal,
  registry,
  toolContext = {},
  restrictTools = true,
  autonomous = false,
  plan = null,
  referencePriority = false,
  chat = clientChat,
} = {}) {
  if (!provider) throw Error("缺少 AI 服务商配置");
  if (!model) throw Error("请先选择模型");
  const rounds = Math.min(12, Math.max(1, Math.trunc(Number(maxRounds) || 6)));
  const toolRegistry = registry || createToolRegistry();
  const allowed = restrictTools ? skillToolNames(skills) : null;
  // 自主执行的任务计划工具不受技能工具白名单限制，但只在自主模式下注入。
  const planToolName = plan ? "update_plan" : "";
  const definitions =
    provider.tools === false
      ? []
      : (Array.isArray(tools) ? tools : []).filter(
          (tool) =>
            tool?.name &&
            (!allowed || allowed.has(tool.name) || tool.name === planToolName),
        );
  const hasTools = definitions.length > 0;
  const system = buildAgentSystemPrompt({
    skills,
    noteContext: context,
    hasTools,
    autonomous,
    referencePriority,
  });
  const conversation = [
    { role: "system", content: system },
    ...(Array.isArray(messages) ? messages : [])
      .filter((message) => message && typeof message === "object")
      .map((message) => ({ ...message })),
  ];
  const toolRecords = [];
  let lastText = "";
  // 停止时保留已完成任务，并把剩余任务摘要追加到已生成的正文中。
  const stopWithSummary = () => {
    const remaining = plan ? plan.remainingSummary() : "";
    if (remaining) onEvent({ type: "delta", text: `\n\n${remaining}` });
    return abortedError();
  };

  for (let round = 0; round < rounds; round += 1) {
    if (signal?.aborted) throw stopWithSummary();
    const result = await chat({
      provider,
      apiKey,
      model,
      params,
      messages: conversation,
      tools: definitions,
      stream: true,
      signal,
      onDelta: (text) => onEvent({ type: "delta", text }),
      onReasoning: (text) => onEvent({ type: "reasoning", text }),
    });
    if (signal?.aborted) throw stopWithSummary();
    const text = typeof result?.text === "string" ? result.text : "";
    lastText = text;
    const calls = Array.isArray(result?.toolCalls) ? result.toolCalls : [];
    conversation.push({
      role: "assistant",
      content: text,
      ...(calls.length ? { toolCalls: calls } : {}),
    });
    if (!calls.length) {
      return {
        text,
        messages: conversation,
        toolRecords,
        hasTools,
        ...(plan
          ? { plan: plan.snapshot(), remainingTasks: plan.remainingTasks() }
          : {}),
      };
    }
    for (const call of calls) {
      if (signal?.aborted) throw stopWithSummary();
      const args = call.arguments && typeof call.arguments === "object" ? call.arguments : {};
      onEvent({ type: "tool", name: call.name, args, status: "running" });
      const outcome = await executeTool(
        toolRegistry,
        call.name,
        args,
        toolContext,
      );
      if (outcome.ok && outcome.data?.proposal) {
        onEvent({ type: "proposal", proposal: outcome.data.proposal });
        if (plan) {
          const task = plan.markAwaitingConfirmation();
          if (task)
            onEvent({
              type: "task",
              task,
              currentTaskId: plan.currentTaskId,
            });
        }
      }
      if (outcome.ok && outcome.data?.plan) {
        onEvent({
          type: "plan",
          tasks: outcome.data.plan.tasks,
          currentTaskId: outcome.data.plan.currentTaskId,
        });
        for (const task of Array.isArray(outcome.data.changedTasks)
          ? outcome.data.changedTasks
          : [])
          onEvent({
            type: "task",
            task,
            currentTaskId: outcome.data.plan.currentTaskId,
          });
      }
      const record = {
        name: call.name,
        args,
        status: outcome.ok ? "done" : "error",
        ...(outcome.ok
          ? { result: briefResult(outcome.data) }
          : { error: outcome.error }),
      };
      toolRecords.push(record);
      onEvent({
        type: "tool",
        name: call.name,
        args,
        status: record.status,
        ...(outcome.ok
          ? { result: briefResult(outcome.data) }
          : { error: outcome.error }),
      });
      conversation.push({
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        content: serializeToolResult(outcome),
      });
    }
  }

  const remaining = plan ? plan.remainingSummary() : "";
  const notice =
    "\n\n（已达到工具调用轮次上限，已停止继续调用工具。可以缩小任务范围后继续追问。）" +
    (remaining ? `\n\n${remaining}` : "");
  onEvent({ type: "delta", text: notice });
  return {
    text: (lastText || "") + notice,
    messages: conversation,
    toolRecords,
    hasTools,
    stoppedByRoundLimit: true,
    ...(plan
      ? { plan: plan.snapshot(), remainingTasks: plan.remainingTasks() }
      : {}),
  };
}
