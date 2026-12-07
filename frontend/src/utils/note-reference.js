// 笔记引用：优先使用无协议的 hash 链接，避免编辑器把自定义协议清洗为空。
// 兼容旧格式 notespace://note/<id>?a=<base64url(anchor)>。
// 纯 JS 实现，不依赖 DOM 之外的环境，便于 Node 侧静态校验。

const REFERENCE_PREFIX = "#notespace-note/";
const REFERENCE_PATTERN = /^(?:#notespace-note\/|notespace:\/\/note\/)([^/?#]+)(?:\?([^#]*))?/i;
const CANVAS_LABELS = {
  "ns-board": "画板",
  "ns-mindmap": "思维导图",
  "ns-flowchart": "流程图",
};
const BLOCK_SELECTOR = "h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,table,figure,.ns-canvas";
const CONTAINER_TAGS = new Set(["LI", "TABLE", "BLOCKQUOTE", "FIGURE", "PRE"]);
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function toBinaryString(bytes) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return binary;
}

export function base64UrlEncode(value) {
  const text = String(value ?? "");
  let base64;
  if (typeof Buffer !== "undefined") {
    base64 = Buffer.from(text, "utf8").toString("base64");
  } else {
    base64 = btoa(toBinaryString(new TextEncoder().encode(text)));
  }
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlDecode(value) {
  const raw = String(value ?? "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
  if (typeof Buffer !== "undefined") return Buffer.from(padded, "base64").toString("utf8");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

export function createReferenceHref({ noteId, anchor } = {}) {
  const id = String(noteId ?? "").trim();
  if (!id) return "";
  const query = anchor ? `?a=${base64UrlEncode(JSON.stringify(anchor))}` : "";
  return `${REFERENCE_PREFIX}${encodeURIComponent(id)}${query}`;
}

export function parseReferenceHref(href) {
  if (typeof href !== "string") return null;
  const match = REFERENCE_PATTERN.exec(href.trim());
  if (!match) return null;
  let noteId = match[1];
  try {
    noteId = decodeURIComponent(noteId);
  } catch {
    return null;
  }
  if (!noteId) return null;
  let anchor = null;
  if (match[2]) {
    const params = new URLSearchParams(match[2]);
    const encoded = params.get("a");
    if (encoded) {
      try {
        anchor = JSON.parse(base64UrlDecode(encoded));
      } catch {
        anchor = null;
      }
    }
  }
  return { noteId, anchor };
}

export function anchorFromBlock({ headingPath, quote, index } = {}) {
  return {
    v: 1,
    h: Array.isArray(headingPath)
      ? headingPath.map((item) => String(item ?? "").trim()).filter(Boolean)
      : [],
    q: String(quote ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
    i: Number.isInteger(index) && index >= 0 ? index : 0,
  };
}

const TEXT_PUNCTUATION = /[\s，。、；：？！…—–·,.!?;:'"“”‘’()（）[\]【】{}<>《》〈〉#\-_*`~|/\\+]+/g;

export function normalizeText(value) {
  return String(value ?? "").replace(TEXT_PUNCTUATION, "").toLowerCase();
}

function stripInlineMarkdown(value) {
  return String(value ?? "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/[*_~]{1,3}/g, "")
    .replace(/\\[\\`*_{}\[\]()#+\-.!]/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function shortText(value, length = 40) {
  const text = stripInlineMarkdown(value);
  return text.length > length ? text.slice(0, length) + "…" : text;
}

function pushBlock(targets, state, block) {
  const rawQuote = String(block.quote ?? "");
  const quote = (block.kind === "code" ? rawQuote.replace(/\s+/g, " ") : stripInlineMarkdown(rawQuote)).trim().slice(0, 80);
  const headingPath = state.stack.map((item) => item.text);
  const keepEmpty = block.kind === "code" || block.kind === "canvas" || block.kind === "table";
  if (quote || keepEmpty) {
    targets.push({
      headingPath,
      quote,
      index: state.index,
      label: block.label || quote || "内容块",
      kind: block.kind,
      level: block.level || 0,
    });
  }
  state.index += 1;
}

function readFenceTarget(lines, start) {
  const open = lines[start].match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!open) return null;
  const fenceChar = open[1][0];
  const fenceLength = open[1].length;
  const language = (open[2].trim().split(/\s+/)[0] || "").toLowerCase();
  const body = [];
  let cursor = start + 1;
  while (cursor < lines.length) {
    const closing = lines[cursor].match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
    if (closing && closing[1][0] === fenceChar && closing[1].length >= fenceLength) {
      cursor += 1;
      break;
    }
    body.push(lines[cursor]);
    cursor += 1;
  }
  const isCanvas = Boolean(CANVAS_LABELS[language]);
  return {
    cursor,
    block: {
      kind: isCanvas ? "canvas" : "code",
      quote: isCanvas ? "" : body.join("\n"),
      label: isCanvas ? CANVAS_LABELS[language] : language ? `代码块 · ${language}` : "代码块",
    },
  };
}

function readFenceBlock(lines, start) {
  return readFenceTarget(lines, start);
}

// 把 Markdown 拆成可引用的块，按最近标题栈组织，index 为标题范围内的块序号。
export function extractReferenceTargets(markdown) {
  const targets = [];
  if (typeof markdown !== "string" || !markdown.trim()) return targets;
  const lines = markdown.split(/\r?\n/);
  const state = { stack: [], index: 0 };
  let cursor = 0;
  while (cursor < lines.length) {
    const line = lines[cursor];
    if (!line.trim()) {
      cursor += 1;
      continue;
    }
    const fence = readFenceBlock(lines, cursor);
    if (fence) {
      pushBlock(targets, state, fence.block);
      cursor = fence.cursor;
      continue;
    }
    const heading = line.match(/^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/);
    if (heading) {
      const level = heading[1].length;
      const text = stripInlineMarkdown(heading[2] || "");
      while (state.stack.length && state.stack[state.stack.length - 1].level >= level) state.stack.pop();
      if (text) state.stack.push({ level, text });
      state.index = 0;
      pushBlock(targets, state, { kind: "heading", quote: text, label: text || "标题", level });
      cursor += 1;
      continue;
    }
    if (/^\s*\|/.test(line) && cursor + 1 < lines.length && TABLE_SEPARATOR.test(lines[cursor + 1])) {
      const rows = [];
      while (cursor < lines.length && /\|/.test(lines[cursor]) && lines[cursor].trim()) {
        rows.push(lines[cursor]);
        cursor += 1;
      }
      const text = rows
        .filter((row) => !TABLE_SEPARATOR.test(row))
        .map((row) => row.replace(/^\s*\||\|\s*$/g, "").replace(/\|/g, " "))
        .join(" ");
      pushBlock(targets, state, { kind: "table", quote: text, label: shortText(text) || "表格" });
      continue;
    }
    if (/^ {0,3}>/.test(line)) {
      const rows = [];
      while (cursor < lines.length && /^ {0,3}>/.test(lines[cursor])) {
        rows.push(lines[cursor].replace(/^ {0,3}>\s?/, ""));
        cursor += 1;
      }
      const text = rows.join(" ");
      pushBlock(targets, state, { kind: "quote", quote: text, label: shortText(text) || "引用" });
      continue;
    }
    const listItem = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (listItem) {
      const text = listItem[1].replace(/^\[[ xX]\]\s*/, "");
      pushBlock(targets, state, { kind: "list", quote: text, label: shortText(text) || "列表项" });
      cursor += 1;
      continue;
    }
    const paragraph = [];
    while (cursor < lines.length) {
      const next = lines[cursor];
      if (!next.trim()) break;
      if (readFenceBlock(lines, cursor)) break;
      if (/^ {0,3}(#{1,6})(?:[ \t]+|$)/.test(next)) break;
      if (/^ {0,3}>/.test(next)) break;
      if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(next)) break;
      if (/^\s*\|/.test(next) && cursor + 1 < lines.length && TABLE_SEPARATOR.test(lines[cursor + 1])) break;
      paragraph.push(next);
      cursor += 1;
    }
    const text = paragraph.join(" ");
    pushBlock(targets, state, { kind: "paragraph", quote: text, label: shortText(text) || "段落" });
  }
  return targets;
}

function cleanLabel(value) {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildReferenceMarkdown({ targetTitle, target, block } = {}) {
  const noteId = target?.id ?? target?.noteId ?? "";
  if (!noteId) return "";
  const anchor =
    block?.anchor && block.anchor.v
      ? block.anchor
      : anchorFromBlock({
          headingPath: block?.headingPath ?? block?.h,
          quote: block?.quote ?? block?.q,
          index: block?.index ?? block?.i,
        });
  const href = createReferenceHref({ noteId, anchor });
  if (!href) return "";
  const title = cleanLabel(targetTitle || target?.title || "笔记") || "笔记";
  const summary = cleanLabel(block?.quote || block?.label || "").slice(0, 24);
  const label = summary ? `《${title}》· ${summary}` : `《${title}》`;
  return `[${label}](${href})`;
}

function headingLevel(node) {
  const match = /^H([1-6])$/.exec(node?.tagName || "");
  return match ? Number(match[1]) : 0;
}

function collectDomBlocks(root) {
  if (!root?.querySelectorAll) return [];
  return Array.from(root.querySelectorAll(BLOCK_SELECTOR)).filter((node) => {
    for (let parent = node.parentElement; parent && parent !== root; parent = parent.parentElement) {
      if (CONTAINER_TAGS.has(parent.tagName)) return false;
      if (parent.classList?.contains("ns-canvas")) return false;
    }
    return true;
  });
}

function findHeadingSection(blocks, headingPath) {
  if (!Array.isArray(headingPath) || !headingPath.length) {
    const firstHeading = blocks.findIndex((block) => headingLevel(block));
    return { start: 0, end: firstHeading === -1 ? blocks.length : firstHeading, headingIndex: -1, headingLevel: 0 };
  }
  let depth = 0;
  let headingIndex = -1;
  let currentLevel = 0;
  for (let index = 0; index < blocks.length; index += 1) {
    const level = headingLevel(blocks[index]);
    if (!level) continue;
    if (depth > 0 && level <= currentLevel) continue;
    if (normalizeText(blocks[index].textContent) !== normalizeText(headingPath[depth])) continue;
    headingIndex = index;
    currentLevel = level;
    depth += 1;
    if (depth >= headingPath.length) break;
  }
  if (headingIndex < 0 || depth < headingPath.length) return null;
  let end = blocks.length;
  for (let index = headingIndex + 1; index < blocks.length; index += 1) {
    const level = headingLevel(blocks[index]);
    if (level && level <= currentLevel) {
      end = index;
      break;
    }
  }
  return { start: headingIndex, end, headingIndex, headingLevel: currentLevel };
}

function matchQuote(nodes, quote) {
  if (!quote) return null;
  let partial = null;
  for (const node of nodes) {
    const text = normalizeText(node.textContent);
    if (!text) continue;
    if (text === quote) return { element: node, exact: true };
    if (!partial && (text.includes(quote) || (quote.length >= 12 && quote.includes(text)))) partial = node;
  }
  return partial ? { element: partial, exact: false } : null;
}

// 在预览/编辑器 DOM 内定位锚点：标题路径 → 文本片段 → 块序号 → 标题本身。
export function resolveAnchorElement(root, anchor) {
  if (!root) return null;
  const blocks = collectDomBlocks(root);
  if (!blocks.length) return null;
  const safeAnchor = anchor && typeof anchor === "object" ? anchor : {};
  const quote = normalizeText(safeAnchor.q);
  const hasPath = Array.isArray(safeAnchor.h) && safeAnchor.h.length > 0;
  if (!hasPath && !quote && !Number.isInteger(safeAnchor.i)) return null;
  const section = findHeadingSection(blocks, safeAnchor.h);
  // 标题被重命名时无法命中标题路径，退化为全文文本匹配。
  if (!section) return matchQuote(blocks, quote);
  const candidates = blocks.slice(section.start, section.end);
  const matched = matchQuote(candidates, quote);
  if (matched) return matched;
  const index = Number.isInteger(safeAnchor.i) ? safeAnchor.i : 0;
  if (candidates[index]) return { element: candidates[index], exact: false };
  if (section.headingIndex >= 0) return { element: blocks[section.headingIndex], exact: false };
  return null;
}

export function highlightAnchor(element) {
  if (!element?.classList) return;
  clearTimeout(element._nsReferenceFlashTimer);
  element.classList.remove("ns-reference-flash");
  // 触发重排，确保连续定位时动画重新播放。
  void element.offsetWidth;
  element.classList.add("ns-reference-flash");
  element._nsReferenceFlashTimer = setTimeout(() => {
    element.classList.remove("ns-reference-flash");
  }, 2200);
}
