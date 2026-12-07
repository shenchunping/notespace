// 知识库、MCP 令牌、外部 MCP 服务与手动调用接口。
// 全部路由都要求正常登录鉴权；凭证只写不读，返回掩码或存在标记。

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { assertSafeUrl } from "./providers.mjs";
import {
  addNotes,
  createReplacement,
  kbView,
  removeNotes,
  setExpiry,
} from "./knowledge.mjs";
import { callServerTool, loadMcpServerTools } from "./mcp-client.mjs";

const problem = (message, status = 400) =>
  Object.assign(Error(message), { status });
const plain = (value) => (typeof value === "string" ? value.trim() : "");
const hashToken = (token) =>
  createHash("sha256").update(token).digest("hex");
const titleOf = (key) =>
  typeof key === "string" && key
    ? key.split("/").at(-1).replace(/\.md$/i, "")
    : "";

function requireString(value, label, max = 200) {
  const text = plain(value);
  if (!text) throw problem(`${label}不能为空`);
  if (text.length > max) throw problem(`${label}过长`);
  return text;
}

function optionalText(value, label, max = 2000) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw problem(`${label}格式不正确`);
  if (value.length > max) throw problem(`${label}过长`);
  return value;
}

async function readBody(ctx) {
  const value = await ctx.body(ctx.req);
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function publicServer(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    transport: row.transport,
    url: row.url,
    command: row.command,
    args: Array.isArray(row.args) ? row.args : [],
    enabled: !!row.enabled,
    hasHeaders: !!row.headersSecret,
    hasEnv: !!row.envSecret,
    created: row.created,
    updated: row.updated,
  };
}

// 只接受 JSON 对象形式的 Headers/Env，返回待加密的 JSON 字符串或 null。
function secretJson(value, label) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  let obj = value;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    try {
      obj = JSON.parse(text);
    } catch {
      throw problem(`${label}必须是 JSON 对象`);
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj))
    throw problem(`${label}必须是 JSON 对象`);
  const result = {};
  for (const [key, item] of Object.entries(obj)) {
    if (typeof key !== "string" || typeof item !== "string")
      throw problem(`${label}的键和值都必须是字符串`);
    result[key] = item;
  }
  return JSON.stringify(result);
}

function encryptSecret(ctx, value, label) {
  const json = secretJson(value, label);
  if (json === undefined || json === null) return json;
  return ctx.aiSecrets.encrypt(json);
}

function stringArray(value, label, max = 64) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw problem(`${label}格式不正确`);
  const result = [];
  for (const item of value) {
    if (typeof item !== "string" || !item.trim() || item.length > 2048)
      throw problem(`${label}格式不正确`);
    result.push(item);
  }
  if (result.length > max) throw problem(`${label}过多`);
  return result;
}

function tokenScope(body) {
  const value = body.kbIds ?? body.scope;
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) throw problem("知识库范围格式不正确");
  const ids = [];
  for (const item of value) {
    if (typeof item !== "string" || !item.trim() || item.length > 128)
      throw problem("知识库范围格式不正确");
    if (!ids.includes(item)) ids.push(item);
  }
  if (ids.includes("*")) return ["*"];
  return ids;
}

/* ------------------------------- 知识库 ------------------------------- */

async function listKnowledgeBases(ctx) {
  return ctx.json(ctx.res, 200, { knowledgeBases: ctx.database.listKbs() });
}

async function createKnowledgeBase(ctx) {
  ctx.limited(ctx.req, "kb", 30);
  const body = await readBody(ctx);
  const name = requireString(body.name, "知识库名称", 200);
  const slug = requireString(body.slug, "知识库标识", 64);
  const description = optionalText(body.description, "知识库描述", 2000);
  const id =
    plain(body.id) && plain(body.id).length <= 128
      ? plain(body.id)
      : `kb_${randomUUID()}`;
  if (ctx.database.getKb(id)) throw problem("知识库标识已存在");
  const kb = ctx.database.saveKb({
    id,
    slug,
    name,
    description,
    published: body.published === true,
  });
  return ctx.json(ctx.res, 200, { knowledgeBase: kb });
}

async function updateKnowledgeBase(ctx, idOrSlug) {
  ctx.limited(ctx.req, "kb", 30);
  const existing = ctx.database.getKb(idOrSlug);
  if (!existing) throw problem("知识库不存在", 404);
  const body = await readBody(ctx);
  const kb = ctx.database.saveKb({
    id: existing.id,
    slug:
      body.slug === undefined
        ? existing.slug
        : requireString(body.slug, "知识库标识", 64),
    name:
      body.name === undefined
        ? existing.name
        : requireString(body.name, "知识库名称", 200),
    description:
      body.description === undefined
        ? existing.description
        : optionalText(body.description, "知识库描述", 2000),
    published:
      body.published === undefined
        ? existing.published
        : body.published === true,
  });
  return ctx.json(ctx.res, 200, { knowledgeBase: kb });
}

