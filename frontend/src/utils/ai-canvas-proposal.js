// AI 画布提案：把 Agent 的语义结构转换为合法画布文档与 Markdown 围栏。
// 仅依赖画布内核纯函数，可同时被浏览器与 Node 测试导入。

import {
  CANVAS_LANGUAGES,
  GRID_SIZE,
  MINDMAP_THEMES,
  STICKY_COLORS,
  canvasDefinition,
  canvasLabelOf
} from "./canvas/constants.js";
import {
  MINDMAP_LAYOUTS,
  createBoardDoc,
  createFlowchartDoc,
  createMindmapDoc,
  validateDocument
} from "./canvas/schema.js";
import { checkCanvasLimits, decodeCanvasDocument, encodeCanvasDocument } from "./canvas/codec.js";
import { layoutMindmap } from "./canvas/layout.js";

const MAX_NODES = 200;
const MAX_EDGES = 400;
const MAX_TITLE_LENGTH = 120;
const MAX_NODE_TEXT_LENGTH = 500;
const MAX_NOTE_LENGTH = 1000;
const MAX_EDGE_LABEL_LENGTH = 200;
const MAX_GROUP_NAME_LENGTH = 120;
const MAX_SOURCE_LENGTH = 200 * 1024;
const MAX_SUMMARIES = 50;
const MAX_RELATIONSHIPS = 200;
const PREVIEW_NODE_LIMIT = 5;

const BOARD_NODE_TYPES = {
  shape: "shape",
  text: "text",
  sticky: "sticky",
  lane: "lane"
};

const BOARD_NODE_SIZES = {
  shape: { w: 180, h: 80 },
  text: { w: 200, h: 64 },
  sticky: { w: 160, h: 120 }
};

const BOARD_COLUMNS = 3;
const BOARD_CELL_WIDTH = 260;
const BOARD_CELL_HEIGHT = 190;
const BOARD_MARGIN = 40;
const BOARD_GROUP_PADDING = 20;
const BOARD_GROUP_HEADER = 28;

// 泳道布局：泳道头 32px，内部卡片按 3 列网格排列。
const BOARD_LANE_HEADER = 32;
const BOARD_LANE_PADDING = 20;
const BOARD_LANE_CELL_WIDTH = 260;
const BOARD_LANE_CELL_HEIGHT = 160;
const BOARD_LANE_GAP = 24;
const BOARD_LANE_MIN_WIDTH = 300;
const BOARD_LANE_MIN_HEIGHT = 120;
const BOARD_LANE_MAX_CHILDREN = 40;

// 语义形状映射到 shapes.js 中真实存在的形状 id。
const FLOWCHART_SHAPE_ALIASES = {
  start: "start-end",
  end: "start-end",
  "start-end": "start-end",
  terminal: "start-end",
  process: "process",
  step: "process",
  action: "process",
  task: "process",
  decision: "decision",
  condition: "decision",
  branch: "decision",
  io: "data",
  input: "data",
  output: "data",
  "input-output": "data",
  data: "data",
  database: "database",
  db: "database",
  storage: "database",
  store: "database",
  document: "document",
  doc: "document",
  container: "container-box",
  group: "container-box",
  box: "container-box",
  "container-box": "container-box",
  note: "note",
  comment: "note",
  annotation: "note",
  subroutine: "subroutine",
  subprocess: "subroutine"
};

const FLOWCHART_NODE_SIZES = {
  "start-end": { w: 150, h: 56 },
  process: { w: 170, h: 72 },
  decision: { w: 170, h: 110 },
  data: { w: 170, h: 80 },
  database: { w: 150, h: 110 },
  document: { w: 170, h: 86 },
  "container-box": { w: 260, h: 150 },
  note: { w: 170, h: 80 },
  subroutine: { w: 170, h: 80 }
};

const FLOW_LAYER_GAP = 70;
const FLOW_NODE_GAP = 64;
const FLOW_MARGIN = 40;

// 文本绘图语言白名单，与 frontend/src/utils/diagrams.js 的别名保持一致。
// 这里不直接引入 diagrams.js：它依赖 Vue、localStorage 与浏览器 DOM。
const TEXT_LANGUAGE_ALIASES = {
  mermaid: "mermaid",
  plantuml: "plantuml",
  flowchart: "flowchart",
  dot: "graphviz",
  graphviz: "graphviz"
};

const DIAGRAM_SHORTHANDS = {
  mermaid: "mermaid",
  plantuml: "plantuml",
  graphviz: "graphviz",
  flowchartjs: "flowchart"
};

const DIAGRAM_LABELS = {
  mermaid: "Mermaid",
  plantuml: "PlantUML",
  flowchart: "Flowchart.js",
  graphviz: "Graphviz"
};

// 生成围栏时使用的语言标识：Graphviz 沿用习惯的 dot。
const DIAGRAM_FENCE_LANGUAGES = {
  mermaid: "mermaid",
  plantuml: "plantuml",
  flowchart: "flowchart",
  graphviz: "dot"
};

// 识别已有绘图块时覆盖 diagrams.js 支持的全部别名。
const DIAGRAM_FENCE_NAMES = new Set([
  "mermaid",
  "plantuml",
  "puml",
  "flowchart",
  "flow",
  "graphviz",
  "dot"
]);

const CANVAS_FENCE_NAMES = new Set(CANVAS_LANGUAGES.map(item => item.language));

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function snapToGrid(value) {
  const size = Number(GRID_SIZE) || 8;
  return Math.round(Number(value) / size) * size;
}

