// MCP 服务端：JSON-RPC 一致性、工具、鉴权/范围、过期/替代/加锁与 HTTP 集成。

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import { Workspaces } from "../../backend/workspaces.mjs";
import { handleMcpRpc } from "../../backend/ai/mcp-server.mjs";
import {
  addNotes,
  createReplacement,
} from "../../backend/ai/knowledge.mjs";
import { makeTempDir } from "../helpers/temp.mjs";
import { startBackend } from "../helpers/backend.mjs";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const fixtures = path.join(root, "tests", "fixtures", "notes");

let temp;
let workspaces;
let context;
let kb;
let otherKb;
let ids = {};
let tokenAll;

before(async () => {
  temp = await makeTempDir("notespace-mcp-server-");
  workspaces = new Workspaces(temp.path, false);
  await workspaces.initialize();
  context = await workspaces.get("local");
  context.database.createUser("local", { salt: "00", hash: "00" });
  const database = context.database;
  const resources = context.resources;
  const write = async (name, content) => {
    const note = await resources.writeNote({ path: `kb/${name}.md`, content }, null);
    return { note, id: database.noteId(note.path) };
  };

  const active = await write("active", "# 活跃笔记\n\n需求分析完成，审批通过并公开。");
  const expired = await write("expired", "# 过期笔记\n\n审批通过但已过期。");
  const original = await write("original", "# 原制度\n\n审批通过后归档。");
  const lockedContent = await fs.readFile(path.join(fixtures, "locked-note.md"), "utf8");
  const locked = await write("locked", lockedContent);
  const canvasContent = await fs.readFile(path.join(fixtures, "canvas-note.md"), "utf8");
  const canvas = await write("canvas", canvasContent);

  ids = {
    active: active.id,
    expired: expired.id,
    original: original.id,
    locked: locked.id,
    canvas: canvas.id,
  };

  kb = database.saveKb({
    id: "kb_test",
    slug: "test-kb",
    name: "测试知识库",
    published: true,
  });
  otherKb = database.saveKb({
    id: "kb_other",
    slug: "other-kb",
    name: "其他知识库",
    published: true,
  });
  addNotes(database, kb.id, [
    { id: ids.active },
    { id: ids.expired },
    { id: ids.original },
    { id: ids.locked },
    { id: ids.canvas },
  ]);
  database.updateKbNote(kb.id, ids.expired, { validUntil: Date.now() - 1000 });
  const replacement = await createReplacement({
    database,
    resources,
    token: null,
    kbId: kb.id,
    noteId: ids.original,
    title: "原制度（新）",
  });
  ids.replacement = replacement.note.id;
  database.addKbNotes(kb.id, [
    { noteId: "n_missing", notePath: "kb/missing.md" },
  ]);
  database.setLock(`kb/locked.md`, 1);
  tokenAll = { id: "mt_all", kbIds: null };
});

after(async () => {
  workspaces.close();
  await temp.cleanup();
});

function rpc(payload, tokenRow = tokenAll) {
  return handleMcpRpc({
    payload,
    database: context.database,
    resources: context.resources,
    tokenRow,
  });
}

test("initialize、通知、ping 与错误码", async () => {
  const init = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } },
  });
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.deepEqual(init.result.capabilities.tools, { listChanged: false });
  assert.equal(init.result.serverInfo.name, "notespace");

  assert.equal(
    await rpc({ jsonrpc: "2.0", method: "notifications/initialized" }),
    null,
  );
  assert.deepEqual(
    (await rpc({ jsonrpc: "2.0", id: 2, method: "ping" })).result,
    {},
  );
  const unknown = await rpc({ jsonrpc: "2.0", id: 3, method: "unknown/method" });
  assert.equal(unknown.error.code, -32601);
  const invalid = await rpc({ jsonrpc: "1.0", id: 4, method: "ping" });
  assert.equal(invalid.error.code, -32600);
});

