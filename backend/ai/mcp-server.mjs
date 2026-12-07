// 只读 MCP 服务端：JSON-RPC 2.0 + Streamable HTTP，Bearer 令牌鉴权。
// 所有工具只读取知识库成员笔记，不提供任何写入能力。

import { createHash } from "node:crypto";
import { effectiveStatus, kbView, searchKb } from "./knowledge.mjs";
import { summarizeNoteCanvas } from "./canvas-summary.mjs";

const SUPPORTED_PROTOCOLS = ["2024-11-05", "2025-06-18", "2025-11-25"];
const DEFAULT_PROTOCOL = "2025-06-18";
const MAX_CONTENT_CHARS = 512 * 1024;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

const plain = (value) => (typeof value === "string" ? value.trim() : "");
const titleOf = (key) =>
  typeof key === "string" && key
    ? key.split("/").at(-1).replace(/\.md$/i, "")
    : "";
const clampLimit = (value, fallback, min = 1, max = 200) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
};
const rpcError = (code, message) =>
  Object.assign(Error(message), { rpcCode: code });

/* ------------------------------- 工具定义 ------------------------------- */

const KB_ARG = { type: "string", description: "知识库 ID 或 slug" };
const NOTE_ARG = { type: "string", description: "笔记稳定 ID（n_ 前缀）" };