function setKnowledgeBasePublished(ctx, idOrSlug, published) {
  ctx.limited(ctx.req, "kb", 30);
  const existing = ctx.database.getKb(idOrSlug);
  if (!existing) throw problem("知识库不存在", 404);
  const kb = ctx.database.saveKb({
    id: existing.id,
    slug: existing.slug,
    name: existing.name,
    description: existing.description,
    published,
  });
  return ctx.json(ctx.res, 200, { knowledgeBase: kb });
}

function deleteKnowledgeBase(ctx, idOrSlug) {
  ctx.limited(ctx.req, "kb", 30);
  const existing = ctx.database.getKb(idOrSlug);
  if (!existing) throw problem("知识库不存在", 404);
  ctx.database.deleteKb(existing.id);
  return ctx.json(ctx.res, 200, { ok: true });
}

async function getKnowledgeBase(ctx, idOrSlug) {
  const kb = ctx.database.getKb(idOrSlug);
  if (!kb) throw problem("知识库不存在", 404);
  const includeSuperseded = ["1", "true"].includes(
    String(ctx.url.searchParams.get("includeSuperseded") || "").toLowerCase(),
  );
  const view = await kbView(ctx.database, ctx.resources, ctx.token, kb, {
    includeSuperseded,
  });
  return ctx.json(ctx.res, 200, { knowledgeBase: view });
}

async function addKnowledgeBaseNotes(ctx, idOrSlug) {
  ctx.limited(ctx.req, "kb", 60);
  const kb = ctx.database.getKb(idOrSlug);
  if (!kb) throw problem("知识库不存在", 404);
  const body = await readBody(ctx);
  if (!Array.isArray(body.notes) || !body.notes.length)
    throw problem("请提供要添加的笔记");
  if (body.notes.length > 500) throw problem("一次最多添加 500 篇笔记");
  const notes = [];
  for (const item of body.notes) {
    const id = plain(item?.id) || plain(item?.noteId);
    if (id) {
      if (!ctx.database.notePath(id))
        throw problem("笔记不存在或已在回收站", 404);
      notes.push({ id });
      continue;
    }
    const raw = plain(item?.path);
    if (!raw) throw problem("请提供笔记 ID 或路径");
    const { key } = await ctx.resources.check(raw, ctx.token, { note: true });
    notes.push({ id: ctx.database.noteId(key) });
  }
  addNotes(ctx.database, kb.id, notes);
  const view = await kbView(ctx.database, ctx.resources, ctx.token, kb, {
    includeSuperseded: true,
  });
  return ctx.json(ctx.res, 200, { knowledgeBase: view });
}

async function removeKnowledgeBaseNotes(ctx, idOrSlug) {
  ctx.limited(ctx.req, "kb", 60);
  const kb = ctx.database.getKb(idOrSlug);
  if (!kb) throw problem("知识库不存在", 404);
  const body = await readBody(ctx);
  if (!Array.isArray(body.noteIds)) throw problem("请提供要移除的笔记");
  const removed = removeNotes(ctx.database, kb.id, body.noteIds);
  return ctx.json(ctx.res, 200, { ok: true, removed });
}

async function expireKnowledgeBaseNote(ctx, idOrSlug) {
  ctx.limited(ctx.req, "kb", 30);
  const kb = ctx.database.getKb(idOrSlug);
  if (!kb) throw problem("知识库不存在", 404);
  const body = await readBody(ctx);
  const noteId = requireString(body.noteId, "笔记 ID", 128);
  if (body.createReplacement === true) {
    const result = await createReplacement({
      database: ctx.database,
      resources: ctx.resources,
      token: ctx.token,
      kbId: kb.id,
      noteId,
      title: body.title,
    });
    return ctx.json(ctx.res, 200, result);
  }
  const validUntil = (() => {
    if (body.validUntil === undefined || body.validUntil === null)
      return Date.now();
    const value = Number(body.validUntil);
    if (!Number.isFinite(value) || value <= 0)
      throw problem("有效期格式不正确");
    return Math.trunc(value);
  })();
  const note = setExpiry(ctx.database, kb.id, noteId, { validUntil });
  return ctx.json(ctx.res, 200, {
    note: {
      ...note,
      title: note.notePath ? titleOf(note.notePath) : null,
    },
  });
}

/* ------------------------------- MCP 令牌 ------------------------------ */

function publicToken(row) {
  if (!row) return null;
  const { tokenHash, ...rest } = row;
  void tokenHash;
  return rest;
}

function listMcpTokens(ctx) {
  return ctx.json(ctx.res, 200, {
    tokens: ctx.database.listMcpTokens().map(publicToken),
  });
}

