// 笔记引用：编码往返、Markdown 解析、稳定 ID、移动/删除失效与消毒规则。

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import { Workspaces } from "../../backend/workspaces.mjs";
import { createReplacement } from "../../backend/ai/knowledge.mjs";
import {
  anchorFromBlock,
  base64UrlDecode,
  base64UrlEncode,
  buildReferenceMarkdown,
  createReferenceHref,
  extractReferenceTargets,
  parseReferenceHref,
} from "../../frontend/src/utils/note-reference.js";
import { makeTempDir } from "../helpers/temp.mjs";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const fixtures = path.join(root, "tests", "fixtures", "notes");

test("base64url 编解码往返保留中文与符号", () => {
  const text = "审批通过 ✅ / 需求分析? a=1&b=2";
  assert.equal(base64UrlDecode(base64UrlEncode(text)), text);
  assert.equal(base64UrlEncode(""), "");
  assert.equal(base64UrlDecode(""), "");
});

test("create/parse href 往返稳定 ID 与锚点", () => {
  const anchor = {
    v: 1,
    h: ["审批流程", "附注"],
    q: "审批通过后归档。",
    i: 3,
  };
  const href = createReferenceHref({ noteId: "n_abc-123", anchor });
  assert.match(href, /^#notespace-note\/n_abc-123\?a=/);
  assert.deepEqual(parseReferenceHref(href), { noteId: "n_abc-123", anchor });
  assert.equal(createReferenceHref({ noteId: "" }), "");
  assert.equal(parseReferenceHref("https://example.com"), null);
  assert.equal(parseReferenceHref("notespace://note/"), null);
  assert.deepEqual(parseReferenceHref("notespace://note/n_1"), {
    noteId: "n_1",
    anchor: null,
  });
});

test("anchorFromBlock 规范化标题路径、摘要与块序号", () => {
  const anchor = anchorFromBlock({
    headingPath: ["  审批流程  ", "", "附注"],
    quote: "审批通过后归档。\n 需要两天。",
    index: 2,
  });
  assert.deepEqual(anchor.h, ["审批流程", "附注"]);
  assert.equal(anchor.q, "审批通过后归档。 需要两天。");
  assert.equal(anchor.i, 2);
  assert.equal(anchor.v, 1);
  assert.equal(anchorFromBlock({ quote: "内容" }).i, 0);
});

test("extractReferenceTargets 保留标题路径与块类型", async () => {
  const markdown = await fs.readFile(path.join(fixtures, "reference-source.md"), "utf8");
  const targets = extractReferenceTargets(markdown);
  assert.ok(targets.length >= 8);
  const paragraph = targets.find(
    (target) =>
      target.kind === "paragraph" &&
      target.headingPath.join("/") === "项目说明/背景" &&
      target.quote.includes("需求分析"),
  );
  assert.ok(paragraph, "应找到背景段落");
  assert.equal(typeof paragraph.index, "number");
  const code = targets.find((target) => target.kind === "code");
  assert.equal(code.label, "代码块 · js");
  assert.equal(targets.some((target) => target.kind === "table"), true);
  assert.equal(targets.some((target) => target.kind === "list"), true);
  assert.equal(targets.some((target) => target.kind === "quote"), true);
});

test("buildReferenceMarkdown 生成可读文字与 notespace 链接", () => {
  const markdown = buildReferenceMarkdown({
    targetTitle: "目标笔记",
    target: { id: "n_target" },
    block: {
      headingPath: ["审批流程"],
      quote: "审批通过后归档。",
      index: 1,
    },
  });
  assert.match(markdown, /^\[《目标笔记》· 审批通过后归档。\]\(#notespace-note\/n_target\?a=/);
  const parsed = parseReferenceHref(markdown.slice(markdown.indexOf("#notespace-note/"), -1));
  assert.equal(parsed.noteId, "n_target");
  assert.deepEqual(parsed.anchor.h, ["审批流程"]);
});

let temp;
let workspaces;
let context;

before(async () => {
  temp = await makeTempDir("notespace-references-");
  workspaces = new Workspaces(temp.path, false);
  await workspaces.initialize();
  context = await workspaces.get("local");
});

after(async () => {
  workspaces.close();
  await temp.cleanup();
});

test("引用索引随移动保留稳定 ID，移入回收站失效，永久删除清理", async () => {
  const targetContent = await fs.readFile(path.join(fixtures, "reference-target.md"), "utf8");
  const sourceContent = await fs.readFile(path.join(fixtures, "reference-source.md"), "utf8");
  const target = await context.resources.writeNote(
    { path: "docs/reference-target.md", content: targetContent },
    null,
  );
  const targetId = context.database.noteId(target.path);
  const anchor = { v: 1, h: ["审批流程"], q: "审批通过后归档。", i: 1 };
  const source = await context.resources.writeNote(
    {
      path: "docs/reference-source.md",
      content: `${sourceContent}\n\n[目标笔记](#notespace-note/${targetId}?a=${base64UrlEncode(JSON.stringify(anchor))})`,
    },
    null,
  );
  const sourceId = context.database.noteId(source.path);

  const references = context.database.referenceList(sourceId);
  assert.equal(references.length, 1);
  assert.equal(references[0].toNoteId, targetId);
  assert.equal(references[0].fromNotePath, "docs/reference-source.md");
  assert.deepEqual(
    JSON.parse(base64UrlDecode(references[0].anchor)),
    anchor,
  );

  const backlinks = context.database.backlinks(targetId);
  assert.equal(backlinks.length, 1);
  assert.equal(backlinks[0].fromNotePath, "docs/reference-source.md");
  assert.equal(backlinks[0].fromTitle, "reference-source");

  const targets = context.database.referenceTargets([targetId]);
  assert.equal(targets[targetId].exists, true);
  assert.equal(targets[targetId].path, "docs/reference-target.md");
  assert.equal(targets[targetId].title, "reference-target");

  await context.resources.move(
    { from: "docs/reference-target.md", to: "archive/reference-target.md" },
    null,
  );
  assert.equal(context.database.noteId("archive/reference-target.md"), targetId);
  const moved = context.database.referenceTargets([targetId])[targetId];
  assert.equal(moved.exists, true);
  assert.equal(moved.path, "archive/reference-target.md");
  assert.equal(moved.title, "reference-target");

  await context.resources.remove("archive/reference-target.md", null);
  assert.equal(context.database.notePath(targetId), null);
  const trashed = context.database.referenceTargets([targetId])[targetId];
  assert.equal(trashed.exists, false);
  assert.equal(trashed.path, null);

  const item = context.config.trash.at(-1);
  await context.resources.recycle({ id: item.id }, null, true);
  const purged = context.database.connection
    .prepare("SELECT COUNT(*) AS count FROM note_ids WHERE note_id=?")
    .get(targetId);
  assert.equal(purged.count, 0);
  assert.equal(context.database.referenceTargets([targetId])[targetId].exists, false);
});

test("知识库替代笔记关系可通过引用目标解析", async () => {
  const original = await context.resources.writeNote(
    { path: "kb/reference-original.md", content: "# 原制度\n\n审批通过后归档。" },
    null,
  );
  const originalId = context.database.noteId(original.path);
  const kb = context.database.saveKb({
    id: "kb_reference",
    slug: "reference-kb",
    name: "引用知识库",
  });
  context.database.addKbNotes(kb.id, [
    { noteId: originalId, notePath: original.path },
  ]);
  const replacement = await createReplacement({
    database: context.database,
    resources: context.resources,
    token: null,
    kbId: kb.id,
    noteId: originalId,
  });
  const resolved = context.database.referenceTargets([originalId])[originalId];
  assert.equal(resolved.exists, true);
  assert.equal(resolved.replacedBy.id, replacement.note.id);
  assert.equal(resolved.replacedBy.path, replacement.note.path);
  assert.equal(resolved.replacedBy.title, "reference-original（更新）");
});

test("sanitize.js 允许 notespace 协议", async () => {
  const source = await fs.readFile(
    path.join(root, "frontend", "src", "utils", "sanitize.js"),
    "utf8",
  );
  assert.ok(source.includes("notespace:"));
});

test("DOM 锚点定位与高亮（需浏览器环境，手工验收）", { skip: "Node 无 DOM；由手工验收覆盖引用跳转与高亮" }, () => {});