test("tools/list 恰好八个工具且都有 inputSchema", async () => {
  const response = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  const tools = response.result.tools;
  assert.equal(tools.length, 8);
  assert.deepEqual(
    new Set(tools.map((tool) => tool.name)),
    new Set([
      "list_knowledge_bases",
      "get_knowledge_base",
      "list_notes",
      "get_note",
      "search_notes",
      "get_note_versions",
      "get_canvas",
      "get_related_notes",
    ]),
  );
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, "object");
    assert.equal(tool.annotations.readOnlyHint, true);
  }
});

test("get_knowledge_base 默认排除过期/替代/加锁/缺失，includeSuperseded 生效", async () => {
  const response = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "get_knowledge_base", arguments: { knowledgeBase: kb.slug } },
  });
  const data = response.result.structuredContent;
  const noteIds = data.notes.map((note) => note.noteId);
  assert.equal(noteIds.includes(ids.active), true);
  assert.equal(noteIds.includes(ids.replacement), true);
  assert.equal(noteIds.includes(ids.canvas), true);
  assert.equal(noteIds.includes(ids.expired), false);
  assert.equal(noteIds.includes(ids.original), false);
  assert.equal(noteIds.includes(ids.locked), false);
  assert.equal(noteIds.includes("n_missing"), false);

  const full = await rpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: {
      name: "get_knowledge_base",
      arguments: { knowledgeBase: kb.slug, includeSuperseded: true },
    },
  });
  const fullIds = full.result.structuredContent.notes.map((note) => note.noteId);
  assert.equal(fullIds.includes(ids.expired), true);
  assert.equal(fullIds.includes(ids.original), true);
  assert.equal(fullIds.includes(ids.locked), false);
});

test("list_notes 状态过滤与分页", async () => {
  const expired = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "list_notes",
      arguments: { knowledgeBase: kb.id, status: "expired" },
    },
  });
  const data = expired.result.structuredContent;
  assert.equal(data.total, 1);
  assert.equal(data.notes[0].noteId, ids.expired);

  const page = await rpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: {
      name: "list_notes",
      arguments: { knowledgeBase: kb.id, status: "all", limit: 2, offset: 1 },
    },
  });
  assert.equal(page.result.structuredContent.notes.length, 2);
});

test("get_note 返回稳定 ID、替代关系、引用与可选画布", async () => {
  const original = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "get_note",
      arguments: {
        knowledgeBase: kb.id,
        noteId: ids.original,
        includeSuperseded: true,
      },
    },
  });
  const note = original.result.structuredContent;
  assert.equal(note.id, ids.original);
  assert.equal(note.title, "original");
  assert.equal(note.status, "superseded");
  assert.equal(note.replacedBy.id, ids.replacement);
  assert.match(note.content, /审批通过后归档/);
  assert.ok(Array.isArray(note.references));
  assert.ok(Array.isArray(note.backlinks));

  const rejected = await rpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "get_note", arguments: { knowledgeBase: kb.id, noteId: ids.original } },
  });
  assert.equal(rejected.error.code, -32005);

  const canvas = await rpc({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "get_note",
      arguments: {
        knowledgeBase: kb.id,
        noteId: ids.canvas,
        includeContent: false,
        includeCanvas: true,
      },
    },
  });
  const canvasNote = canvas.result.structuredContent;
  assert.equal(canvasNote.content, undefined);
  assert.equal(canvasNote.canvas.blocks.length >= 3, true);
});

test("加锁成员被拒绝读取且不泄露内容", async () => {
  const response = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "get_note", arguments: { knowledgeBase: kb.id, noteId: ids.locked } },
  });
  assert.equal(response.error.code, -32003);
  assert.equal(JSON.stringify(response).includes("本内容不应出现"), false);
});

test("search_notes 返回片段并注明非语义搜索", async () => {
  const response = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "search_notes",
      arguments: { knowledgeBase: kb.id, query: "审批通过", limit: 10 },
    },
  });
  const data = response.result.structuredContent;
  assert.ok(data.count >= 1);
  assert.ok(data.results.some((item) => item.noteId === ids.active));
  assert.ok(data.results.every((item) => typeof item.snippet === "string"));
  assert.match(data.note, /不是语义向量搜索/);
});

