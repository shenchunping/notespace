// 自主执行任务计划：校验任务列表、跟踪状态并供 Agent 输出 plan/task 事件。
// 任务计划只保存在本次请求的内存中，不写入数据库。

export const PLAN_STATUSES = [
  "pending",
  "running",
  "done",
  "failed",
  "awaiting_confirmation",
];

export const MIN_PLAN_TASKS = 2;
export const MAX_PLAN_TASKS = 8;
export const MAX_TASK_TITLE_CHARS = 80;

const MAX_SUMMARY_CHARS = 500;

const plain = (value) => (typeof value === "string" ? value.trim() : "");
const cloneTask = (task) => ({ ...task });

// 校验模型提交的任务列表；任何不合法都抛出可读错误，由工具层转成工具错误。
export function normalizePlan(input = {}) {
  const rawTasks = input?.tasks;
  if (!Array.isArray(rawTasks)) throw Error("tasks 必须是任务数组");
  if (rawTasks.length < MIN_PLAN_TASKS || rawTasks.length > MAX_PLAN_TASKS)
    throw Error(`任务数量须为 ${MIN_PLAN_TASKS} 至 ${MAX_PLAN_TASKS} 个`);

  const seen = new Set();
  let running = 0;
  const tasks = rawTasks.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item))
      throw Error(`第 ${index + 1} 个任务格式不正确`);
    const id = plain(item.id);
    if (!id) throw Error(`第 ${index + 1} 个任务缺少 ID`);
    if (seen.has(id)) throw Error(`任务 ID 重复：${id}`);
    seen.add(id);
    const title = plain(item.title);
    if (!title) throw Error(`任务 ${id} 的标题不能为空`);
    if (title.length > MAX_TASK_TITLE_CHARS)
      throw Error(`任务 ${id} 的标题不能超过 ${MAX_TASK_TITLE_CHARS} 字`);
    const status = plain(item.status);
    if (!PLAN_STATUSES.includes(status))
      throw Error(`任务 ${id} 的状态不合法：${status || "（空）"}`);
    if (status === "running") running += 1;
    const summary = plain(item.summary).slice(0, MAX_SUMMARY_CHARS);
    return { id, title, status, ...(summary ? { summary } : {}) };
  });
  if (running > 1) throw Error("同一时间最多只能有一个进行中任务");

  const currentTaskId = plain(input.currentTaskId);
  if (currentTaskId && !seen.has(currentTaskId))
    throw Error(`currentTaskId 不存在：${currentTaskId}`);
  return { tasks, currentTaskId: currentTaskId || null };
}

// 可选用已确认的 Spec 任务初始化，确认执行后直接沿用原计划。
export function createPlanTracker(initialTasks = null) {
  let tasks = [];
  let currentTaskId = null;
  if (Array.isArray(initialTasks) && initialTasks.length) {
    try {
      const next = normalizePlan({ tasks: initialTasks });
      tasks = next.tasks;
      currentTaskId = next.currentTaskId;
    } catch {
      tasks = [];
      currentTaskId = null;
    }
  }

  const snapshot = () => ({ tasks: tasks.map(cloneTask), currentTaskId });
  const findRunning = () => tasks.find((task) => task.status === "running") || null;
  const remainingTasks = () =>
    tasks
      .filter((task) => task.status !== "done" && task.status !== "failed")
      .map(cloneTask);

  return {
    get hasPlan() {
      return tasks.length > 0;
    },
    get tasks() {
      return tasks.map(cloneTask);
    },
    get currentTaskId() {
      return currentTaskId;
    },
    snapshot,
    remainingTasks,
    // 应用一次任务列表更新，返回完整计划与状态发生变化的单个任务。
    apply(args = {}) {
      const next = normalizePlan(args);
      const previous = new Map(tasks.map((task) => [task.id, task]));
      tasks = next.tasks;
      currentTaskId = next.currentTaskId || findRunning()?.id || null;
      const changedTasks = tasks
        .filter((task) => {
          const before = previous.get(task.id);
          return (
            !before ||
            before.title !== task.title ||
            before.status !== task.status ||
            (before.summary || "") !== (task.summary || "")
          );
        })
        .map(cloneTask);
      return { plan: snapshot(), changedTasks };
    },
    // 写入提案出现时，把当前进行中的任务标记为待确认。
    markAwaitingConfirmation() {
      const target =
        (currentTaskId &&
          tasks.find(
            (task) => task.id === currentTaskId && task.status === "running",
          )) ||
        findRunning();
      if (!target) return null;
      target.status = "awaiting_confirmation";
      currentTaskId = findRunning()?.id || null;
      return cloneTask(target);
    },
    remainingSummary() {
      if (!tasks.length) return "";
      const done = tasks.filter((task) => task.status === "done").length;
      const failed = tasks.filter((task) => task.status === "failed").length;
      const remaining = remainingTasks();
      const outcome = `已完成 ${done} 个${failed ? `，失败 ${failed} 个` : ""}。`;
      if (!remaining.length) return `任务计划已执行完毕：${outcome}`;
      const labels = {
        pending: "待办",
        running: "进行中",
        awaiting_confirmation: "待确认",
      };
      return [
        "剩余任务：",
        ...remaining.map(
          (task) =>
            `- [${labels[task.status] || task.status}] ${task.title}（${task.id}）`,
        ),
        outcome,
      ].join("\n");
    },
  };
}

export function createUpdatePlanTool(tracker) {
  if (!tracker) throw Error("缺少任务计划跟踪器");
  return {
    name: "update_plan",
    description:
      "更新自主执行任务计划：提交 2 到 8 个任务及状态，让用户看到当前进度。",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        tasks: {
          type: "array",
          minItems: MIN_PLAN_TASKS,
          maxItems: MAX_PLAN_TASKS,
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "任务唯一 ID" },
              title: { type: "string", description: "任务标题，不超过 80 字" },
              status: {
                type: "string",
                enum: PLAN_STATUSES,
                description: "任务状态",
              },
              summary: { type: "string", description: "结果摘要或失败原因" },
            },
            required: ["id", "title", "status"],
          },
        },
        currentTaskId: { type: "string", description: "当前进行中的任务 ID" },
      },
      required: ["tasks"],
    },
    execute: (args) => tracker.apply(args),
  };
}