function readText(value, path, options = {}) {
  const { required = false, max = Infinity, fallback = "" } = options;
  if (value === undefined || value === null) {
    if (required) throw new Error(`${path}不能为空`);
    return fallback;
  }
  if (typeof value !== "string") throw new Error(`${path}必须是字符串`);
  const text = value.trim();
  if (required && !text) throw new Error(`${path}不能为空`);
  if (text.length > max) throw new Error(`${path}超过 ${max} 个字符`);
  return text || fallback;
}

function readArray(value, path) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${path}必须是数组`);
  return value;
}

function readOptions(value, allowed, path, fallback) {
  const text = readText(value, path, { max: 40 });
  if (!text) return fallback;
  const key = text.toLowerCase();
  if (!allowed.includes(key)) throw new Error(`${path}不支持：${text}`);
  return key;
}

function readTitle(value, kind) {
  return readText(value, "title", {
    max: MAX_TITLE_LENGTH,
    fallback: canvasDefinition(kind)?.defaultTitle || "画布"
  });
}

function createSequence(prefix) {
  let count = 0;
  return () => `${prefix}${++count}`;
}

function buildFence(language, body) {
  return "```" + language + "\n" + body + "\n```";
}

// 扫描围栏，返回语言、内容与字符区间；未闭合的围栏延伸到文末。
function scanFences(markdown) {
  const text = String(markdown ?? "");
  const lines = [];
  let offset = 0;
  while (offset <= text.length) {
    const next = text.indexOf("\n", offset);
    if (next === -1) {
      lines.push({ start: offset, end: text.length, text: text.slice(offset) });
      break;
    }
    lines.push({ start: offset, end: next, text: text.slice(offset, next) });
    offset = next + 1;
  }
  const blocks = [];
  for (let index = 0; index < lines.length; index += 1) {
    const open = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(lines[index].text);
    if (!open) continue;
    const marker = open[2];
    const info = open[3].trim();
    const language = (info.split(/\s+/)[0] || "").toLowerCase();
    const contentLines = [];
    let end = text.length;
    let closed = false;
    let cursor = index + 1;
    for (; cursor < lines.length; cursor += 1) {
      const close = /^( {0,3})(`{3,}|~{3,})[ \t]*$/.exec(lines[cursor].text);
      if (close && close[2][0] === marker[0] && close[2].length >= marker.length) {
        end = lines[cursor].end;
        closed = true;
        break;
      }
      contentLines.push(lines[cursor].text);
    }
    const contentStart = index + 1 < lines.length ? lines[index + 1].start : text.length;
    const contentEnd = closed && contentLines.length ? lines[cursor - 1].end : contentStart;
    blocks.push({
      language,
      start: lines[index].start,
      end,
      closed,
      content: text.slice(contentStart, contentEnd)
    });
    index = closed ? cursor : lines.length;
  }
  return blocks;
}

function assertSingleFence(markdown, language, body) {
  const blocks = scanFences(markdown);
  if (blocks.length !== 1) throw new Error("生成的围栏数量不正确");
  const block = blocks[0];
  if (!block.closed) throw new Error("生成的围栏未闭合");
  if (block.language !== language) throw new Error("生成的围栏语言不正确");
  if (block.content !== body) throw new Error("生成的围栏内容与源码不一致");
}

function isProposalFence(language) {
  return CANVAS_FENCE_NAMES.has(language) || DIAGRAM_FENCE_NAMES.has(language);
}

/* ---------------- 提案归一化 ---------------- */

function normalizeTextDiagram(input) {
  const languageInput = readText(input.language, "language", { required: true, max: 40 }).toLowerCase();
  const language = TEXT_LANGUAGE_ALIASES[languageInput];
  if (!language) throw new Error(`不支持的文本绘图语言：${languageInput}`);
  const source = readText(input.source, "source", { required: true, max: MAX_SOURCE_LENGTH });
  if (source.includes("```")) throw new Error("文本绘图源码不能包含 ```，否则会破坏围栏闭合");
  const title = readText(input.title, "title", {
    max: MAX_TITLE_LENGTH,
    fallback: DIAGRAM_LABELS[language]
  });
  return { kind: "text-diagram", language, title, source };
}

function normalizeMindTree(raw, path, ctx, fallbackText, isRoot) {
  if (!isPlainObject(raw)) throw new Error(`${path}必须是对象`);
  ctx.count += 1;
  if (ctx.count > MAX_NODES) throw new Error(`思维导图节点超过 ${MAX_NODES} 个上限`);
  const id = ctx.nextId();
  if (typeof raw.id === "string" && raw.id.trim()) {
    const sourceId = raw.id.trim();
    if (ctx.idMap.has(sourceId)) throw new Error(`思维导图节点 id 重复：${sourceId}`);
    ctx.idMap.set(sourceId, id);
  }
  let text = readText(raw.text, `${path}.text`, { max: MAX_NODE_TEXT_LENGTH });
  if (!text) {
    if (!isRoot) throw new Error(`${path}.text不能为空`);
    text = fallbackText || "中心主题";
  }
  const note = readText(raw.note, `${path}.note`, { max: MAX_NOTE_LENGTH });
  const children = readArray(raw.children, `${path}.children`).map((child, index) =>
    normalizeMindTree(child, `${path}.children[${index}]`, ctx, "", false)
  );
  return { id, text, note, children };
}

