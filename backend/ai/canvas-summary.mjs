// 把笔记中的画布围栏与文本绘图围栏转换为 AI 可读的结构化摘要。
// 只读取 Markdown 文本，不依赖前端模块，也不修改笔记。

const MAX_SOURCE_CHARS = 200 * 1024;
const MAX_CANVAS_BYTES = 2 * 1024 * 1024;
const RAW_PREVIEW_CHARS = 2000;

const CANVAS_KINDS = {
  "ns-board": "board",
  "ns-mindmap": "mindmap",
  "ns-flowchart": "flowchart",
};

// 与 frontend/src/utils/diagrams.js 的语言别名保持一致。
const DIAGRAM_LANGUAGES = {
  plantuml: {
    id: "plantuml",
    label: "PlantUML",
    aliases: ["plantuml", "puml"],
    fence: "plantuml",
  },
  mermaid: { id: "mermaid", label: "Mermaid", aliases: ["mermaid"], fence: "mermaid" },
  flowchart: {
    id: "flowchart",
    label: "Flowchart.js",
    aliases: ["flowchart", "flow"],
    fence: "flowchart",
  },
  graphviz: {
    id: "graphviz",
    label: "Graphviz",
    aliases: ["graphviz", "dot"],
    fence: "dot",
  },
};

const DIAGRAM_ALIASES = new Map();
for (const language of Object.values(DIAGRAM_LANGUAGES))
  for (const alias of language.aliases) DIAGRAM_ALIASES.set(alias, language);

const CANVAS_TITLES = {
  board: "未命名画板",
  mindmap: "未命名导图",
  flowchart: "未命名流程图",
};

const BOARD_TYPE_LABELS = {
  shape: "图形",
  text: "文本",
  sticky: "便签",
  image: "图片",
  pen: "画笔",
  path: "路径",
  group: "分组",
  lane: "泳道",
  section: "分区",
  mindmap: "内嵌导图",
};

const FLOWCHART_SHAPES = {
  start: "开始/结束",
  end: "开始/结束",
  "start-end": "开始/结束",
  process: "处理",
  decision: "判断",
  subroutine: "预定义流程",
  document: "文档",
  "multi-document": "文档",
  "manual-input": "输入输出",
  data: "输入输出",
  preparation: "准备",
  database: "数据存储",
  cylinder: "数据存储",
  "hard-disk": "数据存储",
  "internal-storage": "数据存储",
  "stored-data": "数据存储",
  "paper-tape": "数据存储",
  lane: "泳道",
  laneH: "泳道",
  laneV: "泳道",
  "swimlane-horizontal": "泳道",
  "swimlane-vertical": "泳道",
  section: "分区",
  annotation: "注释",
  comment: "注释",
  connector: "连接点",
};

const MINDMAP_LAYOUTS = {
  both: "双侧",
  right: "右侧",
  left: "左侧",
  org: "组织架构",
  tree: "树形",
};

