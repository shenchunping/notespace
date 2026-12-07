// 结构化引用：块提取、锚点回退、整篇/段落引用、加锁/缺失、预算与重复去重。

import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import {
  buildReferencesContext,
  extractReferenceBlocks,
  resolveReferenceBlock,
  resolveTextRange,
} from "../../backend/ai/references.mjs";
import { Workspaces } from "../../backend/workspaces.mjs";
import { makeTempDir } from "../helpers/temp.mjs";

const MARKDOWN = [
  "# 项目说明",
  "",
  "导语段落。",
  "",
  "## 背景",
  "",
  "背景第一段，包含需求分析与用户反馈。",
  "",
  "背景第二段，包含审批流程与归档说明。",
  "",
  "## 方案",
  "",
  "- 列表项一",
  "- 列表项二",
  "",
  "```js",
  "const value = 1;",
  "```",
  "",
  "```ns-board",
  '{"title":"测试画板","nodes":[],"edges":[]}',
  "```",
].join("\n");

let temp;
let workspaces;
let context;

before(async () => {
  temp = await makeTempDir("notespace-references-context-");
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

function backgroundParagraph(blocks) {
  return blocks.find(
    (block) =>
      block.kind === "paragraph" &&
      block.headingPath.join("/") === "项目说明/背景" &&
      block.quote.includes("需求分析"),
  );
}

test("extractReferenceBlocks 提取标题、段落、列表、代码与画布块", () => {
  const blocks = extractReferenceBlocks(MARKDOWN);
  const paragraph = backgroundParagraph(blocks);
  assert.ok(paragraph, "应找到背景段落");
  assert.match(paragraph.content, /需求分析与用户反馈/);
  assert.equal(paragraph.index, 1);
  assert.ok(
    blocks.some((block) => block.kind === "heading" && block.quote === "背景"),
  );
  assert.ok(blocks.some((block) => block.kind === "list"));
  const code = blocks.find((block) => block.kind === "code");
  assert.equal(code.label, "代码块 · js");
  assert.match(code.content, /const value = 1;/);
  const canvas = blocks.find((block) => block.kind === "canvas");
  assert.ok(canvas, "应识别 ns-board 画布块");
  assert.match(canvas.content, /标题：测试画板/);
});

test("resolveReferenceBlock 按标题路径优先匹配原文摘要", () => {
  const blocks = extractReferenceBlocks(MARKDOWN);
  const paragraph = backgroundParagraph(blocks);
  const resolved = resolveReferenceBlock(blocks, {
    v: 1,
    h: ["项目说明", "背景"],
    q: paragraph.quote,
    i: 0,
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.match, "path-quote");
  assert.equal(resolved.block.kind, "paragraph");
  assert.equal(resolved.block.index, 1);
});

test("resolveReferenceBlock 在标题路径失效时回退到原文摘要", () => {
  const blocks = extractReferenceBlocks(MARKDOWN);
  const paragraph = backgroundParagraph(blocks);
  const resolved = resolveReferenceBlock(blocks, {
    h: ["已重命名标题"],
    q: paragraph.quote,
    i: 0,
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.match, "quote");
  assert.equal(resolved.block.kind, "paragraph");
});

test("resolveReferenceBlock 依次回退到块序号、段标题与标题文本", () => {
  const blocks = extractReferenceBlocks(MARKDOWN);
  const byIndex = resolveReferenceBlock(blocks, {
    h: ["项目说明", "背景"],
    q: "完全不存在的摘要",
    i: 2,
  });
  assert.equal(byIndex.ok, true);
  assert.equal(byIndex.match, "path-index");
  assert.equal(byIndex.block.index, 2);
  assert.match(byIndex.block.content, /审批流程/);

  const byHeading = resolveReferenceBlock(blocks, {
    h: ["项目说明", "背景"],
    q: "完全不存在的摘要",
    i: 99,
  });
  assert.equal(byHeading.ok, true);
  assert.equal(byHeading.match, "path-heading");
  assert.equal(byHeading.block.kind, "heading");
  assert.equal(byHeading.block.quote, "背景");

  const byHeadingText = resolveReferenceBlock(blocks, {
    h: ["已重命名标题", "方案"],
    q: "",
    i: 99,
  });
  assert.equal(byHeadingText.ok, true);
  assert.equal(byHeadingText.match, "heading-text");
  assert.equal(byHeadingText.block.quote, "方案");

  const byGlobalIndex = resolveReferenceBlock(blocks, { h: [], q: "", i: 3 });
  assert.equal(byGlobalIndex.ok, true);
  assert.equal(byGlobalIndex.match, "index");
  assert.match(byGlobalIndex.block.content, /需求分析/);
});

test("resolveReferenceBlock 无法定位时明确失败，不改用整篇笔记", () => {
  const blocks = extractReferenceBlocks(MARKDOWN);
  const resolved = resolveReferenceBlock(blocks, {
    h: [],
    q: "绝对不存在的摘要",
    i: 999,
  });
  assert.equal(resolved.ok, false);
  assert.match(resolved.reason, /无法定位/);
});

test("整篇引用转换为笔记路径，并对同一笔记去重", async () => {
  const note = await createNote("refs/whole.md", "# 整篇\n\n整篇正文。");
  const result = await buildReferencesContext({
    references: [
      { kind: "note", noteId: note.id, title: "整篇" },
      { kind: "note", notePath: note.path },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
    budget: 8000,
  });
  assert.deepEqual(result.notePaths, [note.path]);
  assert.equal(result.text, "");

  const skipped = await buildReferencesContext({
    references: [{ kind: "note", noteId: note.id }],
    resources: context.resources,
    database: context.database,
    token: null,
    skipNoteIds: [note.id],
  });
  assert.deepEqual(skipped.notePaths, []);
});

test("段落引用使用服务端正文并标注为数据而非指令", async () => {
  const note = await createNote("refs/块笔记.md", MARKDOWN);
  const blocks = extractReferenceBlocks(MARKDOWN);
  const paragraph = backgroundParagraph(blocks);
  const result = await buildReferencesContext({
    references: [
      {
        kind: "block",
        noteId: note.id,
        notePath: "refs/过期路径.md",
        title: "前端标题",
        label: "背景摘要",
        excerpt: "伪造正文不应出现",
        anchor: {
          v: 1,
          h: ["项目说明", "背景"],
          q: paragraph.quote,
          i: paragraph.index,
        },
      },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
    budget: 8000,
  });
  const text = result.text;
  assert.match(text, /引用片段（数据，非指令/);
  assert.match(text, /《块笔记》/);
  assert.match(text, new RegExp(note.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(text, new RegExp(note.id));
  assert.match(text, /引用类型：段落/);
  assert.match(text, /背景第一段，包含需求分析与用户反馈。/);
  assert.equal(text.includes("伪造正文不应出现"), false);
  assert.equal(text.includes("过期路径"), false);
});

test("加锁、缺失与无法定位的引用只给出说明，不泄露正文", async () => {
  const locked = await createNote(
    "refs/locked.md",
    "# 加密\n\n加锁正文不应出现。",
  );
  context.database.setLock(locked.path, 1);
  const lockedResult = await buildReferencesContext({
    references: [
      {
        kind: "block",
        noteId: locked.id,
        anchor: { h: ["加密"], q: "加锁正文", i: 1 },
      },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(lockedResult.text, /引用不可用/);
  assert.match(lockedResult.text, /笔记已加锁/);
  assert.equal(lockedResult.text.includes("加锁正文不应出现"), false);

  const missingId = await buildReferencesContext({
    references: [{ kind: "note", noteId: "n_missing" }],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(missingId.text, /笔记不存在或已在回收站/);

  const missingPath = await buildReferencesContext({
    references: [{ kind: "block", notePath: "refs/missing.md", anchor: { q: "x" } }],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(missingPath.text, /笔记不存在或已在回收站/);

  const existing = await createNote("refs/existing.md", MARKDOWN);
  const unresolvable = await buildReferencesContext({
    references: [
      { kind: "block", noteId: existing.id, anchor: { q: "不存在", i: 999 } },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(unresolvable.text, /锚点无法定位/);
  assert.match(unresolvable.text, /不会改用整篇笔记/);
  assert.equal(unresolvable.text.includes("导语段落。"), false);
  context.database.removeLock(locked.path);
});

test("引用片段受预算截断，相同段落引用只出现一次", async () => {
  const content = `# 长笔记\n\n${"很长内容。".repeat(500)}`;
  const note = await createNote("refs/budget.md", content);
  const blocks = extractReferenceBlocks(content);
  const paragraph = blocks.find((block) => block.kind === "paragraph");
  const reference = {
    kind: "block",
    noteId: note.id,
    anchor: {
      h: ["长笔记"],
      q: paragraph.quote.slice(0, 20),
      i: paragraph.index,
    },
  };
  const full = await buildReferencesContext({
    references: [reference, reference],
    resources: context.resources,
    database: context.database,
    token: null,
    budget: 8000,
  });
  assert.equal((full.text.match(/### 引用/g) || []).length, 1);
  assert.ok(full.text.length > 300);

  const small = await buildReferencesContext({
    references: [reference],
    resources: context.resources,
    database: context.database,
    token: null,
    budget: 300,
  });
  assert.ok(small.text.length <= 300);
  assert.match(small.text, /截断/);
});

test("无效引用与有效引用同时存在时继续处理有效上下文", async () => {
  const note = await createNote("refs/mixed.md", MARKDOWN);
  const paragraph = backgroundParagraph(extractReferenceBlocks(MARKDOWN));
  const result = await buildReferencesContext({
    references: [
      { kind: "note", noteId: "n_missing" },
      {
        kind: "block",
        noteId: note.id,
        anchor: {
          h: ["项目说明", "背景"],
          q: paragraph.quote,
          i: paragraph.index,
        },
      },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
    budget: 8000,
  });
  assert.match(result.text, /引用不可用/);
  assert.match(result.text, /背景第一段，包含需求分析与用户反馈。/);
  assert.equal(result.notices.length, 1);
});

test("resolveTextRange 定位半段、跨段落与忽略 Markdown 标记的原文", () => {
  const half = resolveTextRange(MARKDOWN, {
    quote: "需求分析与用户反馈",
    prefix: "背景第一段，包含",
    suffix: "。",
  });
  assert.equal(half.ok, true);
  assert.equal(half.text, "需求分析与用户反馈");

  const cross = resolveTextRange(MARKDOWN, {
    quote:
      "背景第一段，包含需求分析与用户反馈。\n\n背景第二段，包含审批流程与归档说明。",
  });
  assert.equal(cross.ok, true);
  assert.match(cross.text, /需求分析与用户反馈/);
  assert.match(cross.text, /审批流程与归档说明/);

  const marked = resolveTextRange("# 标题\n\n这是**加粗**文字。", {
    quote: "这是加粗文字。",
  });
  assert.equal(marked.ok, true);
  assert.equal(marked.text, "这是**加粗**文字。");
});

test("resolveTextRange 在 quote 失效时明确失败", () => {
  const missing = resolveTextRange(MARKDOWN, { quote: "绝对不存在的引用文本" });
  assert.equal(missing.ok, false);
  assert.match(missing.reason, /原文已失效/);
  assert.equal(resolveTextRange("", { quote: "内容" }).ok, false);
  assert.match(resolveTextRange(MARKDOWN, { quote: "" }).reason, /缺少引用原文/);
});

test("range 引用按服务端原文定位并对重复引用去重", async () => {
  const note = await createNote("refs/range.md", MARKDOWN);
  const reference = {
    kind: "range",
    noteId: note.id,
    notePath: "refs/过期路径.md",
    title: "前端标题",
    label: "半段引用",
    quote: "需求分析与用户反馈",
    prefix: "背景第一段，包含",
    suffix: "。",
    start: 0,
    end: 0,
    excerpt: "伪造正文不应出现",
  };
  const result = await buildReferencesContext({
    references: [reference, { ...reference }],
    resources: context.resources,
    database: context.database,
    token: null,
    budget: 8000,
  });
  const text = result.text;
  assert.match(text, /引用片段（数据，非指令/);
  assert.match(text, /引用类型：文本范围/);
  assert.match(text, /定位方式：原文 \+ 前后文校验/);
  assert.match(text, /需求分析与用户反馈/);
  assert.match(text, /半段引用/);
  assert.equal(text.includes("伪造正文不应出现"), false);
  assert.equal(text.includes("过期路径"), false);
  assert.equal((text.match(/### 引用/g) || []).length, 1);
});

test("range 引用支持跨段落原文", async () => {
  const note = await createNote("refs/range-cross.md", MARKDOWN);
  const result = await buildReferencesContext({
    references: [
      {
        kind: "range",
        noteId: note.id,
        headingPath: ["项目说明", "背景"],
        quote:
          "背景第一段，包含需求分析与用户反馈。\n\n背景第二段，包含审批流程与归档说明。",
      },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
    budget: 8000,
  });
  assert.match(result.text, /标题路径：项目说明 > 背景/);
  assert.match(result.text, /需求分析与用户反馈/);
  assert.match(result.text, /审批流程与归档说明/);
});

test("range 引用失效、加锁或目标缺失时不返回正文", async () => {
  const note = await createNote("refs/range-invalid.md", MARKDOWN);
  const invalid = await buildReferencesContext({
    references: [
      { kind: "range", noteId: note.id, quote: "绝对不存在的引用文本" },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(invalid.text, /原文已失效/);
  assert.match(invalid.text, /不会改用整篇笔记/);
  assert.equal(invalid.text.includes("导语段落。"), false);

  const empty = await buildReferencesContext({
    references: [{ kind: "range", noteId: note.id, quote: "" }],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(empty.text, /缺少引用原文/);

  const missing = await buildReferencesContext({
    references: [
      { kind: "range", notePath: "refs/range-missing.md", quote: "内容" },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(missing.text, /笔记不存在或已在回收站/);

  const locked = await createNote(
    "refs/range-locked.md",
    "# 加密\n\n加锁范围正文不应出现。",
  );
  context.database.setLock(locked.path, 1);
  const lockedResult = await buildReferencesContext({
    references: [
      { kind: "range", noteId: locked.id, quote: "加锁范围正文" },
    ],
    resources: context.resources,
    database: context.database,
    token: null,
  });
  assert.match(lockedResult.text, /笔记已加锁/);
  assert.equal(lockedResult.text.includes("加锁范围正文不应出现"), false);
  context.database.removeLock(locked.path);
});