test("get_note_versions、get_canvas、get_related_notes、list_knowledge_bases", async () => {
  const versions = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "get_note_versions", arguments: { knowledgeBase: kb.id, noteId: ids.active } },
  });
  assert.ok(Array.isArray(versions.result.structuredContent.versions));

  const canvas = await rpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "get_canvas", arguments: { knowledgeBase: kb.id, noteId: ids.canvas } },
  });
  const blocks = canvas.result.structuredContent.blocks;
  assert.deepEqual(blocks.slice(0, 3).map((block) => block.kind), [
    "board",
    "mindmap",
    "flowchart",
  ]);
  assert.ok(canvas.result.structuredContent.text.includes("需求分析"));

  const related = await rpc({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "get_related_notes", arguments: { knowledgeBase: kb.id, noteId: ids.active } },
  });
  assert.equal(related.result.structuredContent.note.id, ids.active);

  const list = await rpc({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "list_knowledge_bases", arguments: {} },
  });
  assert.equal(list.result.structuredContent.count, 2);

  const scoped = await rpc(
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "list_knowledge_bases", arguments: {} },
    },
    { id: "mt_scope", kbIds: [otherKb.id] },
  );
  assert.deepEqual(
    scoped.result.structuredContent.knowledgeBases.map((item) => item.id),
    [otherKb.id],
  );
});

test("未发布知识库对 MCP 不可见且拒绝读取", async () => {
  const database = context.database;
  const draft = database.saveKb({
    id: "kb_draft",
    slug: "draft-kb",
    name: "未发布知识库",
  });
  assert.equal(draft.published, false);
  database.addKbNotes(draft.id, [
    { noteId: ids.active, notePath: "kb/active.md" },
  ]);

  const list = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "list_knowledge_bases", arguments: {} },
  });
  assert.equal(
    list.result.structuredContent.knowledgeBases.some(
      (item) => item.id === draft.id,
    ),
    false,
  );

  const read = await rpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: {
      name: "get_knowledge_base",
      arguments: { knowledgeBase: draft.slug },
    },
  });
  assert.equal(read.error.code, -32004);
  assert.equal(JSON.stringify(read).includes("需求分析完成"), false);

  const published = database.setKbPublished(draft.id, true);
  assert.equal(published.published, true);
  const visible = await rpc({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "list_knowledge_bases", arguments: {} },
  });
  assert.equal(
    visible.result.structuredContent.knowledgeBases.some(
      (item) => item.id === draft.id,
    ),
    true,
  );
  database.deleteKb(draft.id);
});

test("令牌范围越权访问被拒绝", async () => {
  const response = await rpc(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_knowledge_base", arguments: { knowledgeBase: kb.slug } },
    },
    { id: "mt_other", kbIds: [otherKb.id] },
  );
  assert.equal(response.error.code, -32003);
});

test("网关模式按令牌哈希解析用户空间", async () => {
  const gatewayTemp = await makeTempDir("notespace-gateway-");
  const gateway = new Workspaces(gatewayTemp.path, true);
  try {
    await gateway.initialize();
    const hash = createHash("sha256").update("nsmcp_gateway_token").digest("hex");
    gateway.indexMcpToken("42", hash);
    assert.equal(gateway.mcpTokenOwner(hash), "42");
    const opened = await gateway.forRequest(
      { headers: { authorization: "Bearer nsmcp_gateway_token" } },
      "/api/mcp",
    );
    assert.equal(opened.uid, "42");
    gateway.removeMcpToken(hash);
    assert.equal(gateway.mcpTokenOwner(hash), null);
    await assert.rejects(
      gateway.forRequest(
        { headers: { authorization: "Bearer nsmcp_gateway_token" } },
        "/api/mcp",
      ),
      (error) => error.status === 401,
    );
  } finally {
    gateway.close();
    await gatewayTemp.cleanup();
  }
});

