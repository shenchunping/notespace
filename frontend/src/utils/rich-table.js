import { $prose } from "@milkdown/kit/utils";
import { splitBlock } from "@milkdown/kit/prose/commands";
import { DOMSerializer, DOMParser as ProseDOMParser, Fragment } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import {
  CellSelection,
  TableMap,
  addColumnAfter as addColumnAfterCommand,
  addColumnBefore as addColumnBeforeCommand,
  addRowAfter as addRowAfterCommand,
  addRowBefore as addRowBeforeCommand,
  cellAround,
  columnResizingPluginKey,
  deleteColumn as deleteColumnCommand,
  deleteRow as deleteRowCommand,
  deleteTable as deleteTableCommand,
  findTable,
  fixTables,
  goToNextCell,
  isInTable,
  mergeCells as mergeCellsCommand,
  selectedRect,
  setCellAttr as setCellAttrCommand,
  splitCell as splitCellCommand,
} from "@milkdown/kit/prose/tables";
import {
  tableCellSchema,
  tableHeaderRowSchema,
  tableHeaderSchema,
  tableRowSchema,
  tableSchema,
} from "@milkdown/kit/preset/gfm";
import { editorViewOptionsCtx } from "@milkdown/kit/core";

export const TABLE_COLOR_SCHEMES = ["default", "zebra", "plain"];
export const TABLE_WIDTH_MODES = ["full", "fixed"];
export const TEXT_ALIGNS = ["left", "center", "right"];
export const VERTICAL_ALIGNS = ["top", "middle", "bottom"];

const TABLE_NODE = "table";
const HEADER_CELL_NODE = "table_header";
const HEADER_ROW_NODE = "table_header_row";
const TABLE_DOM_CLASS = "ns-rich-table";
const TABLE_DOM_ATTRIBUTES = ["data-ns-table", "data-border", "data-width", "data-color-scheme", "data-colwidth", "data-header-column"];
const COLGROUP_ATTR = "data-ns-colgroup";
const HEADER_ROW_ATTR = "data-ns-header";
const TABLE_HTML_PATTERN = /^\s*<table\b[\s\S]*<\/table>\s*$/i;
const COLWIDTH_PATTERN = /^\d+(,\d+)*$/;
const RICH_HTML_PATTERN = /<(?:p|div|li|h[1-6]|blockquote|pre|ul|ol|img|hr|br)\b/i;
const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([^()]*\)|[a-z]{3,20})$/i;
const CELL_NODE_NAMES = new Set(["table_cell", "table_header"]);

const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
const caf = typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : clearTimeout;

const serializerCache = new WeakMap();
let inertDocument = null;

function getInertDocument() {
  if (!inertDocument) inertDocument = document.implementation.createHTMLDocument("ns-rich-table");
  return inertDocument;
}

function normalizeColorScheme(value) {
  return TABLE_COLOR_SCHEMES.includes(value) ? value : "default";
}

function normalizeWidthMode(value) {
  return value === "fixed" ? "fixed" : "full";
}

function normalizeTextAlign(value) {
  if (typeof value !== "string") return null;
  const align = value.trim().toLowerCase();
  return TEXT_ALIGNS.includes(align) ? align : null;
}

function normalizeVerticalAlign(value) {
  if (typeof value !== "string") return null;
  const vertical = value.trim().toLowerCase();
  if (vertical === "center") return "middle";
  return VERTICAL_ALIGNS.includes(vertical) ? vertical : null;
}

