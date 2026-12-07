// Agent 工具注册表。只读工具返回结构化数据；写入工具只生成提案，绝不写文件。

import { within } from "../access.mjs";
import { extractHeadings } from "./context.mjs";
import { summarizeNoteCanvas } from "./canvas-summary.mjs";

const MAX_RESULT_BYTES = 64 * 1024;
const MAX_MARKDOWN_CHARS = 512 * 1024;
const MAX_NOTE_CONTENT_CHARS = 20 * 1024;
const DEFAULT_NOTE_READ_CHARS = 20000;
const MAX_NOTE_READ_CHARS = 40000;
const MAX_SUMMARY_SECTION_CHARS = 8000;
const MAX_SUMMARY_SECTIONS = 32;

const plain = (value) => (typeof value === "string" ? value.trim() : "");
const titleOf = (key) =>
  typeof key === "string" && key
    ? key.split("/").at(-1).replace(/\.md$/i, "")
    : "未命名笔记";
const clampLimit = (value, fallback, min = 1, max = 100) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
};

const noteSchema = {
  type: "object",
  properties: {
    noteId: { type: "string", description: "笔记稳定 ID，例如 n_xxx" },
    path: { type: "string", description: "笔记相对路径，例如 文件夹/笔记.md" },
  },
};

async function requireNote(ctx, args = {}) {
  let key = plain(args.path);
  if (!key && plain(args.noteId)) key = ctx.database.notePath(plain(args.noteId));
  if (!key) throw Error("请提供 noteId 或 path");
  return ctx.resources.getNote(key, ctx.token);
}

async function listNotes(args, ctx) {
  const query = plain(args.query).toLowerCase();
  const folder = plain(args.folder);
  const limit = clampLimit(args.limit, 20);
  const state = await ctx.resources.state(ctx.token);
  const notes = [];
  for (const entry of state.entries || []) {
    if (entry.type !== "note" || entry.locked) continue;
    if (folder && !within(entry.path, folder)) continue;
    if (
      query &&
      !entry.path.toLowerCase().includes(query) &&
      !String(entry.content || "")
        .toLowerCase()
        .includes(query)
    )
      continue;
    notes.push({
      id: entry.id,
      path: entry.path,
      title: titleOf(entry.path),
      modified: entry.modified,
    });
    if (notes.length >= limit) break;
  }
  return { count: notes.length, notes };
}

async function searchNotes(args, ctx) {
  const query = plain(args.query);
  if (!query) throw Error("请输入搜索关键词");
  const needle = query.toLowerCase();
  const limit = clampLimit(args.limit, 10);
  const state = await ctx.resources.state(ctx.token);
  const results = [];
  for (const entry of state.entries || []) {
    if (entry.type !== "note" || entry.locked) continue;
    const content = String(entry.content || "");
    const inTitle = entry.path.toLowerCase().includes(needle);
    const index = content.toLowerCase().indexOf(needle);
    if (!inTitle && index < 0) continue;
    const snippet =
      index >= 0
        ? content.slice(Math.max(0, index - 40), index + query.length + 80).replace(/\s+/g, " ")
        : "";
    results.push({
      id: entry.id,
      path: entry.path,
      title: titleOf(entry.path),
      snippet,
    });
    if (results.length >= limit) break;
  }
  return {
    query,
    count: results.length,
    results,
    note: "按标题与正文做不区分大小写的关键词匹配，不是语义向量搜索。",
  };
}

// 画布 JSON 可能占满整篇笔记，直接回传给模型会撑爆上下文窗口。
function compactFullContent(content) {
  return String(content || "").replace(
    /```([\w-]+)\n([\s\S]*?)```/g,
    (whole, lang, body) =>
      /^ns-/.test(lang)
        ? `\`\`\`${lang}\n（画布内容约 ${body.length} 字符，已省略；可用 read_canvas 查看结构）\n\`\`\``
        : whole,
  );
}