export const MCP_TOOLS = [
  {
    name: "list_knowledge_bases",
    description: "列出令牌授权范围内的知识库摘要。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_knowledge_base",
    description: "读取一个知识库的元数据与可见成员笔记列表。",
    inputSchema: {
      type: "object",
      properties: {
        knowledgeBase: KB_ARG,
        includeSuperseded: {
          type: "boolean",
          description: "是否包含过期或被替代的成员",
        },
      },
      required: ["knowledgeBase"],
    },
  },
  {
    name: "list_notes",
    description: "按状态分页列出知识库成员笔记。",
    inputSchema: {
      type: "object",
      properties: {
        knowledgeBase: KB_ARG,
        status: {
          type: "string",
          enum: ["active", "expired", "superseded", "archived", "missing", "all"],
        },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        offset: { type: "integer", minimum: 0 },
      },
      required: ["knowledgeBase"],
    },
  },
  {
    name: "get_note",
    description: "读取知识库内一篇笔记的元数据、Markdown 正文与关联信息。",
    inputSchema: {
      type: "object",
      properties: {
        knowledgeBase: KB_ARG,
        noteId: NOTE_ARG,
        includeContent: { type: "boolean" },
        includeSuperseded: { type: "boolean" },
        includeCanvas: { type: "boolean" },
      },
      required: ["knowledgeBase", "noteId"],
    },
  },
  {
    name: "search_notes",
    description: "按标题与正文关键词搜索知识库成员（非语义搜索）。",
    inputSchema: {
      type: "object",
      properties: {
        knowledgeBase: KB_ARG,
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
      required: ["knowledgeBase", "query"],
    },
  },
  {
    name: "get_note_versions",
    description: "读取知识库内一篇笔记的历史版本元数据。",
    inputSchema: {
      type: "object",
      properties: {
        knowledgeBase: KB_ARG,
        noteId: NOTE_ARG,
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      required: ["knowledgeBase", "noteId"],
    },
  },
  {
    name: "get_canvas",
    description: "读取笔记中画布与文本绘图的结构化摘要。",
    inputSchema: {
      type: "object",
      properties: {
        knowledgeBase: KB_ARG,
        noteId: NOTE_ARG,
        blockIndex: { type: "integer", minimum: 0 },
      },
      required: ["knowledgeBase", "noteId"],
    },
  },
  {
    name: "get_related_notes",
    description: "读取笔记的引用、反链与替代关系。",
    inputSchema: {
      type: "object",
      properties: {
        knowledgeBase: KB_ARG,
        noteId: NOTE_ARG,
      },
      required: ["knowledgeBase", "noteId"],
    },
  },
];

/* ------------------------------- 访问控制 ------------------------------- */

function kbScope(tokenRow) {
  const ids = Array.isArray(tokenRow?.kbIds) ? tokenRow.kbIds : null;
  if (!ids || !ids.length) return null;
  if (ids.length === 1 && ids[0] === "*") return null;
  return new Set(ids);
}

function requireKb(ctx, args) {
  const key = plain(args?.knowledgeBase);
  if (!key) throw rpcError(-32602, "请提供知识库标识");
  const kb = ctx.database.getKb(key);
  if (!kb) throw rpcError(-32004, "知识库不存在");
  // 未发布知识库对 MCP 外部客户端不可见，避免泄露其存在与内容。
  if (!kb.published) throw rpcError(-32004, "知识库不存在");
  const allowed = kbScope(ctx.tokenRow);
  if (allowed && !allowed.has(kb.id) && !allowed.has(kb.slug))
    throw rpcError(-32003, "无权限访问该知识库");
  return kb;
}

function requireMember(ctx, kb, noteId) {
  const id = plain(noteId);
  if (!id) throw rpcError(-32602, "请提供笔记 ID");
  const row = ctx.database
    .listKbNotes(kb.id)
    .find((item) => item.noteId === id);
  if (!row) throw rpcError(-32004, "笔记不在该知识库中");
  return row;
}

async function requireReadableNote(ctx, row) {
  if (!row.notePath || row.notePath.startsWith("@trash/"))
    throw rpcError(-32004, "笔记不存在或已在回收站");
  if (!ctx.resources.access(null).canRead(row.notePath))
    throw rpcError(-32003, "无权限读取该笔记");
  try {
    return await ctx.resources.getNote(row.notePath, null);
  } catch (error) {
    if (error?.status === 423) throw rpcError(-32003, "无权限读取该笔记");
    throw rpcError(-32004, "笔记不存在或无法读取");
  }
}

function describeRelation(database, noteId) {
  const id = plain(noteId);
  if (!id) return null;
  const target = database.notePath(id);
  return { id, path: target, title: target ? titleOf(target) : null };
}

function sanitizeTarget(target, access) {
  if (!target) return target;
  const result = { ...target };
  if (result.path && !access.canRead(result.path)) {
    result.path = null;
    result.title = null;
    result.locked = true;
  }
  if (result.replacedBy) {
    result.replacedBy = { ...result.replacedBy };
    if (result.replacedBy.path && !access.canRead(result.replacedBy.path)) {
      result.replacedBy.path = null;
      result.replacedBy.title = null;
      result.replacedBy.locked = true;
    }
  }
  return result;
}

/* ------------------------------- 工具实现 ------------------------------- */

function listKnowledgeBases(_args, ctx) {
  const allowed = kbScope(ctx.tokenRow);
  const knowledgeBases = ctx.database
    .listKbs()
    .filter(
      (kb) =>
        kb.published &&
        (!allowed || allowed.has(kb.id) || allowed.has(kb.slug)),
    )
    .map((kb) => ({
      id: kb.id,
      slug: kb.slug,
      name: kb.name,
      description: kb.description ?? "",
      noteCount: kb.noteCount ?? 0,
    }));
  return { count: knowledgeBases.length, knowledgeBases };
}

async function getKnowledgeBase(args, ctx) {
  const kb = requireKb(ctx, args);
  return kbView(ctx.database, ctx.resources, null, kb, {
    includeSuperseded: args?.includeSuperseded === true,
  });
}

async function listNotes(args, ctx) {
  const kb = requireKb(ctx, args);
  const limit = clampLimit(args?.limit, 50);
  const offset = Math.max(0, Math.trunc(Number(args?.offset)) || 0);
  const status = plain(args?.status).toLowerCase();
  const includeSuperseded = !!status && status !== "active";
  const view = await kbView(ctx.database, ctx.resources, null, kb, {
    includeSuperseded,
  });
  let notes = view.notes;
  if (status && status !== "all")
    notes = notes.filter((note) => note.effectiveStatus === status);
  return {
    knowledgeBase: { id: kb.id, slug: kb.slug, name: kb.name },
    total: notes.length,
    offset,
    limit,
    notes: notes.slice(offset, offset + limit),
  };
}

async function getNote(args, ctx) {
  const kb = requireKb(ctx, args);
  const row = requireMember(ctx, kb, args?.noteId);
  const status = effectiveStatus(row);
  if (status === "missing") throw rpcError(-32004, "笔记不存在或已在回收站");
  if (
    ["expired", "superseded", "archived"].includes(status) &&
    args?.includeSuperseded !== true
  )
    throw rpcError(
      -32005,
      "该笔记已过期或被替代，如需读取请设置 includeSuperseded=true",
    );
  const note = await requireReadableNote(ctx, row);
  const access = ctx.resources.access(null);
  const references = ctx.database.referenceList(row.noteId).map((item) => {
    const target = ctx.database.referenceTargets([item.toNoteId])[item.toNoteId];
    return {
      label: item.label,
      anchor: item.anchor,
      toNoteId: item.toNoteId,
      target: sanitizeTarget(target || null, access),
    };
  });
  const latest = ctx.database.versions(note.path)[0] || null;
  const includeContent = args?.includeContent !== false;
  const truncated =
    includeContent && String(note.content).length > MAX_CONTENT_CHARS;
  const payload = {
    id: row.noteId,
    title: note.title,
    path: note.path,
    updated: note.modified,
    version: latest
      ? { id: latest.id, created: latest.created, reason: latest.reason }
      : null,
    status,
    replaces: describeRelation(ctx.database, row.replacesNoteId),
    replacedBy: describeRelation(ctx.database, row.replacedByNoteId),
    references,
    backlinks: ctx.database
      .backlinks(row.noteId)
      .map((item) =>
        item.fromNotePath && !access.canRead(item.fromNotePath)
          ? { ...item, fromNotePath: null, fromTitle: null, locked: true }
          : item,
      ),
  };
  if (includeContent) {
    payload.content = String(note.content).slice(0, MAX_CONTENT_CHARS);
    if (truncated) payload.contentTruncated = true;
  }
  if (args?.includeCanvas === true)
    payload.canvas = summarizeNoteCanvas(note.content);
  return payload;
}

async function getNoteVersions(args, ctx) {
  const kb = requireKb(ctx, args);
  const row = requireMember(ctx, kb, args?.noteId);
  const note = await requireReadableNote(ctx, row);
  const limit = clampLimit(args?.limit, 20, 1, 100);
  const versions = ctx.database
    .versions(note.path)
    .slice(0, limit)
    .map((version) => ({
      id: version.id,
      created: version.created,
      reason: version.reason,
      characters: version.characters,
    }));
  return {
    noteId: row.noteId,
    title: note.title,
    path: note.path,
    versions,
  };
}

async function getCanvas(args, ctx) {
  const kb = requireKb(ctx, args);
  const row = requireMember(ctx, kb, args?.noteId);
  const note = await requireReadableNote(ctx, row);
  const summary = summarizeNoteCanvas(note.content);
  if (args?.blockIndex !== undefined && args?.blockIndex !== null) {
    const index = Number(args.blockIndex);
    if (!Number.isInteger(index) || index < 0 || index >= summary.blocks.length)
      throw rpcError(-32602, "画布块不存在");
    return {
      noteId: row.noteId,
      title: note.title,
      path: note.path,
      block: summary.blocks[index],
      text: summary.text,
    };
  }
  return {
    noteId: row.noteId,
    title: note.title,
    path: note.path,
    blocks: summary.blocks,
    text: summary.text,
  };
}

async function getRelatedNotes(args, ctx) {
  const kb = requireKb(ctx, args);
  const row = requireMember(ctx, kb, args?.noteId);
  const note = await requireReadableNote(ctx, row);
  const access = ctx.resources.access(null);
  const references = ctx.database.referenceList(row.noteId).map((item) => {
    const target = ctx.database.referenceTargets([item.toNoteId])[item.toNoteId];
    return {
      label: item.label,
      anchor: item.anchor,
      toNoteId: item.toNoteId,
      target: sanitizeTarget(target || null, access),
    };
  });
  return {
    note: { id: row.noteId, title: note.title, path: note.path },
    status: effectiveStatus(row),
    references,
    backlinks: ctx.database
      .backlinks(row.noteId)
      .map((item) =>
        item.fromNotePath && !access.canRead(item.fromNotePath)
          ? { ...item, fromNotePath: null, fromTitle: null, locked: true }
          : item,
      ),
    replaces: describeRelation(ctx.database, row.replacesNoteId),
    replacedBy: describeRelation(ctx.database, row.replacedByNoteId),
    replacement: {
      replaces: describeRelation(ctx.database, row.replacesNoteId),
      replacedBy: describeRelation(ctx.database, row.replacedByNoteId),
    },
  };
}

const TOOL_HANDLERS = {
  list_knowledge_bases: listKnowledgeBases,
  get_knowledge_base: getKnowledgeBase,
  list_notes: listNotes,
  get_note: getNote,
  search_notes: (args, ctx) =>
    searchKb(
      ctx.database,
      ctx.resources,
      null,
      requireKb(ctx, args),
      args?.query,
      args?.limit,
    ),
  get_note_versions: getNoteVersions,
  get_canvas: getCanvas,
  get_related_notes: getRelatedNotes,
};

function toolDefinitions() {
  return MCP_TOOLS.map((tool) => ({
    ...tool,
    annotations: { readOnlyHint: true },
  }));
}

async function executeMcpTool(params, ctx) {
  const name = plain(params?.name);
  if (!name) throw rpcError(-32602, "请提供工具名称");
  const handler = TOOL_HANDLERS[name];
  if (!handler) throw rpcError(-32602, `未知工具：${name}`);
  const args =
    params?.arguments && typeof params.arguments === "object"
      ? params.arguments
      : {};
  const payload = await handler(args, ctx);
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: false,
  };
}

/* ------------------------------- JSON-RPC ------------------------------- */

function initializeResult(params) {
  const requested = plain(params?.protocolVersion);
  return {
    protocolVersion: SUPPORTED_PROTOCOLS.includes(requested)
      ? requested
      : DEFAULT_PROTOCOL,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: "notespace", version: "1.0.0" },
  };
}