function normalizeColor(value) {
  if (typeof value !== "string") return null;
  const color = value.trim();
  if (!color || color.length > 64) return null;
  if (/url\s*\(|expression\s*\(|var\s*\(/i.test(color)) return null;
  return COLOR_PATTERN.test(color) ? color : null;
}

function normalizeColwidths(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const width = Number(item);
    return Number.isFinite(width) && width > 0 ? Math.round(width) : 0;
  });
}

function sameNumbers(a, b) {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

function hasPositiveWidth(widths) {
  return widths.some((width) => width > 0);
}

function escapeAttribute(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function safeTableMap(tableNode) {
  try {
    return TableMap.get(tableNode);
  } catch {
    return null;
  }
}

function columnIndexAt(map, row, cellOffset) {
  if (!map || !map.width) return null;
  const start = row * map.width;
  for (let column = 0; column < map.width; column += 1) {
    if (map.map[start + column] === cellOffset) return column;
  }
  return null;
}

function columnAlignments(tableNode) {
  const map = safeTableMap(tableNode);
  const aligns = [];
  if (map && map.width) {
    for (let column = 0; column < map.width; column += 1) {
      const cell = tableNode.nodeAt(map.map[column]);
      aligns[column] = normalizeTextAlign(cell?.attrs.alignment) || "left";
    }
    return aligns;
  }
  const firstRow = tableNode.firstChild;
  if (firstRow) {
    let column = 0;
    firstRow.forEach((cell) => {
      for (let index = 0; index < (cell.attrs.colspan || 1); index += 1) {
        aligns[column] = normalizeTextAlign(cell.attrs.alignment) || "left";
        column += 1;
      }
    });
  }
  return aligns;
}

function collectColumnWidths(tableNode) {
  const map = safeTableMap(tableNode);
  if (!map || !map.width) return [];
  const widths = new Array(map.width).fill(0);
  tableNode.forEach((row, rowOffset, rowIndex) => {
    let cellOffset = rowOffset + 1;
    row.forEach((cell) => {
      const start = columnIndexAt(map, rowIndex, cellOffset);
      const colwidth = cell.attrs.colwidth;
      if (start != null && Array.isArray(colwidth)) {
        for (let index = 0; index < (cell.attrs.colspan || 1); index += 1) {
          const width = Number(colwidth[index]) || 0;
          if (width > 0 && !widths[start + index]) widths[start + index] = width;
        }
      }
      cellOffset += cell.nodeSize;
    });
  });
  return widths;
}

export function getTableColwidths(tableNode) {
  const fromCells = collectColumnWidths(tableNode);
  if (hasPositiveWidth(fromCells)) return fromCells;
  return normalizeColwidths(tableNode.attrs.colwidths);
}

function detectHeaderColumn(tableNode) {
  const map = safeTableMap(tableNode);
  if (!map || !map.width || map.height < 2) return false;
  let headerCount = 0;
  let cellCount = 0;
  for (let row = 1; row < map.height; row += 1) {
    const cell = tableNode.nodeAt(map.map[row * map.width]);
    if (!cell) continue;
    if (cell.type.name === HEADER_CELL_NODE) headerCount += 1;
    else cellCount += 1;
  }
  return headerCount > 0 && cellCount === 0;
}

function isGfmCellContent(cell) {
  if (cell.childCount === 0) return true;
  if (cell.childCount !== 1) return false;
  return cell.firstChild.type.name === "paragraph";
}

// 判定规则必须与序列化保持一致：一旦某个属性无法用 GFM 表达，就整体走 HTML 表格。
export function isAdvancedTable(tableNode) {
  if (!tableNode || tableNode.type.name !== TABLE_NODE) return false;
  const tableAttrs = tableNode.attrs;
  if (tableAttrs.headerColumn === true) return true;
  if (normalizeColorScheme(tableAttrs.colorScheme) !== "default") return true;
  if (tableAttrs.borderless === true) return true;
  if (normalizeWidthMode(tableAttrs.widthMode) !== "full") return true;
  if (hasPositiveWidth(getTableColwidths(tableNode))) return true;

  const map = safeTableMap(tableNode);
  const aligns = columnAlignments(tableNode);
  let advanced = false;
  tableNode.forEach((row, rowOffset, rowIndex) => {
    if (advanced) return;
    const isHeaderRow = row.type.name === "table_header_row";
    // GFM 管道表格必须有表头行，无标题行只能落成 HTML。
    if (rowIndex === 0 && !isHeaderRow) {
      advanced = true;
      return;
    }
    let cellOffset = rowOffset + 1;
    row.forEach((cell) => {
      if (advanced) {
        cellOffset += cell.nodeSize;
        return;
      }
      if (isHeaderRow && cell.type.name !== HEADER_CELL_NODE) advanced = true;
      if (!isHeaderRow && cell.type.name === HEADER_CELL_NODE) advanced = true;
      if (cell.attrs.colspan > 1 || cell.attrs.rowspan > 1) advanced = true;
      if (normalizeColor(cell.attrs.background)) advanced = true;
      if (normalizeVerticalAlign(cell.attrs.verticalAlign)) advanced = true;
      if (!isGfmCellContent(cell)) advanced = true;
      const column = columnIndexAt(map, rowIndex, cellOffset);
      const columnAlign = column != null ? aligns[column] : "left";
      if ((normalizeTextAlign(cell.attrs.alignment) || "left") !== columnAlign) advanced = true;
      const textAlign = normalizeTextAlign(cell.attrs.textAlign);
      if (textAlign && textAlign !== columnAlign) advanced = true;
      cellOffset += cell.nodeSize;
    });
  });
  return advanced;
}

function cellStyleText(attrs) {
  const styles = [];
  const align = normalizeTextAlign(attrs.textAlign) || normalizeTextAlign(attrs.alignment);
  if (align && align !== "left") styles.push(`text-align: ${align}`);
  const vertical = normalizeVerticalAlign(attrs.verticalAlign);
  if (vertical) styles.push(`vertical-align: ${vertical}`);
  const background = normalizeColor(attrs.background);
  if (background) styles.push(`background-color: ${background}`);
  return styles.join("; ");
}

export function cellDomAttributes(attrs) {
  const domAttrs = {};
  if (Number(attrs.colspan) > 1) domAttrs.colspan = String(attrs.colspan);
  if (Number(attrs.rowspan) > 1) domAttrs.rowspan = String(attrs.rowspan);
  if (Array.isArray(attrs.colwidth) && attrs.colwidth.some((width) => Number(width) > 0)) {
    domAttrs["data-colwidth"] = attrs.colwidth.join(",");
  }
  const style = cellStyleText(attrs);
  if (style) domAttrs.style = style;
  return domAttrs;
}

/** 高级表格的 data-* 属性；普通表格返回空对象，避免复制和编辑态带上无意义标记。 */
export function tableDomAttributes(tableNode) {
  if (!isAdvancedTable(tableNode)) return {};
  const attrs = tableNode.attrs;
  const widths = getTableColwidths(tableNode);
  const domAttrs = {
    "data-ns-table": "advanced",
    "data-border": attrs.borderless ? "false" : "true",
    "data-width": normalizeWidthMode(attrs.widthMode),
    "data-color-scheme": normalizeColorScheme(attrs.colorScheme),
  };
  if (hasPositiveWidth(widths)) domAttrs["data-colwidth"] = widths.join(",");
  if (attrs.headerColumn === true) domAttrs["data-header-column"] = "true";
  return domAttrs;
}

function serializeCellContent(cell) {
  const schema = cell.type.schema;
  let serializer = serializerCache.get(schema);
  if (!serializer) {
    serializer = DOMSerializer.fromSchema(schema);
    serializerCache.set(schema, serializer);
  }
  const doc = getInertDocument();
  const container = doc.createElement("div");
  container.appendChild(serializer.serializeFragment(cell.content, { document: doc }));
  // Markdown 的原始 HTML 块遇到空行即结束，单元格内的换行要写成字符引用才能整表往返。
  return container.innerHTML.replace(/\r?\n/g, "&#10;");
}

function serializeCellHtml(cell, tag) {
  const attrs = [];
  if (Number(cell.attrs.colspan) > 1) attrs.push(` colspan="${cell.attrs.colspan}"`);
  if (Number(cell.attrs.rowspan) > 1) attrs.push(` rowspan="${cell.attrs.rowspan}"`);
  const style = cellStyleText(cell.attrs);
  if (style) attrs.push(` style="${escapeAttribute(style)}"`);
  return `<${tag}${attrs.join("")}>${serializeCellContent(cell)}</${tag}>`;
}

function serializeRowHtml(row) {
  const cells = [];
  row.forEach((cell) => {
    const tag = cell.type.name === HEADER_CELL_NODE ? "th" : "td";
    cells.push(serializeCellHtml(cell, tag));
  });
  return `<tr>${cells.join("")}</tr>`;
}

export function serializeTableHtml(tableNode) {
  if (!tableNode || tableNode.type.name !== TABLE_NODE) return "";
  const attrs = tableNode.attrs;
  const widths = getTableColwidths(tableNode);
  const hasWidths = hasPositiveWidth(widths);
  const head = [
    `<table data-ns-table="advanced" data-border="${attrs.borderless ? "false" : "true"}"`,
    ` data-width="${normalizeWidthMode(attrs.widthMode)}"`,
    ` data-color-scheme="${normalizeColorScheme(attrs.colorScheme)}"`,
  ];
  if (hasWidths) head.push(` data-colwidth="${widths.join(",")}"`);
  if (attrs.headerColumn === true) head.push(' data-header-column="true"');
  head.push(">");

  const parts = [head.join("")];
  if (hasWidths) {
    const cols = widths.map((width) => (width > 0 ? `<col style="width: ${width}px">` : "<col>")).join("");
    parts.push(`<colgroup>${cols}</colgroup>`);
  }
  const headerRows = [];
  const bodyRows = [];
  tableNode.forEach((row, _offset, index) => {
    if (index === 0 && row.type.name === "table_header_row") headerRows.push(row);
    else bodyRows.push(row);
  });
  if (headerRows.length) {
    parts.push(`<thead>\n${headerRows.map(serializeRowHtml).join("\n")}\n</thead>`);
  }
  if (bodyRows.length) {
    parts.push(`<tbody>\n${bodyRows.map(serializeRowHtml).join("\n")}\n</tbody>`);
  }
  parts.push("</table>");
  return parts.join("\n");
}

export function isTableHtmlValue(value) {
  return typeof value === "string" && TABLE_HTML_PATTERN.test(value);
}

function readStyleValue(dom, property) {
  if (!dom || typeof dom.getAttribute !== "function") return "";
  const style = dom.style;
  if (!style || typeof style.getPropertyValue !== "function") return "";
  return style.getPropertyValue(property) || "";
}

function readTableColwidths(dom) {
  if (!dom || typeof dom.getAttribute !== "function") return [];
  const data = dom.getAttribute("data-colwidth");
  if (data && COLWIDTH_PATTERN.test(data)) {
    return data.split(",").map((item) => Number(item) || 0);
  }
  const cols = dom.querySelectorAll ? dom.querySelectorAll("colgroup > col") : [];
  return Array.from(cols).map((col) => {
    const raw = readStyleValue(col, "width") || col.getAttribute("width") || "";
    const width = Number.parseFloat(raw);
    return Number.isFinite(width) && width > 0 ? Math.round(width) : 0;
  });
}

function readTableAttrs(dom) {
  if (!dom || typeof dom.getAttribute !== "function") return {};
  const dataset = dom.dataset || {};
  return {
    headerColumn: dataset.headerColumn === "true",
    colorScheme: normalizeColorScheme(dataset.colorScheme),
    borderless: dataset.border === "false",
    widthMode: dataset.width === "fixed" ? "fixed" : "full",
    colwidths: readTableColwidths(dom),
  };
}

function readCellAttrs(dom) {
  const attrs = {
    colspan: 1,
    rowspan: 1,
    colwidth: null,
    alignment: "left",
    background: null,
    textAlign: null,
    verticalAlign: null,
  };
  if (!dom || typeof dom.getAttribute !== "function") return attrs;
  const colspan = Number(dom.getAttribute("colspan")) || 1;
  const rowspan = Number(dom.getAttribute("rowspan")) || 1;
  attrs.colspan = colspan > 0 ? colspan : 1;
  attrs.rowspan = rowspan > 0 ? rowspan : 1;
  const data = dom.getAttribute("data-colwidth");
  if (data && COLWIDTH_PATTERN.test(data)) {
    const widths = data.split(",").map((item) => Number(item) || 0);
    if (widths.length === attrs.colspan) attrs.colwidth = widths;
  }
  attrs.alignment = normalizeTextAlign(readStyleValue(dom, "text-align")) || "left";
  attrs.verticalAlign = normalizeVerticalAlign(readStyleValue(dom, "vertical-align"));
  attrs.background = normalizeColor(readStyleValue(dom, "background-color"));
  return attrs;
}

function rebuildTable(tableNode, transformCell) {
  const map = safeTableMap(tableNode);
  if (!map || !map.width) return tableNode;
  const rows = [];
  tableNode.forEach((row, rowOffset, rowIndex) => {
    const cells = [];
    let cellOffset = rowOffset + 1;
    row.forEach((cell) => {
      const column = columnIndexAt(map, rowIndex, cellOffset);
      cells.push(transformCell(cell, { row: rowIndex, column, map }) || cell);
      cellOffset += cell.nodeSize;
    });
    rows.push(row.type.create(row.attrs, Fragment.fromArray(cells), row.marks));
  });
  return tableNode.type.create(tableNode.attrs, Fragment.fromArray(rows), tableNode.marks);
}

function applyColumnWidths(tableNode, widths) {
  return rebuildTable(tableNode, (cell, { column }) => {
    if (column == null) return null;
    const span = Math.max(1, Number(cell.attrs.colspan) || 1);
    const next = [];
    for (let index = 0; index < span; index += 1) next.push(widths[column + index] || 0);
    const colwidth = next.some((width) => width > 0) ? next : null;
    return cell.type.create({ ...cell.attrs, colwidth }, cell.content, cell.marks);
  });
}

function normalizeCellAlignments(tableNode) {
  const aligns = columnAlignments(tableNode);
  return rebuildTable(tableNode, (cell, { column }) => {
    const alignment = normalizeTextAlign(cell.attrs.alignment) || "left";
    const columnAlign = column != null ? aligns[column] : alignment;
    const textAlign = alignment !== columnAlign ? alignment : null;
    if (textAlign === cell.attrs.textAlign) return null;
    return cell.type.create({ ...cell.attrs, textAlign }, cell.content, cell.marks);
  });
}

function finalizeParsedTable(tableNode) {
  let node = tableNode;
  const widths = getTableColwidths(node);
  if (hasPositiveWidth(widths)) node = applyColumnWidths(node, widths);
  node = normalizeCellAlignments(node);
  const headerColumn = node.attrs.headerColumn === true || detectHeaderColumn(node);
  if (headerColumn === node.attrs.headerColumn) return node;
  return node.type.create({ ...node.attrs, headerColumn }, node.content, node.marks);
}

export function parseTableHtml(html, schema) {
  if (!schema || !isTableHtmlValue(html)) return [];
  const doc = getInertDocument();
  const container = doc.createElement("div");
  container.innerHTML = html;
  const elements = Array.from(container.children).filter((element) => element.tagName === "TABLE");
  if (!elements.length) return [];
  const parser = ProseDOMParser.fromSchema(schema);
  const tables = [];
  elements.forEach((element) => {
    const wrapper = doc.createElement("div");
    wrapper.appendChild(element.cloneNode(true));
    let parsed = null;
    try {
      parsed = parser.parse(wrapper);
    } catch {
      return;
    }
    const tableNode = parsed.firstChild;
    if (!tableNode || tableNode.type.name !== TABLE_NODE) return;
    tables.push(finalizeParsedTable(tableNode));
  });
  return tables;
}

function extendCellSchema(baseSchema, tag) {
  return baseSchema.extendSchema((prev) => (ctx) => {
    const spec = prev(ctx);
    return {
      ...spec,
      content: "block+",
      attrs: {
        ...spec.attrs,
        background: { default: null, validate: "string|null" },
        textAlign: { default: null, validate: "string|null" },
        verticalAlign: { default: null, validate: "string|null" },
      },
      parseDOM: [{ tag, getAttrs: (dom) => readCellAttrs(dom) }],
      toDOM(node) {
        return [tag, cellDomAttributes(node.attrs), 0];
      },
    };
  });
}

export const richTableCellSchema = extendCellSchema(tableCellSchema, "td");
export const richTableHeaderSchema = extendCellSchema(tableHeaderSchema, "th");

export const richTableRowSchema = tableRowSchema.extendSchema((prev) => (ctx) => ({
  ...prev(ctx),
  content: "(table_cell | table_header)*",
}));

export const richTableHeaderRowSchema = tableHeaderRowSchema.extendSchema((prev) => (ctx) => {
  const spec = prev(ctx);
  return {
    ...spec,
    content: "(table_header | table_cell)*",
    parseDOM: [
      { tag: "tr[data-is-header]" },
      {
        tag: "tr",
        getAttrs: (dom) => {
          if (!dom || typeof dom.querySelectorAll !== "function") return false;
          // 标题列会在 tbody 行首放 th，这类行仍是普通行，不能整体当成表头行。
          if (dom.closest && dom.closest("thead")) return {};
          const cells = Array.from(dom.children || []);
          const hasHeader = cells.some((cell) => cell.tagName === "TH");
          const hasCell = cells.some((cell) => cell.tagName === "TD");
          return hasHeader && !hasCell ? {} : false;
        },
      },
    ],
  };
});

export const richTableSchema = tableSchema.extendSchema((prev) => (ctx) => {
  const spec = prev(ctx);
  const baseRunner = spec.toMarkdown.runner;
  return {
    ...spec,
    content: "(table_header_row | table_row)+",
    attrs: {
      ...spec.attrs,
      headerColumn: { default: false, validate: "boolean" },
      colorScheme: { default: "default", validate: "string" },
      borderless: { default: false, validate: "boolean" },
      widthMode: { default: "full", validate: "string" },
      colwidths: {
        default: [],
        validate(value) {
          if (!Array.isArray(value)) throw new TypeError("colwidths must be an array");
        },
      },
    },
    parseDOM: [{ tag: "table", getAttrs: (dom) => readTableAttrs(dom) }],
    toDOM(node) {
      return ["table", tableDomAttributes(node), ["tbody", 0]];
    },
    toMarkdown: {
      ...spec.toMarkdown,
      runner(state, node) {
        if (isAdvancedTable(node)) {
          state.addNode("html", void 0, serializeTableHtml(node));
          return;
        }
        baseRunner(state, node);
      },
    },
  };
});

function isInsideCell($pos) {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    if (CELL_NODE_NAMES.has($pos.node(depth).type.name)) return true;
  }
  return false;
}

// 列表项首块必须是段落，把段落替换成表格会产生非法结构，这类位置保留原始 HTML。
function isFirstBlockOfListItem($pos) {
  if ($pos.depth < 2) return false;
  if ($pos.parent.type.name !== "paragraph") return false;
  const parentIndex = $pos.depth - 1;
  if ($pos.node(parentIndex).type.name !== "list_item") return false;
  return $pos.index(parentIndex) === 0;
}

function replaceHtmlTable(tr, item) {
  const { parent, offset, node, tables, parentStart, pos } = item;
  const fragment = Fragment.fromArray(tables);
  if (parent.type.name === "paragraph") {
    if (parent.childCount === 1) {
      tr.replaceWith(parentStart, parentStart + parent.nodeSize, fragment);
      return;
    }
    const before = parent.content.cut(0, offset);
    const after = parent.content.cut(offset + node.nodeSize);
    const parts = [];
    if (before.size) parts.push(parent.type.create(parent.attrs, before));
    parts.push(...tables);
    if (after.size) parts.push(parent.type.create(parent.attrs, after));
    tr.replaceWith(parentStart, parentStart + parent.nodeSize, Fragment.fromArray(parts));
    return;
  }
  tr.replaceWith(pos, pos + node.nodeSize, fragment);
}

function buildHtmlTableTransaction(state) {
  const replacements = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "html") return;
    if (!isTableHtmlValue(node.attrs.value)) return;
    const $pos = state.doc.resolve(pos);
    if (isInsideCell($pos) || isFirstBlockOfListItem($pos)) return;
    const tables = parseTableHtml(node.attrs.value, state.schema);
    if (!tables.length) return;
    replacements.push({
      pos,
      node,
      tables,
      parent: $pos.parent,
      parentStart: $pos.before($pos.depth),
      offset: $pos.parentOffset,
    });
  });
  if (!replacements.length) return null;
  const tr = state.tr;
  for (let index = replacements.length - 1; index >= 0; index -= 1) {
    replaceHtmlTable(tr, replacements[index]);
  }
  return tr;
}