function compactNoteContent(content) {
  const compacted = compactFullContent(content);
  if (compacted.length <= MAX_NOTE_CONTENT_CHARS)
    return { content: compacted, truncated: false };
  return {
    content: compacted.slice(0, MAX_NOTE_CONTENT_CHARS) + "\n…（笔记内容较长已截断）",
    truncated: true,
  };
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;

const isFenceClose = (line, fence) => {
  const match = line.match(FENCE);
  return (
    match &&
    match[1][0] === fence[0] &&
    match[1].length >= fence.length &&
    /^ {0,3}[`~]+[ \t]*$/.test(line)
  );
};

function cleanSectionHeading(raw) {
  return String(raw ?? "")
    .replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/`+/g, "")
    .replace(/\*\*|__|~~|\*|_/g, "")
    .trim();
}

// 按 ATX 标题切分，围栏与缩进代码块中的井号不作为标题。
function splitNoteSections(markdown) {
  const sections = [];
  let current = { heading: "", level: 0, lines: [] };
  let fence = "";
  const pushCurrent = () => {
    sections.push({
      heading: current.heading,
      level: current.level,
      text: current.lines.join("\n"),
    });
  };
  for (const line of String(markdown || "").split(/\r?\n/)) {
    if (fence) {
      current.lines.push(line);
      if (isFenceClose(line, fence)) fence = "";
      continue;
    }
    if (/^(?: {4,}|\t)/.test(line)) {
      current.lines.push(line);
      continue;
    }
    const open = line.match(FENCE);
    if (open) {
      fence = open[1];
      current.lines.push(line);
      continue;
    }
    const match = line.match(ATX_HEADING);
    if (match) {
      pushCurrent();
      current = {
        heading: cleanSectionHeading(match[2] ?? ""),
        level: match[1].length,
        lines: [line],
      };
      continue;
    }
    current.lines.push(line);
  }
  pushCurrent();
  return sections;
}

async function readNote(args, ctx) {
  const note = await requireNote(ctx, args);
  const fullContent = compactFullContent(note.content);
  const heading = plain(args.heading);
  let baseContent = fullContent;
  let section = null;
  if (heading) {
    const sections = splitNoteSections(fullContent);
    section = sections.find((item) => item.heading === heading);
    if (!section) {
      const needle = heading.toLowerCase();
      section = sections.find((item) =>
        item.heading.toLowerCase().includes(needle),
      );
    }
    if (!section) throw Error(`未找到标题：${heading}`);
    baseContent = section.text;
  }
  const offset = clampLimit(args.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  const limit = clampLimit(
    args.limit,
    DEFAULT_NOTE_READ_CHARS,
    1,
    MAX_NOTE_READ_CHARS,
  );
  const end = Math.min(baseContent.length, offset + limit);
  const nextOffset = end < baseContent.length ? end : null;
  return {
    id: note.id,
    path: note.path,
    title: note.title,
    modified: note.modified,
    content: baseContent.slice(offset, end),
    total: baseContent.length,
    nextOffset,
    truncated: nextOffset !== null,
    section: section?.heading || null,
    outline: extractHeadings(note.content),
  };
}

async function summarizeNote(args, ctx) {
  const note = await requireNote(ctx, args);
  const sections = splitNoteSections(compactFullContent(note.content)).filter(
    (section) => section.text.trim().length >= 20,
  );
  if (!sections.length) return { sections: [], sectionCount: 0 };

  const chunks = [];
  for (const section of sections) {
    for (let offset = 0; offset < section.text.length; offset += MAX_SUMMARY_SECTION_CHARS)
      chunks.push({
        heading: section.heading,
        content: section.text.slice(offset, offset + MAX_SUMMARY_SECTION_CHARS),
      });
  }
  if (chunks.length > MAX_SUMMARY_SECTIONS)
    throw Error("笔记过长，请先用 read_note 按章节读取");
  if (typeof ctx.noteSummarizer !== "function")
    throw Error("当前环境不支持通读");

  const summaries = [];
  for (const chunk of chunks) {
    try {
      const summary = await ctx.noteSummarizer({
        title: note.title,
        heading: chunk.heading,
        content: chunk.content,
      });
      summaries.push({ heading: chunk.heading, summary });
    } catch (error) {
      throw Error(
        `章节“${chunk.heading || "无标题"}”摘要失败：${error?.message || "未知错误"}`,
      );
    }
  }
  return {
    id: note.id,
    path: note.path,
    title: note.title,
    sectionCount: summaries.length,
    sections: summaries,
    note: "已按章节提炼，可据此汇总全文",
  };
}

async function getNoteOutline(args, ctx) {
  const note = await requireNote(ctx, args);
  const headings = extractHeadings(note.content);
  return {
    id: note.id,
    path: note.path,
    title: note.title,
    outline: headings.map((heading) => ({
      level: heading.level,
      text: heading.text,
      indent: "  ".repeat(Math.max(0, heading.level - 1)),
    })),
  };
}

async function readCanvas(args, ctx) {
  const note = await requireNote(ctx, args);
  const summary = summarizeNoteCanvas(note.content);
  if (args.blockIndex !== undefined && args.blockIndex !== null) {
    const index = Number(args.blockIndex);
    if (!Number.isInteger(index) || index < 0 || index >= summary.blocks.length)
      throw Error("画布块不存在");
    return {
      id: note.id,
      path: note.path,
      title: note.title,
      block: summary.blocks[index],
      text: summary.text,
    };
  }
  return {
    id: note.id,
    path: note.path,
    title: note.title,
    blocks: summary.blocks,
    text: summary.text,
  };
}

async function getNoteReferences(args, ctx) {
  const note = await requireNote(ctx, args);
  const references = ctx.database.referenceList(note.id);
  const targets = ctx.database.referenceTargets(
    references.map((item) => item.toNoteId),
  );
  return {
    id: note.id,
    path: note.path,
    title: note.title,
    references: references.map((item) => ({
      label: item.label,
      toNoteId: item.toNoteId,
      target: targets[item.toNoteId] || { exists: false },
    })),
    backlinks: ctx.database.backlinks(note.id),
  };
}

function listKnowledgeBases(_args, ctx) {
  const knowledgeBases = ctx.database.listKbs().map((kb) => ({
    id: kb.id,
    slug: kb.slug,
    name: kb.name,
    description: kb.description,
    noteCount: kb.noteCount ?? 0,
  }));
  return {
    count: knowledgeBases.length,
    knowledgeBases,
    note: "知识库只提供结构化元数据，不是向量检索；MCP 工具由后续扩展接入。",
  };
}

function proposal(type, payload, preview) {
  return { proposal: { type, payload, preview } };
}

function requireMarkdown(args) {
  const markdown = typeof args.markdown === "string" ? args.markdown : "";
  if (!markdown.trim()) throw Error("提案内容不能为空");
  if (markdown.length > MAX_MARKDOWN_CHARS) throw Error("提案内容过长");
  return markdown;
}

function previewText(value, max = 200) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max) + "…" : text;
}

function proposeInsert(args) {
  const markdown = requireMarkdown(args);
  const position = plain(args.position) || "cursor";
  return proposal(
    "insert",
    { markdown, position },
    `插入 ${markdown.length} 个字符到${position === "end" ? "文末" : position === "start" ? "文首" : "光标处"}：${previewText(markdown)}`,
  );
}

function proposeReplaceSelection(args) {
  const markdown = requireMarkdown(args);
  return proposal(
    "replace_selection",
    { markdown },
    `替换当前选区：${previewText(markdown)}`,
  );
}

function proposeCreateNote(args) {
  const title = plain(args.title);
  if (!title) throw Error("请提供笔记标题");
  if (title.length > 200) throw Error("笔记标题过长");
  const folder = plain(args.folder);
  const content = typeof args.content === "string" ? args.content : "";
  if (content.length > MAX_MARKDOWN_CHARS) throw Error("笔记内容过长");
  return proposal(
    "create_note",
    { title, folder, content },
    `创建笔记《${title}》${folder ? `（位于 ${folder}）` : ""}：${previewText(content || "（空内容）")}`,
  );
}

async function proposeUpdateNote(args, ctx) {
  const note = await requireNote(ctx, args);
  const content = typeof args.content === "string" ? args.content : "";
  if (!content.trim()) throw Error("提案内容不能为空");
  if (content.length > MAX_MARKDOWN_CHARS) throw Error("笔记内容过长");
  const summary = plain(args.summary);
  return proposal(
    "update_note",
    { noteId: note.id, path: note.path, content, ...(summary ? { summary } : {}) },
    `更新《${note.title}》：${summary || previewText(content)}`,
  );
}

function countCanvasNodes(nodes) {
  if (!Array.isArray(nodes)) return 0;
  return nodes.reduce(
    (sum, node) => sum + 1 + countCanvasNodes(node?.children),
    0,
  );
}

function proposeCreateCanvas(args) {
  const kind = plain(args.kind);
  if (!["board", "mindmap", "flowchart"].includes(kind))
    throw Error("画布类型只支持 board、mindmap 或 flowchart");
  const title = plain(args.title);
  if (!title) throw Error("请提供画布标题");
  const payload = { kind, title };
  if (kind === "mindmap") {
    if (args.root !== undefined) payload.root = args.root;
    if (Array.isArray(args.nodes)) payload.nodes = args.nodes;
    if (Array.isArray(args.floating)) payload.floating = args.floating;
    if (Array.isArray(args.summaries)) payload.summaries = args.summaries;
    if (Array.isArray(args.relationships)) payload.relationships = args.relationships;
  } else {
    if (Array.isArray(args.nodes)) payload.nodes = args.nodes;
    if (Array.isArray(args.edges)) payload.edges = args.edges;
  }
  const count =
    kind === "mindmap"
      ? "思维导图层级"
      : `节点 ${countCanvasNodes(payload.nodes)} 个、连线 ${payload.edges?.length || 0} 条`;
  return proposal(
    "create_canvas",
    payload,
    `创建${kind === "mindmap" ? "思维导图" : kind === "flowchart" ? "流程图" : "画板"}《${title}》：${count}`,
  );
}

function proposeCreateReference(args, ctx) {
  const toNoteId = plain(args.toNoteId);
  if (!toNoteId) throw Error("请提供目标笔记的稳定 ID");
  const path = ctx.database.notePath(toNoteId);
  if (!path) throw Error("目标笔记不存在或已在回收站");
  const label = plain(args.label) || `《${titleOf(path)}》引用`;
  let anchor = args.anchor;
  if (anchor !== undefined && typeof anchor !== "object")
    anchor = { v: 1, q: String(anchor) };
  const query = anchor ? `?a=${Buffer.from(JSON.stringify(anchor)).toString("base64url")}` : "";
  const markdown = `[${label}](#notespace-note/${toNoteId}${query})`;
  return proposal(
    "create_reference",
    { toNoteId, anchor: anchor || null, label, markdown },
    `插入引用：${markdown}`,
  );
}

export const TOOLS = [
  {
    name: "list_notes",
    description: "列出当前用户可读的笔记，可按关键词或文件夹过滤。",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "标题或正文关键词" },
        folder: { type: "string", description: "文件夹相对路径" },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
    },
    execute: listNotes,
  },
  {
    name: "search_notes",
    description: "按标题与正文关键词搜索笔记，返回片段（非语义搜索）。",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
      required: ["query"],
    },
    execute: searchNotes,
  },
  {
    name: "read_note",
    description:
      "读取一篇笔记的标题、路径、正文与标题大纲。支持 heading 按章节读取、offset/limit 分页；长文请先读大纲再分段。",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        ...noteSchema.properties,
        heading: { type: "string", description: "要读取的章节标题" },
        offset: { type: "integer", minimum: 0, default: 0 },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_NOTE_READ_CHARS,
          default: DEFAULT_NOTE_READ_CHARS,
        },
      },
    },
    execute: readNote,
  },
  {
    name: "summarize_note",
    description:
      "通读整篇笔记：按章节提炼要点，适合需要完整理解全文的任务；较长笔记会较慢",
    readOnly: true,
    inputSchema: noteSchema,
    execute: summarizeNote,
  },
  {
    name: "get_note_outline",
    description: "读取一篇笔记的标题层级大纲。",
    readOnly: true,
    inputSchema: noteSchema,
    execute: getNoteOutline,
  },
  {
    name: "read_canvas",
    description: "读取笔记中画布与文本绘图的结构化摘要，可按块索引读取。",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        ...noteSchema.properties,
        blockIndex: { type: "integer", minimum: 0 },
      },
    },
    execute: readCanvas,
  },
  {
    name: "get_note_references",
    description: "读取笔记的引用列表与反链。",
    readOnly: true,
    inputSchema: noteSchema,
    execute: getNoteReferences,
  },
  {
    name: "list_knowledge_bases",
    description: "列出知识库及其成员数量（只读）。",
    readOnly: true,
    inputSchema: { type: "object", properties: {} },
    execute: listKnowledgeBases,
  },
  {
    name: "propose_insert",
    description: "提出把 Markdown 插入当前笔记的提案，等待用户确认。",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        markdown: { type: "string" },
        position: { type: "string", enum: ["cursor", "selection", "start", "end"] },
      },
      required: ["markdown"],
    },
    execute: proposeInsert,
  },
  {
    name: "propose_replace_selection",
    description: "提出用 Markdown 替换当前选区的提案，等待用户确认。",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: { markdown: { type: "string" } },
      required: ["markdown"],
    },
    execute: proposeReplaceSelection,
  },
  {
    name: "propose_create_note",
    description: "提出创建新笔记的提案，不直接写入文件。",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        folder: { type: "string" },
        content: { type: "string" },
      },
      required: ["title", "content"],
    },
    execute: proposeCreateNote,
  },
  {
    name: "propose_update_note",
    description: "提出整体更新一篇已有笔记的提案，不直接写入文件。",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        ...noteSchema.properties,
        content: { type: "string" },
        summary: { type: "string" },
      },
      required: ["content"],
    },
    execute: proposeUpdateNote,
  },
  {
    name: "propose_create_canvas",
    description:
      "提出创建画板/思维导图/流程图的语义提案，由前端生成合法文档。节点 key 可省略，连线 from/to 可直接填写节点文本。",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["board", "mindmap", "flowchart"] },
        title: { type: "string" },
        root: {
          type: "object",
          description: "思维导图根节点，可嵌套 children；与 nodes 二选一",
        },
        nodes: {
          type: "array",
          description:
            "节点列表。画板/流程图用 key、text、type/shape；画板泳道用 type=lane 或给节点提供 children；思维导图用 text、parentId 或 children。text 尽量不超过 40 字，不要把长 SQL 或大段说明放进节点。",
          items: {
            type: "object",
            properties: {
              key: {
                type: "string",
                description: "可选唯一标识；省略时以 text 作为连线引用",
              },
              id: { type: "string" },
              text: { type: "string" },
              type: { type: "string", enum: ["shape", "text", "sticky", "lane"] },
              shape: { type: "string" },
              orientation: {
                type: "string",
                enum: ["horizontal", "vertical"],
                description: "泳道方向，默认 horizontal",
              },
              group: { type: "string" },
              parentId: { type: "string" },
              note: { type: "string", description: "补充说明，会并入节点文本换行展示" },
              children: {
                type: "array",
                items: { type: "object" },
                description: "画板泳道内的卡片节点（仅一层）；思维导图为子节点",
              },
            },
            required: ["text"],
          },
        },
        edges: {
          type: "array",
          description: "连线列表，from/to 填写节点 key 或节点文本",
          items: {
            type: "object",
            properties: {
              from: { type: "string" },
              to: { type: "string" },
              label: { type: "string" },
            },
            required: ["from", "to"],
          },
        },
        floating: { type: "array" },
        summaries: { type: "array" },
        relationships: { type: "array" },
      },
      required: ["kind", "title"],
    },
    execute: proposeCreateCanvas,
  },
  {
    name: "propose_create_reference",
    description: "提出插入一条笔记引用的提案，不直接写入文件。",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        toNoteId: { type: "string" },
        anchor: { type: "object" },
        label: { type: "string" },
      },
      required: ["toNoteId"],
    },
    execute: proposeCreateReference,
  },
];