function buildMindTreeFromNodes(raw, title, ctx) {
  const list = readArray(raw, "nodes");
  if (!list.length) throw new Error("思维导图 nodes 不能为空");
  if (list.length > MAX_NODES) throw new Error(`思维导图节点超过 ${MAX_NODES} 个上限`);
  const items = list.map((item, index) => {
    if (!isPlainObject(item)) throw new Error(`nodes[${index}]必须是对象`);
    const sourceId = typeof item.id === "string" && item.id.trim() ? item.id.trim() : "";
    const parentId =
      typeof item.parentId === "string" && item.parentId.trim() ? item.parentId.trim() : "";
    return {
      sourceId,
      parentId,
      text: readText(item.text, `nodes[${index}].text`, { max: MAX_NODE_TEXT_LENGTH }),
      note: readText(item.note, `nodes[${index}].note`, { max: MAX_NOTE_LENGTH }),
      index,
      key: sourceId || `#${index}`
    };
  });
  const byId = new Map();
  for (const item of items) {
    if (!item.sourceId) continue;
    if (byId.has(item.sourceId)) throw new Error(`思维导图节点 id 重复：${item.sourceId}`);
    byId.set(item.sourceId, item);
  }
  for (const item of items) {
    if (!item.parentId) continue;
    if (!byId.has(item.parentId)) {
      throw new Error(`nodes[${item.index}].parentId 引用的节点不存在：${item.parentId}`);
    }
  }
  for (const item of items) {
    const seen = new Set();
    let current = item;
    while (current) {
      if (seen.has(current.key)) throw new Error("思维导图 nodes 存在环");
      seen.add(current.key);
      current = current.parentId ? byId.get(current.parentId) : null;
    }
  }
  const childrenOf = new Map();
  const roots = [];
  for (const item of items) {
    if (!item.parentId) {
      roots.push(item);
      continue;
    }
    if (!childrenOf.has(item.parentId)) childrenOf.set(item.parentId, []);
    childrenOf.get(item.parentId).push(item);
  }
  if (!roots.length) throw new Error("思维导图 nodes 缺少根节点");
  const build = (item, path, isRoot) => {
    ctx.count += 1;
    if (ctx.count > MAX_NODES) throw new Error(`思维导图节点超过 ${MAX_NODES} 个上限`);
    const id = ctx.nextId();
    if (item.sourceId) ctx.idMap.set(item.sourceId, id);
    let text = item.text;
    if (!text) {
      if (!isRoot) throw new Error(`${path}.text不能为空`);
      text = title || "中心主题";
    }
    const children = (childrenOf.get(item.key) || []).map((child, index) =>
      build(child, `${path}.children[${index}]`, false)
    );
    return { id, text, note: item.note, children };
  };
  if (roots.length === 1) return build(roots[0], `nodes[${roots[0].index}]`, true);
  ctx.count += 1;
  if (ctx.count > MAX_NODES) throw new Error(`思维导图节点超过 ${MAX_NODES} 个上限`);
  const rootId = ctx.nextId();
  const children = roots.map((item, index) => build(item, `nodes[${item.index}]`, false));
  return { id: rootId, text: title || "中心主题", note: "", children };
}

function normalizeMindSummaries(raw, idMap) {
  const list = readArray(raw, "summaries");
  if (!list.length) return [];
  if (list.length > MAX_SUMMARIES) throw new Error(`思维导图概要超过 ${MAX_SUMMARIES} 个上限`);
  let sequence = 0;
  return list.map((item, index) => {
    if (!isPlainObject(item)) throw new Error(`summaries[${index}]必须是对象`);
    const nodeIds = [];
    for (const nodeId of readArray(item.nodeIds, `summaries[${index}].nodeIds`)) {
      if (typeof nodeId !== "string" || !nodeId) {
        throw new Error(`summaries[${index}].nodeIds必须是字符串数组`);
      }
      const mapped = idMap.get(nodeId);
      if (!mapped) throw new Error(`概要引用的节点不存在：${nodeId}`);
      if (!nodeIds.includes(mapped)) nodeIds.push(mapped);
    }
    if (!nodeIds.length) throw new Error(`summaries[${index}].nodeIds不能为空`);
    return {
      id: `s${++sequence}`,
      nodeIds,
      text: readText(item.text, `summaries[${index}].text`, { max: MAX_NODE_TEXT_LENGTH })
    };
  });
}

function normalizeMindRelationships(raw, idMap) {
  const list = readArray(raw, "relationships");
  if (!list.length) return [];
  if (list.length > MAX_RELATIONSHIPS) {
    throw new Error(`思维导图关联关系超过 ${MAX_RELATIONSHIPS} 个上限`);
  }
  let sequence = 0;
  return list.map((item, index) => {
    if (!isPlainObject(item)) throw new Error(`relationships[${index}]必须是对象`);
    const fromId = readText(item.fromId, `relationships[${index}].fromId`, { required: true, max: 80 });
    const toId = readText(item.toId, `relationships[${index}].toId`, { required: true, max: 80 });
    const mappedFrom = idMap.get(fromId);
    const mappedTo = idMap.get(toId);
    if (!mappedFrom) throw new Error(`关联关系起点不存在：${fromId}`);
    if (!mappedTo) throw new Error(`关联关系终点不存在：${toId}`);
    if (mappedFrom === mappedTo) throw new Error(`关联关系不能指向自身：${fromId}`);
    return {
      id: `r${++sequence}`,
      fromId: mappedFrom,
      toId: mappedTo,
      label: readText(item.label, `relationships[${index}].label`, { max: MAX_EDGE_LABEL_LENGTH })
    };
  });
}

