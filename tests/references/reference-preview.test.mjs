// 引用预览：与发送时上下文走同一套解析逻辑，覆盖文字片段、画板、整篇与失效场景。

import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { previewReference } from "../../backend/ai/references.mjs";
import { Workspaces } from "../../backend/workspaces.mjs";
import { makeTempDir } from "../helpers/temp.mjs";

const MARKDOWN = [
  "# 系统架构",
  "",
  "这是导语。",
  "",
  "## 模块",
  "",
  "客户端负责接入，服务端负责处理。",
  "",
  "```ns-board",
  '{"title":"系统架构图","nodes":[{"id":"a","text":"客户端","type":"text"},{"id":"b","text":"服务端","type":"text"}],"edges":[{"from":{"nodeId":"a"},"to":{"nodeId":"b"},"label":"调用"}]}',
  "```",
  "",
  "尾部段落。",
].join("\n");

let temp;
let workspaces;
let context;

before(async () => {
  temp = await makeTempDir("notespace-reference-preview-");
  workspaces = new Workspaces(temp.path, false);
  await workspaces.initialize();
  context = await workspaces.get("local");
  context.database.createUser("local", { salt: "00", hash: "00" });
});

after(async () => {
  workspaces.close();
  await temp.cleanup();
});

async function createNote(path, content) {
  const note = await context.resources.writeNote({ path, content }, null);
  return { ...note, id: context.database.noteId(note.path) };
}

const base = () => ({
  resources: context.resources,
  database: context.database,
  token: null,
});

test("range 预览返回原文与标题路径", async () => {
  const note = await createNote("preview/range.md", MARKDOWN);
  const result = await previewReference({
    reference: {
      kind: "range",
      noteId: note.id,
      title: "系统架构",
      quote: "客户端负责接入，服务端负责处理。",
      headingPath: ["系统架构", "模块"],
    },
    ...base(),
  });
  assert.equal(result.ok, true);
  assert.equal(result.kind, "range");
  assert.match(result.preview, /客户端负责接入/);
  assert.deepEqual(result.headingPath, ["系统架构", "模块"]);
});

test("canvas 预览返回画板摘要", async () => {
  const note = await createNote("preview/canvas.md", MARKDOWN);
  const result = await previewReference({
    reference: {
      kind: "canvas",
      noteId: note.id,
      title: "系统架构",
      canvasIndex: 0,
      headingPath: ["系统架构"],
    },
    ...base(),
  });
  assert.equal(result.ok, true);
  assert.equal(result.kind, "canvas");
  assert.equal(result.canvasKind, "画板");
  assert.match(result.preview, /系统架构图/);
  assert.match(result.preview, /节点：2 个/);
});

test("note 预览返回开头内容", async () => {
  const note = await createNote("preview/note.md", MARKDOWN);
  const result = await previewReference({
    reference: { kind: "note", noteId: note.id, title: "系统架构" },
    ...base(),
  });
  assert.equal(result.ok, true);
  assert.equal(result.kind, "note");
  assert.match(result.preview, /系统架构/);
});

test("画板序号越界返回失效原因", async () => {
  const note = await createNote("preview/missing-canvas.md", MARKDOWN);
  const result = await previewReference({
    reference: { kind: "canvas", noteId: note.id, title: "系统架构", canvasIndex: 5 },
    ...base(),
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /画板/);
});

test("不存在的笔记返回失效原因", async () => {
  const result = await previewReference({
    reference: { kind: "note", noteId: "missing-id", title: "无" },
    ...base(),
  });
  assert.equal(result.ok, false);
  assert.ok(result.reason);
});

test("不完整引用返回失效原因", async () => {
  const result = await previewReference({ reference: null, ...base() });
  assert.equal(result.ok, false);
  assert.ok(result.reason);
});
