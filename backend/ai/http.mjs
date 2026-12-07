// AI 相关 HTTP 路由：服务商、设置、技能、对话、SSE 聊天与画布摘要。
// 只处理 /api/ai/ 前缀；MCP 与知识库路由由其他模块负责。

import { randomUUID } from "node:crypto";
import { PRESETS, normalizeProvider, publicProvider } from "./providers.mjs";
import { chat, listModelItems, testProvider } from "./client.mjs";
import {
  buildNoteContext,
  buildTaskMessages,
  TASK_NAMES,
} from "./context.mjs";
import { summarizeNoteCanvas } from "./canvas-summary.mjs";
import { buildReferencesContext, previewReference } from "./references.mjs";
import {
  buildMemoryContext,
  consolidateMemories as consolidateUserMemories,
  learnMemories,
} from "./memory.mjs";
import {
  conversationMessagesForContext,
  formatSummaryContext,
  scheduleSummary,
} from "./summary.mjs";
import { runAgent } from "./agent.mjs";
import { createPlanTracker, createUpdatePlanTool } from "./plan.mjs";
import {
  buildSpecAnalysisPrompt,
  buildSpecExecutionMessage,
  createSpecPlanId,
  detectSpecCommand,
  normalizeSpecState,
  parseSpecAnalysis,
  specEventPayload,
  stripSpecCommand,
} from "./spec.mjs";
import {
  createToolRegistry,
  listToolDefinitions,
  TOOL_NAMES,
} from "./tools.mjs";
import { callServerTool, loadMcpServerTools } from "./mcp-client.mjs";

const AI_PREFIX = "/api/ai/";
const MAX_MESSAGE_CHARS = 64 * 1024;
const MAX_MESSAGES = 40;

const SETTINGS_DEFAULTS = () => ({
  defaultProviderId: "",
  defaultModel: "",
  taskModels: { writing: "", agent: "", canvas: "" },
  contextBudget: 24000,
  attachCanvasImages: false,
  memoryEnabled: true,
  modelParams: {},
});

const plain = (value) => (typeof value === "string" ? value.trim() : "");
const IMAGE_PREFIX = /^data:image\/(png|jpeg|webp);base64,/i;
const MAX_IMAGE_CHARS = 4_000_000;
const MAX_TOOL_PREVIEW = 1200;

// 工具调用片段只保留可读摘要，避免把完整结果写入消息记录。
function previewJson(value) {
  if (value === undefined) return "";
  try {
    const json = JSON.stringify(value);
    if (typeof json !== "string") return "";
    return json.length > MAX_TOOL_PREVIEW
      ? `${json.slice(0, MAX_TOOL_PREVIEW)}…`
      : json;
  } catch {
    return "";
  }
}

// 按真实事件顺序收集消息片段：相邻同类文本合并，工具/计划/提案各自独立。
function createPartsCollector() {
  const parts = [];
  const appendText = (type, value) => {
    if (typeof value !== "string" || !value) return;
    const last = parts.at(-1);
    if (last && last.type === type) last.text += value;
    else parts.push({ type, text: value });
  };
  const appendTool = (event) => {
    if (!event || typeof event !== "object") return;
    if (event.status !== "running") {
      // 提案/计划等片段可能插在 running 与完成之间，需回查最近的同名运行中卡片。
      for (let index = parts.length - 1; index >= 0; index -= 1) {
        const part = parts[index];
        if (part.type !== "tool" || part.status !== "running" || part.name !== (plain(event.name) || "tool")) continue;
        part.status = event.status === "error" ? "error" : "done";
        if (event.result !== undefined) part.result = previewJson(event.result);
        if (event.error) part.error = String(event.error).slice(0, 500);
        return;
      }
    }
    const part = {
      type: "tool",
      name: plain(event.name) || "tool",
      args: previewJson(event.args),
      status:
        event.status === "error"
          ? "error"
          : event.status === "running"
            ? "running"
            : "done",
    };
    if (event.result !== undefined) part.result = previewJson(event.result);
    if (event.error) part.error = String(event.error).slice(0, 500);
    parts.push(part);
  };
  return {
    text: (value) => appendText("text", value),
    reasoning: (value) => appendText("reasoning", value),
    tool: appendTool,
    plan: (event) => {
      if (!event) return;
      parts.push({
        type: "plan",
        tasks: Array.isArray(event.tasks) ? event.tasks : [],
        currentTaskId: plain(event.currentTaskId),
      });
    },
    proposal: (proposal) => {
      if (!proposal) return;
      parts.push({ type: "proposal", proposal });
    },
    // Spec 状态作为独立片段持久化，历史加载时可恢复计划卡。
    spec: (state) => {
      if (!state) return;
      parts.push({ type: "spec", ...specEventPayload(state) });
    },
    snapshot: () => (parts.length ? parts : null),
  };
}

function sanitizeImages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item) =>
        item &&
        typeof item.dataUrl === "string" &&
        item.dataUrl.length <= MAX_IMAGE_CHARS &&
        IMAGE_PREFIX.test(item.dataUrl),
    )
    .slice(0, 2)
    .map((item) => ({
      label: plain(item.label).slice(0, 80) || "画布预览",
      dataUrl: item.dataUrl,
    }));
}

function attachVisionImages(messages, images) {
  if (!images.length) return messages;
  const parts = [
    { type: "text", text: "以下是当前笔记的画布/绘图预览图，仅用于辅助理解，不要把它当作正文。" },
    ...images.map((image) => ({
      type: "image_url",
      image_url: { url: image.dataUrl },
    })),
  ];
  const next = messages.map((message) => ({ ...message }));
  const last = next.at(-1);
  if (last && last.role === "user") {
    last.content =
      Array.isArray(last.content) && last.content.length
        ? [...last.content, ...parts]
        : [{ type: "text", text: String(last.content || "") }, ...parts];
    return next;
  }
  next.push({ role: "user", content: parts });
  return next;
}

const noteTitleOf = (key) =>
  typeof key === "string" && key
    ? key.split("/").at(-1).replace(/\.md$/i, "")
    : "";