test("HTTP 集成：鉴权、CORS、initialize、tools/list 与撤销", async (t) => {
  const api = await startBackend();
  t.after(() => api.close());

  const note = await api.jsonRequest("/api/note", {
    method: "PUT",
    body: { path: "http/active.md", content: "# HTTP 笔记\n\n审批通过。" },
  });
  assert.equal(note.status, 200);
  const state = await api.jsonRequest("/api/state");
  const entry = state.data.entries.find((item) => item.path === "http/active.md");
  assert.ok(entry?.id);

  const createdKb = await api.jsonRequest("/api/knowledge-bases", {
    method: "POST",
    body: { name: "HTTP 知识库", slug: "http-kb" },
  });
  assert.equal(createdKb.status, 200);
  assert.equal(createdKb.data.knowledgeBase.published, false);
  const kbId = createdKb.data.knowledgeBase.id;
  const added = await api.jsonRequest(`/api/knowledge-bases/${kbId}/notes`, {
    method: "POST",
    body: { notes: [{ id: entry.id }] },
  });
  assert.equal(added.status, 200);

  const createdToken = await api.jsonRequest("/api/mcp-tokens", {
    method: "POST",
    body: { name: "HTTP 令牌", kbIds: [kbId] },
  });
  assert.equal(createdToken.status, 200);
  const token = createdToken.data.token;
  assert.match(token, /^nsmcp_/);

  const mcp = (body, bearer = token) =>
    fetch(`${api.baseUrl}/api/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify(body),
    });

  const draftList = await mcp({
    jsonrpc: "2.0",
    id: "draft-list",
    method: "tools/call",
    params: { name: "list_knowledge_bases", arguments: {} },
  });
  assert.equal(
    (await draftList.json()).result.structuredContent.knowledgeBases.length,
    0,
  );
  const draftRead = await mcp({
    jsonrpc: "2.0",
    id: "draft-read",
    method: "tools/call",
    params: { name: "get_knowledge_base", arguments: { knowledgeBase: "http-kb" } },
  });
  assert.equal((await draftRead.json()).error.code, -32004);

  const published = await api.jsonRequest(
    `/api/knowledge-bases/${kbId}/publish`,
    { method: "POST" },
  );
  assert.equal(published.status, 200);
  assert.equal(published.data.knowledgeBase.published, true);

  assert.equal(
    (await fetch(`${api.baseUrl}/api/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    })).status,
    401,
  );
  assert.equal(
    (await mcp({ jsonrpc: "2.0", id: 1, method: "ping" }, "wrong-token")).status,
    401,
  );

  const preflight = await fetch(`${api.baseUrl}/api/mcp`, {
    method: "OPTIONS",
    headers: { Origin: "http://example.com", "Access-Control-Request-Method": "POST" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

  const init = await mcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } },
  });
  assert.equal(init.status, 200);
  const initialized = await init.json();
  assert.equal(initialized.result.protocolVersion, "2025-06-18");

  const notification = await mcp({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(notification.status, 202);

  const list = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  const tools = (await list.json()).result.tools;
  assert.equal(tools.length, 8);

  const kbCall = await mcp({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "get_knowledge_base", arguments: { knowledgeBase: "http-kb" } },
  });
  const kbView = (await kbCall.json()).result.structuredContent;
  assert.equal(kbView.notes.some((item) => item.noteId === entry.id), true);
  assert.equal(kbView.published, true);

  const unpublished = await api.jsonRequest(
    `/api/knowledge-bases/${kbId}/unpublish`,
    { method: "POST" },
  );
  assert.equal(unpublished.status, 200);
  assert.equal(unpublished.data.knowledgeBase.published, false);
  const afterUnpublish = await mcp({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "list_knowledge_bases", arguments: {} },
  });
  assert.equal(
    (await afterUnpublish.json()).result.structuredContent.knowledgeBases.length,
    0,
  );
  const blocked = await mcp({
    jsonrpc: "2.0",
    id: 6,
    method: "tools/call",
    params: { name: "get_knowledge_base", arguments: { knowledgeBase: "http-kb" } },
  });
  assert.equal((await blocked.json()).error.code, -32004);

  const revoked = await api.jsonRequest(`/api/mcp-tokens/${createdToken.data.mcpToken.id}`, {
    method: "DELETE",
  });
  assert.equal(revoked.status, 200);
  assert.equal(
    (await mcp({ jsonrpc: "2.0", id: 4, method: "ping" })).status,
    401,
  );
});
