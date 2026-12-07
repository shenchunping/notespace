// 知识库成员幂等、移动/删除同步、有效期、替代笔记与关键词搜索。

import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { Workspaces } from "../../backend/workspaces.mjs";
import {
  addNotes,
  createReplacement,
  effectiveStatus,
  kbView,
  removeNotes,
  searchKb,
} from "../../backend/ai/knowledge.mjs";
import { makeTempDir } from "../helpers/temp.mjs";

let temp;
let workspaces;
let context;
let kb;

before(async () => {
  temp = await makeTempDir("notespace-kb-");
  workspaces = new Workspaces(temp.path, false);
  await workspaces.initialize();
  context = await workspaces.get("local");
  kb = context.database.saveKb({
    id: "kb_test",
    slug: "test-kb",
    name: "测试知识库",
    description: "测试用",
  });
});

after(async () => {
  workspaces.close();
  await temp.cleanup();
});

async function createNote(name, content) {
  const note = await context.resources.writeNote(
    { path: `kb/${name}.md`, content },
    null,
  );
  return { ...note, id: context.database.noteId(note.path) };
}

test("effectiveStatus 覆盖终态、缺失与有效期", () => {
  const now = Date.now();
  assert.equal(effectiveStatus(null, now), "missing");
  assert.equal(effectiveStatus({ notePath: "a.md" }, now), "active");
  assert.equal(
    effectiveStatus({ notePath: "a.md", validUntil: now - 1000 }, now),
    "expired",
  );
  assert.equal(
    effectiveStatus({ notePath: "a.md", status: "superseded" }, now),
    "superseded",
  );
  assert.equal(effectiveStatus({ notePath: "@trash/x" }, now), "missing");
  assert.equal(effectiveStatus({ notePath: "a.md", status: "archived" }, now), "archived");
});

test("添加成员幂等且移除不删除笔记", async () => {
  const first = await createNote("idempotent-a", "# A\n\n审批通过。");
  const second = await createNote("idempotent-b", "# B\n\n需求分析。");
  const added = addNotes(context.database, kb.id, [
    { id: first.id },
    { id: second.id },
    { id: first.id },
  ]);
  assert.equal(added.length, 2);
  const again = addNotes(context.database, kb.id, [
    { path: second.path },
    { id: first.id },
  ]);
  assert.equal(again.length, 2);
  const view = await kbView(context.database, context.resources, null, kb);
  assert.equal(view.noteCount >= 2, true);
  const removed = removeNotes(context.database, kb.id, [second.id]);
  assert.equal(removed, 1);
  const note = await context.resources.getNote(second.path, null);
  assert.match(note.content, /需求分析/);
  assert.equal(
    context.database.listKbNotes(kb.id).some((row) => row.noteId === second.id),
    false,
  );
});

test("移动、回收站、恢复与永久删除同步成员路径", async () => {
  const note = await createNote("move-me", "# 移动\n\n内容。");
  addNotes(context.database, kb.id, [{ id: note.id }]);
  await context.resources.move(
    { from: note.path, to: "kb/moved/move-me.md" },
    null,
  );
  let row = context.database.listKbNotes(kb.id).find((item) => item.noteId === note.id);
  assert.equal(row.notePath, "kb/moved/move-me.md");
  assert.equal(context.database.notePath(note.id), "kb/moved/move-me.md");

  await context.resources.remove("kb/moved/move-me.md", null);
  row = context.database.listKbNotes(kb.id).find((item) => item.noteId === note.id);
  assert.ok(row.notePath.startsWith("@trash/"));
  const hidden = await kbView(context.database, context.resources, null, kb);
  assert.equal(hidden.notes.some((item) => item.noteId === note.id), false);

  const item = context.config.trash.at(-1);
  await context.resources.recycle({ id: item.id }, null, false);
  row = context.database.listKbNotes(kb.id).find((entry) => entry.noteId === note.id);
  assert.equal(row.notePath, "kb/moved/move-me.md");
  const restored = await kbView(context.database, context.resources, null, kb);
  assert.equal(restored.notes.some((entry) => entry.noteId === note.id), true);

  await context.resources.remove("kb/moved/move-me.md", null);
  const trashed = context.config.trash.at(-1);
  await context.resources.recycle({ id: trashed.id }, null, true);
  assert.equal(
    context.database.listKbNotes(kb.id).some((entry) => entry.noteId === note.id),
    false,
  );
});

test("valid_until 过期默认排除，includeSuperseded 可见", async () => {
  const note = await createNote("expiring", "# 有效期\n\n审批通过。");
  addNotes(context.database, kb.id, [{ id: note.id }]);
  context.database.updateKbNote(kb.id, note.id, { validUntil: Date.now() - 1000 });
  const hidden = await kbView(context.database, context.resources, null, kb);
  assert.equal(hidden.notes.some((item) => item.noteId === note.id), false);
  const visible = await kbView(context.database, context.resources, null, kb, {
    includeSuperseded: true,
  });
  const item = visible.notes.find((entry) => entry.noteId === note.id);
  assert.equal(item.effectiveStatus, "expired");
});

test("createReplacement 保留原笔记并建立双向关系", async () => {
  const original = await createNote("old-policy", "# 原制度\n\n审批通过后归档。");
  addNotes(context.database, kb.id, [{ id: original.id }]);
  const before = await context.resources.getNote(original.path, null);
  const replacement = await createReplacement({
    database: context.database,
    resources: context.resources,
    token: null,
    kbId: kb.id,
    noteId: original.id,
  });
  const after = await context.resources.getNote(original.path, null);
  assert.equal(after.content, before.content);
  const created = await context.resources.getNote(replacement.note.path, null);
  assert.match(created.content, /^> 本笔记替代《old-policy》，请以本笔记内容为准。/);
  assert.match(created.content, /审批通过后归档。/);

  const rows = context.database.listKbNotes(kb.id);
  const oldRow = rows.find((row) => row.noteId === original.id);
  const newRow = rows.find((row) => row.noteId === replacement.note.id);
  assert.equal(oldRow.status, "superseded");
  assert.equal(oldRow.replacedByNoteId, replacement.note.id);
  assert.equal(newRow.replacesNoteId, original.id);
  assert.equal(newRow.status, "active");

  const defaultView = await kbView(context.database, context.resources, null, kb);
  assert.equal(defaultView.notes.some((item) => item.noteId === original.id), false);
  assert.equal(
    defaultView.notes.some((item) => item.noteId === replacement.note.id),
    true,
  );
  const fullView = await kbView(context.database, context.resources, null, kb, {
    includeSuperseded: true,
  });
  const originalView = fullView.notes.find((item) => item.noteId === original.id);
  assert.equal(originalView.effectiveStatus, "superseded");
  assert.equal(originalView.replacedByNoteId, replacement.note.id);
});

test("searchKb 返回关键词片段并注明非语义搜索", async () => {
  const note = await createNote("search-target", "# 检索\n\n量子审批流程已经通过。");
  addNotes(context.database, kb.id, [{ id: note.id }]);
  const result = await searchKb(
    context.database,
    context.resources,
    null,
    kb,
    "量子审批",
    10,
  );
  assert.ok(result.count >= 1);
  const hit = result.results.find((item) => item.noteId === note.id);
  assert.ok(hit);
  assert.match(hit.snippet, /量子审批/);
  assert.match(result.note, /不是语义向量搜索/);
});