const plain = (value) => (typeof value === "string" ? value.trim() : "");
const basename = (value) => {
  const text = plain(value);
  if (!text) return "";
  const clean = text.split(/[?#]/)[0];
  return clean.split("/").filter(Boolean).at(-1) || "";
};

// 扫描围栏代码块，返回语言、内容与是否闭合；未闭合的围栏按到文末处理。
function extractFences(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const fences = [];
  let index = 0;
  while (index < lines.length) {
    const open = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*)?/.exec(lines[index]);
    if (!open) {
      index += 1;
      continue;
    }
    const marker = open[1];
    const language = (open[2] || "").trim().toLowerCase();
    const content = [];
    index += 1;
    while (index < lines.length) {
      const trimmed = lines[index].trim();
      if (
        trimmed &&
        /^[`~]{3,}$/.test(trimmed) &&
        trimmed[0] === marker[0] &&
        trimmed.length >= marker.length
      ) {
        index += 1;
        break;
      }
      content.push(lines[index]);
      index += 1;
    }
    fences.push({ language, content: content.join("\n") });
  }
  return fences;
}

function nodeText(node) {
  return (
    plain(node?.text) ||
    plain(node?.name) ||
    (node?.type === "image" ? basename(node?.src) : "") ||
    ""
  );
}

function boardTypeLabel(node) {
  return BOARD_TYPE_LABELS[node?.type] || "图形";
}

function summarizeBoard(doc) {
  const title = plain(doc.title) || CANVAS_TITLES.board;
  const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
  const edges = Array.isArray(doc.edges) ? doc.edges : [];
  const byId = new Map();
  for (const node of nodes) if (node?.id) byId.set(node.id, node);
  const children = new Map();
  for (const node of nodes) {
    if (!node?.parentId || !byId.has(node.parentId)) continue;
    if (!children.has(node.parentId)) children.set(node.parentId, []);
    children.get(node.parentId).push(node);
  }
  const lines = [
    `标题：${title}`,
    `节点：${nodes.length} 个，连线：${edges.length} 条`,
  ];
  const containers = nodes.filter((node) =>
    ["group", "lane", "section"].includes(node?.type),
  );
  if (containers.length) {
    lines.push("分组/泳道/分区：");
    for (const container of containers) {
      const inside = (children.get(container.id) || [])
        .map(nodeText)
        .filter(Boolean);
      lines.push(
        `- [${boardTypeLabel(container)}] ${nodeText(container) || "（无文本）"}` +
          (inside.length ? `（包含：${inside.join("、")}）` : ""),
      );
    }
  }
  const leaves = nodes.filter(
    (node) => !["group", "lane", "section", "pen", "path"].includes(node?.type),
  );
  if (leaves.length) {
    lines.push("节点：");
    for (const node of leaves) {
      const parent = node?.parentId ? byId.get(node.parentId) : null;
      const owner = parent
        ? `（属于：${nodeText(parent) || boardTypeLabel(parent)}）`
        : "";
      lines.push(`- [${boardTypeLabel(node)}] ${nodeText(node) || "（无文本）"}${owner}`);
    }
  }
  if (edges.length) {
    lines.push("连线：");
    for (const edge of edges) {
      const from = byId.get(edge?.from?.nodeId);
      const to = byId.get(edge?.to?.nodeId);
      const label = plain(edge?.label) || "未命名连线";
      lines.push(
        `- ${from ? nodeText(from) || "（无文本）" : "未知节点"} --${label}--> ${
          to ? nodeText(to) || "（无文本）" : "未知节点"
        }`,
      );
    }
  }
  const images = nodes.filter((node) => node?.type === "image");
  lines.push(
    `图片：${images.length} 张` +
      (images.length
        ? `（${images.map((node) => basename(node?.src) || "未命名图片").join("、")}）`
        : ""),
  );
  const strokes = nodes.filter(
    (node) => node?.type === "pen" || node?.type === "path",
  );
  lines.push(`自由绘制笔迹：${strokes.length} 笔`);
  return { title, text: lines.join("\n") };
}

function mindExtras(node) {
  const parts = [];
  if (plain(node?.note)) parts.push(`备注：${plain(node.note)}`);
  const icons = Array.isArray(node?.icons) ? node.icons.filter(Boolean) : [];
  if (icons.length) parts.push(`图标：${icons.join("、")}`);
  if (plain(node?.link)) parts.push(`链接：${plain(node.link)}`);
  if (node?.image) parts.push(`图片：${basename(node.image)}`);
  if (node?.collapsed) parts.push("已折叠");
  if (node?.boundary) parts.push("带边界");
  return parts.length ? `（${parts.join("；")}）` : "";
}

function summarizeMindmap(doc) {
  const title = plain(doc.title) || CANVAS_TITLES.mindmap;
  const layout = MINDMAP_LAYOUTS[doc.layout] || "双侧";
  const lines = [`标题：${title}`, `布局：${layout}`];
  const ids = new Map();
  const walk = (node, depth) => {
    if (!node || typeof node !== "object") return;
    if (node.id) ids.set(node.id, nodeText(node) || "（无文本）");
    lines.push(`${"  ".repeat(depth)}- ${nodeText(node) || "（无文本）"}${mindExtras(node)}`);
    for (const child of Array.isArray(node.children) ? node.children : [])
      walk(child, depth + 1);
  };
  if (doc.root) {
    lines.push("层级：");
    walk(doc.root, 0);
  }
  const floating = Array.isArray(doc.floating) ? doc.floating : [];
  if (floating.length) {
    lines.push("浮动节点：");
    for (const node of floating) {
      if (node?.id) ids.set(node.id, nodeText(node) || "（无文本）");
      lines.push(`- ${nodeText(node) || "（无文本）"}`);
    }
  }
  const summaries = Array.isArray(doc.summaries) ? doc.summaries : [];
  if (summaries.length) {
    lines.push("概要：");
    for (const summary of summaries) {
      const covered = (Array.isArray(summary?.nodeIds) ? summary.nodeIds : [])
        .map((id) => ids.get(id))
        .filter(Boolean);
      lines.push(
        `- ${plain(summary?.text) || "（无概要文字）"}${
          covered.length ? `（覆盖：${covered.join("、")}）` : ""
        }`,
      );
    }
  }
  const relationships = Array.isArray(doc.relationships) ? doc.relationships : [];
  if (relationships.length) {
    lines.push("关联关系：");
    for (const relation of relationships) {
      const from = ids.get(relation?.fromId) || relation?.fromId || "未知节点";
      const to = ids.get(relation?.toId) || relation?.toId || "未知节点";
      lines.push(`- ${from} → ${to}：${plain(relation?.label) || "未命名关联"}`);
    }
  }
  return { title, text: lines.join("\n") };
}

function flowchartLabel(node) {
  return FLOWCHART_SHAPES[node?.shape] || FLOWCHART_SHAPES[node?.shape?.toLowerCase?.()] || "图形";
}

function summarizeFlowchart(doc) {
  const title = plain(doc.title) || CANVAS_TITLES.flowchart;
  const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
  const edges = Array.isArray(doc.edges) ? doc.edges : [];
  const byId = new Map();
  for (const node of nodes) if (node?.id) byId.set(node.id, node);
  const lines = [
    `标题：${title}`,
    `节点：${nodes.length} 个，连线：${edges.length} 条`,
  ];
  if (nodes.length) {
    lines.push("节点：");
    for (const node of nodes) {
      const parent = node?.parentId ? byId.get(node.parentId) : null;
      const owner = parent
        ? `（属于：${nodeText(parent) || flowchartLabel(parent)}）`
        : "";
      lines.push(`- [${flowchartLabel(node)}] ${nodeText(node) || "（无文本）"}${owner}`);
    }
  }
  if (edges.length) {
    lines.push("连线：");
    for (const edge of edges) {
      const from = byId.get(edge?.from?.nodeId);
      const to = byId.get(edge?.to?.nodeId);
      const label = plain(edge?.label) || "未命名连线";
      lines.push(
        `- ${from ? nodeText(from) || "（无文本）" : "未知节点"} --${label}--> ${
          to ? nodeText(to) || "（无文本）" : "未知节点"
        }`,
      );
    }
  }
  const decisions = nodes.filter((node) => node?.shape === "decision");
  if (decisions.length) {
    lines.push("判断分支：");
    for (const decision of decisions) {
      const branches = edges
        .filter((edge) => edge?.from?.nodeId === decision.id)
        .map((edge) => {
          const to = byId.get(edge?.to?.nodeId);
          return `${plain(edge.label) || "未命名连线"} → ${
            to ? nodeText(to) || "（无文本）" : "未知节点"
          }`;
        });
      lines.push(
        `- 判断「${nodeText(decision) || "（无文本）"}」：${
          branches.length ? branches.join("；") : "没有出线"
        }`,
      );
    }
  }
  return { title, text: lines.join("\n") };
}

export function summarizeCanvasDocument(kind, doc) {
  if (kind === "board") return summarizeBoard(doc || {});
  if (kind === "mindmap") return summarizeMindmap(doc || {});
  if (kind === "flowchart") return summarizeFlowchart(doc || {});
  throw Error(`不支持的画布类型：${kind}`);
}

function diagramType(language, source) {
  const first = String(source || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("@start") && !line.startsWith("'"));
  if (language.id === "mermaid") {
    if (/^sequenceDiagram/.test(first || "")) return "时序图";
    if (/^classDiagram/.test(first || "")) return "类图";
    if (/^stateDiagram/.test(first || "")) return "状态图";
    if (/^gantt/.test(first || "")) return "甘特图";
    if (/^pie/.test(first || "")) return "饼图";
    if (/^erDiagram/.test(first || "")) return "ER 图";
    if (/^journey/.test(first || "")) return "用户旅程图";
    return "流程图";
  }
  if (language.id === "flowchart") return "流程分支图";
  if (language.id === "graphviz") return "关系图";
  if (/@startuml/.test(source || "")) return "UML 图";
  return "文本绘图";
}

function summarizeDiagram(language, source) {
  const truncated = source.length > MAX_SOURCE_CHARS;
  const body = truncated ? source.slice(0, MAX_SOURCE_CHARS) : source;
  const type = diagramType(language, source);
  const text = [
    `语言：${language.label}`,
    `图形类型：${type}`,
    "说明：以源码为准，渲染图仅供用户查看，不默认发送图片。",
    truncated ? `源码超过 ${MAX_SOURCE_CHARS} 字符，已截断。` : "",
    `源码：\n\`\`\`${language.fence}\n${body}\n\`\`\``,
  ]
    .filter(Boolean)
    .join("\n");
  return { title: language.label, text, raw: body };
}

function canvasBlock(index, kind, fence) {
  const title = CANVAS_TITLES[kind];
  const source = fence.content;
  if (Buffer.byteLength(source, "utf8") > MAX_CANVAS_BYTES)
    return {
      index,
      kind,
      title,
      summary: "画布数据超过 2 MB，已跳过解析。",
      error: "画布数据过大",
      raw: source.slice(0, RAW_PREVIEW_CHARS),
    };
  let doc;
  try {
    doc = JSON.parse(source);
  } catch {
    return {
      index,
      kind,
      title,
      summary: "画布数据无法解析，已保留原始片段。",
      error: "画布数据无法解析",
      raw: source.slice(0, RAW_PREVIEW_CHARS),
    };
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc))
    return {
      index,
      kind,
      title,
      summary: "画布数据不是合法的对象，已保留原始片段。",
      error: "画布数据无法解析",
      raw: source.slice(0, RAW_PREVIEW_CHARS),
    };
  try {
    const summary = summarizeCanvasDocument(kind, doc);
    return { index, kind, title: summary.title, summary: summary.text };
  } catch (error) {
    return {
      index,
      kind,
      title: plain(doc.title) || title,
      summary: error.message || "画布数据无法解析",
      error: "画布数据无法解析",
      raw: source.slice(0, RAW_PREVIEW_CHARS),
    };
  }
}

// 返回 { blocks, text }；blocks 中每项包含 index/kind/title/summary，损坏时带 error/raw。
export function summarizeNoteCanvas(markdown) {
  const blocks = [];
  for (const fence of extractFences(markdown)) {
    const canvasKind = CANVAS_KINDS[fence.language];
    if (canvasKind) {
      blocks.push(canvasBlock(blocks.length, canvasKind, fence));
      continue;
    }
    const language = DIAGRAM_ALIASES.get(fence.language);
    if (language) {
      const diagram = summarizeDiagram(language, fence.content);
      blocks.push({
        index: blocks.length,
        kind: language.id,
        title: diagram.title,
        summary: diagram.text,
        raw: diagram.raw,
      });
    }
  }
  const text = blocks.length
    ? "以下为画布/绘图的结构化文字摘要（不是原始 JSON，渲染图仅供用户查看）：\n\n" +
      blocks
        .map((block) => {
          const head = `### ${block.title || block.kind}`;
          if (block.error)
            return `${head}\n${block.summary}\n原始片段：\n\`\`\`\n${block.raw}\n\`\`\``;
          return `${head}\n${block.summary}`;
        })
        .join("\n\n")
    : "";
  return { blocks, text };
}
