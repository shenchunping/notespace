// AI 画布提案：三类画布生成、校验、围栏往返、文本绘图白名单与替换。

import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanvasFromProposal,
  describeProposal,
  normalizeProposal,
  replaceCanvasBlock,
} from "../../frontend/src/utils/ai-canvas-proposal.js";
import {
  decodeCanvasDocument,
  encodeCanvasDocument,
} from "../../frontend/src/utils/canvas/codec.js";
import { validateDocument } from "../../frontend/src/utils/canvas/schema.js";
import { createToolRegistry, executeTool } from "../../backend/ai/tools.mjs";

function fenceBody(markdown, language) {
  const match = new RegExp("```" + language + "\\n([\\s\\S]*?)\\n```").exec(markdown);
  assert.ok(match, `缺少 ${language} 围栏`);
  return match[1];
}

test("画板语义提案生成合法文档并可往返解码", () => {
  const result = buildCanvasFromProposal({
    kind: "board",
    title: "需求评审",
    nodes: [
      { key: "a", type: "shape", text: "需求分析", group: "第一阶段" },
      { key: "b", type: "sticky", text: "审批通过", group: "第一阶段" },
      { key: "c", type: "text", text: "补充说明" },
    ],
    edges: [
      { from: "a", to: "b", label: "提交评审" },
      { from: "b", to: "c" },
    ],
  });
  assert.equal(result.kind, "board");
  assert.match(result.markdown, /^```ns-board\n/);
  assert.ok(result.markdown.endsWith("\n```"));
  assert.equal(validateDocument("board", result.doc).ok, true);
  const body = fenceBody(result.markdown, "ns-board");
  const decoded = decodeCanvasDocument("board", body);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.doc.kind, "board");
  assert.equal(decoded.doc.nodes.filter((node) => node.type === "group").length, 1);
  assert.equal(encodeCanvasDocument("board", decoded.doc), body);
  assert.equal(result.summary.nodeCount, 3);
  assert.equal(result.summary.edgeCount, 2);
});

test("思维导图语义提案生成层级文档", () => {
  const result = buildCanvasFromProposal({
    kind: "mindmap",
    title: "需求分析导图",
    root: {
      id: "m1",
      text: "需求分析",
      children: [
        { id: "m2", text: "审批通过", note: "需要两天" },
        { id: "m3", text: "开始", children: [{ text: "结束" }] },
      ],
    },
    summaries: [{ nodeIds: ["m2"], text: "关键阶段" }],
    relationships: [{ fromId: "m2", toId: "m3", label: "依赖" }],
  });
  assert.equal(result.kind, "mindmap");
  assert.equal(validateDocument("mindmap", result.doc).ok, true);
  assert.equal(result.doc.root.text, "需求分析");
  assert.equal(result.doc.root.children.length, 2);
  assert.ok(result.summary.layoutBounds);
  const decoded = decodeCanvasDocument("mindmap", fenceBody(result.markdown, "ns-mindmap"));
  assert.equal(decoded.ok, true);
  assert.equal(decoded.doc.root.children[0].text, "审批通过");
});

test("流程图语义提案生成分支文档并保留未命名连线", () => {
  const result = buildCanvasFromProposal({
    kind: "flowchart",
    title: "审批流程",
    nodes: [
      { key: "s", shape: "start", text: "开始" },
      { key: "d", shape: "decision", text: "审批通过" },
      { key: "e", shape: "end", text: "结束" },
    ],
    edges: [
      { from: "s", to: "d" },
      { from: "d", to: "e", label: "通过" },
    ],
  });
  assert.equal(result.kind, "flowchart");
  assert.equal(validateDocument("flowchart", result.doc).ok, true);
  const decoded = decodeCanvasDocument("flowchart", fenceBody(result.markdown, "ns-flowchart"));
  assert.equal(decoded.ok, true);
  assert.equal(decoded.doc.edges[0].label, "");
  assert.equal(decoded.doc.nodes.find((node) => node.id === "f2").shape, "decision");
});

test("validateDocument 拒绝重复 ID 与悬空边", () => {
  const duplicate = validateDocument("board", {
    kind: "board",
    nodes: [
      { id: "n1", type: "shape", x: 0, y: 0, w: 80, h: 40 },
      { id: "n1", type: "shape", x: 0, y: 0, w: 80, h: 40 },
    ],
    edges: [],
  });
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.errors[0].message, /重复/);

  const dangling = validateDocument("flowchart", {
    kind: "flowchart",
    nodes: [{ id: "f1", type: "shape", shape: "process" }],
    edges: [{ from: { nodeId: "f1" }, to: { nodeId: "f2" } }],
  });
  assert.equal(dangling.ok, false);
  assert.match(dangling.errors[0].message, /终点节点不存在/);

  const mindmap = validateDocument("mindmap", {
    kind: "mindmap",
    root: { id: "m1", text: "根", children: [{ id: "m1", text: "重复" }] },
  });
  assert.equal(mindmap.ok, false);
  assert.match(mindmap.errors[0].message, /重复/);
});

