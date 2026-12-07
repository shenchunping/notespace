// 笔记章节分页与通读摘要：直接执行工具，不启动服务。

import assert from "node:assert/strict";
import test from "node:test";
import { TOOLS } from "../../backend/ai/tools.mjs";

function tool(name) {
  const found = TOOLS.find((item) => item.name === name);
  assert.ok(found, `缺少工具 ${name}`);
  return found;
}

function contextFor(content, noteSummarizer) {
  const note = {
    id: "n_reading",
    path: "测试/长文.md",
    title: "长文",
    modified: 123,
    content,
  };
  return {
    token: "token",
    resources: { getNote: async () => note },
    noteSummarizer,
  };
}

const canvasJson = JSON.stringify({ nodes: [{ text: "画布秘密" }] });

test("read_note 默认折叠画布并返回大纲，分页返回准确区间与续读位置", async () => {
  const content = [
    "前言内容",
    "```ns-board",
    canvasJson,
    "```",
    "# 第一章",
    "长文内容。".repeat(5000),
    "## 第二节",
    "结尾内容。",
  ].join("\n");
  const ctx = contextFor(content);
  const execute = tool("read_note").execute;

  const full = await execute({ path: "测试/长文.md", limit: 40000 }, ctx);
  assert.ok(full.total > 20 * 1024);
  assert.ok(full.total < 40000);
  assert.equal(full.content.length, full.total);
  assert.equal(full.nextOffset, null);
  assert.equal(full.truncated, false);
  assert.equal(full.content.includes("画布秘密"), false);
  assert.match(full.content, /画布内容约 \d+ 字符，已省略/);

  const initial = await execute({ path: "测试/长文.md" }, ctx);
  assert.equal(initial.total, full.total);
  assert.equal(initial.content, full.content.slice(0, 20000));
  assert.equal(initial.nextOffset, 20000);
  assert.equal(initial.truncated, true);
  assert.equal(initial.section, null);
  assert.deepEqual(
    initial.outline.map((heading) => heading.text),
    ["第一章", "第二节"],
  );
  assert.equal(initial.content.includes("画布秘密"), false);

  const page = await execute(
    { path: "测试/长文.md", offset: 19, limit: 137 },
    ctx,
  );
  assert.equal(page.content, full.content.slice(19, 156));
  assert.equal(page.total, full.total);
  assert.equal(page.nextOffset, 156);
  assert.equal(page.truncated, true);

  const last = await execute(
    { path: "测试/长文.md", offset: initial.nextOffset },
    ctx,
  );
  assert.equal(last.content, full.content.slice(initial.nextOffset));
  assert.equal(last.nextOffset, null);
  assert.equal(last.truncated, false);
});

test("read_note 优先精确匹配标题，支持模糊匹配并对缺失标题报错", async () => {
  const content = [
    "前置内容",
    "# Alpha",
    "第一章正文",
    "```md",
    "# 伪标题",
    "```",
    "    # 缩进标题",
    "## Beta Details",
    "第二章正文",
    "# Alphabet",
    "后缀正文",
  ].join("\n");
  const ctx = contextFor(content);
  const execute = tool("read_note").execute;

  const exact = await execute({ path: "测试/长文.md", heading: "Alpha" }, ctx);
  assert.equal(exact.section, "Alpha");
  assert.ok(exact.content.startsWith("# Alpha\n"));
  assert.match(exact.content, /# 伪标题/);
  assert.match(exact.content, /# 缩进标题/);
  assert.equal(exact.content.includes("第二章正文"), false);
  assert.equal(exact.content.includes("后缀正文"), false);
  assert.equal(exact.total, exact.content.length);
  assert.equal(exact.nextOffset, null);

  const fuzzy = await execute({ path: "测试/长文.md", heading: "beta" }, ctx);
  assert.equal(fuzzy.section, "Beta Details");
  assert.match(fuzzy.content, /第二章正文/);
  await assert.rejects(
    execute({ path: "测试/长文.md", heading: "不存在" }, ctx),
    /未找到标题：不存在/,
  );
});

test("summarize_note 按有效章节提炼，过滤短章节且不发送画布 JSON", async () => {
  const content = [
    "前言部分包含足够长度的内容，用于验证无标题段落也会参与全文通读。",
    "# 短",
    "   ",
    "# 第一章",
    "第一章正文包含需要提炼的关键事实、结论以及足够的上下文信息。",
    "```ns-board",
    canvasJson,
    "```",
    "# 第二章",
    "第二章正文同样包含足够长度的内容，应独立调用模型生成章节摘要。",
  ].join("\n");
  const calls = [];
  const ctx = contextFor(content, async (input) => {
    calls.push(input);
    return `要点：${input.heading || "前言"}`;
  });

  const result = await tool("summarize_note").execute(
    { path: "测试/长文.md" },
    ctx,
  );
  assert.equal(result.id, "n_reading");
  assert.equal(result.sectionCount, 3);
  assert.deepEqual(result.sections, [
    { heading: "", summary: "要点：前言" },
    { heading: "第一章", summary: "要点：第一章" },
    { heading: "第二章", summary: "要点：第二章" },
  ]);
  assert.equal(result.note, "已按章节提炼，可据此汇总全文");
  assert.deepEqual(
    calls.map((call) => call.heading),
    ["", "第一章", "第二章"],
  );
  assert.ok(calls.every((call) => call.title === "长文"));
  assert.ok(calls.every((call) => !call.content.includes("画布秘密")));
  assert.ok(calls.some((call) => call.content.includes("已省略")));
});

test("summarize_note 将长章节切成 8000 字符块，并拒绝超过 32 块的笔记", async () => {
  const calls = [];
  const longContext = contextFor(`# 长章节\n${"甲".repeat(8010)}`, async (input) => {
    calls.push(input);
    return "摘要";
  });
  const result = await tool("summarize_note").execute(
    { path: "测试/长文.md" },
    longContext,
  );
  assert.equal(result.sectionCount, 2);
  assert.deepEqual(
    result.sections.map((section) => section.heading),
    ["长章节", "长章节"],
  );
  assert.equal(calls[0].content.length, 8000);
  assert.ok(calls[1].content.length > 0 && calls[1].content.length < 8000);

  const oversized = Array.from(
    { length: 33 },
    (_, index) => `# 章节${index}\n这是用于验证章节数量限制的正文内容，长度足够。`,
  ).join("\n");
  let callCount = 0;
  await assert.rejects(
    tool("summarize_note").execute(
      { path: "测试/长文.md" },
      contextFor(oversized, async () => {
        callCount += 1;
        return "摘要";
      }),
    ),
    /笔记过长，请先用 read_note 按章节读取/,
  );
  assert.equal(callCount, 0);
});

test("summarize_note 任一章节失败时终止并返回章节信息", async () => {
  const content = [
    "# 第一章",
    "第一章正文包含足够长度的内容，确保该章节不会被通读工具过滤。",
    "# 第二章",
    "第二章正文包含足够长度的内容，模拟当前模型调用失败时的错误处理。",
    "# 第三章",
    "第三章正文包含足够长度的内容，前一章失败后不应继续调用模型。",
  ].join("\n");
  const headings = [];
  await assert.rejects(
    tool("summarize_note").execute(
      { path: "测试/长文.md" },
      contextFor(content, async ({ heading }) => {
        headings.push(heading);
        if (heading === "第二章") throw Error("模型不可用");
        return "摘要";
      }),
    ),
    /第二章.*模型不可用/,
  );
  assert.deepEqual(headings, ["第一章", "第二章"]);
});
