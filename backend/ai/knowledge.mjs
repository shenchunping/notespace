// 知识库成员视图、过期/替代语义与替代笔记创建。
// 只做元数据与结构化读取，不生成向量，也不修改原笔记正文。

import fs from "node:fs/promises";
import path from "node:path";
import { safePath } from "../store.mjs";

const problem = (message, status = 400) =>
  Object.assign(Error(message), { status });
const plain = (value) => (typeof value === "string" ? value.trim() : "");
const titleOf = (key) =>
  typeof key === "string" && key
    ? key.split("/").at(-1).replace(/\.md$/i, "")
    : "";

// 计算成员的有效状态：终态优先，其次缺失，再按有效期判断过期。
export function effectiveStatus(row, now = Date.now()) {
  if (!row) return "missing";
  const status = typeof row.status === "string" ? row.status : "active";
  if (status === "superseded" || status === "archived") return status;
  if (!row.notePath || row.notePath.startsWith("@trash/")) return "missing";
  const until = Number(row.validUntil);
  if (Number.isFinite(until) && until > 0 && until <= now) return "expired";
  return "active";
}

async function noteExists(resources, notePath) {
  try {
    await fs.access(await safePath(resources.notes, notePath));
    return true;
  } catch {
    return false;
  }
}

// 返回知识库及其可见成员；默认排除过期与被替代成员。
export async function kbView(
  database,
  resources,
  token,
  kb,
  { includeSuperseded = false, now = Date.now() } = {},
) {
  const access = resources.access(token);
  const notes = [];
  for (const row of database.listKbNotes(kb.id)) {
    const status = effectiveStatus(row, now);
    if (status === "missing") continue;
    if (!access.canRead(row.notePath)) continue;
    if (!(await noteExists(resources, row.notePath))) continue;
    if (!includeSuperseded && (status === "expired" || status === "superseded"))
      continue;
    notes.push({
      noteId: row.noteId,
      title: titleOf(row.notePath),
      path: row.notePath,
      status: row.status || "active",
      effectiveStatus: status,
      validUntil: row.validUntil ?? null,
      versionLabel: row.versionLabel ?? null,
      replacesNoteId: row.replacesNoteId ?? null,
      replacedByNoteId: row.replacedByNoteId ?? null,
      updatedAt: row.updatedAt ?? null,
    });
  }
  return {
    id: kb.id,
    slug: kb.slug,
    name: kb.name,
    description: kb.description ?? "",
    published: !!kb.published,
    created: kb.created,
    updated: kb.updated,
    noteCount: notes.length,
    notes,
  };
}