export const TOOL_NAMES = TOOLS.map((tool) => tool.name);

// 允许注入外部工具（例如后续的 MCP 工具），同名的后注册工具覆盖内置工具。
export function createToolRegistry(extraTools = []) {
  const registry = new Map();
  for (const tool of TOOLS) registry.set(tool.name, tool);
  for (const tool of Array.isArray(extraTools) ? extraTools : [])
    if (tool?.name && typeof tool.execute === "function")
      registry.set(tool.name, tool);
  return registry;
}

export function listToolDefinitions(registry, allowedNames) {
  const allowed =
    allowedNames && allowedNames.length ? new Set(allowedNames) : null;
  const definitions = [];
  for (const tool of registry.values()) {
    if (allowed && !allowed.has(tool.name)) continue;
    definitions.push({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      readOnly: !!tool.readOnly,
    });
  }
  return definitions;
}

export async function executeTool(registry, name, args, context) {
  const tool = registry.get(name);
  if (!tool) return { ok: false, error: `未知工具：${name}` };
  try {
    const data = await tool.execute(args || {}, context || {});
    return { ok: true, data };
  } catch (error) {
    const message =
      error?.status === 423
        ? "笔记已加锁，需要解锁后才能读取"
        : error?.message || "工具执行失败";
    return { ok: false, error: String(message).slice(0, 500) };
  }
}

export function serializeToolResult(value) {
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    text = JSON.stringify({ ok: false, error: "工具结果无法序列化" });
  }
  if (Buffer.byteLength(text, "utf8") > MAX_RESULT_BYTES) {
    text = text.slice(0, MAX_RESULT_BYTES) + "…（工具结果已截断）";
  }
  return text;
}