const MAX_CONVERSATION_TITLE = 30;
const MAX_AI_TITLE_CHARS = 20;
// 引用范围优先提示放在上下文最前，确保具体请求里也能看到约束。
const REFERENCE_PRIORITY_CONTEXT = [
  "## 引用范围优先（必须遵守）",
  "- 本次回答只围绕引用片段组织，不得把当前笔记中未被引用的内容混入总结。",
  "- 当前笔记全文仅作补充材料，不得替代引用范围，也不得重新概括整篇笔记。",
  "- 引用片段不足以回答时，明确说明缺少什么，而不是改用整篇笔记或未引用内容。",
].join("\n");
// 新会话标题取首条用户消息的可读前若干字，避免所有会话都显示笔记名。
const conversationTitleOf = (content, notePath, mode, task) => {
  if (mode === "task")
    return noteTitleOf(notePath) || `AI 任务：${TASK_LABELS[task] || "处理"}`;
  const text = String(content || "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return noteTitleOf(notePath) || "新会话";
  return text.length > MAX_CONVERSATION_TITLE
    ? `${text.slice(0, MAX_CONVERSATION_TITLE)}…`
    : text;
};
// 清理模型返回的标题：去掉引号、换行、标签和首尾多余标点，并限制字符数。
function cleanGeneratedTitle(value) {
  let text = String(value ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s*(?:标题|主题|会话标题)\s*[:：]\s*/i, "")
    .replace(/[\r\n]+/g, " ")
    .replace(/["'“”‘’`《》【】\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[，。、；：！？,.;:!?~～…—–-]+/, "")
    .replace(/[，。、；：！？,.;:!?~～…—–-]+$/, "")
    .trim();
  if (!text) return "";
  text = Array.from(text).slice(0, MAX_AI_TITLE_CHARS).join("").trim();
  return text.replace(/[，。、；：！？,.;:!?~～…—–-]+$/, "").trim();
}
const problem = (message, status = 400) =>
  Object.assign(Error(message), { status });

const TASK_LABELS = {
  proofread: "纠错",
  punctuation: "标点",
  polish: "润色",
  rewrite: "改写",
  expand: "扩写",
  condense: "精简",
  translate: "翻译",
  continue: "续写",
  summary: "摘要",
  outline: "大纲",
  todos: "待办提取",
  keypoints: "关键点",
  title: "标题建议",
};

/* ---------------------------------- 设置读写 ---------------------------------- */

function sanitizeModelParams(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const [key, raw] of Object.entries(value)) {
    if (typeof key !== "string" || !key || key.length > 320) continue;
    if (!raw || typeof raw !== "object") continue;
    const entry = {};
    if (raw.enabled === false) entry.enabled = false;
    else if (raw.enabled === true) entry.enabled = true;
    if (typeof raw.vision === "boolean") entry.vision = raw.vision;
    if (typeof raw.tools === "boolean") entry.tools = raw.tools;
    const nCtx = Math.trunc(Number(raw.nCtx));
    const maxTokens = Math.trunc(Number(raw.maxTokens));
    if (Number.isFinite(nCtx) && nCtx > 0) entry.nCtx = Math.min(2000000, nCtx);
    if (Number.isFinite(maxTokens) && maxTokens > 0)
      entry.maxTokens = Math.min(200000, maxTokens);
    if (Object.keys(entry).length) result[key] = entry;
  }
  return result;
}

const modelParamKey = (providerId, model) => `${providerId}::${model}`;

function modelParamsFor(settings, providerId, model) {
  return settings.modelParams?.[modelParamKey(providerId, model)] || {};
}

// 按模型计算有效能力：模型未显式配置时回退服务商旧值（默认支持）。
function modelFlagsFor(settings, provider, model) {
  const params = modelParamsFor(settings, provider.id, model);
  return {
    vision:
      params.vision === undefined
        ? provider.vision !== false
        : params.vision === true,
    tools:
      params.tools === undefined
        ? provider.tools !== false
        : params.tools === true,
  };
}

function readSettings(database) {
  const defaults = SETTINGS_DEFAULTS();
  const raw = database.allAiSettings();
  const taskModels = {};
  for (const key of ["writing", "agent", "canvas"])
    taskModels[key] =
      typeof raw.taskModels?.[key] === "string" ? raw.taskModels[key] : "";
  const budget = Number(raw.contextBudget);
  return {
    defaultProviderId:
      typeof raw.defaultProviderId === "string" ? raw.defaultProviderId : defaults.defaultProviderId,
    defaultModel:
      typeof raw.defaultModel === "string" ? raw.defaultModel : defaults.defaultModel,
    taskModels,
    contextBudget: Number.isFinite(budget)
      ? Math.min(200000, Math.max(1000, Math.trunc(budget)))
      : defaults.contextBudget,
    attachCanvasImages: raw.attachCanvasImages === true,
    modelParams: sanitizeModelParams(raw.modelParams),
    memoryEnabled:
      raw.memory_enabled === undefined ||
      raw.memory_enabled === null ||
      (raw.memory_enabled !== false &&
        raw.memory_enabled !== "false" &&
        raw.memory_enabled !== 0),
  };
}

function validateTools(database, value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw problem("技能工具格式不正确");
  const known = new Set(TOOL_NAMES);
  const result = [];
  for (const item of value) {
    if (typeof item !== "string" || !item.trim())
      throw problem("技能工具格式不正确");
    const name = item.trim();
    // 预留 MCP 工具命名空间，具体工具由后续 MCP 客户端注册。
    if (!known.has(name) && !/^mcp__[A-Za-z0-9_-]+__[A-Za-z0-9_-]+$/.test(name))
      throw problem(`未知工具：${name}`);
    if (!result.includes(name)) result.push(name);
  }
  return result;
}

function requireString(value, label, max = 200) {
  const text = plain(value);
  if (!text) throw problem(`${label}不能为空`);
  if (text.length > max) throw problem(`${label}过长`);
  return text;
}

async function readBody(ctx) {
  const value = await ctx.body(ctx.req);
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

/* --------------------------------- 服务商 CRUD -------------------------------- */

async function getProviders(ctx) {
  const providers = ctx.database
    .listAiProviders()
    .map((row) => publicProvider(row, ctx.aiSecrets));
  return ctx.json(ctx.res, 200, {
    providers,
    presets: PRESETS,
    settings: readSettings(ctx.database),
  });
}

async function createProvider(ctx) {
  ctx.limited(ctx.req, "ai-providers", 20);
  const body = await readBody(ctx);
  const id =
    plain(body.id) && plain(body.id).length <= 128 ? plain(body.id) : randomUUID();
  const existing = ctx.database.getAiProvider(id);
  const normalized = normalizeProvider(body);
  const typedKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  let apiKeySecret;
  if (typedKey) apiKeySecret = ctx.aiSecrets.encrypt(typedKey);
  else if (existing && body.apiKey === undefined)
    apiKeySecret = existing.apiKeySecret;
  else apiKeySecret = null;
  const row = ctx.database.saveAiProvider({
    id,
    ...normalized,
    apiKeySecret,
  });
  return ctx.json(ctx.res, 200, {
    provider: publicProvider(row, ctx.aiSecrets),
  });
}

async function updateProvider(ctx, id) {
  ctx.limited(ctx.req, "ai-providers", 20);
  const existing = ctx.database.getAiProvider(id);
  if (!existing) throw problem("服务商不存在", 404);
  const body = await readBody(ctx);
  const normalized = normalizeProvider({
    name: body.name ?? existing.name,
    kind: body.kind ?? existing.kind,
    baseUrl: body.baseUrl ?? existing.baseUrl,
    models: body.models ?? existing.models,
    enabled: body.enabled ?? existing.enabled,
    vision: body.vision ?? existing.vision,
    tools: body.tools ?? existing.tools,
  });
  let apiKeySecret = existing.apiKeySecret;
  if (body.clearKey === true) apiKeySecret = null;
  else if (typeof body.apiKey === "string" && body.apiKey.trim())
    apiKeySecret = ctx.aiSecrets.encrypt(body.apiKey.trim());
  const row = ctx.database.saveAiProvider({
    id: existing.id,
    ...normalized,
    apiKeySecret,
  });
  return ctx.json(ctx.res, 200, {
    provider: publicProvider(row, ctx.aiSecrets),
  });
}

async function deleteProvider(ctx, id) {
  ctx.limited(ctx.req, "ai-providers", 20);
  if (!ctx.database.getAiProvider(id)) throw problem("服务商不存在", 404);
  ctx.database.deleteAiProvider(id);
  const settings = readSettings(ctx.database);
  if (settings.defaultProviderId === id) {
    settings.defaultProviderId = "";
    ctx.database.setAiSetting("defaultProviderId", "");
  }
  return ctx.json(ctx.res, 200, { ok: true });
}

async function testProviderRoute(ctx, id) {
  ctx.limited(ctx.req, "ai-provider-test", 20);
  const row = ctx.database.getAiProvider(id);
  if (!row) throw problem("服务商不存在", 404);
  const body = await readBody(ctx);
  const settings = readSettings(ctx.database);
  const apiKey = ctx.aiSecrets.decrypt(row.apiKeySecret) || "";
  const model = plain(body.model) || settings.defaultModel || row.models?.[0] || "";
  const result = await testProvider({ provider: row, apiKey, model });
  return ctx.json(ctx.res, 200, result);
}

async function getModels(ctx) {
  const providerId = plain(ctx.url.searchParams.get("providerId"));
  if (!providerId) throw problem("请提供 providerId");
  const row = ctx.database.getAiProvider(providerId);
  if (!row) throw problem("服务商不存在", 404);
  const apiKey = ctx.aiSecrets.decrypt(row.apiKeySecret) || "";
  try {
    const items = await listModelItems({ provider: row, apiKey });
    return ctx.json(ctx.res, 200, {
      providerId,
      models: items.map((item) => item.id),
      items,
    });
  } catch (error) {
    // 自动获取失败时保留手动填写的模型，并返回可读错误。
    return ctx.json(ctx.res, 200, {
      providerId,
      models: row.models || [],
      items: [],
      error: String(error?.message || "无法获取模型列表").slice(0, 500),
    });
  }
}

/* ----------------------------------- 设置 ----------------------------------- */

async function getSettingsRoute(ctx) {
  return ctx.json(ctx.res, 200, { settings: readSettings(ctx.database) });
}

async function updateSettingsRoute(ctx) {
  ctx.limited(ctx.req, "ai-settings", 30);
  const body = await readBody(ctx);
  const current = readSettings(ctx.database);
  const next = {
    ...current,
    taskModels: { ...current.taskModels },
  };
  if (body.defaultProviderId !== undefined) {
    const value = plain(body.defaultProviderId);
    if (value.length > 128) throw problem("默认服务商 ID 过长");
    if (value && !ctx.database.getAiProvider(value))
      throw problem("默认服务商不存在");
    next.defaultProviderId = value;
  }
  if (body.defaultModel !== undefined) {
    const value = plain(body.defaultModel);
    if (value.length > 200) throw problem("默认模型名称过长");
    next.defaultModel = value;
  }
  if (body.taskModels !== undefined) {
    if (!body.taskModels || typeof body.taskModels !== "object")
      throw problem("任务模型格式不正确");
    for (const key of ["writing", "agent", "canvas"]) {
      if (body.taskModels[key] === undefined) continue;
      const value = plain(body.taskModels[key]);
      if (value.length > 200) throw problem("任务模型名称过长");
      next.taskModels[key] = value;
    }
  }
  if (body.contextBudget !== undefined) {
    const value = Number(body.contextBudget);
    if (!Number.isFinite(value) || value < 1000 || value > 200000)
      throw problem("上下文预算须为 1000 至 200000 之间");
    next.contextBudget = Math.trunc(value);
  }
  if (body.attachCanvasImages !== undefined)
    next.attachCanvasImages = body.attachCanvasImages === true;
  if (body.modelParams !== undefined) {
    if (!body.modelParams || typeof body.modelParams !== "object" || Array.isArray(body.modelParams))
      throw problem("模型参数格式不正确");
    next.modelParams = sanitizeModelParams(body.modelParams);
  }
  if (body.memoryEnabled !== undefined || body.memory_enabled !== undefined) {
    const value = body.memoryEnabled ?? body.memory_enabled;
    next.memoryEnabled = value !== false && value !== "false" && value !== 0;
  }
  for (const key of [
    "defaultProviderId",
    "defaultModel",
    "taskModels",
    "contextBudget",
    "attachCanvasImages",
    "modelParams",
  ])
    ctx.database.setAiSetting(key, next[key]);
  ctx.database.setAiSetting("memory_enabled", next.memoryEnabled);
  return ctx.json(ctx.res, 200, { settings: next });
}

/* ----------------------------------- 技能 ----------------------------------- */

function listSkills(ctx) {
  return ctx.json(ctx.res, 200, { skills: ctx.database.listSkills() });
}

async function createSkill(ctx) {
  ctx.limited(ctx.req, "ai-skills", 30);
  const body = await readBody(ctx);
  const id =
    plain(body.id) && plain(body.id).length <= 128 ? plain(body.id) : `skill_${randomUUID()}`;
  if (ctx.database.getSkill(id)) throw problem("技能标识已存在");
  const name = requireString(body.name, "技能名称", 100);
  const content = requireString(body.content, "技能内容", 512 * 1024);
  const description =
    body.description === undefined ? "" : plain(body.description).slice(0, 2000);
  const tools = validateTools(ctx.database, body.tools);
  const row = ctx.database.saveSkill({
    id,
    name,
    description,
    source: "custom",
    enabled: body.enabled === undefined ? true : body.enabled !== false,
    tools,
    content,
  });
  return ctx.json(ctx.res, 200, { skill: row });
}

async function updateSkill(ctx, id) {
  ctx.limited(ctx.req, "ai-skills", 30);
  const existing = ctx.database.getSkill(id);
  if (!existing) throw problem("技能不存在", 404);
  const body = await readBody(ctx);
  if (existing.source === "builtin") {
    const touched = ["name", "description", "content", "tools"].some(
      (key) => body[key] !== undefined,
    );
    if (touched) throw problem("内置技能只可启用或停用");
    const row = ctx.database.saveSkill({
      id: existing.id,
      name: existing.name,
      description: existing.description,
      source: existing.source,
      tools: existing.tools,
      content: existing.content,
      enabled: body.enabled === undefined ? existing.enabled : body.enabled !== false,
    });
    return ctx.json(ctx.res, 200, { skill: row });
  }
  const row = ctx.database.saveSkill({
    id: existing.id,
    name:
      body.name === undefined
        ? existing.name
        : requireString(body.name, "技能名称", 100),
    description:
      body.description === undefined
        ? existing.description
        : plain(body.description).slice(0, 2000),
    source: existing.source,
    tools:
      body.tools === undefined
        ? existing.tools
        : validateTools(ctx.database, body.tools),
    content:
      body.content === undefined
        ? existing.content
        : requireString(body.content, "技能内容", 512 * 1024),
    enabled:
      body.enabled === undefined ? existing.enabled : body.enabled !== false,
  });
  return ctx.json(ctx.res, 200, { skill: row });
}

async function deleteSkill(ctx, id) {
  ctx.limited(ctx.req, "ai-skills", 30);
  const existing = ctx.database.getSkill(id);
  if (!existing) throw problem("技能不存在", 404);
  if (existing.source === "builtin") throw problem("内置技能不能删除");
  ctx.database.deleteSkill(id);
  return ctx.json(ctx.res, 200, { ok: true });
}

/* ----------------------------------- 对话 ----------------------------------- */

function listConversations(ctx) {
  const notePath = plain(ctx.url.searchParams.get("notePath"));
  const query = plain(ctx.url.searchParams.get("q"));
  const conversations = ctx.database.listConversations(
    notePath || undefined,
    query || undefined,
  );
  return ctx.json(ctx.res, 200, { conversations });
}

async function renameConversation(ctx, id) {
  ctx.limited(ctx.req, "ai-conversations", 60);
  if (!ctx.database.getConversation(id)) throw problem("对话不存在", 404);
  const body = await readBody(ctx);
  const title = plain(body.title);
  if (!title) throw problem("会话标题不能为空");
  if (title.length > 200) throw problem("会话标题过长");
  const conversation = ctx.database.renameConversation(id, title);
  if (!conversation) throw problem("对话不存在", 404);
  return ctx.json(ctx.res, 200, { conversation });
}

// AI 标题只生成一次；手动标题优先，已有 AI 标题时直接返回，避免重复覆盖。
async function generateConversationTitle(ctx, id) {
  ctx.limited(ctx.req, "ai-conversations", 60);
  const conversation = ctx.database.getConversation(id);
  if (!conversation) throw problem("对话不存在", 404);
  if (
    conversation.titleSource === "manual" ||
    conversation.titleSource === "ai"
  )
    return ctx.json(ctx.res, 200, { conversation });
  const firstUser = ctx.database
    .listMessages(id)
    .find((message) => message.role === "user" && plain(message.content));
  if (!firstUser) throw problem("会话还没有用户消息，无法生成标题");
  const body = await readBody(ctx);
  const settings = readSettings(ctx.database);
  const provider = resolveProvider(ctx.database, settings, body.providerId);
  if (!provider) throw problem("尚未配置可用的 AI 服务商，请先在设置中添加");
  if (!provider.enabled) throw problem("所选服务商已停用，请更换服务商或重新启用");
  const model =
    plain(body.model) ||
    settings.defaultModel ||
    settings.taskModels?.agent ||
    provider.models?.[0] ||
    "";
  if (!model) throw problem("请先选择模型");
  const apiKey = ctx.aiSecrets.decrypt(provider.apiKeySecret) || "";
  let result;
  try {
    result = await chat({
      provider,
      apiKey,
      model,
      params: modelParamsFor(settings, provider.id, model),
      messages: [
        {
          role: "system",
          content:
            "你是会话标题生成助手。只输出一个不超过 20 个中文字符的主题标题，不要引号、句号、序号或解释。",
        },
        {
          role: "user",
          content: `首条用户消息：\n<<<消息开始>>>\n${String(firstUser.content).slice(0, 4000)}\n<<<消息结束>>>`,
        },
      ],
      tools: [],
      stream: false,
    });
  } catch (error) {
    throw problem(
      String(error?.message || "AI 标题生成失败").slice(0, 500),
      502,
    );
  }
  const title = cleanGeneratedTitle(result?.text);
  if (!title) throw problem("AI 未能生成有效标题，请稍后重试", 502);
  const updated = ctx.database.setConversationTitle(id, title, "ai");
  if (!updated) throw problem("对话不存在", 404);
  return ctx.json(ctx.res, 200, { conversation: updated });
}

function getConversation(ctx, id) {
  const conversation = ctx.database.getConversation(id);
  if (!conversation) throw problem("对话不存在", 404);
  return ctx.json(ctx.res, 200, {
    conversation,
    messages: ctx.database.listMessages(id),
  });
}

function deleteConversation(ctx, id) {
  if (!ctx.database.getConversation(id)) throw problem("对话不存在", 404);
  ctx.database.deleteConversation(id);
  return ctx.json(ctx.res, 200, { ok: true });
}

/* --------------------------------- 长期记忆 --------------------------------- */

const memoryUserId = (ctx) =>
  Number.isInteger(ctx?.user?.id) ? ctx.user.id : 1;

function listMemories(ctx) {
  const userId = memoryUserId(ctx);
  const settings = readSettings(ctx.database);
  return ctx.json(ctx.res, 200, {
    memories: ctx.database.listMemories(userId, { includeDisabled: true }),
    enabled: settings.memoryEnabled,
  });
}

async function updateMemoryRoute(ctx, id) {
  ctx.limited(ctx.req, "ai-memories", 30);
  const userId = memoryUserId(ctx);
  if (!ctx.database.getMemory(id, userId)) throw problem("记忆不存在", 404);
  const body = await readBody(ctx);
  const row = ctx.database.updateMemory(
    id,
    {
      ...(body.kind === undefined ? {} : { kind: body.kind }),
      ...(body.content === undefined ? {} : { content: body.content }),
      ...(body.tags === undefined ? {} : { tags: body.tags }),
      ...(body.confidence === undefined ? {} : { confidence: body.confidence }),
      ...(body.disabled === undefined ? {} : { disabled: body.disabled }),
    },
    userId,
  );
  return ctx.json(ctx.res, 200, { memory: row });
}

function deleteMemoryRoute(ctx, id) {
  ctx.limited(ctx.req, "ai-memories", 30);
  const userId = memoryUserId(ctx);
  if (!ctx.database.deleteMemory(id, userId)) throw problem("记忆不存在", 404);
  return ctx.json(ctx.res, 200, { ok: true });
}

function clearMemoriesRoute(ctx) {
  ctx.limited(ctx.req, "ai-memories", 30);
  const removed = ctx.database.clearMemories(memoryUserId(ctx));
  return ctx.json(ctx.res, 200, { ok: true, removed });
}

function consolidateMemoriesRoute(ctx) {
  ctx.limited(ctx.req, "ai-memories", 10);
  const result = consolidateUserMemories({
    database: ctx.database,
    userId: memoryUserId(ctx),
  });
  return ctx.json(ctx.res, 200, { ok: true, ...result });
}

/* ---------------------------------- SSE 聊天 ---------------------------------- */

// 摘要与记忆学习都在回复结束后异步执行，失败不影响当前聊天。
function scheduleConversationMaintenance(
  ctx,
  { conversationId, provider, apiKey, model, userId },
) {
  scheduleSummary({
    database: ctx.database,
    provider,
    apiKey,
    model,
    conversationId,
    onSummarized: (result) => {
      if (!result?.updated) return undefined;
      if (!readSettings(ctx.database).memoryEnabled) return undefined;
      return learnMemories({
        database: ctx.database,
        userId,
        summary: result.summary,
        conversationId,
        enabled: true,
        provider,
        apiKey,
        model,
      });
    },
  });
}

function sanitizeMessages(value) {
  if (!Array.isArray(value)) return [];
  const messages = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const role =
      item.role === "assistant" ? "assistant" : item.role === "user" ? "user" : null;
    if (!role) continue;
    const content = typeof item.content === "string" ? item.content : "";
    if (content.length > MAX_MESSAGE_CHARS) throw problem("单条消息过长");
    if (!content.trim()) continue;
    messages.push({ role, content });
    if (messages.length >= MAX_MESSAGES) break;
  }
  return messages;
}

function selectSkills(database, skillIds) {
  const enabled = database.listSkills().filter((skill) => skill.enabled);
  if (!Array.isArray(skillIds) || !skillIds.length) return enabled;
  const wanted = new Set(skillIds.filter((id) => typeof id === "string"));
  return enabled.filter((skill) => wanted.has(skill.id));
}

// 加载技能与外部 MCP 工具：只读工具直接执行，非只读工具只生成确认提案。
async function buildAgentTools(ctx, provider, skillIds) {
  const skills = selectSkills(ctx.database, skillIds);
  const externalTools = [];
  if (provider.tools !== false) {
    for (const server of ctx.database.listMcpServers()) {
      if (!server.enabled) continue;
      try {
        const tools = await loadMcpServerTools({
          server,
          secrets: ctx.aiSecrets,
        });
        for (const tool of tools) {
          externalTools.push({
            ...tool,
            execute: async (args) => {
              if (tool.readOnly)
                return callServerTool({
                  server,
                  secrets: ctx.aiSecrets,
                  tool,
                  args,
                });
              return {
                proposal: {
                  type: "mcp_call",
                  payload: {
                    serverId: server.id,
                    tool: tool.originalName,
                    args,
                  },
                  preview: `调用 ${server.name} / ${tool.originalName}`,
                },
              };
            },
          });
        }
      } catch {
        // 外部服务不可用时不影响内置工具与对话。
      }
    }
  }
  return { skills, externalTools };
}

function resolveProvider(database, settings, requestedId) {
  if (plain(requestedId)) {
    const row = database.getAiProvider(plain(requestedId));
    if (!row) throw problem("所选服务商不存在");
    return row;
  }
  if (settings.defaultProviderId) {
    const row = database.getAiProvider(settings.defaultProviderId);
    if (row) return row;
  }
  return database.listAiProviders().find((row) => row.enabled) || null;
}

function collectContextPaths(body) {
  const paths = [];
  const seen = new Set();
  const push = (value) => {
    const text = plain(value);
    if (!text || seen.has(text)) return;
    seen.add(text);
    paths.push(text);
  };
  push(body.notePath);
  for (const path of Array.isArray(body.context?.notePaths) ? body.context.notePaths : [])
    push(path);
  const ids = Array.isArray(body.context?.noteIds)
    ? body.context.noteIds.filter((id) => typeof id === "string")
    : [];
  return { paths, ids };
}

async function handleChat(ctx) {
  ctx.limited(ctx.req, "ai-chat", 60);
  const body = await readBody(ctx);
  const mode = ["task", "agent", "spec"].includes(body.mode) ? body.mode : "";
  if (!mode) throw problem("mode 只支持 task、agent 或 spec");
  const autonomous = mode === "agent" && body.autonomous === true;
  if (mode === "task" && !TASK_NAMES.includes(body.task))
    throw problem(`不支持的任务：${body.task || "（空）"}`);

  const settings = readSettings(ctx.database);
  const provider = resolveProvider(ctx.database, settings, body.providerId);
  if (!provider) throw problem("尚未配置可用的 AI 服务商，请先在设置中添加");
  if (!provider.enabled) throw problem("所选服务商已停用，请更换服务商或重新启用");
  const taskKey = mode === "task" ? "writing" : "agent";
  const model =
    plain(body.model) ||
    settings.taskModels?.[taskKey] ||
    settings.defaultModel ||
    provider.models?.[0] ||
    "";
  if (!model) throw problem("请先选择模型");
  const apiKey = ctx.aiSecrets.decrypt(provider.apiKeySecret) || "";
  const flags = modelFlagsFor(settings, provider, model);
  const providerForModel = { ...provider, vision: flags.vision, tools: flags.tools };

  const { paths, ids } = collectContextPaths(body);
  const selection = plain(body.selection) || plain(body.context?.selection);
  const references = Array.isArray(body.references)
    ? body.references
    : Array.isArray(body.context?.references)
      ? body.context.references
      : [];
  // 文本范围或画板引用存在时，引用片段优先于当前笔记全文。
  const hasScopedReferences = references.some(
    (item) => item && (item.kind === "range" || item.kind === "canvas"),
  );
  const userParts =
    Array.isArray(body.userParts) && body.userParts.length
      ? body.userParts
      : null;
  const referenceResult = references.length
    ? await buildReferencesContext({
        references,
        resources: ctx.resources,
        database: ctx.database,
        token: ctx.token,
        budget: Math.max(400, Math.floor(settings.contextBudget * 0.6)),
        skipPaths: [plain(body.notePath), ...paths].filter(Boolean),
        skipNoteIds: ids,
      })
    : { text: "", usedChars: 0, notePaths: [] };
  const notePaths = [...paths, ...referenceResult.notePaths];
  const noteBudget = Math.max(
    2000,
    settings.contextBudget - referenceResult.usedChars,
  );
  const noteContext =
    notePaths.length || ids.length
      ? await buildNoteContext({
          resources: ctx.resources,
          database: ctx.database,
          token: ctx.token,
          paths: notePaths,
          noteIds: ids,
          budget: noteBudget,
        })
      : "";
  // 引用范围优先时先给引用片段，当前笔记只作为补充材料。
  const noteContextBlock =
    noteContext && hasScopedReferences
      ? `## 当前笔记全文（仅补充，不得替代引用范围）\n${noteContext}`
      : noteContext;
  const referenceContext = hasScopedReferences
    ? [referenceResult.text, noteContextBlock].filter(Boolean).join("\n\n")
    : [noteContext, referenceResult.text].filter(Boolean).join("\n\n");
  const scopedContext = [
    hasScopedReferences ? REFERENCE_PRIORITY_CONTEXT : "",
    referenceContext,
  ]
    .filter(Boolean)
    .join("\n\n");
  const agentContext = selection
    ? `${
        scopedContext ? scopedContext + "\n\n" : ""
      }## 当前选中文本\n<<<选中文本开始>>>\n${selection}\n<<<选中文本结束>>>`
    : scopedContext;

  const notePath = plain(body.notePath) || null;
  const requestedConversationId = plain(body.conversationId);
  const existingConversation = requestedConversationId
    ? ctx.database.getConversation(requestedConversationId)
    : null;
  const conversationId =
    existingConversation?.id ||
    (requestedConversationId ? requestedConversationId.slice(0, 128) : randomUUID());

  const clientMessages = mode === "task" ? [] : sanitizeMessages(body.messages);
  const lastUserIndex = (() => {
    for (let index = clientMessages.length - 1; index >= 0; index -= 1)
      if (clientMessages[index].role === "user") return index;
    return -1;
  })();
  const history = lastUserIndex > 0 ? clientMessages.slice(0, lastUserIndex) : [];
  const clientUser = lastUserIndex >= 0 ? clientMessages[lastUserIndex].content : "";
  const storedMessages = existingConversation
    ? ctx.database.listMessages(conversationId)
    : [];
  const storedChat = storedMessages.filter(
    (message) => message.role === "user" || message.role === "assistant",
  );
  const dbMessages = existingConversation
    ? conversationMessagesForContext(storedMessages, existingConversation).map(
        (message) => ({ role: message.role, content: message.content }),
      )
    : [];
  const lastDb = storedChat.at(-1);
  const duplicated = !!(
    lastDb &&
    lastDb.role === "user" &&
    lastDb.content === clientUser
  );

  let userContent = clientUser;
  let memoryContext = "";
  let modelMessages = [];
  if (mode === "task") {
    userContent = plain(body.instruction) || `AI 任务：${TASK_LABELS[body.task] || body.task}`;
    memoryContext = buildMemoryContext({
      database: ctx.database,
      userId: memoryUserId(ctx),
      query: [userContent, selection].filter(Boolean).join(" "),
      noteTitle: noteTitleOf(notePath),
      enabled: settings.memoryEnabled,
      budget: Math.min(1200, Math.max(200, Math.floor(settings.contextBudget * 0.05))),
    });
    modelMessages = buildTaskMessages(body.task, {
      selection,
      instruction: body.instruction,
      context: [noteContext, memoryContext].filter(Boolean).join("\n\n"),
      references: referenceResult.text,
    });
  } else {
    if (!userContent && lastDb?.role === "user") userContent = lastDb.content;
    const specAction = plain(body.specAction);
    if (!userContent && !specAction && !detectSpecCommand(clientUser).isSpec)
      throw problem("请输入内容");
    memoryContext = buildMemoryContext({
      database: ctx.database,
      userId: memoryUserId(ctx),
      query: userContent,
      noteTitle: noteTitleOf(notePath),
      enabled: settings.memoryEnabled,
      budget: Math.min(1200, Math.max(200, Math.floor(settings.contextBudget * 0.05))),
    });
    const base = existingConversation ? dbMessages : history;
    modelMessages = duplicated
      ? [...base]
      : [...base, { role: "user", content: userContent }];
  }
  const conversationContext = [
    agentContext,
    formatSummaryContext(existingConversation),
    memoryContext,
  ]
    .filter(Boolean)
    .join("\n\n");

  // 消息级 @Spec：显式 mode、文本标记或处于追问/待确认阶段的会话进入 Spec。
  const specCommand = detectSpecCommand(clientUser);
  const storedSpec = normalizeSpecState(existingConversation?.specState);
  const specAction = plain(body.specAction);
  const specPending =
    storedSpec &&
    (storedSpec.phase === "clarify" || storedSpec.phase === "plan");
  const specMode =
    mode === "spec" ||
    (mode !== "task" &&
      (specCommand.isSpec ||
        (!specAction && !!specPending) ||
        (!!specAction && !!storedSpec)));
  if (specMode && specCommand.isSpec)
    userContent = stripSpecCommand(userContent);
  if (specMode && specAction === "confirm" && !userContent)
    userContent = "确认执行 Spec 计划";
  if (specMode && specAction === "cancel" && !userContent)
    userContent = "取消 Spec 流程";

  const images =
    provider.kind === "openai-compatible" && flags.vision
      ? sanitizeImages(body.images)
      : [];
  if (images.length) modelMessages = attachVisionImages(modelMessages, images);

  const title =
    existingConversation?.title ||
    conversationTitleOf(userContent, notePath, mode, body.task);
  if (!(duplicated && existingConversation)) {
    ctx.database.addMessage({
      conversationId,
      notePath,
      title,
      role: "user",
      content: userContent,
      ...(userParts ? { parts: userParts } : {}),
    });
  }

  const controller = new AbortController();
  const onClose = () => {
    if (!ctx.res.writableEnded) controller.abort();
  };
  ctx.res.on("close", onClose);
  ctx.res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  let streamed = "";
  let reasoned = "";
  const parts = createPartsCollector();
  const send = (event, data) => {
    if (ctx.res.writableEnded) return;
    try {
      ctx.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // 连接已断开时忽略写入错误。
    }
  };
  send("meta", { conversationId });

  const persistAssistant = (content, toolCalls, reasoning, messageParts) =>
    ctx.database.addMessage({
      conversationId,
      notePath,
      title,
      role: "assistant",
      content: content || "（没有生成内容）",
      ...(reasoning ? { reasoning } : {}),
      ...(toolCalls?.length ? { toolCalls } : {}),
      ...(messageParts?.length ? { parts: messageParts } : {}),
    });

  // 把 Agent 事件按真实顺序转成 SSE 并写入消息片段。
  const forwardAgentEvent = (event) => {
    if (event.type === "delta") {
      streamed += event.text;
      parts.text(event.text);
      send("delta", { text: event.text });
    } else if (event.type === "reasoning") {
      reasoned += event.text;
      parts.reasoning(event.text);
      send("reasoning", { text: event.text });
    } else if (event.type === "tool") {
      parts.tool(event);
      send("tool", {
        name: event.name,
        args: event.args,
        status: event.status,
        ...(event.result !== undefined ? { result: event.result } : {}),
        ...(event.error ? { error: event.error } : {}),
      });
    } else if (event.type === "proposal") {
      parts.proposal(event.proposal);
      send("proposal", { proposal: event.proposal });
    } else if (event.type === "plan") {
      parts.plan(event);
      send("plan", {
        tasks: event.tasks,
        currentTaskId: event.currentTaskId,
      });
    } else if (event.type === "task") {
      send("task", {
        task: event.task,
        currentTaskId: event.currentTaskId,
      });
    }
  };

  // 执行阶段中断时用于恢复 Spec 状态（结果与剩余任务不丢失）。
  let specRecovery = null;

  try {
    if (specMode) {
      const persistSpec = (state) => {
        ctx.database.updateConversationSpecState(conversationId, state);
        return state;
      };

      if (specAction && specAction !== "confirm" && specAction !== "cancel")
        throw problem(`不支持的 specAction：${specAction}`);

      if (specAction === "cancel") {
        if (!storedSpec) throw problem("当前没有正在进行的 Spec 流程");
        const next = persistSpec({
          ...storedSpec,
          phase: "cancelled",
          updated: Date.now(),
        });
        const text = "已取消 Spec 流程。";
        streamed += text;
        parts.text(text);
        send("delta", { text });
        const payload = specEventPayload(next);
        parts.spec(payload);
        send("spec", payload);
        const saved = persistAssistant(text, null, "", parts.snapshot());
        send("done", { messageId: saved.id });
        ctx.res.end();
        return;
      }

      if (specAction === "confirm") {
        if (
          !storedSpec ||
          storedSpec.phase !== "plan" ||
          storedSpec.tasks.length < 2
        )
          throw problem("请先完成需求分析并生成可执行的 Spec 计划");
        const executing = persistSpec({
          ...storedSpec,
          phase: "executing",
          updated: Date.now(),
        });
        specRecovery = executing;
        const startPayload = specEventPayload(executing);
        parts.spec(startPayload);
        send("spec", startPayload);
        send("plan", { tasks: executing.tasks, currentTaskId: null });
        parts.plan({ tasks: executing.tasks, currentTaskId: null });

        const skillIds = Array.isArray(body.skillIds) ? body.skillIds : [];
        const { skills, externalTools } = await buildAgentTools(
          ctx,
          providerForModel,
          skillIds,
        );
        const plan = createPlanTracker(executing.tasks);
        externalTools.push(createUpdatePlanTool(plan));
        const registry = createToolRegistry(externalTools);
        const toolDefinitions =
          providerForModel.tools === false ? [] : listToolDefinitions(registry);
        const outcome = await runAgent({
          provider: providerForModel,
          apiKey,
          model,
          params: modelParamsFor(settings, provider.id, model),
          messages: [
            { role: "user", content: buildSpecExecutionMessage(executing) },
          ],
          skills,
          tools: toolDefinitions,
          context: conversationContext,
          signal: controller.signal,
          registry,
          restrictTools: skillIds.length > 0,
          autonomous: true,
          plan,
          referencePriority: hasScopedReferences,
          maxRounds: 12,
          toolContext: {
            resources: ctx.resources,
            database: ctx.database,
            token: ctx.token,
            access: ctx.resources.access(ctx.token),
            skills,
            noteSummarizer: async ({ title, heading, content }) => {
              const params = modelParamsFor(settings, provider.id, model);
              const result = await chat({
                provider: providerForModel,
                apiKey,
                model,
                params: { ...params, maxTokens: Math.min(1024, Number(params.maxTokens) || 1024) },
                messages: [{
                  role: "user",
                  content: `请提炼笔记《${title}》${heading ? `“${heading}”` : ""}部分的要点，保留关键事实、结论与术语，200字以内，不要评论。\n\n${content}`,
                }],
                stream: false,
                signal: controller.signal,
              });
              return result?.text || "";
            },
          },
          onEvent: (event) => {
            if (event.type === "plan")
              specRecovery = { ...specRecovery, tasks: event.tasks };
            else if (event.type === "task" && specRecovery)
              specRecovery = {
                ...specRecovery,
                tasks: specRecovery.tasks.map((task) =>
                  task.id === event.task.id
                    ? { ...task, ...event.task }
                    : task,
                ),
              };
            forwardAgentEvent(event);
          },
        });
        const finalState = persistSpec({
          ...executing,
          phase: outcome?.stoppedByRoundLimit ? "executing" : "done",
          tasks:
            outcome?.plan?.tasks ||
            (plan.tasks.length ? plan.tasks : executing.tasks),
          updated: Date.now(),
        });
        specRecovery = null;
        const finalPayload = specEventPayload(finalState);
        parts.spec(finalPayload);
        send("spec", finalPayload);
        const saved = persistAssistant(
          outcome?.text || streamed,
          outcome?.toolRecords,
          reasoned,
          parts.snapshot(),
        );
        send("done", { messageId: saved.id });
        ctx.res.end();
        scheduleConversationMaintenance(ctx, {
          conversationId,
          provider,
          apiKey,
          model,
          userId: memoryUserId(ctx),
        });
        return;
      }

      // 分析 / 提问 / 修改需求：只生成结构化结果，绝不调用工具。
      const previous = storedSpec;
      const analysisPrompt = buildSpecAnalysisPrompt({
        noteContext: conversationContext,
        previous,
      });
      const baseMessages = existingConversation ? dbMessages : history;
      const result = await chat({
        provider,
        apiKey,
        model,
        messages: [
          { role: "system", content: analysisPrompt },
          ...baseMessages,
          {
            role: "user",
            content: userContent
              ? `用户需求：${userContent}`
              : "请基于已有需求继续分析。",
          },
        ],
        tools: [],
        stream: false,
        signal: controller.signal,
      });
      const parsed = parseSpecAnalysis(result?.text || "");
      if (!parsed) throw problem("Spec 需求分析失败，请重试", 502);
      const questions = parsed.questions;
      const nextState = persistSpec({
        phase: questions.length ? "clarify" : "plan",
        requirements:
          parsed.requirements || previous?.requirements || userContent || "",
        questions,
        tasks: questions.length ? [] : parsed.tasks,
        planId: questions.length ? "" : createSpecPlanId(),
        updated: Date.now(),
      });
      const message =
        parsed.message ||
        (questions.length
          ? "请先回答以下问题，我再继续拆解任务。"
          : "已生成任务计划，请确认后执行。");
      streamed += message;
      parts.text(message);
      send("delta", { text: message });
      const payload = specEventPayload(nextState);
      parts.spec(payload);
      send("spec", payload);
      const saved = persistAssistant(message, null, "", parts.snapshot());
      send("done", { messageId: saved.id });
      ctx.res.end();
      scheduleConversationMaintenance(ctx, {
        conversationId,
        provider,
        apiKey,
        model,
        userId: memoryUserId(ctx),
      });
      return;
    }

    if (mode === "task") {
      const result = await chat({
        provider,
        apiKey,
        model,
        messages: modelMessages,
        tools: [],
        stream: true,
        signal: controller.signal,
        onDelta: (text) => {
          streamed += text;
          parts.text(text);
          send("delta", { text });
        },
        onReasoning: (text) => {
          reasoned += text;
          parts.reasoning(text);
          send("reasoning", { text });
        },
      });
      const finalText = result?.text || streamed;
      const finalReasoning = result?.reasoning || reasoned;
      const saved = persistAssistant(
        finalText,
        null,
        finalReasoning,
        parts.snapshot(),
      );
      send("done", { messageId: saved.id });
      ctx.res.end();
      scheduleConversationMaintenance(ctx, {
        conversationId,
        provider,
        apiKey,
        model,
        userId: memoryUserId(ctx),
      });
      return;
    }

    const skillIds = Array.isArray(body.skillIds) ? body.skillIds : [];
    if (modelParamsFor(settings, provider.id, model).enabled === false)
      throw problem("该模型已停用，请在 AI 设置中启用");
    const { skills, externalTools } = await buildAgentTools(
      ctx,
      providerForModel,
      skillIds,
    );
    // 自主执行模式额外注入任务计划工具；普通模式保持原状。
    const plan = autonomous ? createPlanTracker() : null;
    if (plan) externalTools.push(createUpdatePlanTool(plan));
    const registry = createToolRegistry(externalTools);
    const toolDefinitions =
      providerForModel.tools === false ? [] : listToolDefinitions(registry);
    const outcome = await runAgent({
      provider: providerForModel,
      apiKey,
      model,
      params: modelParamsFor(settings, provider.id, model),
      messages: modelMessages,
      skills,
      tools: toolDefinitions,
      context: conversationContext,
      signal: controller.signal,
      registry,
      restrictTools: skillIds.length > 0,
      autonomous,
      plan,
      referencePriority: hasScopedReferences,
      maxRounds: autonomous ? 12 : 6,
      toolContext: {
        resources: ctx.resources,
        database: ctx.database,
        token: ctx.token,
        access: ctx.resources.access(ctx.token),
        skills,
        noteSummarizer: async ({ title, heading, content }) => {
          const params = modelParamsFor(settings, provider.id, model);
          const result = await chat({
            provider: providerForModel,
            apiKey,
            model,
            params: { ...params, maxTokens: Math.min(1024, Number(params.maxTokens) || 1024) },
            messages: [{
              role: "user",
              content: `请提炼笔记《${title}》${heading ? `“${heading}”` : ""}部分的要点，保留关键事实、结论与术语，200字以内，不要评论。\n\n${content}`,
            }],
            stream: false,
            signal: controller.signal,
          });
          return result?.text || "";
        },
      },
      onEvent: forwardAgentEvent,
    });
    const saved = persistAssistant(
      outcome?.text || streamed,
      outcome?.toolRecords,
      reasoned,
      parts.snapshot(),
    );
    send("done", { messageId: saved.id });
    ctx.res.end();
    scheduleConversationMaintenance(ctx, {
      conversationId,
      provider,
      apiKey,
      model,
      userId: memoryUserId(ctx),
    });
  } catch (error) {
    // Spec 执行被停止或出错时，保留已确认需求、已完成任务与剩余任务。
    if (specRecovery) {
      try {
        ctx.database.updateConversationSpecState(conversationId, {
          ...specRecovery,
          phase: "executing",
          updated: Date.now(),
        });
      } catch {
        // 状态保存失败不影响原始错误处理。
      }
      specRecovery = null;
    }
    if (error?.aborted || controller.signal.aborted) {
      // 中断时只有思考或工具片段也保存，重进会话可回看。
      if (streamed.trim() || reasoned.trim() || parts.snapshot().length)
        persistAssistant(streamed, null, reasoned, parts.snapshot());
      if (!ctx.res.writableEnded) ctx.res.end();
      return;
    }
    const timeout =
      error?.name === "TimeoutError" ||
      /timeout|timed out|超时/i.test(String(error?.message || ""));
    // 流式内容已经完整或大部分到达时，超时不应覆盖已生成结果。
    if (timeout && streamed.trim()) {
      const saved = persistAssistant(
        streamed,
        null,
        reasoned,
        parts.snapshot(),
      );
      send("done", { messageId: saved.id, timedOut: true });
      ctx.res.end();
      scheduleConversationMaintenance(ctx, {
        conversationId,
        provider,
        apiKey,
        model,
        userId: memoryUserId(ctx),
      });
      return;
    }
    const message = String(error?.message || "AI 请求失败").slice(0, 500);
    // 保留已生成的思考、工具调用与正文，并记录错误；错误片段不参与摘要与长期记忆。
    try {
      const saved = ctx.database.addMessage({
        conversationId,
        notePath,
        title,
        role: "assistant",
        content: streamed,
        ...(reasoned ? { reasoning: reasoned } : {}),
        parts: [...parts.snapshot(), { type: "error", text: message }],
      });
      send("error", { error: message, messageId: saved.id });
    } catch {
      send("error", { error: message });
    }
    if (!ctx.res.writableEnded) ctx.res.end();
  } finally {
    ctx.res.off("close", onClose);
  }
}

/* --------------------------------- 画布摘要 --------------------------------- */

async function canvasSummary(ctx) {
  ctx.limited(ctx.req, "ai-canvas", 60);
  const body = await readBody(ctx);
  let note;
  if (plain(body.notePath)) note = await ctx.resources.getNote(plain(body.notePath), ctx.token);
  else if (plain(body.noteId)) {
    const path = ctx.database.notePath(plain(body.noteId));
    if (!path) throw problem("笔记不存在或已在回收站", 404);
    note = await ctx.resources.getNote(path, ctx.token);
  } else throw problem("请提供 notePath 或 noteId");
  const summary = summarizeNoteCanvas(note.content);
  return ctx.json(ctx.res, 200, {
    note: { id: note.id, path: note.path, title: note.title },
    blocks: summary.blocks,
    text: summary.text,
  });
}

/* --------------------------------- 引用预览 --------------------------------- */

async function previewReferenceRoute(ctx) {
  ctx.limited(ctx.req, "ai-references", 60);
  const body = await readBody(ctx);
  const result = await previewReference({
    reference: body?.reference,
    resources: ctx.resources,
    database: ctx.database,
    token: ctx.token,
  });
  return ctx.json(ctx.res, 200, result);
}

/* ---------------------------------- 路由分发 ---------------------------------- */

async function dispatch(ctx, path) {
  const parts = path.split("/").filter(Boolean);
  const resource = parts[2];
  const id = parts[3];
  const action = parts[4];
  const method = ctx.req.method;

  if (resource === "providers") {
    if (!id) {
      if (method === "GET") return getProviders(ctx);
      if (method === "POST") return createProvider(ctx);
      throw problem("请求方法不支持", 405);
    }
    if (!action) {
      if (method === "PUT") return updateProvider(ctx, id);
      if (method === "DELETE") return deleteProvider(ctx, id);
      throw problem("请求方法不支持", 405);
    }
    if (action === "test" && method === "POST") return testProviderRoute(ctx, id);
    throw problem("接口不存在", 404);
  }
  if (resource === "models" && !id) {
    if (method === "GET") return getModels(ctx);
    throw problem("请求方法不支持", 405);
  }
  if (resource === "settings" && !id) {
    if (method === "GET") return getSettingsRoute(ctx);
    if (method === "PUT") return updateSettingsRoute(ctx);
    throw problem("请求方法不支持", 405);
  }
  if (resource === "skills") {
    if (!id) {
      if (method === "GET") return listSkills(ctx);
      if (method === "POST") return createSkill(ctx);
      throw problem("请求方法不支持", 405);
    }
    if (method === "PUT") return updateSkill(ctx, id);
    if (method === "DELETE") return deleteSkill(ctx, id);
    throw problem("请求方法不支持", 405);
  }
  if (resource === "conversations") {
    if (!id) {
      if (method === "GET") return listConversations(ctx);
      throw problem("请求方法不支持", 405);
    }
    if (action) {
      if (action === "title" && method === "POST")
        return generateConversationTitle(ctx, id);
      throw problem("接口不存在", 404);
    }
    if (method === "GET") return getConversation(ctx, id);
    if (method === "PUT") return renameConversation(ctx, id);
    if (method === "DELETE") return deleteConversation(ctx, id);
    throw problem("请求方法不支持", 405);
  }
  if (resource === "memories") {
    if (!id) {
      if (method === "GET") return listMemories(ctx);
      if (method === "DELETE") return clearMemoriesRoute(ctx);
      throw problem("请求方法不支持", 405);
    }
    if (id === "consolidate" && !action && method === "POST")
      return consolidateMemoriesRoute(ctx);
    if (!action) {
      if (method === "PUT") return updateMemoryRoute(ctx, id);
      if (method === "DELETE") return deleteMemoryRoute(ctx, id);
      throw problem("请求方法不支持", 405);
    }
    throw problem("接口不存在", 404);
  }
  if (resource === "chat" && !id) {
    if (method === "POST") return handleChat(ctx);
    throw problem("请求方法不支持", 405);
  }
  if (resource === "canvas" && id === "summary" && !action) {
    if (method === "POST") return canvasSummary(ctx);
    throw problem("请求方法不支持", 405);
  }
  if (resource === "references" && id === "preview" && !action) {
    if (method === "POST") return previewReferenceRoute(ctx);
    throw problem("请求方法不支持", 405);
  }
  throw problem("接口不存在", 404);
}

export async function handleAiHttp(ctx) {
  const route = ctx?.route || "";
  if (!route.startsWith(AI_PREFIX)) return false;
  // MCP 服务与调用接口由知识库/MCP 模块处理，这里让行。
  if (
    route === "/api/ai/mcp" ||
    route.startsWith("/api/ai/mcp/") ||
    route.startsWith("/api/ai/mcp-servers")
  )
    return false;
  const path = route.replace(/\/+$/, "");
  await dispatch(ctx, path);
  return true;
}