async function createMcpToken(ctx) {
  ctx.limited(ctx.req, "mcp-token", 10);
  const body = await readBody(ctx);
  const name = requireString(body.name, "令牌名称", 100);
  const kbIds = tokenScope(body);
  const token = `nsmcp_${randomBytes(24).toString("hex")}`;
  const tokenHash = hashToken(token);
  const row = ctx.database.createMcpToken({
    id: `mt_${randomUUID()}`,
    name,
    tokenHash,
    kbIds,
  });
  ctx.workspaces?.indexMcpToken?.(ctx.uid, tokenHash);
  return ctx.json(ctx.res, 200, {
    token,
    mcpUrl: `${ctx.basePath || ""}/api/mcp`,
    mcpToken: publicToken(row),
  });
}

function deleteMcpToken(ctx, idOrBody) {
  ctx.limited(ctx.req, "mcp-token", 10);
  const id = plain(idOrBody);
  if (!id) throw problem("请提供令牌 ID");
  const existing = ctx.database.getMcpToken(id);
  if (!existing) throw problem("令牌不存在", 404);
  ctx.database.revokeMcpToken(existing.id);
  if (existing.tokenHash)
    ctx.workspaces?.removeMcpToken?.(existing.tokenHash);
  return ctx.json(ctx.res, 200, { ok: true });
}

/* ------------------------------ MCP 服务 ------------------------------- */

function listMcpServers(ctx) {
  return ctx.json(ctx.res, 200, {
    servers: ctx.database.listMcpServers().map(publicServer),
  });
}

function normalizeServerInput(ctx, body, existing) {
  const name = requireString(body.name ?? existing?.name, "服务名称", 100);
  const transport = plain(body.transport ?? existing?.transport) || "http";
  if (!["http", "sse", "stdio"].includes(transport))
    throw problem("连接方式只支持 http、sse 或 stdio");
  const id =
    existing?.id ||
    (plain(body.id) && plain(body.id).length <= 128
      ? plain(body.id)
      : `mcp_${randomUUID()}`);
  let url = existing?.url ?? null;
  let command = existing?.command ?? null;
  let args = existing?.args ?? [];
  if (transport === "stdio") {
    command = requireString(
      body.command ?? existing?.command,
      "启动命令",
      2048,
    );
    args =
      body.args === undefined
        ? args
        : stringArray(body.args, "启动参数", 64);
    url = null;
  } else {
    url = assertSafeUrl(body.url ?? existing?.url);
    command = null;
    args = [];
  }
  const headersSecret =
    body.headers === undefined && body.clearHeaders !== true
      ? existing?.headersSecret ?? null
      : body.clearHeaders === true
        ? null
        : encryptSecret(ctx, body.headers, "Headers");
  const envSecret =
    body.env === undefined && body.clearEnv !== true
      ? existing?.envSecret ?? null
      : body.clearEnv === true
        ? null
        : encryptSecret(ctx, body.env, "Env");
  return {
    id,
    name,
    transport,
    url,
    command,
    args,
    headersSecret,
    envSecret,
    enabled:
      body.enabled === undefined ? existing?.enabled ?? true : body.enabled !== false,
  };
}

async function createMcpServer(ctx) {
  ctx.limited(ctx.req, "mcp-server", 20);
  const body = await readBody(ctx);
  const input = normalizeServerInput(ctx, body, null);
  const row = ctx.database.saveMcpServer(input);
  return ctx.json(ctx.res, 200, { server: publicServer(row) });
}

async function updateMcpServer(ctx, id) {
  ctx.limited(ctx.req, "mcp-server", 20);
  const existing = ctx.database.getMcpServer(id);
  if (!existing) throw problem("MCP 服务不存在", 404);
  const body = await readBody(ctx);
  const input = normalizeServerInput(ctx, body, existing);
  const row = ctx.database.saveMcpServer(input);
  return ctx.json(ctx.res, 200, { server: publicServer(row) });
}

function deleteMcpServer(ctx, id) {
  ctx.limited(ctx.req, "mcp-server", 20);
  if (!ctx.database.getMcpServer(id)) throw problem("MCP 服务不存在", 404);
  ctx.database.deleteMcpServer(id);
  return ctx.json(ctx.res, 200, { ok: true });
}

function mcpServerOf(ctx, id) {
  const server = ctx.database.getMcpServer(id);
  if (!server) throw problem("MCP 服务不存在", 404);
  if (!server.enabled) throw problem("MCP 服务已停用");
  return server;
}

async function testMcpServer(ctx, id) {
  ctx.limited(ctx.req, "mcp-server", 20);
  const server = ctx.database.getMcpServer(id);
  if (!server) throw problem("MCP 服务不存在", 404);
  try {
    const tools = await loadMcpServerTools({ server, secrets: ctx.aiSecrets });
    return ctx.json(ctx.res, 200, {
      ok: true,
      count: tools.length,
      tools: tools.map((tool) => ({
        name: tool.originalName,
        description: tool.description,
        readOnly: tool.readOnly,
      })),
    });
  } catch (error) {
    return ctx.json(ctx.res, 200, {
      ok: false,
      error: String(error?.message || "无法连接 MCP 服务").slice(0, 500),
    });
  }
}