test("非法、超限与重复 key 提案被拒绝", () => {
  assert.throws(
    () =>
      normalizeProposal({
        kind: "board",
        nodes: [
          { key: "a", type: "shape", text: "一" },
          { key: "a", type: "shape", text: "二" },
        ],
      }),
    /key 重复/,
  );
  assert.throws(
    () =>
      normalizeProposal({
        kind: "board",
        nodes: [{ key: "a", type: "shape", text: "一" }],
        edges: [{ from: "a", to: "missing" }],
      }),
    /终点不存在/,
  );
  assert.throws(
    () =>
      normalizeProposal({
        kind: "flowchart",
        nodes: [{ key: "a", shape: "unknown-shape", text: "一" }],
      }),
    /不支持的流程图节点形状/,
  );
  const many = Array.from({ length: 201 }, (_value, index) => ({
    key: `n${index}`,
    type: "shape",
    text: `节点 ${index}`,
  }));
  assert.throws(
    () => normalizeProposal({ kind: "board", nodes: many }),
    /超过 200 个上限/,
  );
  assert.throws(
    () =>
      normalizeProposal({
        kind: "mermaid",
        source: "x".repeat(200 * 1024 + 1),
      }),
    /超过/,
  );
  assert.throws(
    () => normalizeProposal({ kind: "mermaid", source: "包含 ``` 的源码" }),
    /不能包含/,
  );
  assert.throws(
    () => normalizeProposal({ kind: "text-diagram", language: "unknown", source: "x" }),
    /不支持的文本绘图语言/,
  );
});

test("文本绘图白名单生成闭合围栏", () => {
  const cases = [
    { proposal: { kind: "mermaid", source: "flowchart TD\n  A-->B" }, fence: "mermaid" },
    { proposal: { kind: "plantuml", source: "@startuml\nA -> B\n@enduml" }, fence: "plantuml" },
    { proposal: { kind: "graphviz", source: "digraph { A -> B }" }, fence: "dot" },
    { proposal: { kind: "flowchartjs", source: "st=>start: 开始\nop=>operation: 审批\nst->op" }, fence: "flowchart" },
  ];
  for (const item of cases) {
    const result = buildCanvasFromProposal(item.proposal);
    assert.equal(result.kind, "text-diagram");
    assert.match(result.markdown, new RegExp("^```" + item.fence + "\\n"));
    assert.ok(result.markdown.endsWith("\n```"));
    assert.equal(fenceBody(result.markdown, item.fence), item.proposal.source);
    assert.equal(result.summary.language.length > 0, true);
  }
});

test("describeProposal 返回预览摘要", () => {
  const summary = describeProposal({
    kind: "mindmap",
    title: "预览",
    root: { text: "根", children: [{ text: "子" }] },
  });
  assert.equal(summary.kind, "mindmap");
  assert.equal(summary.nodeCount, 2);
  assert.deepEqual(summary.nodes, ["根", "子"]);
});

test("画板提案缺省 key 时按节点文本连线", () => {
  const result = buildCanvasFromProposal({
    kind: "board",
    title: "Type 列对应关系",
    nodes: [
      { text: "Type 列" },
      { text: "const", type: "shape" },
      { text: "主键相等查询，最多返回1行数据", type: "text" },
    ],
    edges: [{ from: "const", to: "主键相等查询，最多返回1行数据" }],
  });
  assert.equal(validateDocument("board", result.doc).ok, true);
  assert.equal(result.doc.edges[0].from.nodeId, "b2");
  assert.equal(result.doc.edges[0].to.nodeId, "b3");
  assert.equal(describeProposal({
    kind: "board",
    title: "Type 列对应关系",
    nodes: [{ text: "Type 列" }, { text: "const" }],
    edges: [{ from: "const", to: "Type 列" }],
  }).nodeCount, 2);
});

test("流程图提案缺省 key 时按节点文本连线", () => {
  const result = buildCanvasFromProposal({
    kind: "flowchart",
    title: "审批流程",
    nodes: [
      { text: "开始", shape: "start" },
      { text: "审批", shape: "decision" },
      { text: "结束", shape: "end" },
    ],
    edges: [
      { from: "开始", to: "审批" },
      { from: "审批", to: "结束", label: "通过" },
    ],
  });
  assert.equal(validateDocument("flowchart", result.doc).ok, true);
  assert.equal(result.doc.edges.length, 2);
  assert.equal(result.doc.edges[1].label, "通过");
});

test("节点文本重复时自动生成不冲突的键", () => {
  const result = buildCanvasFromProposal({
    kind: "board",
    title: "重复文本",
    nodes: [{ text: "同名" }, { text: "同名" }, { text: "其他", type: "text" }],
    edges: [{ from: "同名", to: "其他" }],
  });
  assert.equal(validateDocument("board", result.doc).ok, true);
  assert.equal(result.doc.nodes.length, 3);
  assert.equal(new Set(result.doc.nodes.map((node) => node.id)).size, 3);
});