// 支持 {id} 或 {path}；已存在成员重复添加时保持幂等。
export function addNotes(database, kbId, notes) {
  const kb = database.getKb(kbId);
  if (!kb) throw problem("知识库不存在", 404);
  if (!Array.isArray(notes) || !notes.length)
    throw problem("请提供要添加的笔记");
  if (notes.length > 500) throw problem("一次最多添加 500 篇笔记");
  const entries = [];
  const seen = new Set();
  for (const note of notes) {
    let id = plain(note?.id) || plain(note?.noteId);
    let notePath = null;
    if (id) {
      notePath = database.notePath(id);
      if (!notePath) throw problem("笔记不存在或已在回收站", 404);
    } else {
      const raw = plain(note?.path);
      if (!raw) throw problem("请提供笔记 ID 或路径");
      id = database.noteId(raw);
      notePath = raw;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    entries.push({ noteId: id, notePath });
  }
  database.addKbNotes(kb.id, entries);
  return database.listKbNotes(kb.id);
}

export function removeNotes(database, kbId, noteIds) {
  const kb = database.getKb(kbId);
  if (!kb) throw problem("知识库不存在", 404);
  if (!Array.isArray(noteIds)) throw problem("请提供要移除的笔记");
  return database.removeKbNotes(kb.id, noteIds);
}

export function setExpiry(database, kbId, noteId, { validUntil, status } = {}) {
  const kb = database.getKb(kbId);
  if (!kb) throw problem("知识库不存在", 404);
  const patch = {};
  if (validUntil !== undefined) patch.validUntil = validUntil;
  if (status !== undefined) patch.status = status;
  if (!Object.keys(patch).length) throw problem("请提供有效期或状态");
  const row = database.updateKbNote(kb.id, plain(noteId), patch);
  if (!row) throw problem("笔记不在知识库中", 404);
  return row;
}

async function uniquePath(resources, directory, baseTitle) {
  for (let index = 1; index <= 99; index += 1) {
    const name = index === 1 ? baseTitle : `${baseTitle} ${index}`;
    const candidate = `${directory}${name.replace(/\.md$/i, "")}.md`;
    if (!(await noteExists(resources, candidate))) return candidate;
  }
  throw problem("无法生成唯一的替代笔记标题");
}

// 保留原笔记，新建一篇带替代说明的笔记，并建立双向替代关系。
export async function createReplacement({
  database,
  resources,
  token,
  kbId,
  noteId,
  title,
}) {
  const kb = database.getKb(kbId);
  if (!kb) throw problem("知识库不存在", 404);
  const id = plain(noteId);
  if (!id) throw problem("请提供笔记 ID");
  const row = database.listKbNotes(kb.id).find((item) => item.noteId === id);
  if (!row) throw problem("笔记不在知识库中", 404);
  const originalPath = database.notePath(id) || row.notePath;
  if (!originalPath) throw problem("原笔记不存在或已在回收站", 404);
  // getNote 同时校验锁定与存在性，失败时给出可读错误。
  const original = await resources.getNote(originalPath, token);
  const originalTitle = titleOf(original.path);
  const baseTitle = plain(title) || `${originalTitle}（更新）`;
  if (baseTitle.includes("/") || baseTitle.includes("\\"))
    throw problem("替代笔记标题不能包含路径分隔符");
  const directory =
    path.posix.dirname(original.path) === "."
      ? ""
      : path.posix.dirname(original.path) + "/";
  const newPath = await uniquePath(resources, directory, baseTitle);
  const content = `> 本笔记替代《${originalTitle}》，请以本笔记内容为准。\n\n${original.content}`;
  const created = await resources.writeNote({ path: newPath, content }, token);
  const newId = database.noteId(created.path);
  database.addKbNotes(kb.id, [
    {
      noteId: newId,
      notePath: created.path,
      status: "active",
      replacesNoteId: id,
    },
  ]);
  database.updateKbNote(kb.id, id, {
    status: "superseded",
    replacedByNoteId: newId,
    validUntil: Date.now(),
  });
  return {
    note: { id: newId, path: created.path, title: created.title },
    original: { id, path: original.path },
  };
}

// 遍历可见成员做标题+正文的不区分大小写匹配；明确不是语义搜索。
export async function searchKb(
  database,
  resources,
  token,
  kb,
  query,
  limit = 10,
) {
  const text = plain(query);
  if (!text) throw problem("请输入搜索关键词");
  const needle = text.toLowerCase();
  const max = Math.min(50, Math.max(1, Math.trunc(Number(limit)) || 10));
  const view = await kbView(database, resources, token, kb, {
    includeSuperseded: true,
  });
  const results = [];
  for (const note of view.notes) {
    if (results.length >= max) break;
    let content = "";
    try {
      content = String((await resources.getNote(note.path, token)).content);
    } catch {
      continue;
    }
    const inTitle = note.title.toLowerCase().includes(needle);
    const index = content.toLowerCase().indexOf(needle);
    if (!inTitle && index < 0) continue;
    let snippet = "";
    if (index >= 0) {
      const start = Math.max(0, index - 40);
      const end = Math.min(content.length, index + text.length + 40);
      snippet = content.slice(start, end).replace(/\s+/g, " ").trim();
      if (start > 0) snippet = "…" + snippet;
      if (end < content.length) snippet += "…";
    }
    results.push({
      noteId: note.noteId,
      title: note.title,
      path: note.path,
      snippet,
      status: note.effectiveStatus,
    });
  }
  return {
    query: text,
    count: results.length,
    results,
    note: "按标题与正文做不区分大小写的关键词匹配，不是语义向量搜索。",
  };
}