function normalizeMindmapProposal(input) {
  const title = readTitle(input.title, "mindmap");
  const layout = readOptions(input.layout, MINDMAP_LAYOUTS, "layout", "both");
  const theme = readOptions(input.theme, Object.keys(MINDMAP_THEMES), "theme", "default");
  const lineStyle = readOptions(input.lineStyle, ["curve", "straight", "elbow"], "lineStyle", "curve");
  const floating = readArray(input.floating, "floating");
  if (floating.length) throw new Error("思维导图提案暂不支持浮动节点");
  const hasRoot = input.root !== undefined && input.root !== null;
  const hasNodes = input.nodes !== undefined && input.nodes !== null;
  if (hasRoot && hasNodes) throw new Error("思维导图提案不能同时提供 root 与 nodes");
  if (!hasRoot && !hasNodes) throw new Error("思维导图提案缺少 root 或 nodes");
  const ctx = { count: 0, nextId: createSequence("m"), idMap: new Map() };
  const root = hasRoot
    ? normalizeMindTree(input.root, "root", ctx, title, true)
    : buildMindTreeFromNodes(input.nodes, title, ctx);
  return {
    kind: "mindmap",
    title,
    layout,
    theme,
    lineStyle,
    root,
    summaries: normalizeMindSummaries(input.summaries, ctx.idMap),
    relationships: normalizeMindRelationships(input.relationships, ctx.idMap)
  };
}

// 推导节点键：优先显式 key/id，缺省用节点文本，重复文本自动追加序号。
function deriveNodeKeys(rawNodes) {
  const keys = new Map();
  const used = new Set();
  rawNodes.forEach((item, index) => {
    const explicit = isPlainObject(item)
      ? [item.key, item.id].map(value => (typeof value === "string" ? value.trim() : "")).find(Boolean) || ""
      : "";
    let key = explicit;
    if (!key) {
      const text = isPlainObject(item) && typeof item.text === "string" ? item.text.trim() : "";
      key = text || `n${index + 1}`;
    }
    if (used.has(key)) {
      if (explicit) throw new Error(`节点 key 重复：${key}`);
      let suffix = 2;
      while (used.has(`${key}#${suffix}`)) suffix += 1;
      key = `${key}#${suffix}`;
    }
    used.add(key);
    keys.set(index, key);
  });
  return keys;
}

// 连线端点解析：节点 key、id 与文本都可作为引用；key 优先，别名不覆盖已有键。
function buildNodeResolver(rawNodes, keys) {
  const map = new Map();
  keys.forEach(key => map.set(key, key));
  rawNodes.forEach((item, index) => {
    if (!isPlainObject(item)) return;
    const key = keys.get(index);
    for (const alias of [item.id, item.text]) {
      const value = typeof alias === "string" ? alias.trim() : "";
      if (value && !map.has(value)) map.set(value, key);
    }
  });
  return map;
}

function normalizeEdges(raw, resolver, label) {
  const list = readArray(raw, "edges");
  if (list.length > MAX_EDGES) throw new Error(`${label}连线超过 ${MAX_EDGES} 条上限`);
  return list.map((item, index) => {
    if (!isPlainObject(item)) throw new Error(`edges[${index}]必须是对象`);
    const fromInput = readText(item.from, `edges[${index}].from`, {
      required: true,
      max: MAX_NODE_TEXT_LENGTH
    });
    const toInput = readText(item.to, `edges[${index}].to`, {
      required: true,
      max: MAX_NODE_TEXT_LENGTH
    });
    const from = resolver.get(fromInput);
    const to = resolver.get(toInput);
    if (!from) throw new Error(`连线起点不存在：${fromInput}`);
    if (!to) throw new Error(`连线终点不存在：${toInput}`);
    return {
      from,
      to,
      label: readText(item.label, `edges[${index}].label`, { max: MAX_EDGE_LABEL_LENGTH })
    };
  });
}

// 展平画板节点树：泳道（含 children 的节点）的子节点只允许一层。
function flattenBoardNodes(rawNodes) {
  const flat = [];
  const walk = (list, parentIndex, depth) => {
    list.forEach(item => {
      if (!isPlainObject(item)) throw new Error("画板节点必须是对象");
      const currentIndex = flat.length;
      flat.push({ raw: item, parentIndex, depth });
      const children = Array.isArray(item.children) ? item.children : [];
      if (!children.length) return;
      if (depth > 0) throw new Error("泳道内不支持继续嵌套泳道");
      if (children.length > BOARD_LANE_MAX_CHILDREN) {
        throw new Error(`泳道子节点超过 ${BOARD_LANE_MAX_CHILDREN} 个上限`);
      }
      walk(children, currentIndex, depth + 1);
    });
  };
  walk(rawNodes, -1, 0);
  return flat;
}