test("propose_create_canvas 透传思维导图 nodes", async () => {
  const result = await executeTool(createToolRegistry(), "propose_create_canvas", {
    kind: "mindmap",
    title: "导图",
    nodes: [
      { id: "a", text: "根" },
      { id: "b", text: "子", parentId: "a" },
    ],
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.proposal.payload.nodes.length, 2);
});

test("画板泳道提案生成泳道与泳道内卡片", () => {
  const result = buildCanvasFromProposal({
    kind: "board",
    title: "Type 泳道",
    nodes: [
      {
        text: "const · 最高",
        type: "sticky",
        note: "最高效",
        children: [{ text: "例子：SELECT * FROM t WHERE id = 1", type: "sticky" }],
      },
      {
        text: "eq_ref · 高",
        children: [{ text: "例子：主键关联查询" }],
      },
      { text: "说明：自上而下效率递减", type: "text" },
    ],
  });
  assert.equal(validateDocument("board", result.doc).ok, true);
  const lanes = result.doc.nodes.filter((node) => node.type === "lane");
  assert.equal(lanes.length, 2);
  assert.equal(lanes[0].shape, "laneH");
  assert.equal(lanes[0].text, "const · 最高");
  assert.ok(lanes[1].y > lanes[0].y);
  const cards = result.doc.nodes.filter((node) => node.parentId === lanes[0].id);
  assert.equal(cards.length, 1);
  assert.ok(cards[0].x >= lanes[0].x && cards[0].y >= lanes[0].y);
  assert.ok(cards[0].x + cards[0].w <= lanes[0].x + lanes[0].w);
  assert.ok(cards[0].y + cards[0].h <= lanes[0].y + lanes[0].h);
  assert.equal(describeProposal({
    kind: "board",
    title: "泳道",
    nodes: [{ text: "泳道 A", children: [{ text: "卡片" }] }],
  }).nodeCount, 2);
});

test("4 条以上泳道按 3 列网格排布且互不重叠", () => {
  const nodes = Array.from({ length: 9 }, (_, index) => ({
    text: `泳道 ${index + 1}`,
    children: [{ text: `卡片 ${index + 1}` }],
  }));
  const result = buildCanvasFromProposal({ kind: "board", title: "网格泳道", nodes });
  assert.equal(validateDocument("board", result.doc).ok, true);
  const lanes = result.doc.nodes.filter((node) => node.type === "lane");
  assert.equal(lanes.length, 9);
  assert.equal(new Set(lanes.map((lane) => lane.x)).size, 3);
  assert.equal(new Set(lanes.map((lane) => lane.y)).size, 3);
  for (let i = 0; i < lanes.length; i += 1) {
    for (let j = i + 1; j < lanes.length; j += 1) {
      const a = lanes[i];
      const b = lanes[j];
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.equal(overlap, false, `泳道 ${i + 1} 与 ${j + 1} 不应重叠`);
    }
  }
});

test("画板泳道内不允许再次嵌套", () => {
  assert.throws(
    () => normalizeProposal({
      kind: "board",
      nodes: [{ text: "泳道", children: [{ text: "卡片", children: [{ text: "更深" }] }] }],
    }),
    /嵌套/,
  );
});

test("replaceCanvasBlock 按围栏顺序替换并保留前后正文", () => {
  const board = buildCanvasFromProposal({
    kind: "board",
    title: "旧画板",
    nodes: [{ key: "a", type: "shape", text: "旧节点" }],
  });
  const mermaid = buildCanvasFromProposal({
    kind: "mermaid",
    source: "flowchart TD\n  A-->B",
  });
  const markdown = `前言\n\n${board.markdown}\n\n中间正文\n\n${mermaid.markdown}\n\n结尾`;
  const replacement = buildCanvasFromProposal({
    kind: "flowchart",
    title: "新流程",
    nodes: [
      { key: "s", shape: "start", text: "开始" },
      { key: "e", shape: "end", text: "结束" },
    ],
    edges: [{ from: "s", to: "e" }],
  });
  const next = replaceCanvasBlock(markdown, 1, replacement.markdown);
  assert.ok(next.includes("前言"));
  assert.ok(next.includes("中间正文"));
  assert.ok(next.includes("结尾"));
  assert.ok(next.includes(replacement.markdown));
  assert.equal(next.includes(mermaid.markdown), false);
  assert.ok(next.includes(board.markdown));
  assert.throws(() => replaceCanvasBlock(markdown, 2, replacement.markdown), /画布块不存在/);
  assert.throws(() => replaceCanvasBlock(markdown, -1, replacement.markdown), /非负整数/);
  assert.throws(() => replaceCanvasBlock(markdown, 0, ""), /不能为空/);
});