function failure(message, code, text) {
  const hasId =
    !!message && Object.prototype.hasOwnProperty.call(message, "id");
  if (!hasId) return null;
  return {
    jsonrpc: "2.0",
    id: message.id,
    error: { code, message: text },
  };
}

async function handleSingle(message, ctx) {
  if (
    !message ||
    typeof message !== "object" ||
    Array.isArray(message) ||
    message.jsonrpc !== "2.0" ||
    typeof message.method !== "string"
  )
    return failure(message, -32600, "无效的 JSON-RPC 请求");
  const hasId = Object.prototype.hasOwnProperty.call(message, "id");
  switch (message.method) {
    case "initialize":
      return hasId
        ? { jsonrpc: "2.0", id: message.id, result: initializeResult(message.params) }
        : null;
    case "notifications/initialized":
      return null;
    case "ping":
      return hasId ? { jsonrpc: "2.0", id: message.id, result: {} } : null;
    case "tools/list":
      return hasId
        ? {
            jsonrpc: "2.0",
            id: message.id,
            result: { tools: toolDefinitions() },
          }
        : null;
    case "tools/call": {
      try {
        const result = await executeMcpTool(message.params, ctx);
        return hasId ? { jsonrpc: "2.0", id: message.id, result } : null;
      } catch (error) {
        if (error?.rpcCode)
          return failure(message, error.rpcCode, error.message);
        if (!hasId) return null;
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            content: [
              {
                type: "text",
                text: String(error?.message || "工具执行失败").slice(0, 500),
              },
            ],
            isError: true,
          },
        };
      }
    }
    default:
      return failure(message, -32601, `方法不存在：${message.method}`);
  }
}