function syncColwidthAttrs(tr) {
  const targets = [];
  tr.doc.descendants((node, pos) => {
    if (node.type.name !== TABLE_NODE) return;
    const widths = collectColumnWidths(node);
    if (!hasPositiveWidth(widths)) return;
    if (!sameNumbers(widths, normalizeColwidths(node.attrs.colwidths))) {
      targets.push({ pos, attrs: { ...node.attrs, colwidths: widths } });
    }
  });
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    tr.setNodeMarkup(targets[index].pos, null, targets[index].attrs);
  }
  return targets.length > 0;
}

/**
 * 结构命令（含 Crepe 的行列手柄）后修复 TableMap。
 * Crepe 的 addRowWithAlignment 不处理跨插入位置的 rowspan，会生成 collision/missing；
 * prosemirror-tables 的 fixTables 正是按 TableMap.problems 修复这类非法表格。
 */
export function normalizeTableAfterStructureChange(state, oldState) {
  const tr = fixTables(state, oldState);
  return tr && tr.docChanged ? tr : null;
}

/** 首次加载或外部 markdown 直接写入后，手动把 html 表格节点归一化为可编辑的 table 节点。 */
export function normalizeHtmlTables(view) {
  if (!view || view.isDestroyed) return false;
  const tr = buildHtmlTableTransaction(view.state);
  if (!tr || !tr.steps.length) return false;
  syncColwidthAttrs(tr);
  view.dispatch(tr.scrollIntoView());
  return true;
}