function normalizeBoardProposal(input) {
  const title = readTitle(input.title, "board");
  const rawNodes = readArray(input.nodes, "nodes");
  if (!rawNodes.length) throw new Error("画板提案至少需要一个节点");
  const flat = flattenBoardNodes(rawNodes);
  if (flat.length > MAX_NODES) throw new Error(`画板节点超过 ${MAX_NODES} 个上限`);
  const rawList = flat.map(entry => entry.raw);
  const keys = deriveNodeKeys(rawList);
  const resolver = buildNodeResolver(rawList, keys);
  const nodes = flat.map((entry, index) => {
    const { raw, parentIndex, depth } = entry;
    const typeInput = readText(raw.type, "nodes.type", { max: 20, fallback: "shape" }).toLowerCase();
    const hasChildren = Array.isArray(raw.children) && raw.children.length > 0;
    let type;
    if (hasChildren || typeInput === "lane") {
      if (depth > 0) throw new Error("泳道内不支持继续嵌套泳道");
      type = "lane";
    } else {
      if (typeInput === "image") throw new Error("画板提案不支持图片节点");
      type = BOARD_NODE_TYPES[typeInput];
      if (!type) throw new Error(`不支持的画板节点类型：${typeInput}`);
    }
    const text = readText(raw.text, "nodes.text", { required: true, max: MAX_NODE_TEXT_LENGTH });
    const note = readText(raw.note, "nodes.note", { max: MAX_NOTE_LENGTH });
    const orientationInput = readText(raw.orientation ?? raw.direction, "nodes.orientation", {
      max: 20,
      fallback: "horizontal"
    }).toLowerCase();
    return {
      key: keys.get(index),
      type,
      text: type === "lane" ? text : note ? `${text}\n${note}` : text,
      orientation: type === "lane" && orientationInput === "vertical" ? "vertical" : "horizontal",
      parentKey: parentIndex >= 0 ? keys.get(parentIndex) : "",
      group: readText(raw.group, "nodes.group", { max: MAX_GROUP_NAME_LENGTH })
    };
  });
  return {
    kind: "board",
    title,
    nodes,
    edges: normalizeEdges(input.edges, resolver, "画板")
  };
}

function normalizeFlowProposal(input) {
  const title = readTitle(input.title, "flowchart");
  const rawNodes = readArray(input.nodes, "nodes");
  if (!rawNodes.length) throw new Error("流程图提案至少需要一个节点");
  if (rawNodes.length > MAX_NODES) throw new Error(`流程图节点超过 ${MAX_NODES} 个上限`);
  const keys = deriveNodeKeys(rawNodes);
  const resolver = buildNodeResolver(rawNodes, keys);
  const nodes = rawNodes.map((item, index) => {
    if (!isPlainObject(item)) throw new Error(`nodes[${index}]必须是对象`);
    const shapeInput = readText(item.shape, `nodes[${index}].shape`, {
      max: 30,
      fallback: "process"
    }).toLowerCase();
    const shape = FLOWCHART_SHAPE_ALIASES[shapeInput];
    if (!shape) throw new Error(`不支持的流程图节点形状：${shapeInput}`);
    return {
      key: keys.get(index),
      shape,
      text: readText(item.text, `nodes[${index}].text`, {
        required: true,
        max: MAX_NODE_TEXT_LENGTH
      })
    };
  });
  return {
    kind: "flowchart",
    title,
    nodes,
    edges: normalizeEdges(input.edges, resolver, "流程图")
  };
}

export function normalizeProposal(input) {
  if (!isPlainObject(input)) throw new Error("画布提案必须是对象");
  const kind = readText(input.kind, "kind", { required: true, max: 40 }).toLowerCase();
  if (kind === "text-diagram") return normalizeTextDiagram(input);
  if (kind === "mindmap") return normalizeMindmapProposal(input);
  if (kind === "flowchart") return normalizeFlowProposal(input);
  if (kind === "board") return normalizeBoardProposal(input);
  if (Object.prototype.hasOwnProperty.call(DIAGRAM_SHORTHANDS, kind)) {
    return normalizeTextDiagram({
      ...input,
      kind: "text-diagram",
      language: DIAGRAM_SHORTHANDS[kind]
    });
  }
  throw new Error(`未知的画布类型：${kind}`);
}

/* ---------------- 布局与文档构建 ---------------- */