export async function handleMcpRpc({
  payload,
  database,
  resources,
  tokenRow,
  json,
} = {}) {
  void json;
  const ctx = { database, resources, tokenRow };
  if (Array.isArray(payload)) {
    const responses = [];
    for (const message of payload) {
      const response = await handleSingle(message, ctx);
      if (response) responses.push(response);
    }
    return responses.length ? responses : null;
  }
  return handleSingle(payload, ctx);
}

/* ------------------------------- HTTP 入口 ------------------------------ */

export function mcpPreflight(res) {
  res.writeHead(204, { ...CORS_HEADERS, "Cache-Control": "no-store" });
  res.end();
}

export async function handleMcpHttp(ctx) {
  const { req, res, json, body, limited, database, resources } = ctx;
  if (req.method === "OPTIONS") return mcpPreflight(res);
  const send = (status, value) => {
    res.writeHead(status, {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
  };
  const empty = (status) => {
    res.writeHead(status, { ...CORS_HEADERS, "Cache-Control": "no-store" });
    res.end();
  };
  if (req.method !== "POST") return send(405, { error: "请求方法不支持" });
  limited(req, "mcp", 120);
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || "");
  const tokenHash = match
    ? createHash("sha256").update(match[1]).digest("hex")
    : "";
  const tokenRow = tokenHash ? database.findMcpToken(tokenHash) : null;
  if (!tokenRow) return send(401, { error: "MCP 认证失败" });
  database.touchMcpToken(tokenRow.id);
  let payload;
  try {
    payload = await body(req);
  } catch {
    return send(400, {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "请求格式不正确" },
    });
  }
  void json;
  const result = await handleMcpRpc({ payload, database, resources, tokenRow });
  if (result === null) return empty(202);
  return send(200, result);
}