function findTableElement(dom) {
  if (!dom || dom.nodeType !== 1) return null;
  if (dom.tagName === "TABLE") return dom;
  return dom.querySelector("table.children") || dom.querySelector("table");
}

function applyTableDomAttributes(element, tableNode) {
  const attrs = tableDomAttributes(tableNode);
  TABLE_DOM_ATTRIBUTES.forEach((name) => {
    if (name in attrs) {
      const value = String(attrs[name]);
      if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    } else if (element.hasAttribute(name)) {
      element.removeAttribute(name);
    }
  });
  if (attrs["data-ns-table"]) element.classList.add(TABLE_DOM_CLASS);
  else element.classList.remove(TABLE_DOM_CLASS);
}

/**
 * Crepe 的表格 node view 只渲染 table.children > tbody（contentDOM），不会渲染 colgroup，
 * 导致 colwidth 在编辑态没有视觉效果。这里在 contentDOM 之外（table 的首个子节点）同步一个
 * colgroup，让 HTML 导入或列宽拖拽产生的列宽真正生效；contentDOM 与选区不受影响。
 * 即使没有列宽也要保留 colgroup：prosemirror-tables 的 displayColumnWidth 固定把
 * table.firstChild 当 colgroup（prosemirror-tables/dist/index.js:2542-2550），
 * 否则拖拽时会把 tbody/tr 当列处理并误删行。
 */
function syncTableColgroup(element, tableNode) {
  const widths = getTableColwidths(tableNode);
  // 只看直接子节点，避免误命中单元格里嵌套表格的 colgroup。
  let group = Array.from(element.children).find((child) => child.tagName === "COLGROUP" && child.hasAttribute(COLGROUP_ATTR));
  const map = safeTableMap(tableNode);
  const count = map && map.width ? map.width : widths.length;
  if (!count) {
    if (group) group.remove();
    return;
  }
  if (!group) {
    group = element.ownerDocument.createElement("colgroup");
    group.setAttribute(COLGROUP_ATTR, "true");
    element.insertBefore(group, element.firstChild);
  }
  while (group.children.length > count) group.removeChild(group.lastElementChild);
  for (let index = 0; index < count; index += 1) {
    let col = group.children[index];
    if (!col) {
      col = element.ownerDocument.createElement("col");
      group.appendChild(col);
    }
    const width = widths[index] > 0 ? `${widths[index]}px` : "";
    if (col.style.width !== width) col.style.width = width;
  }
}

/**
 * 表头行标记写在 table 元素上，而不是 <tr> 上：
 * tbody 是 contentDOM，向其中的 <tr> 写属性会被 ProseMirror 判定为外部改动并重建整个表格视图，
 * 形成「同步 → 重建 → 再同步」的死循环。table 元素在 contentDOM 之外，ignoreMutation 会忽略。
 */
function syncTableHeaderFlag(element, tableNode) {
  const hasHeader = tableNode.childCount > 0 && tableNode.child(0).type.name === HEADER_ROW_NODE;
  if (hasHeader) {
    if (element.getAttribute(HEADER_ROW_ATTR) !== "true") element.setAttribute(HEADER_ROW_ATTR, "true");
  } else if (element.hasAttribute(HEADER_ROW_ATTR)) {
    element.removeAttribute(HEADER_ROW_ATTR);
  }
}

function syncTableElements(view) {
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== TABLE_NODE) return;
    const dom = view.nodeDOM(pos);
    const element = findTableElement(dom);
    if (!element) return;
    applyTableDomAttributes(element, node);
    // 编辑态表头行与普通行同在 tbody 中，斑马纹需要知道首行是否为表头行。
    if (element.classList.contains(TABLE_DOM_CLASS)) syncTableHeaderFlag(element, node);
    // 无列宽时宽度交给 CSS 的 data-width；有列宽时保留 columnResizing 写入的内联宽度，
    // 避免 rAF 同步把刚拖出来的宽度抹掉。
    if (!hasPositiveWidth(getTableColwidths(node))) {
      element.style.width = "";
      element.style.minWidth = "";
    }
    // 仅当 nodeDOM 是包装层时才插入 colgroup，避免在普通 table 的 contentDOM 内改动 DOM。
    if (element !== dom) syncTableColgroup(element, node);
  });
}

/** 供编辑器在 crepe.create() 之后主动补一次同步（表格 node view 由 Vue 异步挂载）。 */
export function syncTableDom(view) {
  if (!view || view.isDestroyed) return;
  syncTableElements(view);
  // HTML 表格归一化会替换节点，Crepe 的表格视图随后异步重建；按帧补几次，保证最终 DOM 带上标记。
  let tries = 0;
  const retry = () => {
    if (view.isDestroyed || tries >= 6) return;
    tries += 1;
    syncTableElements(view);
    raf(retry);
  };
  raf(retry);
}

function tableDecorations(state) {
  const decorations = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== TABLE_NODE) return;
    const attrs = tableDomAttributes(node);
    if (!attrs["data-ns-table"]) return;
    decorations.push(Decoration.node(pos, pos + node.nodeSize, { ...attrs, class: TABLE_DOM_CLASS }));
  });
  return DecorationSet.create(state.doc, decorations);
}

export const richTablePluginKey = new PluginKey("ns-rich-table");

export const richTablePlugin = $prose(() => {
  let frame = 0;
  const schedule = (view) => {
    if (frame) return;
    frame = raf(() => {
      frame = 0;
      if (!view.isDestroyed) syncTableElements(view);
    });
  };
  return new Plugin({
    key: richTablePluginKey,
    props: { decorations: tableDecorations },
    // Crepe 的表格 node view 不会应用 table 自身 toDOM 的属性，这里补齐编辑态 data-* 与 HTML 表格归一化。
    appendTransaction(transactions, oldState, newState) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      const normalizeTr = buildHtmlTableTransaction(newState);
      if (normalizeTr) {
        syncColwidthAttrs(normalizeTr);
        return normalizeTr.steps.length ? normalizeTr : null;
      }
      // 行列手柄/结构命令后优先修复 TableMap，下一轮 appendTransaction 再同步 colwidths。
      const fixedTr = normalizeTableAfterStructureChange(newState, oldState);
      if (fixedTr) return fixedTr;
      const widthTr = newState.tr;
      return syncColwidthAttrs(widthTr) ? widthTr : null;
    },
    view(view) {
      schedule(view);
      // Crepe 的表格 node view 由 Vue 异步挂载，首次 schedule 可能还没拿到 table.children；
      // 监听表格节点插入后补一次同步，避免编辑态丢失 data-* 与 colgroup。
      const observer =
        typeof MutationObserver === "function"
          ? new MutationObserver((records) => {
              for (const record of records) {
                for (const node of record.addedNodes) {
                  if (node.nodeType !== 1) continue;
                  if (
                    node.tagName === "TABLE" ||
                    (typeof node.querySelector === "function" && node.querySelector("table")) ||
                    node.classList?.contains("milkdown-table-block")
                  ) {
                    schedule(view);
                    return;
                  }
                }
              }
            })
          : null;
      observer?.observe(view.dom, { childList: true, subtree: true });
      /**
       * Crepe 的 TableNodeView.stopEvent 在 mousedown 命中 td/th 且需要切换选区时返回 true，
       * 而 prosemirror-view 的内建 mousedown 监听会先判断 eventBelongsToView，再调用
       * handleDOMEvents（prosemirror-view/dist/index.cjs:2996-2997、3034-3038），
       * stopEvent 返回 true 时 handleDOMEvents 根本不会被调用，columnResizing 也就拿不到 mousedown。
       * 这里在捕获阶段识别「已激活列宽手柄」并直接转发给 handleDOMEvents。
       */
      const forwardResizeMousedown = (event) => {
        if (event.button !== 0) return;
        const resizeState = columnResizingPluginKey.getState(view.state);
        if (!resizeState || resizeState.activeHandle < 0) return;
        const handled = view.someProp("handleDOMEvents", (handlers) => {
          const handler = handlers.mousedown;
          return handler ? handler(view, event) || event.defaultPrevented : false;
        });
        if (!handled) return;
        // handleMouseDown 已 preventDefault，ProseMirror 会直接跳过后续处理；
        // 阻止冒泡避免其他监听重复处理同一次拖拽。
        event.stopPropagation();
      };
      view.dom.addEventListener("mousedown", forwardResizeMousedown, true);
      return {
        update(current) {
          // Crepe 的表格 node view 在 update 中可能重建 table 元素（丢失我们写入的 data-* 与 colgroup），
          // 因此每次视图更新后都按帧补一次同步，而不是只在 doc 变化时同步。
          schedule(current);
        },
        destroy() {
          view.dom.removeEventListener("mousedown", forwardResizeMousedown, true);
          observer?.disconnect();
          if (frame) caf(frame);
          frame = 0;
        },
      };
    },
  });
});