function layoutBoardNodes(nodes) {
  const positions = new Map();
  const laneBoxes = [];
  const laneNodes = nodes.filter(node => node.type === "lane");
  const childrenOf = new Map();
  for (const node of nodes) {
    if (!node.parentKey) continue;
    if (!childrenOf.has(node.parentKey)) childrenOf.set(node.parentKey, []);
    childrenOf.get(node.parentKey).push(node);
  }
  const verticalStack = laneNodes.length > 0 && laneNodes.every(node => node.orientation === "vertical");
  // 4 条以上水平泳道按 3 列网格铺开，避免整张图被拉成细长竖条。
  const laneGrid = !verticalStack && laneNodes.length >= 4;
  const laneDrafts = laneNodes.map(lane => {
    const children = childrenOf.get(lane.key) || [];
    let laneW;
    let laneH;
    let childOffsets;
    if (lane.orientation === "vertical") {
      const rows = Math.max(1, children.length);
      laneW = BOARD_LANE_HEADER + BOARD_LANE_PADDING * 2 + BOARD_LANE_CELL_WIDTH;
      laneH = Math.max(BOARD_LANE_MIN_HEIGHT, BOARD_LANE_PADDING * 2 + rows * BOARD_LANE_CELL_HEIGHT);
      childOffsets = children.map((child, index) => ({
        child,
        x: BOARD_LANE_HEADER + BOARD_LANE_PADDING,
        y: BOARD_LANE_PADDING + index * BOARD_LANE_CELL_HEIGHT
      }));
    } else {
      const columns = Math.min(3, Math.max(1, children.length));
      const rows = Math.ceil(children.length / columns) || 1;
      laneW = Math.max(BOARD_LANE_MIN_WIDTH, BOARD_LANE_PADDING * 2 + columns * BOARD_LANE_CELL_WIDTH);
      laneH = Math.max(
        BOARD_LANE_MIN_HEIGHT,
        BOARD_LANE_HEADER + BOARD_LANE_PADDING * 2 + rows * BOARD_LANE_CELL_HEIGHT
      );
      childOffsets = children.map((child, index) => ({
        child,
        x: BOARD_LANE_PADDING + (index % columns) * BOARD_LANE_CELL_WIDTH,
        y: BOARD_LANE_HEADER + BOARD_LANE_PADDING + Math.floor(index / columns) * BOARD_LANE_CELL_HEIGHT
      }));
    }
    return { lane, laneW, laneH, childOffsets };
  });
  const laneColumnWidth = Math.max(BOARD_LANE_MIN_WIDTH, ...laneDrafts.map(draft => draft.laneW));
  const laneRowHeight = Math.max(BOARD_LANE_MIN_HEIGHT, ...laneDrafts.map(draft => draft.laneH));
  const laneColumns = 3;
  let laneCursorX = BOARD_MARGIN;
  let laneCursorY = BOARD_MARGIN;
  let lanesBottom = BOARD_MARGIN;
  laneDrafts.forEach((draft, index) => {
    let x;
    let y;
    if (laneGrid) {
      x = BOARD_MARGIN + (index % laneColumns) * (laneColumnWidth + BOARD_LANE_GAP);
      y = BOARD_MARGIN + Math.floor(index / laneColumns) * (laneRowHeight + BOARD_LANE_GAP);
    } else if (verticalStack) {
      x = laneCursorX;
      y = BOARD_MARGIN;
      laneCursorX += draft.laneW + BOARD_LANE_GAP;
    } else {
      x = BOARD_MARGIN;
      y = laneCursorY;
      laneCursorY += draft.laneH + BOARD_LANE_GAP;
    }
    positions.set(draft.lane.key, { x, y, w: draft.laneW, h: draft.laneH });
    laneBoxes.push({ key: draft.lane.key, x, y, w: draft.laneW, h: draft.laneH });
    for (const offset of draft.childOffsets) {
      positions.set(offset.child.key, {
        x: x + offset.x,
        y: y + offset.y,
        w: BOARD_LANE_CELL_WIDTH,
        h: BOARD_LANE_CELL_HEIGHT
      });
    }
    lanesBottom = Math.max(lanesBottom, y + draft.laneH);
  });
  const gridNodes = nodes.filter(node => node.type !== "lane" && !node.parentKey);
  const ungrouped = [];
  const grouped = new Map();
  for (const node of gridNodes) {
    if (!node.group) {
      ungrouped.push(node);
      continue;
    }
    if (!grouped.has(node.group)) grouped.set(node.group, []);
    grouped.get(node.group).push(node);
  }
  const blocks = [];
  if (ungrouped.length) blocks.push({ label: "", nodes: ungrouped });
  for (const [label, list] of grouped) blocks.push({ label, nodes: list });
  const gridStartY = laneNodes.length ? lanesBottom + BOARD_LANE_GAP : BOARD_MARGIN;
  const baseRow = Math.ceil((gridStartY - BOARD_MARGIN) / BOARD_CELL_HEIGHT);
  const groupRanges = [];
  let row = baseRow;
  for (const block of blocks) {
    const startRow = row;
    block.nodes.forEach((node, index) => {
      const size = BOARD_NODE_SIZES[node.type] || BOARD_NODE_SIZES.shape;
      const column = index % BOARD_COLUMNS;
      const rowIndex = startRow + Math.floor(index / BOARD_COLUMNS);
      positions.set(node.key, {
        x: snapToGrid(BOARD_MARGIN + column * BOARD_CELL_WIDTH + (BOARD_CELL_WIDTH - size.w) / 2),
        y: snapToGrid(BOARD_MARGIN + rowIndex * BOARD_CELL_HEIGHT + (BOARD_CELL_HEIGHT - size.h) / 2),
        w: size.w,
        h: size.h
      });
    });
    row = startRow + Math.ceil(block.nodes.length / BOARD_COLUMNS);
    if (block.label) groupRanges.push(block);
  }
  const groups = groupRanges.map(block => {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const node of block.nodes) {
      const box = positions.get(node.key);
      left = Math.min(left, box.x);
      top = Math.min(top, box.y);
      right = Math.max(right, box.x + box.w);
      bottom = Math.max(bottom, box.y + box.h);
    }
    return {
      label: block.label,
      keys: block.nodes.map(node => node.key),
      x: left - BOARD_GROUP_PADDING,
      y: top - BOARD_GROUP_HEADER,
      w: right - left + BOARD_GROUP_PADDING * 2,
      h: bottom - top + BOARD_GROUP_HEADER + BOARD_GROUP_PADDING
    };
  });
  return { positions, groups, lanes: laneBoxes };
}

