// AI 绘图全场景回归：画板/泳道、流程图、思维导图、文本绘图与工具透传。

import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanvasFromProposal,
  normalizeProposal,
} from "../../frontend/src/utils/ai-canvas-proposal.js";
import { validateDocument } from "../../frontend/src/utils/canvas/schema.js";
import { createToolRegistry, executeTool } from "../../backend/ai/tools.mjs";

function buildValid(proposal) {
  const result = buildCanvasFromProposal(proposal);
  assert.equal(validateDocument(result.kind, result.doc).ok, true);
  return result;
}

test("画板：分组、连线标签与节点归属", () => {
  const { doc } = buildValid({
    kind: "board",
    title: "需求评审",
    nodes: [
      { key: "a", type: "shape", text: "需求分析", group: "阶段一" },
      { key: "b", type: "sticky", text: "评审通过", group: "阶段一" },
      { key: "c", type: "text", text: "补充说明" },
    ],
    edges: [
      { from: "a", to: "b", label: "提交" },
      { from: "b", to: "c" },
    ],
  });
  const groups = doc.nodes.filter((node) => node.type === "group");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].text, "阶段一");
  const grouped = doc.nodes.filter((node) => node.parentId === groups[0].id);
  assert.equal(grouped.length, 2);
  assert.equal(doc.edges[0].label, "提交");
});

test("画板：vertical 泳道水平排列且卡片纵向排布", () => {
  const { doc } = buildValid({
    kind: "board",
    title: "纵向泳道",
    nodes: [
      { text: "泳道 A", orientation: "vertical", children: [{ text: "卡 A1" }, { text: "卡 A2" }] },
      { text: "泳道 B", orientation: "vertical", children: [{ text: "卡 B1" }] },
    ],
  });
  const lanes = doc.nodes.filter((node) => node.type === "lane");
  assert.equal(lanes.length, 2);
  assert.equal(lanes[0].shape, "laneV");
  assert.ok(lanes[1].x > lanes[0].x);
  assert.equal(lanes[0].y, lanes[1].y);
  const cards = doc.nodes.filter((node) => node.parentId === lanes[0].id);
  assert.equal(cards.length, 2);
  assert.ok(cards[1].y > cards[0].y);
});

test("画板：泳道放 6 张卡自动换行且不越界", () => {
  const { doc } = buildValid({
    kind: "board",
    title: "多卡片泳道",
    nodes: [
      {
        text: "泳道",
        children: Array.from({ length: 6 }, (_, index) => ({ text: `卡片 ${index + 1}` })),
      },
    ],
  });
  const lane = doc.nodes.find((node) => node.type === "lane");
  const cards = doc.nodes.filter((node) => node.parentId === lane.id);
  assert.equal(cards.length, 6);
  for (const card of cards) {
    assert.ok(card.x >= lane.x && card.x + card.w <= lane.x + lane.w);
    assert.ok(card.y >= lane.y && card.y + card.h <= lane.y + lane.h);
  }
  assert.ok(new Set(cards.map((card) => card.y)).size >= 2, "应换行");
});

test("画板：note 合并进卡片文本", () => {
  const { doc, summary } = buildValid({
    kind: "board",
    title: "note",
    nodes: [{ text: "const", type: "sticky", note: "最高效" }],
  });
  assert.equal(doc.nodes[0].text, "const\n最高效");
  assert.equal(summary.nodeCount, 1);
});

test("画板：重复 key、悬空边、非法类型与嵌套泳道报错", () => {
  assert.throws(
    () => normalizeProposal({ kind: "board", nodes: [{ key: "a", text: "一" }, { key: "a", text: "二" }] }),
    /key 重复/,
  );
  assert.throws(
    () => normalizeProposal({ kind: "board", nodes: [{ text: "A" }], edges: [{ from: "A", to: "B" }] }),
    /终点不存在/,
  );
  assert.throws(
    () => normalizeProposal({ kind: "board", nodes: [{ text: "A", type: "image" }] }),
    /不支持/,
  );
  assert.throws(
    () =>
      normalizeProposal({
        kind: "board",
        nodes: [{ text: "泳道", children: [{ text: "卡", children: [{ text: "更深" }] }] }],
      }),
    /嵌套/,
  );
});

test("画板：超过节点上限报错", () => {
  const nodes = Array.from({ length: 201 }, (_, index) => ({ text: `节点 ${index}` }));
  assert.throws(() => normalizeProposal({ kind: "board", nodes }), /上限/);
});