const DRAG_THRESHOLD = 3;

export const tableInteractionPluginKey = new PluginKey("ns-table-interaction");

/**
 * 单元格交互插件：范围拖选与 Tab/Enter/Delete 键位。
 * 键鼠事件统一在捕获阶段处理，因为 Crepe 的 TableNodeView.stopEvent 会吞掉 td/th 的
 * mousedown，且 gfm 预设的 tableKeymap（Enter→退出表格、Backspace→清空单元格）
 * 注册在我们之前，普通 handleKeyDown/handleDOMEvents 无法抢先。
 */
export const tableInteractionPlugin = $prose(
  () =>
    new Plugin({
      key: tableInteractionPluginKey,
      view(view) {
        let pendingDrag = null;

        const onMouseDown = (event) => {
          pendingDrag = null;
          if (event.button !== 0 || event.defaultPrevented) return;
          if (event.ctrlKey || event.metaKey) return;
          if (!(event.target instanceof Element)) return;
          if (!event.target.closest("td, th")) return;
          if (event.shiftKey) {
            // Shift+点击扩展选区交给 prosemirror-tables 自身实现，这里只做事件转发。
            const handled = view.someProp("handleDOMEvents", (handlers) => {
              const handler = handlers.mousedown;
              return handler ? handler(view, event) || event.defaultPrevented : false;
            });
            if (handled) event.stopPropagation();
            return;
          }
          const cellPos = cellPosAtCoords(view, event);
          if (cellPos == null) return;
          pendingDrag = { cellPos, x: event.clientX, y: event.clientY };
        };

        const onMouseUp = (event) => {
          const drag = pendingDrag;
          pendingDrag = null;
          if (!drag || event.button !== 0) return;
          // 单击不改变选区，保留 Crepe 与原生文本选择的行为。
          if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) < DRAG_THRESHOLD) return;
          const headCellPos = cellPosAtCoords(view, event);
          if (headCellPos == null || headCellPos === drag.cellPos) return;
          const doc = view.state.doc;
          const anchorTable = findTable(doc.resolve(drag.cellPos));
          const headTable = findTable(doc.resolve(headCellPos));
          if (!anchorTable || !headTable || anchorTable.pos !== headTable.pos) return;
          try {
            const selection = CellSelection.create(doc, drag.cellPos, headCellPos);
            view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
          } catch {
            // 位置在拖拽期间失效时保持原有选区。
          }
        };

        const onKeyDown = (event) => handleTableKeydown(event, view);

        view.dom.addEventListener("mousedown", onMouseDown, true);
        view.dom.addEventListener("mouseup", onMouseUp, true);
        view.dom.addEventListener("keydown", onKeyDown, true);
        return {
          destroy() {
            view.dom.removeEventListener("mousedown", onMouseDown, true);
            view.dom.removeEventListener("mouseup", onMouseUp, true);
            view.dom.removeEventListener("keydown", onKeyDown, true);
          },
        };
      },
    }),
);

/**
 * 表格数据的粘贴/复制不能靠插件 props 抢先：milkdown 内置 clipboard 插件在核心阶段注册，
 * 它的 handlePaste 与 clipboardTextSerializer 总排在我们的插件之前。
 * 因此挂到 EditorView 的 props 上（view 级 props 优先级最高）；
 * 非表格数据返回 false/undefined，仍会回落到 clipboard 插件与 pasteCleanPlugin。
 */
export function installTableClipboardProps(ctx) {
  if (!ctx || typeof ctx.update !== "function") return;
  ctx.update(editorViewOptionsCtx, (prev) => ({
    ...prev,
    handlePaste: (view, event) => handleTableClipboardPaste(view, event),
    clipboardTextSerializer: (_slice, view) => selectionToTsv(view.state) || undefined,
  }));
}

function handleTableClipboardPaste(view, event) {
  if (!view || view.isDestroyed) return false;
  if (!event.clipboardData || event.clipboardData.files?.length) return false;
  if (isNestedEditableTarget(event.target) || isInCodeBlock(view.state)) return false;
  const data = readClipboardTable(event.clipboardData, view.state.schema);
  if (!data) return false;
  return applyTablePaste(view, data);
}

function emptyTableState(selection) {
  return {
    inTable: false,
    table: null,
    tablePos: null,
    tableStart: null,
    cell: null,
    cellPos: null,
    row: null,
    column: null,
    rowCount: 0,
    columnCount: 0,
    isHeaderRow: false,
    isHeaderCell: false,
    headerColumn: false,
    colorScheme: "default",
    borderless: false,
    widthMode: "full",
    colwidths: [],
    alignment: null,
    cellAlignment: null,
    textAlign: null,
    verticalAlign: null,
    background: null,
    isAdvanced: false,
    selectionType: selection instanceof CellSelection ? "cells" : "text",
  };
}

export function readTableState(state) {
  const selection = state.selection;
  const found = findTable(selection.$from) || findTable(selection.$head);
  let tableNode = found ? found.node : null;
  let tablePos = found ? found.pos : null;
  if (!tableNode && selection.node?.type.name === TABLE_NODE) {
    tableNode = selection.node;
    tablePos = selection.from;
  }
  if (!tableNode || tablePos == null) return emptyTableState(selection);

  const tableStart = tablePos + 1;
  const map = safeTableMap(tableNode);
  let cell = null;
  let cellPos = null;
  if (selection.node && CELL_NODE_NAMES.has(selection.node.type.name)) {
    cell = selection.node;
    cellPos = selection.from;
  } else if (selection instanceof CellSelection) {
    // CellSelection 的位置在单元格起点，cellAround 找不到，直接用锚点单元格。
    cell = selection.$anchorCell.nodeAfter;
    cellPos = selection.$anchorCell.pos;
  } else {
    const $cell = cellAround(selection.$head) || cellAround(selection.$from);
    if ($cell) {
      cell = $cell.nodeAfter;
      cellPos = $cell.pos;
    }
  }

  let row = null;
  let column = null;
  if (map && map.width && cellPos != null) {
    const index = map.map.indexOf(cellPos - tableStart);
    if (index >= 0) {
      row = Math.floor(index / map.width);
      column = index % map.width;
    }
  }
  const aligns = columnAlignments(tableNode);
  const cellAttrs = cell ? cell.attrs : null;
  return {
    inTable: true,
    table: tableNode,
    tablePos,
    tableStart,
    cell,
    cellPos,
    row,
    column,
    rowCount: map ? map.height : tableNode.childCount,
    columnCount: map ? map.width : 0,
    isHeaderRow: row === 0 && tableNode.firstChild?.type.name === "table_header_row",
    isHeaderCell: cell ? cell.type.name === HEADER_CELL_NODE : false,
    headerColumn: tableNode.attrs.headerColumn === true || detectHeaderColumn(tableNode),
    colorScheme: normalizeColorScheme(tableNode.attrs.colorScheme),
    borderless: tableNode.attrs.borderless === true,
    widthMode: normalizeWidthMode(tableNode.attrs.widthMode),
    colwidths: getTableColwidths(tableNode),
    alignment: column != null ? aligns[column] : null,
    cellAlignment: cellAttrs ? normalizeTextAlign(cellAttrs.alignment) || "left" : null,
    textAlign: cellAttrs ? normalizeTextAlign(cellAttrs.textAlign) : null,
    verticalAlign: cellAttrs ? normalizeVerticalAlign(cellAttrs.verticalAlign) : null,
    background: cellAttrs ? normalizeColor(cellAttrs.background) : null,
    isAdvanced: isAdvancedTable(tableNode),
    selectionType: selection instanceof CellSelection ? "cells" : selection.node ? "node" : "text",
  };
}