function buildBoardDocument(proposal) {
  const { positions, groups } = layoutBoardNodes(proposal.nodes);
  if (proposal.nodes.length + groups.length > MAX_NODES) {
    throw new Error(`画板节点（含分组）超过 ${MAX_NODES} 个上限`);
  }
  const idOf = new Map(proposal.nodes.map((node, index) => [node.key, `b${index + 1}`]));
  const groupIdOf = new Map();
  groups.forEach((group, index) => {
    const id = `bg${index + 1}`;
    for (const key of group.keys) groupIdOf.set(key, id);
  });
  let stickyIndex = 0;
  const nodes = proposal.nodes.map((node, index) => {
    const box = positions.get(node.key);
    if (!box) throw new Error(`画板节点布局缺失：${node.text}`);
    if (node.type === "lane") {
      return {
        id: idOf.get(node.key),
        type: "lane",
        shape: node.orientation === "vertical" ? "laneV" : "laneH",
        orientation: node.orientation,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        text: node.text,
        z: -(index + 1),
        parentId: null
      };
    }
    const item = {
      id: idOf.get(node.key),
      type: node.type,
      shape: node.type === "sticky" ? "sticky" : node.type === "text" ? "text" : "rounded-rect",
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      text: node.text,
      z: index + 1,
      parentId: node.parentKey ? idOf.get(node.parentKey) : groupIdOf.get(node.key) || null
    };
    if (node.type === "sticky") {
      const fill = STICKY_COLORS[stickyIndex % STICKY_COLORS.length];
      stickyIndex += 1;
      item.style = { fill, stroke: "#e8d9a8" };
    }
    return item;
  });
  groups.forEach((group, index) => {
    nodes.push({
      id: `bg${index + 1}`,
      type: "group",
      shape: "group",
      x: group.x,
      y: group.y,
      w: group.w,
      h: group.h,
      text: group.label,
      z: -(index + 1),
      parentId: null,
      style: { fill: "none", stroke: "#9aa0a6", strokeStyle: "dashed", radius: 10 }
    });
  });
  const edges = proposal.edges.map((edge, index) => ({
    id: `be${index + 1}`,
    from: { nodeId: idOf.get(edge.from), anchor: "auto" },
    to: { nodeId: idOf.get(edge.to), anchor: "auto" },
    type: "elbow",
    arrowStart: "none",
    arrowEnd: "arrow",
    waypoints: [],
    label: edge.label
  }));
  return createBoardDoc({ title: proposal.title, nodes, edges });
}