test("流程图：全部形状别名、标签、环与孤立节点", () => {
  const shapes = ["start", "end", "process", "decision", "io", "database", "document"];
  const nodes = shapes.map((shape, index) => ({ text: `节点${index}`, shape }));
  const edges = [
    { from: "节点0", to: "节点1", label: "开始" },
    { from: "节点1", to: "节点2" },
    { from: "节点2", to: "节点3" },
    { from: "节点3", to: "节点4" },
    { from: "节点4", to: "节点5" },
    { from: "节点5", to: "节点6", label: "重试" },
    { from: "节点6", to: "节点1", label: "回环" },
  ];
  const { doc } = buildValid({ kind: "flowchart", title: "流程", nodes, edges });
  assert.equal(doc.nodes.length, 7);
  assert.equal(doc.edges.length, 7);
  assert.equal(doc.edges[0].label, "开始");
  assert.equal(doc.nodes[0].shape, "start-end");
  assert.equal(doc.nodes[4].shape, "data");
  assert.equal(doc.nodes[5].shape, "database");
  assert.equal(doc.nodes[6].shape, "document");
});

test("流程图：未知形状、空节点与非法连线报错", () => {
  assert.throws(
    () => normalizeProposal({ kind: "flowchart", nodes: [{ text: "A", shape: "hexagon" }] }),
    /形状/,
  );
  assert.throws(() => normalizeProposal({ kind: "flowchart", nodes: [] }), /至少需要一个节点/);
  assert.throws(
    () => normalizeProposal({ kind: "flowchart", nodes: [{ text: "A" }], edges: [{ from: "A", to: "B" }] }),
    /终点不存在/,
  );
});

test("思维导图：root 深层树", () => {
  const { doc, summary } = buildValid({
    kind: "mindmap",
    title: "导图",
    root: {
      text: "根",
      children: [{ text: "分支1", children: [{ text: "叶子" }] }, { text: "分支2" }],
    },
  });
  assert.equal(summary.nodeCount, 4);
  assert.equal(doc.root.children.length, 2);
  assert.equal(doc.root.children[0].children.length, 1);
});

test("思维导图：nodes + parentId、summaries 与 relationships", () => {
  const { doc } = buildValid({
    kind: "mindmap",
    title: "导图",
    nodes: [
      { id: "a", text: "根" },
      { id: "b", text: "子1", parentId: "a" },
      { id: "c", text: "子2", parentId: "a" },
    ],
    summaries: [{ nodeIds: ["b", "c"], text: "汇总" }],
    relationships: [{ fromId: "b", toId: "c", label: "关联" }],
  });
  assert.equal(doc.summaries.length, 1);
  assert.equal(doc.relationships.length, 1);
  assert.equal(doc.relationships[0].label, "关联");
});

test("思维导图：非法 parentId、root 与 nodes 混用、浮动节点报错", () => {
  assert.throws(
    () => normalizeProposal({ kind: "mindmap", nodes: [{ id: "b", text: "子", parentId: "missing" }] }),
    /父节点|不存在/,
  );
  assert.throws(
    () => normalizeProposal({ kind: "mindmap", root: { text: "根" }, nodes: [{ text: "子" }] }),
    /不能同时/,
  );
  assert.throws(
    () => normalizeProposal({ kind: "mindmap", root: { text: "根" }, floating: [{ text: "浮动" }] }),
    /浮动/,
  );
});

test("文本绘图：四种语言围栏闭合且内容一致", () => {
  const cases = [
    ["mermaid", "flowchart TD\n  A-->B", "mermaid"],
    ["plantuml", "@startuml\nA -> B\n@enduml", "plantuml"],
    ["graphviz", "digraph { A -> B }", "dot"],
    ["flowchartjs", "st=>start: 开始\nop=>operation: 审批\nst->op", "flowchart"],
  ];
  for (const [kind, source, fence] of cases) {
    const result = buildCanvasFromProposal({ kind, source });
    assert.equal(result.kind, "text-diagram");
    assert.equal(result.markdown, "```" + fence + "\n" + source + "\n```");
  }
});

test("文本绘图：未知语言、空源码与包含围栏的源码报错", () => {
  assert.throws(
    () => normalizeProposal({ kind: "text-diagram", language: "unknown", source: "x" }),
    /不支持/,
  );
  assert.throws(() => normalizeProposal({ kind: "mermaid", source: "   " }), /不能为空/);
  assert.throws(
    () => normalizeProposal({ kind: "mermaid", source: "flowchart TD\n```\nA" }),
    /不能包含/,
  );
});

test("工具：propose_create_canvas 透传三种类型并拒绝非法类型", async () => {
  const registry = createToolRegistry();
  const payloads = {
    board: { kind: "board", title: "画板", nodes: [{ text: "A" }], edges: [] },
    mindmap: { kind: "mindmap", title: "导图", nodes: [{ id: "a", text: "根" }] },
    flowchart: { kind: "flowchart", title: "流程", nodes: [{ text: "A", shape: "start" }] },
  };
  for (const kind of Object.keys(payloads)) {
    const result = await executeTool(registry, "propose_create_canvas", payloads[kind]);
    assert.equal(result.ok, true);
    assert.equal(result.data.proposal.payload.kind, kind);
  }
  const invalid = await executeTool(registry, "propose_create_canvas", {
    kind: "mermaid",
    title: "文本图",
    source: "A-->B",
  });
  assert.equal(invalid.ok, false);
  assert.match(invalid.error, /只支持/);
});