/** 注册顺序需在 Crepe 的 GFM 之后，schema 按 id 覆盖。 */
export const richTableExtensions = [
  richTableSchema,
  richTableHeaderRowSchema,
  richTableRowSchema,
  richTableCellSchema,
  richTableHeaderSchema,
  richTablePlugin,
  tableInteractionPlugin,
];

const HEADER_MODES = ["row", "column", "row-column", "none"];

function getSelectedCells(state) {
  const selection = state.selection;
  if (selection instanceof CellSelection) {
    const cells = [];
    selection.forEachCell((node, pos) => cells.push({ node, pos }));
    return cells;
  }
  if (selection.node && CELL_NODE_NAMES.has(selection.node.type.name)) {
    return [{ node: selection.node, pos: selection.from }];
  }
  const $cell = cellAround(selection.$head) || cellAround(selection.$from);
  if (!$cell || !$cell.nodeAfter) return [];
  return [{ node: $cell.nodeAfter, pos: $cell.pos }];
}

function isSingleEmptyParagraph(cell) {
  if (cell.childCount !== 1) return false;
  const child = cell.firstChild;
  return child.type.name === "paragraph" && child.childCount === 0;
}

function isEmptyCellText(cell) {
  let hasContent = false;
  cell.descendants((node) => {
    if (node.isText) hasContent = node.text.trim().length > 0;
    else if (node.isLeaf) hasContent = true;
    return !hasContent;
  });
  return !hasContent;
}

function runTableCommand(view, command) {
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  if (!readTableState(state).inTable) return false;
  try {
    return command(state, view.dispatch, view);
  } catch {
    return false;
  }
}

export function canMergeCells(state) {
  const selection = state.selection;
  if (!(selection instanceof CellSelection)) return false;
  if (selection.$anchorCell.pos === selection.$headCell.pos) return false;
  let rect;
  try {
    rect = selectedRect(state);
  } catch {
    return false;
  }
  if (!rect || !rect.map || !rect.map.width) return false;
  const { map, table } = rect;
  if ((rect.right - rect.left) * (rect.bottom - rect.top) <= 1) return false;
  // 选区必须能完整覆盖矩形，跨出边界的单元格无法合并。
  const seen = new Set();
  for (let row = rect.top; row < rect.bottom; row += 1) {
    for (let column = rect.left; column < rect.right; column += 1) {
      const offset = map.map[row * map.width + column];
      if (seen.has(offset)) continue;
      seen.add(offset);
      const cell = table.nodeAt(offset);
      if (!cell) return false;
      const cellRect = map.findCell(offset);
      if (
        cellRect.top < rect.top ||
        cellRect.left < rect.left ||
        cellRect.bottom > rect.bottom ||
        cellRect.right > rect.right
      ) {
        return false;
      }
    }
  }
  return true;
}

export function canSplitCell(state) {
  const cells = getSelectedCells(state);
  if (cells.length !== 1) return false;
  const { node } = cells[0];
  return Number(node.attrs.colspan) > 1 || Number(node.attrs.rowspan) > 1;
}

function mergeSelectedCells(view) {
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  if (!canMergeCells(state)) return false;
  let handled = false;
  const result = mergeCellsCommand(state, (tr) => {
    const selection = tr.selection;
    if (selection instanceof CellSelection) {
      // 合并命令默认留下单元格选区，改为合并单元格内的文本光标。
      const target = Math.min(selection.from + 1, tr.doc.content.size);
      tr.setSelection(TextSelection.near(tr.doc.resolve(target)));
    }
    view.dispatch(tr.scrollIntoView());
    handled = true;
  });
  return Boolean(result && handled);
}

function splitSelectedCell(view) {
  if (!view || view.isDestroyed) return false;
  if (!canSplitCell(view.state)) return false;
  return runTableCommand(view, splitCellCommand);
}

function setHeaderMode(view, mode) {
  if (!HEADER_MODES.includes(mode)) return false;
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  const info = readTableState(state);
  if (!info.inTable) return false;
  const schema = state.schema;
  const headerRowType = schema.nodes.table_header_row;
  const rowType = schema.nodes.table_row;
  const headerCellType = schema.nodes.table_header;
  const cellType = schema.nodes.table_cell;
  if (!headerRowType || !rowType || !headerCellType || !cellType) return false;
  const map = safeTableMap(info.table);
  if (!map || !map.width) return false;

  const wantHeaderRow = mode === "row" || mode === "row-column";
  const wantHeaderColumn = mode === "column" || mode === "row-column";
  const tr = state.tr;
  let changed = false;

  const isHeaderRow = info.table.firstChild?.type.name === "table_header_row";
  if (isHeaderRow !== wantHeaderRow) {
    tr.setNodeMarkup(info.tablePos + 1, wantHeaderRow ? headerRowType : rowType, null);
    changed = true;
  }

  const seen = new Set();
  for (let row = 0; row < map.height; row += 1) {
    for (let column = 0; column < map.width; column += 1) {
      const offset = map.map[row * map.width + column];
      if (seen.has(offset)) continue;
      seen.add(offset);
      const cell = info.table.nodeAt(offset);
      if (!cell) continue;
      const cellRect = map.findCell(offset);
      const isHeader = (cellRect.top === 0 && wantHeaderRow) || (cellRect.left === 0 && wantHeaderColumn);
      const targetType = isHeader ? headerCellType : cellType;
      if (cell.type !== targetType) {
        tr.setNodeMarkup(info.tablePos + 1 + offset, targetType, cell.attrs);
        changed = true;
      }
    }
  }

  if (info.table.attrs.headerColumn !== wantHeaderColumn) {
    tr.setNodeMarkup(info.tablePos, null, { ...info.table.attrs, headerColumn: wantHeaderColumn });
    changed = true;
  }
  if (!changed) return false;
  view.dispatch(tr.scrollIntoView());
  return true;
}

function applyCellAttr(view, name, value) {
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  const cells = getSelectedCells(state);
  if (!cells.length) return false;
  const command = setCellAttrCommand(name, value);
  let handled = false;
  if (command(state)) {
    command(state, (tr) => {
      view.dispatch(tr);
      handled = true;
    });
    if (handled) return true;
  }
  // setCellAttr 只看锚点单元格，锚点已是目标值时会跳过其他仍不同的单元格。
  const targets = cells.filter(({ node }) => node.attrs[name] !== value);
  if (!targets.length) return false;
  const tr = state.tr;
  targets.forEach(({ pos }) => {
    const node = tr.doc.nodeAt(pos);
    if (node) tr.setNodeMarkup(pos, null, { ...node.attrs, [name]: value });
  });
  if (!tr.docChanged) return false;
  view.dispatch(tr);
  return true;
}

function setCellBackground(view, color) {
  if (color == null) return applyCellAttr(view, "background", null);
  const normalized = normalizeColor(color);
  if (!normalized) return false;
  return applyCellAttr(view, "background", normalized);
}

function setCellTextAlign(view, align) {
  if (align == null) return applyCellAttr(view, "textAlign", null);
  const normalized = normalizeTextAlign(align);
  if (!normalized) return false;
  return applyCellAttr(view, "textAlign", normalized);
}

function setCellVerticalAlign(view, align) {
  if (align == null) return applyCellAttr(view, "verticalAlign", null);
  const normalized = normalizeVerticalAlign(align);
  if (!normalized) return false;
  return applyCellAttr(view, "verticalAlign", normalized);
}

function setTableAttribute(view, name, value) {
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  const info = readTableState(state);
  if (!info.inTable) return false;
  if (info.table.attrs[name] === value) return false;
  view.dispatch(state.tr.setNodeMarkup(info.tablePos, null, { ...info.table.attrs, [name]: value }));
  return true;
}