async function mcpServerTools(ctx, id) {
  ctx.limited(ctx.req, "mcp-server", 30);
  const server = mcpServerOf(ctx, id);
  const tools = await loadMcpServerTools({ server, secrets: ctx.aiSecrets });
  return ctx.json(ctx.res, 200, {
    tools: tools.map((tool) => ({
      name: tool.originalName,
      namespacedName: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      readOnly: tool.readOnly,
    })),
  });
}

async function callMcpServerTool(ctx) {
  ctx.limited(ctx.req, "mcp-call", 60);
  const body = await readBody(ctx);
  const serverId = requireString(body.serverId, "MCP 服务 ID", 128);
  const toolName = requireString(body.tool, "工具名称", 200);
  const server = mcpServerOf(ctx, serverId);
  try {
    const result = await callServerTool({
      server,
      secrets: ctx.aiSecrets,
      tool: { originalName: toolName },
      args: body.args && typeof body.args === "object" ? body.args : {},
    });
    return ctx.json(ctx.res, 200, { ok: true, result });
  } catch (error) {
    return ctx.json(ctx.res, 200, {
      ok: false,
      error: String(error?.message || "MCP 工具调用失败").slice(0, 500),
    });
  }
}

/* ------------------------------- 路由分发 ------------------------------ */

async function dispatch(ctx, path) {
  const parts = path.split("/").filter(Boolean);
  const method = ctx.req.method;
  const group = parts[1];

  if (group === "knowledge-bases") {
    const id = parts[2];
    const action = parts[3];
    if (!id) {
      if (method === "GET") return listKnowledgeBases(ctx);
      if (method === "POST") return createKnowledgeBase(ctx);
      throw problem("请求方法不支持", 405);
    }
    if (!action) {
      if (method === "GET") return getKnowledgeBase(ctx, id);
      if (method === "PUT") return updateKnowledgeBase(ctx, id);
      if (method === "DELETE") return deleteKnowledgeBase(ctx, id);
      throw problem("请求方法不支持", 405);
    }
    if (action === "notes") {
      if (method === "POST") return addKnowledgeBaseNotes(ctx, id);
      if (method === "DELETE") return removeKnowledgeBaseNotes(ctx, id);
      throw problem("请求方法不支持", 405);
    }
    if (action === "expire" && method === "POST")
      return expireKnowledgeBaseNote(ctx, id);
    if (action === "publish" && method === "POST")
      return setKnowledgeBasePublished(ctx, id, true);
    if (action === "unpublish" && method === "POST")
      return setKnowledgeBasePublished(ctx, id, false);
    throw problem("接口不存在", 404);
  }

  if (group === "mcp-tokens") {
    const id = parts[2];
    if (!id) {
      if (method === "GET") return listMcpTokens(ctx);
      if (method === "POST") return createMcpToken(ctx);
      if (method === "DELETE") {
        const body = await readBody(ctx);
        return deleteMcpToken(ctx, body.id);
      }
      throw problem("请求方法不支持", 405);
    }
    if (method === "DELETE") return deleteMcpToken(ctx, id);
    throw problem("请求方法不支持", 405);
  }

  if (group === "ai" && parts[2] === "mcp-servers") {
    const id = parts[3];
    const action = parts[4];
    if (!id) {
      if (method === "GET") return listMcpServers(ctx);
      if (method === "POST") return createMcpServer(ctx);
      throw problem("请求方法不支持", 405);
    }
    if (!action) {
      if (method === "PUT") return updateMcpServer(ctx, id);
      if (method === "DELETE") return deleteMcpServer(ctx, id);
      throw problem("请求方法不支持", 405);
    }
    if (action === "test" && method === "POST") return testMcpServer(ctx, id);
    if (action === "tools" && method === "GET") return mcpServerTools(ctx, id);
    throw problem("接口不存在", 404);
  }

  if (group === "ai" && parts[2] === "mcp" && parts[3] === "call" && !parts[4]) {
    if (method === "POST") return callMcpServerTool(ctx);
    throw problem("请求方法不支持", 405);
  }

  throw problem("接口不存在", 404);
}

export async function handleKbHttp(ctx) {
  const route = ctx?.route || "";
  if (
    !route.startsWith("/api/knowledge-bases") &&
    !route.startsWith("/api/mcp-tokens") &&
    !route.startsWith("/api/ai/mcp")
  )
    return false;
  const path = route.replace(/\/+$/, "");
  await dispatch(ctx, path);
  return true;
}