// 纵向分层：无入边的节点是起点，判断节点的多个分支落在下一层。
function assignFlowchartLayers(nodes, edges) {
  const indegree = new Map(nodes.map(node => [node.key, 0]));
  const outgoing = new Map(nodes.map(node => [node.key, []]));
  for (const edge of edges) {
    indegree.set(edge.to, (indegree.get(edge.to) || 0) + 1);
    outgoing.get(edge.from).push(edge.to);
  }
  const layerOf = new Map();
  const queue = [];
  for (const node of nodes) {
    if (indegree.get(node.key) === 0) {
      layerOf.set(node.key, 0);
      queue.push(node.key);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const key = queue[head];
    head += 1;
    for (const target of outgoing.get(key)) {
      layerOf.set(target, Math.max(layerOf.get(target) ?? 0, layerOf.get(key) + 1));
      indegree.set(target, indegree.get(target) - 1);
      if (indegree.get(target) === 0) queue.push(target);
    }
  }
  // 有环时把剩余节点按输入顺序追加到末尾层，保证布局仍可生成。
  let maxLayer = layerOf.size ? Math.max(...layerOf.values()) : -1;
  for (const node of nodes) {
    if (layerOf.has(node.key)) continue;
    maxLayer += 1;
    layerOf.set(node.key, maxLayer);
  }
  return layerOf;
}

function orderFlowchartLayers(nodes, edges, layerOf) {
  const layerCount = Math.max(...layerOf.values()) + 1;
  const layers = Array.from({ length: layerCount }, () => []);
  const byKey = new Map(nodes.map(node => [node.key, node]));
  for (const node of nodes) layers[layerOf.get(node.key)].push(node);
  const ordered = [layers[0] || []];
  for (let level = 1; level < layerCount; level += 1) {
    const previous = ordered[level - 1];
    const next = [];
    const seen = new Set();
    for (const parent of previous) {
      for (const edge of edges) {
        if (edge.from !== parent.key || layerOf.get(edge.to) !== level) continue;
        if (seen.has(edge.to)) continue;
        seen.add(edge.to);
        next.push(byKey.get(edge.to));
      }
    }
    for (const node of layers[level]) {
      if (seen.has(node.key)) continue;
      seen.add(node.key);
      next.push(node);
    }
    ordered.push(next);
  }
  return ordered;
}

function layoutFlowchartNodes(nodes, edges) {
  const layerOf = assignFlowchartLayers(nodes, edges);
  const layers = orderFlowchartLayers(nodes, edges, layerOf);
  const sizes = new Map(
    nodes.map(node => [node.key, FLOWCHART_NODE_SIZES[node.shape] || FLOWCHART_NODE_SIZES.process])
  );
  const widthOf = layer =>
    layer.reduce((total, node, index) => total + sizes.get(node.key).w + (index ? FLOW_NODE_GAP : 0), 0);
  const widest = layers.reduce((max, layer) => Math.max(max, widthOf(layer)), 0);
  const positions = new Map();
  let cursorY = FLOW_MARGIN;
  for (const layer of layers) {
    if (!layer.length) continue;
    const rowHeight = layer.reduce((max, node) => Math.max(max, sizes.get(node.key).h), 0);
    let cursorX = FLOW_MARGIN + (widest - widthOf(layer)) / 2;
    for (const node of layer) {
      const size = sizes.get(node.key);
      positions.set(node.key, {
        x: snapToGrid(cursorX),
        y: snapToGrid(cursorY + (rowHeight - size.h) / 2),
        w: size.w,
        h: size.h
      });
      cursorX += size.w + FLOW_NODE_GAP;
    }
    cursorY += rowHeight + FLOW_LAYER_GAP;
  }
  return positions;
}

function buildFlowchartDocument(proposal) {
  const positions = layoutFlowchartNodes(proposal.nodes, proposal.edges);
  const idOf = new Map(proposal.nodes.map((node, index) => [node.key, `f${index + 1}`]));
  const nodes = proposal.nodes.map((node, index) => {
    const box = positions.get(node.key);
    return {
      id: idOf.get(node.key),
      type: "shape",
      shape: node.shape,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      text: node.text,
      z: index
    };
  });
  const edges = proposal.edges.map((edge, index) => ({
    id: `fe${index + 1}`,
    from: { nodeId: idOf.get(edge.from), anchor: "auto" },
    to: { nodeId: idOf.get(edge.to), anchor: "auto" },
    type: "elbow",
    arrowStart: "none",
    arrowEnd: "arrow",
    waypoints: [],
    label: edge.label
  }));
  return createFlowchartDoc({ title: proposal.title, nodes, edges });
}

function buildMindmapDocument(proposal) {
  return createMindmapDoc({
    title: proposal.title,
    layout: proposal.layout,
    theme: proposal.theme,
    lineStyle: proposal.lineStyle,
    root: proposal.root,
    summaries: proposal.summaries,
    relationships: proposal.relationships
  });
}

function finalizeCanvasDocument(kind, doc) {
  const validation = validateDocument(kind, doc);
  if (!validation.ok) {
    const first = validation.errors[0];
    throw new Error(`画布校验失败：${first?.path ? `${first.path} ` : ""}${first?.message || "数据不合法"}`);
  }
  const limitErrors = checkCanvasLimits(doc);
  if (limitErrors.length) throw new Error(`画布超出限制：${limitErrors[0]}`);
  const encoded = encodeCanvasDocument(kind, doc);
  const decoded = decodeCanvasDocument(kind, encoded);
  if (!decoded.ok) throw new Error(`画布解码失败：${decoded.error || "未知错误"}`);
  const reencoded = encodeCanvasDocument(kind, decoded.doc);
  if (reencoded !== encoded) throw new Error("画布数据往返校验失败");
  const decodedValidation = validateDocument(kind, decoded.doc);
  if (!decodedValidation.ok) {
    throw new Error(`画布校验失败：${decodedValidation.errors[0]?.message || "数据不合法"}`);
  }
  const definition = canvasDefinition(kind);
  const markdown = buildFence(definition.language, encoded);
  assertSingleFence(markdown, definition.language, encoded);
  return { doc: decoded.doc, markdown };
}

/* ---------------- 摘要与 Markdown ---------------- */

function collectMindTexts(node, output, limit) {
  if (!node || output.length >= limit) return;
  output.push(node.text || "");
  for (const child of node.children || []) collectMindTexts(child, output, limit);
}

function countMindNodes(node) {
  if (!node) return 0;
  return 1 + (node.children || []).reduce((total, child) => total + countMindNodes(child), 0);
}

function summarizeNormalized(proposal) {
  if (proposal.kind === "text-diagram") {
    return {
      kind: "text-diagram",
      title: proposal.title,
      label: DIAGRAM_LABELS[proposal.language],
      language: proposal.language,
      nodeCount: 0,
      edgeCount: 0,
      nodes: [],
      hasMore: false
    };
  }
  if (proposal.kind === "mindmap") {
    const texts = [];
    collectMindTexts(proposal.root, texts, PREVIEW_NODE_LIMIT);
    const nodeCount = countMindNodes(proposal.root);
    return {
      kind: "mindmap",
      title: proposal.title,
      label: canvasLabelOf("mindmap"),
      nodeCount,
      edgeCount: Math.max(0, nodeCount - 1),
      nodes: texts,
      hasMore: nodeCount > PREVIEW_NODE_LIMIT
    };
  }
  return {
    kind: proposal.kind,
    title: proposal.title,
    label: canvasLabelOf(proposal.kind),
    nodeCount: proposal.nodes.length,
    edgeCount: proposal.edges.length,
    nodes: proposal.nodes.slice(0, PREVIEW_NODE_LIMIT).map(node => node.text),
    hasMore: proposal.nodes.length > PREVIEW_NODE_LIMIT
  };
}

export function describeProposal(proposal) {
  return summarizeNormalized(normalizeProposal(proposal));
}

export function buildCanvasFromProposal(proposal) {
  const normalized = normalizeProposal(proposal);
  const summary = summarizeNormalized(normalized);
  if (normalized.kind === "text-diagram") {
    const language = DIAGRAM_FENCE_LANGUAGES[normalized.language];
    const markdown = buildFence(language, normalized.source);
    assertSingleFence(markdown, language, normalized.source);
    return { kind: "text-diagram", markdown, summary };
  }
  const doc =
    normalized.kind === "mindmap"
      ? buildMindmapDocument(normalized)
      : normalized.kind === "flowchart"
        ? buildFlowchartDocument(normalized)
        : buildBoardDocument(normalized);
  const result = finalizeCanvasDocument(normalized.kind, doc);
  if (normalized.kind === "mindmap") {
    const layout = layoutMindmap(result.doc);
    if (!layout.nodes.length) throw new Error("思维导图布局为空，无法生成画布");
    summary.layoutBounds = { ...layout.bounds };
  }
  return { kind: normalized.kind, doc: result.doc, markdown: result.markdown, summary };
}

// 按围栏顺序替换第 N 个画布/绘图块，保留前后正文；越界抛错。
export function replaceCanvasBlock(markdown, blockIndex, nextMarkdown) {
  if (typeof markdown !== "string") throw new Error("Markdown 必须是字符串");
  const index = Number(blockIndex);
  if (!Number.isInteger(index) || index < 0) throw new Error("画布块索引必须是非负整数");
  if (typeof nextMarkdown !== "string" || !nextMarkdown.trim()) {
    throw new Error("替换内容不能为空");
  }
  const blocks = scanFences(markdown).filter(block => isProposalFence(block.language));
  if (index >= blocks.length) {
    throw new Error(`画布块不存在：索引 ${index}，共 ${blocks.length} 块`);
  }
  const block = blocks[index];
  return markdown.slice(0, block.start) + nextMarkdown + markdown.slice(block.end);
}