function setTableBorderless(view, borderless) {
  if (typeof borderless !== "boolean") return false;
  return setTableAttribute(view, "borderless", borderless);
}

function setTableColorScheme(view, scheme) {
  if (!TABLE_COLOR_SCHEMES.includes(scheme)) return false;
  return setTableAttribute(view, "colorScheme", scheme);
}

function setTableWidthMode(view, mode) {
  if (!TABLE_WIDTH_MODES.includes(mode)) return false;
  return setTableAttribute(view, "widthMode", mode);
}

function appendRow(view) {
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  const info = readTableState(state);
  if (!info.inTable) return false;
  const schema = state.schema;
  const rowType = schema.nodes.table_row;
  const cellType = schema.nodes.table_cell;
  const headerCellType = schema.nodes.table_header;
  if (!rowType || !cellType || !headerCellType) return false;
  const map = safeTableMap(info.table);
  if (!map || !map.width) return false;

  const widths = getTableColwidths(info.table);
  const cells = [];
  for (let column = 0; column < map.width; column += 1) {
    const type = info.headerColumn && column === 0 ? headerCellType : cellType;
    const width = widths[column] || 0;
    const cell = type.createAndFill(width > 0 ? { colwidth: [width] } : null);
    if (!cell) return false;
    cells.push(cell);
  }
  const tr = state.tr;
  tr.insert(info.tablePos + info.table.nodeSize - 1, rowType.create(null, Fragment.fromArray(cells)));
  view.dispatch(tr.scrollIntoView());
  return true;
}

function clearCellContents(view) {
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  const cells = getSelectedCells(state);
  if (!cells.length) return false;
  const paragraphType = state.schema.nodes.paragraph;
  if (!paragraphType) return false;
  const targets = cells.filter(({ node }) => !isSingleEmptyParagraph(node));
  if (!targets.length) return false;
  const tr = state.tr;
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    const { pos } = targets[index];
    const node = tr.doc.nodeAt(pos);
    if (!node) continue;
    const content = Fragment.from(paragraphType.create());
    tr.replaceWith(pos, pos + node.nodeSize, node.type.create(node.attrs, content, node.marks));
  }
  if (!tr.docChanged) return false;
  const anchor = tr.mapping.map(targets[0].pos, -1) + 2;
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(anchor, tr.doc.content.size))));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * 清除表格样式：整表还原为普通 GFM 表格。
 * 合并单元格拆开（内容留在左上角，被覆盖的格子补空段落），单元格只保留内容，
 * 表格属性全部回到默认值；GFM 必须有表头行，因此首行统一归一化为表头行。
 */
function clearTableFormat(view) {
  if (!view || view.isDestroyed) return false;
  const { state } = view;
  const info = readTableState(state);
  if (!info.inTable) return false;
  const schema = state.schema;
  const tableType = schema.nodes.table;
  const headerRowType = schema.nodes.table_header_row;
  const rowType = schema.nodes.table_row;
  const headerCellType = schema.nodes.table_header;
  const cellType = schema.nodes.table_cell;
  const paragraphType = schema.nodes.paragraph;
  if (!tableType || !headerRowType || !rowType || !headerCellType || !cellType || !paragraphType) return false;
  const map = safeTableMap(info.table);
  if (!map || !map.width || !map.height) return false;

  const seen = new Set();
  const rows = [];
  for (let row = 0; row < map.height; row += 1) {
    const isHeaderRow = row === 0;
    const targetRowType = isHeaderRow ? headerRowType : rowType;
    const cells = [];
    for (let column = 0; column < map.width; column += 1) {
      const offset = map.map[row * map.width + column];
      let content = Fragment.from(paragraphType.create());
      if (!seen.has(offset)) {
        seen.add(offset);
        content = info.table.nodeAt(offset)?.content || content;
      }
      const type = isHeaderRow ? headerCellType : cellType;
      cells.push(
        type.create(
          { colspan: 1, rowspan: 1, colwidth: null, alignment: "left", background: null, textAlign: null, verticalAlign: null },
          content,
        ),
      );
    }
    rows.push(targetRowType.create(null, Fragment.fromArray(cells)));
  }

  const next = tableType.create(
    { headerColumn: false, colorScheme: "default", borderless: false, widthMode: "full", colwidths: [] },
    Fragment.fromArray(rows),
  );
  if (info.table.eq(next)) return false;
  const tr = state.tr.replaceWith(info.tablePos, info.tablePos + info.table.nodeSize, next);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(info.tablePos + 3, tr.doc.content.size))));
  view.dispatch(tr.scrollIntoView());
  return true;
}

export function hasSelectedCellContent(state) {
  return getSelectedCells(state).some(({ node }) => !isEmptyCellText(node));
}

export const tableCommands = {
  insertRowAbove: (view) => runTableCommand(view, addRowBeforeCommand),
  insertRowBelow: (view) => runTableCommand(view, addRowAfterCommand),
  insertColumnLeft: (view) => runTableCommand(view, addColumnBeforeCommand),
  insertColumnRight: (view) => runTableCommand(view, addColumnAfterCommand),
  deleteRow: (view) => runTableCommand(view, deleteRowCommand),
  deleteColumn: (view) => runTableCommand(view, deleteColumnCommand),
  deleteTable: (view) => runTableCommand(view, deleteTableCommand),
  appendRow,
  canMergeCells: (view) => Boolean(view && !view.isDestroyed && canMergeCells(view.state)),
  mergeCells: mergeSelectedCells,
  canSplitCell: (view) => Boolean(view && !view.isDestroyed && canSplitCell(view.state)),
  splitCell: splitSelectedCell,
  setHeaderMode,
  setCellBackground,
  setCellTextAlign,
  setCellVerticalAlign,
  setTableBorderless,
  setTableColorScheme,
  setTableWidthMode,
  clearCellContents,
  clearTableFormat,
  hasSelectedCellContent: (view) => Boolean(view && !view.isDestroyed && hasSelectedCellContent(view.state)),
};

function safeSelectedRect(state) {
  try {
    return selectedRect(state);
  } catch {
    return null;
  }
}

function isInsideCellListItem($pos) {
  const $cell = cellAround($pos);
  if (!$cell) return false;
  for (let depth = $pos.depth; depth > $cell.depth; depth -= 1) {
    if ($pos.node(depth).type.name === "list_item") return true;
  }
  return false;
}

function isNestedEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  if (target.closest(".cm-editor")) return true;
  return target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function isInCodeBlock(state) {
  const parent = state.selection.$from.parent;
  return parent.type.spec.code === true;
}

/**
 * 键位统一在捕获阶段处理：
 * - Tab：单元格内前进；最后一格先补一行再前进。Shift+Tab 回退，首格不循环。
 * - Enter：在单元格内新建段落（保留块级内容），不再触发 gfm 的「回车退出表格」。
 * - Backspace/Delete：选中单元格有内容时第一次清空；已全空且整行/整列被选中时删除行列。
 * 列表项与代码块内的按键仍交给各自 keymap，避免打断缩进与代码输入。
 */
function handleTableKeydown(event, view) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  const key = event.key;
  if (key !== "Enter" && key !== "Tab" && key !== "Backspace" && key !== "Delete") return;
  const { state } = view;
  if (!isInTable(state) || isInCodeBlock(state)) return;
  if (isNestedEditableTarget(event.target)) return;
  const $from = state.selection.$from;

  if (key === "Tab") {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isInsideCellListItem($from)) return;
    event.preventDefault();
    event.stopPropagation();
    const direction = event.shiftKey ? -1 : 1;
    if (runTableCommand(view, goToNextCell(direction))) return;
    if (direction < 0) return;
    if (appendRow(view)) runTableCommand(view, goToNextCell(1));
    return;
  }

  if (key === "Enter") {
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isInsideCellListItem($from)) return;
    // 单元格范围选区下的回车交给 prosemirror-tables 处理。
    if (state.selection instanceof CellSelection) return;
    event.preventDefault();
    event.stopPropagation();
    splitBlock(state, view.dispatch, view);
    return;
  }

  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!(state.selection instanceof CellSelection)) return;
  if (hasSelectedCellContent(state)) {
    event.preventDefault();
    event.stopPropagation();
    clearCellContents(view);
    return;
  }
  const rect = safeSelectedRect(state);
  if (!rect || !rect.map || !rect.map.width) return;
  const wholeRows = rect.left === 0 && rect.right === rect.map.width;
  const wholeColumns = rect.top === 0 && rect.bottom === rect.map.height;
  // 只在整行或整列被选中时删行列，其余空选区交回默认行为，避免误删。
  if (wholeRows === wholeColumns) return;
  event.preventDefault();
  event.stopPropagation();
  if (wholeRows) tableCommands.deleteRow(view);
  else tableCommands.deleteColumn(view);
}

function cellPosAtCoords(view, event) {
  const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
  if (!coords) return null;
  const doc = view.state.doc;
  const pos = Math.max(0, Math.min(coords.pos, doc.content.size));
  const $cell = cellAround(doc.resolve(pos));
  return $cell ? $cell.pos : null;
}

function cellPlainText(cell) {
  return cell.textBetween(0, cell.content.size, " ").replace(/\s+/g, " ").trim();
}

/** CellSelection 复制为 TSV：合并单元格内容写在左上角，其余被覆盖的格子补空列。 */
function selectionToTsv(state) {
  const selection = state.selection;
  if (!(selection instanceof CellSelection)) return "";
  const rect = safeSelectedRect(state);
  if (!rect || !rect.map || !rect.map.width) return "";
  const { map, table } = rect;
  const rowCount = rect.bottom - rect.top;
  const columnCount = rect.right - rect.left;
  const grid = Array.from({ length: rowCount }, () => new Array(columnCount).fill(""));
  const seen = new Set();
  for (let row = rect.top; row < rect.bottom; row += 1) {
    for (let column = rect.left; column < rect.right; column += 1) {
      const offset = map.map[row * map.width + column];
      if (seen.has(offset)) continue;
      seen.add(offset);
      const cell = table.nodeAt(offset);
      if (!cell) continue;
      const cellRect = map.findCell(offset);
      const targetRow = Math.max(0, cellRect.top - rect.top);
      const targetColumn = Math.max(0, cellRect.left - rect.left);
      if (targetRow < rowCount && targetColumn < columnCount) {
        grid[targetRow][targetColumn] = cellPlainText(cell);
      }
    }
  }
  return grid.map((row) => row.join("\t")).join("\n");
}

/** 纯文本二维数据：至少 2 列或 2 行才当成表格，避免把普通多行文本粘贴成表格。 */
function parseTsvMatrix(text) {
  if (typeof text !== "string") return null;
  const normalized = text.replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return null;
  const lines = normalized.split("\n");
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return null;
  const rows = lines.map((line) => line.split("\t").map((cell) => cell.trim()));
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (columns < 2 && rows.length < 2) return null;
  rows.forEach((row) => {
    while (row.length < columns) row.push("");
  });
  return rows;
}

function tableToMatrix(table) {
  const map = safeTableMap(table);
  if (!map || !map.width || !map.height) return null;
  const matrix = Array.from({ length: map.height }, () => new Array(map.width).fill(""));
  const seen = new Set();
  for (let row = 0; row < map.height; row += 1) {
    for (let column = 0; column < map.width; column += 1) {
      const offset = map.map[row * map.width + column];
      if (seen.has(offset)) continue;
      seen.add(offset);
      const cell = table.nodeAt(offset);
      if (!cell) continue;
      matrix[row][column] = cellPlainText(cell);
    }
  }
  return matrix;
}

function createTableFromMatrix(schema, matrix) {
  if (!schema || !Array.isArray(matrix) || !matrix.length) return null;
  const tableType = schema.nodes.table;
  const headerRowType = schema.nodes.table_header_row;
  const rowType = schema.nodes.table_row;
  const headerCellType = schema.nodes.table_header;
  const cellType = schema.nodes.table_cell;
  const paragraphType = schema.nodes.paragraph;
  if (!tableType || !headerRowType || !rowType || !headerCellType || !cellType || !paragraphType) return null;
  const columns = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  if (!columns) return null;
  const makeCell = (type, text) => type.create(null, paragraphType.create(null, text ? schema.text(text) : null));
  const rows = matrix.map((values, index) =>
    (index === 0 ? headerRowType : rowType).create(
      null,
      Array.from({ length: columns }, (_item, column) => makeCell(index === 0 ? headerCellType : cellType, values[column] || "")),
    ),
  );
  // GFM 表格必须有表头行；只有一行数据时补一行空表体，保证可以序列化回 Markdown。
  if (rows.length === 1) {
    rows.push(rowType.create(null, Array.from({ length: columns }, () => makeCell(cellType, ""))));
  }
  return tableType.create(null, rows);
}

function readClipboardTable(clipboardData, schema) {
  if (!clipboardData || typeof clipboardData.getData !== "function") return null;
  const html = clipboardData.getData("text/html");
  if (html) {
    const container = getInertDocument().createElement("div");
    container.innerHTML = html;
    const element = container.querySelector("table");
    if (element) {
      const tables = parseTableHtml(element.outerHTML, schema);
      if (tables.length) return { table: tables[0], matrix: tableToMatrix(tables[0]) };
    }
    // 有块级富文本却没有表格时交回默认粘贴，避免把普通段落文本拆成表格。
    if (RICH_HTML_PATTERN.test(html)) return null;
  }
  const matrix = parseTsvMatrix(clipboardData.getData("text/plain"));
  return matrix ? { table: null, matrix } : null;
}

/** 在表格内从当前单元格开始按行列填充，行列不足时先补行补列。 */
function fillTableFromMatrix(view, matrix) {
  if (!Array.isArray(matrix) || !matrix.length) return false;
  const rowCount = matrix.length;
  const columnCount = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  if (!columnCount) return false;
  let rect = safeSelectedRect(view.state);
  if (!rect || !rect.map || !rect.map.width) return false;
  const startRow = rect.top;
  const startColumn = rect.left;

  for (let guard = 0; guard < 256; guard += 1) {
    rect = safeSelectedRect(view.state);
    if (!rect) return false;
    if (rect.map.height >= startRow + rowCount) break;
    const before = rect.map.height;
    if (!appendRow(view)) return false;
    const next = safeSelectedRect(view.state);
    if (!next || next.map.height <= before) return false;
  }
  for (let guard = 0; guard < 256; guard += 1) {
    rect = safeSelectedRect(view.state);
    if (!rect) return false;
    if (rect.map.width >= startColumn + columnCount) break;
    const before = rect.map.width;
    if (!runTableCommand(view, addColumnAfterCommand)) return false;
    const next = safeSelectedRect(view.state);
    if (!next || next.map.width <= before) return false;
  }

  rect = safeSelectedRect(view.state);
  if (!rect || !rect.map || !rect.map.width) return false;
  const { map, table, tableStart } = rect;
  const paragraphType = view.state.schema.nodes.paragraph;
  if (!paragraphType) return false;
  const targets = [];
  const seen = new Set();
  for (let rowOffset = 0; rowOffset < rowCount; rowOffset += 1) {
    for (let columnOffset = 0; columnOffset < columnCount; columnOffset += 1) {
      const row = startRow + rowOffset;
      const column = startColumn + columnOffset;
      if (row >= map.height || column >= map.width) continue;
      const offset = map.map[row * map.width + column];
      if (seen.has(offset)) continue;
      seen.add(offset);
      const cell = table.nodeAt(offset);
      if (!cell) continue;
      targets.push({ pos: tableStart + offset, cell, text: matrix[rowOffset][columnOffset] || "" });
    }
  }
  if (!targets.length) return false;

  const tr = view.state.tr;
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    const { pos, cell, text } = targets[index];
    const paragraph = text ? paragraphType.create(null, view.state.schema.text(text)) : paragraphType.create();
    // 保留单元格属性（合并、底色、对齐等），只把内容换成单段落文本。
    tr.replaceWith(pos + 1, pos + cell.nodeSize - 1, paragraph);
  }
  tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(targets[0].pos + 2))));
  view.dispatch(tr.scrollIntoView());
  return true;
}

function applyTablePaste(view, data) {
  if (!view || view.isDestroyed || !data) return false;
  const { state } = view;
  if (isInTable(state)) return data.matrix ? fillTableFromMatrix(view, data.matrix) : false;
  // 不在表格内：HTML 表格直接复用解析结果，纯文本则新建带表头的 GFM 表格，避免嵌套表格。
  const table = data.table || createTableFromMatrix(state.schema, data.matrix);
  if (!table) return false;
  view.dispatch(state.tr.replaceSelectionWith(table).scrollIntoView());
  return true;
}
