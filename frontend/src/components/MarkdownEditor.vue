<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { Crepe, CrepeFeature } from "@milkdown/crepe";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import { commandsCtx, editorViewCtx, parserCtx } from "@milkdown/kit/core";
import { $prose, insert, replaceAll } from "@milkdown/kit/utils";
import { blockquoteSchema, bulletListSchema, clearTextInCurrentBlockCommand, codeBlockSchema, headingSchema, hrSchema, listItemSchema, orderedListSchema, paragraphSchema, setBlockTypeCommand, wrapInBlockTypeCommand } from "@milkdown/kit/preset/commonmark";
import { columnResizingPlugin } from "@milkdown/kit/preset/gfm";
import { redoCommand, undoCommand } from "@milkdown/kit/plugin/history";
import { DOMParser as ProseDOMParser, Fragment, Slice } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { CellSelection } from "@milkdown/kit/prose/tables";
import { Aim, Back, Bottom, Brush, Connection, CopyDocument, DArrowLeft, DArrowRight, Delete, Document, FullScreen, Plus, Remove, Right, ScaleToOriginal, Top } from "@element-plus/icons-vue";
import { EditorView } from "@codemirror/view";
import { Compartment } from "@codemirror/state";
import { ElMessage, ElMessageBox } from "element-plus";
import ContextMenu from "./ContextMenu.vue";
import EditorIcon from "./EditorIcon.vue";
import EmojiPicker from "./EmojiPicker.vue";
import TableToolbar from "./TableToolbar.vue";
import CanvasEditor from "./canvas/CanvasEditor.vue";
import { ALERT_TYPE_PATTERN, COLLAPSE_MARKER, customSlashItems } from "../utils/editor-extensions.js";
import { CANVAS_LANGUAGES, canvasLabelOf, canvasLanguageOf, isCanvasLanguage, resolveCanvasKind } from "../utils/canvas/constants.js";
import { checkCanvasLimits, decodeCanvasDocument, encodeCanvasDocument, hashCanvasSource } from "../utils/canvas/codec.js";
import { canvasTemplates } from "../utils/canvas/templates.js";
import { renderCanvasSvg } from "../utils/canvas/render.js";
import { editorIconMarkup } from "../utils/editor-icons.js";
import { CODE_LANGUAGES } from "../utils/code-languages.js";
import { DIAGRAM_LANGUAGES, clampDiagramHeight, clampDiagramWidth, diagramLabel, diagramLayoutKey, diagramTemplate, diagramTemplates, diagramTemplateId, isDiagramLanguage, readDiagramLayout, renderDiagram, writeDiagramLayout } from "../utils/diagrams.js";
import { isDark } from "../stores/theme.js";
import { countTaskItems } from "../utils/markdown-headings.js";
import { isLinkCardUrl, linkCardInfo } from "../utils/link-card.js";
import { listFoldPlugin } from "../utils/list-fold.js";
import { extractPastedHtml } from "../utils/paste-clean.js";
import { importGraphicsFromClipboard } from "../utils/canvas/import-yuque.js";
import { parseAttachmentUrl, withFileSize } from "../utils/attachments.js";
import { IMAGE_WIDTH_PRESETS, hasImageStyle, imageStyleClassList, parseImageStyle, withImageStyle } from "../utils/image-style.js";
import { canMergeCells, canSplitCell, installTableClipboardProps, normalizeHtmlTables, readTableState, richTableExtensions, syncTableDom, tableCommands } from "../utils/rich-table.js";
import { anchorFromBlock, highlightAnchor, parseReferenceHref, resolveAnchorElement } from "../utils/note-reference.js";

const props = defineProps({
	modelValue: { type: String, default: "" },
	title: { type: String, default: "" },
	titlePlaceholder: { type: String, default: "无标题" },
	placeholder: { type: String, default: "正文从这里开始，输入 / 可插入标题、表格、代码块等内容" },
	uploadImage: { type: Function, default: null },
	uploadFile: { type: Function, default: null },
	metaUpdated: { type: String, default: "" },
	wordCount: { type: Number, default: 0 },
	saveStatus: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "update:title", "title-commit", "title-enter", "request-attachment", "open-reference", "copy-reference", "ai-action"]);

const headingOptions = [
	{ label: "正文", level: null },
	{ label: "标题1", level: 1 },
	{ label: "标题2", level: 2 },
	{ label: "标题3", level: 3 },
	{ label: "标题4", level: 4 },
	{ label: "标题5", level: 5 },
	{ label: "标题6", level: 6 },
];

const statusOptions = [
	{ emoji: "⚪", label: "未开始" },
	{ emoji: "🔵", label: "进行中" },
	{ emoji: "🟢", label: "已完成" },
	{ emoji: "🔴", label: "阻塞" },
	{ emoji: "⚫", label: "取消" },
];

const undoIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.4-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg>`;
const redoIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16a8 8 0 0 1 7.6-5.5c1.95 0 3.72.72 5.11 1.88L13 16h9V7l-3.6 3.6z"/></svg>`;
const clearFormatIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M5 4h14v2.5h-5.6V17h-2.8V6.5H5V4Z"/><path fill="currentColor" d="M3.7 3.3 2.3 4.7l16 16 1.4-1.4-16-16Z"/></svg>`;
const codeBlockIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M9.4 16.6 4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4Zm5.2 0 4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4Z"/></svg>`;
const mathIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M18 4H6v2l6.5 6L6 18v2h12v-3h-7l5-5-5-5h7V4Z"/></svg>`;
const attachIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M14.5 3A5.5 5.5 0 0 0 9 8.5v8a3.5 3.5 0 0 0 7 0V7h-2v9.5a1.5 1.5 0 0 1-3 0v-8a3.5 3.5 0 0 1 7 0V17h2V8.5A5.5 5.5 0 0 0 14.5 3Z"/></svg>`;
const diagramIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M3 3h6v5H3V3Zm12 0h6v5h-6V3ZM3 16h6v5H3v-5Zm12 0h6v5h-6v-5ZM9 5.5h1.5V8H12v8h-1.5v2.5h-1.5V16H7.5V8H9V5.5Zm6 0V8h1.5v8H15v2.5h-1.5V16H12V8h1.5V5.5h1.5Z"/></svg>`;
const localFileIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm-1 7V3.5L18.5 9H13Z"/></svg>`;
const emojiToolIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16ZM8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM12 17.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5Z"/></svg>`;
const inlineMathIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M4 5h9v2H6.8l3.7 4.6L6 17h7.2v2H4l4.7-6.4L4 5Zm13 0h3v2h-3V5Zm0 6h3v2h-3v-2Zm0 6h3v2h-3v-2Z"/></svg>`;
const wrapIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M4 5h16v2H4V5Zm0 6h12a3 3 0 1 1 0 6h-2v-2h2a1 1 0 1 0 0-2H4v-2Zm0 6h5v2H4v-2Z"/></svg>`;
const referenceIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M10.6 6.4 9.2 5 6.7 7.5a4.5 4.5 0 0 0 0 6.4l1.4 1.4 1.4-1.4-1.4-1.4a2.5 2.5 0 0 1 0-3.6l2.5-2.5Zm2.8 11.2 2.5-2.5a4.5 4.5 0 0 0 0-6.4L14.5 7.3l-1.4 1.4 1.4 1.4a2.5 2.5 0 0 1 0 3.6l-2.5 2.5 1.4 1.4ZM8.5 12.5l6-6 1.4 1.4-6 6-1.4-1.4Z"/></svg>`;
const aiActionIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="m3.5 20.5 10-10 1.4 1.4-10 10-1.4-1.4ZM17 2l.9 2.1L20 5l-2.1.9L17 8l-.9-2.1L14 5l2.1-.9L17 2Zm3 7 .6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4L18 11l1.4-.5L20 9Z"/></svg>`;

function withTooltip(icon, label) {
	return icon.replace(">", `><title>${label}</title>`);
}

const rootEl = ref(null);
const titleHost = ref(null);
const titleEl = ref(null);
const blockMenu = ref(null);
const tableMenu = ref(null);
const codeFullscreen = ref(false);
const tableToolbarState = shallowRef(null);
const tableToolbarPosition = ref({ left: 0, top: 0 });
const tableToolbarRef = ref(null);
const tableEdge = shallowRef(null);
const tableFullscreenPos = ref(null);
const imageMenu = ref(null);
const imageResizeHint = ref(null);
const imageUpload = ref(null);
const emojiMenu = ref(null);
const statusMenu = ref(null);
const statusMenuEl = ref(null);
const imageLightbox = ref("");
const imagePanel = ref("");
const imageTextField = ref("");
const imageTextValue = ref("");
const imageTextInput = ref(null);
const diagramMenu = ref(null);
const diagramMenuEl = ref(null);
const canvasEditor = ref(null);
const cardMenu = ref(null);
const cardMenuEl = ref(null);
const imageWidthValue = ref("");
const imageWidthUnit = ref("%");
const imageHeightValue = ref("");
const imageRatioValue = ref("");
const imagePosValue = ref("c");
let crepe = null;
let editorView = null;
let editorCtx = null;
let proseEl = null;
let hoveredBlock = null;
let handlePointerStart = null;
let menuSeq = 0;
let lastMarkdown = props.modelValue ?? "";
let disposed = false;
let ready = false;
let slashMenuObserver = null;
let menuWaitObserver = null;
let topBarObserver = null;
let slashMenuPositionRaf = null;
let activeImagePos = null;
let imageResize = null;
let imageReplaceUploading = false;
let imageUploadBusy = false;
let slashUploading = false;
let diagramToolsObserver = null;
let diagramDecorRaf = null;
let diagramWidthDrag = null;
let diagramHeightDrag = null;
let tableToolbarRaf = null;
let tableToolbarWidth = 0;
let tableToolbarHeight = 38;
let tableEdgeRaf = null;
let tableEdgeHideTimer = null;
let tableEdgeCell = null;
let tableFullscreenEl = null;
let tableToolbarDismissedPos = null;

const IMAGE_NODE_NAMES = new Set(["image", "image-block"]);
const IMAGE_POSITION_CSS = { t: "top", c: "center", b: "bottom", l: "left", r: "right" };
const IMAGE_RATIO_CSS = { "1x1": "1/1", "4x3": "4/3", "16x9": "16/9", "3x4": "3/4" };
const IMAGE_RATIO_OPTIONS = [
	{ value: "", label: "原始" },
	{ value: "1x1", label: "1:1" },
	{ value: "4x3", label: "4:3" },
	{ value: "16x9", label: "16:9" },
	{ value: "3x4", label: "3:4" },
];
const IMAGE_POS_OPTIONS = [
	{ value: "t", label: "上" },
	{ value: "c", label: "中" },
	{ value: "b", label: "下" },
	{ value: "l", label: "左" },
	{ value: "r", label: "右" },
];
const IMAGE_HANDLE_CORNERS = ["nw", "ne", "sw", "se"];
const IMAGE_TOOLBAR_HEIGHT = 40;
const DIAGRAM_MENU_HINTS = {
	plantuml: "时序图、类图、用例图",
	mermaid: "流程图、时序图、甘特图",
	flowchart: "经典流程与分支",
	graphviz: "DOT 关系图",
};

function isImageNode(node) {
	return !!node && IMAGE_NODE_NAMES.has(node.type.name);
}

function imageStyleOf(node) {
	return parseImageStyle(node?.attrs?.src || "").style;
}

function imageFileName(src) {
	const base = parseImageStyle(src || "").base;
	if (!base) return "";
	const segment = base.split(/[?#]/)[0].split("/").pop() || "";
	if (!segment) return "";
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}

function editorImageStyle(style) {
	const parts = [];
	if (style.width) {
		parts.push(`width:${style.width.value}${style.width.unit}`);
		parts.push("max-width:100%");
		parts.push("--ns-img-width:1");
	}
	if (style.height != null) {
		parts.push(`--ns-img-height:${style.height}px`);
	}
	if (style.ratio) {
		parts.push(`--ns-img-ratio:${IMAGE_RATIO_CSS[style.ratio]}`);
		if (!style.width) {
			parts.push("width:100%");
			parts.push("--ns-img-width:1");
		}
	}
	if (style.pos) parts.push(`--ns-img-pos:${IMAGE_POSITION_CSS[style.pos]}`);
	if (style.rot != null) parts.push(`--ns-img-rot:${style.rot}deg`);
	return parts.join(";");
}

const codeFullscreenKey = new PluginKey("codeFullscreen");
const codeWrapCompartment = new Compartment();
const codeFullscreenPlugin = $prose(
	() =>
		new Plugin({
			key: codeFullscreenKey,
			state: {
				init: () => ({ pos: null }),
				apply(tr, value) {
					const meta = tr.getMeta(codeFullscreenKey);
					if (meta !== undefined) return { pos: meta?.pos ?? null };
					if (value.pos == null || !tr.docChanged) return value;
					const mapped = tr.mapping.mapResult(value.pos, -1);
					if (mapped.deleted) return { pos: null };
					return tr.doc.nodeAt(mapped.pos)?.type.name === "code_block" ? { pos: mapped.pos } : { pos: null };
				},
			},
			props: {
				decorations(state) {
					const pos = codeFullscreenKey.getState(state)?.pos;
					if (pos == null) return null;
					const node = state.doc.nodeAt(pos);
					if (!node || node.type.name !== "code_block") return null;
					return DecorationSet.create(state.doc, [Decoration.node(pos, pos + node.nodeSize, { class: "code-block-fullscreen" })]);
				},
			},
		}),
);

const BLOCK_MARKDOWN = /^(?: {0,3}#{1,6}[ \t]| {0,3}(?:```|~~~)| {0,3}[-*+][ \t]| {0,3}\d+[.)][ \t]| {0,3}>| {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$|\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$)/m;

const pasteCleanPlugin = $prose(
	() =>
		new Plugin({
			props: {
				handlePaste(view, event) {
					if (event.clipboardData?.files?.length) return false;
					if (view.state.selection.$from.parent.type.spec.code) return false;

					const raw = event.clipboardData?.getData("text/html");
					if (raw) {
						// 优先识别语雀画板 / SVG 图形，尝试转换为知间可编辑的 canvas code_block。
						const graphics = importGraphicsFromClipboard(raw);
						if (graphics && graphics.source && graphics.kind) {
							const language = canvasLanguageOf(graphics.kind);
							if (language && codeBlockSchema) {
								const textNode = view.state.schema.text(graphics.source);
								const codeBlock = codeBlockSchema.create({ language }, textNode);
								const slice = new Slice(Fragment.from(codeBlock), 0, 0);
								view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());
								ElMessage.success(`已导入${canvasLabelOf(graphics.kind)}，点击卡片可继续编辑`);
								return true;
							}
						}

						const html = extractPastedHtml(event.clipboardData).html;
						if (html) {
							const container = document.createElement("div");
							container.innerHTML = html;
							const parsed = ProseDOMParser.fromSchema(view.state.schema).parse(container);
							if (parsed.content.size) {
								view.dispatch(view.state.tr.replaceSelection(new Slice(parsed.content, 0, 0)).scrollIntoView());
								return true;
							}
						}
					}

					// 没有可用的 HTML 片段时，纯文本若含块级 Markdown 标记（如语雀「复制为 Markdown」），按 Markdown 解析插入。
					const text = event.clipboardData?.getData("text/plain") || "";
					if (text && BLOCK_MARKDOWN.test(text) && editorCtx) {
						let parsed;
						try {
							parsed = editorCtx.get(parserCtx)(text);
						} catch {
							return false;
						}
						if (!parsed?.content?.size) return false;
						if (view.state.doc.textContent.trim() === "") {
							view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, parsed.content).scrollIntoView());
						} else {
							view.dispatch(view.state.tr.replaceSelection(new Slice(parsed.content, 0, 0)).scrollIntoView());
						}
						return true;
					}

					return false;
				},
			},
		}),
);

const linkCardPlugin = $prose(
	() =>
		new Plugin({
			props: {
				decorations(state) {
					const decorations = [];
					state.doc.forEach((node, offset) => {
						if (node.type.name !== "paragraph" || node.childCount !== 1) return;
						const text = node.firstChild;
						if (!text || !text.isText) return;
						const link = text.marks.find((mark) => mark.type.name === "link");
						const href = link?.attrs.href;
						if (!href || text.text !== href || !isLinkCardUrl(href)) return;
						const info = linkCardInfo(href);
						if (!info) return;
						decorations.push(Decoration.node(offset, offset + node.nodeSize, { class: "link-card-paragraph" }));
						const domain = document.createElement("a");
						domain.className = "link-card-domain";
						domain.setAttribute("contenteditable", "false");
						domain.setAttribute("href", info.url);
						domain.setAttribute("target", "_blank");
						domain.setAttribute("rel", "noopener noreferrer");
						domain.textContent = info.domain;
						decorations.push(Decoration.widget(offset + 1, domain));
					});
					return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty;
				},
			},
		}),
);

// 高亮块与折叠块以引用块首个段落开头的标记区分，编辑态仅叠加装饰，不产生额外节点。
const cardMarkerPlugin = $prose(
	() =>
		new Plugin({
			props: {
				decorations(state) {
					const decorations = [];
					state.doc.descendants((node, pos) => {
						if (node.type.name !== "blockquote") return;
						const first = node.firstChild;
						if (!first || first.type.name !== "paragraph") return;
						const text = first.textContent.trim();
						const alert = ALERT_TYPE_PATTERN.exec(text);
						if (alert) {
							decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: `md-alert md-alert-${alert[1].toLowerCase()}` }));
							return;
						}
						if (text.toUpperCase().startsWith(COLLAPSE_MARKER)) {
							decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: "md-collapse-edit" }));
						}
					});
					return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty;
				},
			},
		}),
);

// 编辑态按 #ns-img 片段实时映射图片样式，避免改动 Crepe 内置图片 node view。
const imageStylePlugin = $prose(
	() =>
		new Plugin({
			props: {
				decorations(state) {
					const decorations = [];
					state.doc.descendants((node, pos) => {
						if (!isImageNode(node)) return;
						const { style } = parseImageStyle(node.attrs.src || "");
						if (!hasImageStyle(style)) return;
						const classes = ["ns-editor-image", ...imageStyleClassList(style)].join(" ");
						decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: classes, style: editorImageStyle(style) }));
					});
					return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty;
				},
			},
		}),
);

// 文本绘图沿用围栏代码块存储，编辑态通过装饰增加卡片类名，并补齐语言切换后的示例模板。
const diagramCardPlugin = $prose(
	() =>
		new Plugin({
			props: {
				decorations(state) {
					const decorations = [];
					state.doc.descendants((node, pos) => {
						if (node.type.name !== "code_block" || !isDiagramLanguage(node.attrs.language)) return;
						decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: "ns-diagram-card" }));
					});
					return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty;
				},
			},
			appendTransaction(transactions, oldState, newState) {
				if (!transactions.some((transaction) => transaction.docChanged)) return null;
				let next = null;
				newState.doc.descendants((node, pos) => {
					if (next) return;
					if (node.type.name !== "code_block") return;
					if (!isDiagramLanguage(node.attrs.language)) return;
					if (node.content.size) return;
					const previous = oldState.doc.nodeAt(pos);
					if (!previous || previous.type.name !== "code_block") return;
					if (previous.attrs.language === node.attrs.language) return;
					const template = diagramTemplate(node.attrs.language);
					if (!template) return;
					next = newState.tr.insertText(template, pos + 1);
				});
				return next;
			},
		}),
);

const previewSequences = new WeakMap();
const previewTimers = new WeakMap();

// 画板预览按「类型 + 源码哈希 + 深浅色」缓存。Crepe 代码块懒渲染：屏外只放占位符，
// 滚入视口才初始化并渲染，滚出 5 秒后又销毁预览。命中缓存可跳过 decode + renderCanvasSvg，
// 避免快速往返滚动时反复同步重渲染阻塞主线程（表现为空白、卡顿、源码闪现）。
const canvasPreviewCache = new Map();
const canvasRenderTimers = new WeakMap();
const canvasRenderSeqs = new WeakMap();
const CANVAS_PREVIEW_CACHE_LIMIT = 240;

// 画布卡片与文本绘图同构：仅通过装饰区分，内容仍是围栏代码块。
const canvasCardPlugin = $prose(
	() =>
		new Plugin({
			props: {
				decorations(state) {
					const decorations = [];
					state.doc.descendants((node, pos) => {
						if (node.type.name !== "code_block" || !isCanvasLanguage(node.attrs.language)) return;
						decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: "ns-canvas-card" }));
					});
					return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty;
				},
			},
		}),
);

function isCanvasDocEmpty(kind, doc) {
	if (!doc) return true;
	if (kind === "mindmap") {
		const root = doc.root;
		if (!root) return true;
		const children = root.children || [];
		return !children.length && (!root.text || root.text === "中心主题");
	}
	return !(doc.nodes || []).length;
}

function canvasPreviewCacheKey(kind, source) {
	return `${kind}|${hashCanvasSource(String(source || ""))}|${isDark.value ? 1 : 0}`;
}

function renderCanvasCardPreviewHtml(kind, source) {
	const label = canvasLabelOf(kind);
	const decoded = decodeCanvasDocument(kind, String(source || "").trim());
	if (!decoded.ok) {
		return `<div class="ns-canvas-card-error">数据解析失败：${escapePreviewText(decoded.error || "画布数据无法解析")}</div>`;
	}
	if (isCanvasDocEmpty(kind, decoded.doc)) {
		return `<div class="ns-canvas-card-empty">空${label}，点击「编辑」开始创作</div>`;
	}
	try {
		const { svg } = renderCanvasSvg(kind, decoded.doc, { dark: isDark.value, background: true, exportMode: false });
		return `<div class="ns-canvas-card-preview">${svg}</div>`;
	} catch (error) {
		return `<div class="ns-canvas-card-error">渲染失败：${escapePreviewText(error?.message || error)}</div>`;
	}
}

function canvasCardPreviewHtml(kind, source) {
	const key = canvasPreviewCacheKey(kind, source);
	const cached = canvasPreviewCache.get(key);
	if (cached !== undefined) return cached;
	const html = renderCanvasCardPreviewHtml(kind, source);
	canvasPreviewCache.set(key, html);
	if (canvasPreviewCache.size > CANVAS_PREVIEW_CACHE_LIMIT) {
		const oldest = canvasPreviewCache.keys().next().value;
		canvasPreviewCache.delete(oldest);
	}
	return html;
}

// 命中缓存立即应用；未命中先给轻量占位，把耗时渲染推迟到空闲时段，
// 避免 IntersectionObserver 滚入回调（滚动帧）内同步渲染造成卡顿/空白。
function renderCanvasCardPreview(kind, content, applyPreview) {
	const key = canvasPreviewCacheKey(kind, content);
	if (canvasPreviewCache.has(key)) {
		applyPreview(canvasPreviewCache.get(key));
		return;
	}
	const seq = (canvasRenderSeqs.get(applyPreview) || 0) + 1;
	canvasRenderSeqs.set(applyPreview, seq);
	applyPreview('<div class="ns-canvas-card-loading">正在渲染画板…</div>');
	const run = () => {
		if (canvasRenderSeqs.get(applyPreview) !== seq) return;
		const html = canvasCardPreviewHtml(kind, content);
		if (canvasRenderSeqs.get(applyPreview) !== seq) return;
		applyPreview(html);
	};
	if (typeof requestIdleCallback === "function") {
		canvasRenderTimers.set(applyPreview, requestIdleCallback(run, { timeout: 400 }));
	} else {
		canvasRenderTimers.set(applyPreview, setTimeout(run, 0));
	}
}

function escapePreviewText(value) {
	return String(value).replace(/[&<>"']/g, (char) => {
		if (char === "&") return "&amp;";
		if (char === "<") return "&lt;";
		if (char === ">") return "&gt;";
		if (char === '"') return "&quot;";
		return "&#39;";
	});
}

// 代码块预览按语言异步渲染，连续输入时只保留最后一次结果。
function renderDiagramPreview(language, content, applyPreview) {
	const canvasKind = resolveCanvasKind(language);
	if (canvasKind && isCanvasLanguage(language)) {
		renderCanvasCardPreview(canvasKind, content, applyPreview);
		return undefined;
	}
	if (!isDiagramLanguage(language)) return null;
	const source = String(content || "").trim();
	const sequence = (previewSequences.get(applyPreview) || 0) + 1;
	previewSequences.set(applyPreview, sequence);
	clearTimeout(previewTimers.get(applyPreview));
	if (!source) {
		applyPreview('<div class="ns-diagram-empty">输入语法后自动渲染</div>');
		return undefined;
	}
	applyPreview('<div class="ns-diagram-loading">正在渲染图形…</div>');
	const timer = setTimeout(() => {
		renderDiagram(language, source)
			.then((svg) => {
				if (previewSequences.get(applyPreview) !== sequence) return;
				applyPreview(svg);
			})
			.catch((error) => {
				if (previewSequences.get(applyPreview) !== sequence) return;
				applyPreview(`<div class="ns-diagram-error">渲染失败：${escapePreviewText(error?.message || error)}</div><pre class="ns-diagram-source"><code>${escapePreviewText(source)}</code></pre>`);
			});
	}, 220);
	previewTimers.set(applyPreview, timer);
	return undefined;
}



function imageDomRect(el) {
	const image = el.matches("img") ? el : el.querySelector("img");
	return (image || el).getBoundingClientRect();
}

function setImageMenu(view, selection) {
	const pos = selection.from;
	const node = selection.node;
	const dom = view.nodeDOM(pos);
	const el = dom instanceof Element ? dom : null;
	if (!el) {
		clearImageMenu();
		return;
	}
	const rect = imageDomRect(el);
	const image = el.matches("img") ? el : el.querySelector("img");
	const style = imageStyleOf(node);
	const above = rect.top - IMAGE_TOOLBAR_HEIGHT - 8;
	imageMenu.value = {
		pos,
		x: rect.left,
		y: above < 8 ? rect.bottom + 8 : above,
		centerX: rect.left + rect.width / 2,
		width: rect.width,
		height: rect.height,
		top: rect.top,
		bottom: rect.bottom,
		left: rect.left,
		right: rect.right,
		src: node.attrs.src || "",
		alt: style.alt || node.attrs.alt || "",
		title: node.type.name === "image-block" ? node.attrs.caption || "" : node.attrs.title || "",
		fileName: imageFileName(node.attrs.src || ""),
		naturalWidth: image?.naturalWidth || 0,
		naturalHeight: image?.naturalHeight || 0,
		style,
	};
	if (activeImagePos !== pos) {
		activeImagePos = pos;
		imagePanel.value = "";
		imageTextField.value = "";
		imageWidthValue.value = style.width ? style.width.value : "";
		imageWidthUnit.value = style.width ? style.width.unit : "%";
		imageHeightValue.value = style.height != null ? style.height : "";
		imageRatioValue.value = style.ratio || "";
		imagePosValue.value = style.pos || "c";
	}
}

function clearImageMenu() {
	imageMenu.value = null;
	imageResizeHint.value = null;
	activeImagePos = null;
	imagePanel.value = "";
	imageTextField.value = "";
	imageTextValue.value = "";
}

const imageMenuKey = new PluginKey("imageMenu");
const imageMenuPlugin = $prose(
	() =>
		new Plugin({
			key: imageMenuKey,
			props: {
				handleKeyDown(view, event) {
					if (event.key !== "Delete" && event.key !== "Backspace") return false;
					const { selection } = view.state;
					if (!(selection instanceof NodeSelection) || !isImageNode(selection.node)) return false;
					event.preventDefault();
					const from = selection.from;
					const tr = view.state.tr.delete(selection.from, selection.to);
					tr.setSelection(imageExitSelection(tr.doc, from));
					view.dispatch(tr);
					clearImageMenu();
					return true;
				},
				dblclick(view, event) {
					const target = event.target instanceof Element ? event.target.closest("img") : null;
					if (!target || target.closest(".katex")) return false;
					const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
					if (!hit) return false;
					const pos = isImageNode(view.state.doc.nodeAt(hit.pos)) ? hit.pos : hit.pos - 1;
					const node = view.state.doc.nodeAt(pos);
					if (!isImageNode(node)) return false;
					const src = parseImageStyle(node.attrs.src || "").base;
					if (src) imageLightbox.value = src;
					return false;
				},
			},
			view() {
				return {
					update(view) {
						const { selection } = view.state;
						if (selection instanceof NodeSelection && isImageNode(selection.node)) {
							setImageMenu(view, selection);
						} else if (imageMenu.value) {
							clearImageMenu();
						}
					},
					destroy() {
						clearImageMenu();
					},
				};
			},
		}),
);

// 附件链接在编辑态加图标标记，点击行为仍由链接 mark 负责。
const attachmentLinkPlugin = $prose(
	() =>
		new Plugin({
			props: {
				decorations(state) {
					const decorations = [];
					state.doc.descendants((node, pos) => {
						if (!node.isText) return;
						const link = node.marks.find((mark) => mark.type.name === "link");
						if (!link) return;
						const info = parseAttachmentUrl(link.attrs.href || "", node.text || "");
						if (!info || !["file", "audio", "video"].includes(info.kind)) return;
						decorations.push(
							Decoration.inline(pos, pos + node.nodeSize, {
								class: "ns-attachment-link",
								"data-ext": String(info.ext || "file").toUpperCase(),
							}),
						);
					});
					return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty;
				},
			},
		}),
);

const todoStats = computed(() => countTaskItems(props.modelValue));

function sanitizeLabel(name) {
	return (name || "附件").replace(/[\[\]\\\r\n]/g, "_");
}

function applyExternalMarkdown(value) {
	if (disposed || !crepe || !ready || typeof value !== "string") return;
	if (value === lastMarkdown) return;
	clearTableFullscreen();
	tableToolbarState.value = null;
	tableToolbarDismissedPos = null;
	crepe.editor.action(replaceAll(value));
	lastMarkdown = crepe.getMarkdown();
	nextTick(() => {
		if (disposed || !editorView) return;
		normalizeHtmlTables(editorView);
	});
}

function insertDiagram(ctx, language, templateId = "") {
	const template = diagramTemplate(language, templateId);
	if (!template) return;
	const view = ctx.get(editorViewCtx);
	const { state } = view;
	const { $from } = state.selection;
	const commands = ctx.get(commandsCtx);
	const currentEmpty = $from.parent.isTextblock && $from.parent.content.size === 0;
	if (currentEmpty) {
		commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx), attrs: { language } });
		const from = view.state.selection.from;
		const tr = view.state.tr.insertText(template, from);
		tr.setSelection(TextSelection.create(tr.doc, from + template.length));
		view.dispatch(tr.scrollIntoView());
	} else {
		const node = codeBlockSchema.type(ctx).create({ language }, state.schema.text(template));
		const pos = $from.after($from.depth);
		const tr = state.tr.insert(pos, node);
		tr.setSelection(TextSelection.create(tr.doc, pos + 1 + template.length));
		view.dispatch(tr.scrollIntoView());
	}
	view.focus();
}

function enclosingCodeBlockPos(state) {
	const { $from } = state.selection;
	for (let depth = $from.depth; depth > 0; depth -= 1) {
		if ($from.node(depth).type.name === "code_block") return $from.before(depth);
	}
	return null;
}

// 画布卡片与文本绘图共用围栏代码块结构，插入后立即打开画布编辑器。
function insertCanvasBlock(ctx, kind, templateId) {
	const language = canvasLanguageOf(kind);
	if (!language) return;
	// 根据 kind 选择默认模板：流程图默认基础流程，思维导图默认带 3 个子节点，画板保持空白
	const defaultTemplateByKind = { flowchart: "basic", mindmap: "default", board: "blank" };
	const resolvedTemplateId = templateId || defaultTemplateByKind[kind] || "blank";
	const templates = canvasTemplates(kind);
	const template = templates.find((item) => item.id === resolvedTemplateId) || templates.find((item) => item.id === "blank") || templates[0];
	if (!template) return;
	const doc = template.create();
	const source = encodeCanvasDocument(kind, doc);
	const view = ctx.get(editorViewCtx);
	const { state } = view;
	const { $from } = state.selection;
	const currentEmpty = $from.parent.isTextblock && $from.parent.content.size === 0;
	if (currentEmpty) {
		const commands = ctx.get(commandsCtx);
		commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx), attrs: { language } });
		const from = view.state.selection.from;
		const tr = view.state.tr.insertText(source, from);
		tr.setSelection(TextSelection.create(tr.doc, from + source.length));
		view.dispatch(tr.scrollIntoView());
	} else {
		const node = codeBlockSchema.type(ctx).create({ language }, state.schema.text(source));
		const pos = $from.after($from.depth);
		const tr = state.tr.insert(pos, node);
		tr.setSelection(TextSelection.create(tr.doc, pos + 1 + source.length));
		view.dispatch(tr.scrollIntoView());
	}
	view.focus();
	const pos = enclosingCodeBlockPos(view.state);
	canvasEditor.value = {
		kind,
		source,
		title: doc.title || canvasLabelOf(kind),
		pos,
		originalSource: source,
	};
}

function insertInlineMath(ctx) {
	const view = ctx.get(editorViewCtx);
	const type = view.state.schema.nodes.math_inline;
	if (!type) return;
	const { from } = view.state.selection;
	const tr = view.state.tr.replaceSelectionWith(type.create({ value: "" }));
	tr.setSelection(NodeSelection.create(tr.doc, from));
	view.dispatch(tr.scrollIntoView());
	view.focus();
}

function openCanvasCard(card) {
	const pos = codeBlockPosAt(card);
	if (!editorView || pos == null) return;
	const node = editorView.state.doc.nodeAt(pos);
	if (!node || node.type.name !== "code_block") return;
	const kind = resolveCanvasKind(node.attrs.language);
	if (!kind) return;
	const decoded = decodeCanvasDocument(kind, node.textContent);
	// 解析失败也进入编辑器：由源码修复面板兜底，避免卡片内容无法挽救。
	canvasEditor.value = {
		kind,
		source: node.textContent,
		title: decoded.ok ? decoded.doc?.title || canvasLabelOf(kind) : canvasLabelOf(kind),
		pos,
		originalSource: node.textContent,
	};
}

function closeCanvasEditor() {
	canvasEditor.value = null;
	nextTick(() => {
		scheduleDecorateCodeBlocks();
		refreshCanvasCardPreviews();
	});
}

async function deleteCanvasCard(card) {
	const pos = codeBlockPosAt(card);
	if (!editorView || pos == null) return;
	const node = editorView.state.doc.nodeAt(pos);
	if (!node || node.type.name !== "code_block") return;
	try {
		await ElMessageBox.confirm("删除后可撤销（Cmd/Ctrl+Z）", "删除画布", {
			confirmButtonText: "删除",
			cancelButtonText: "取消",
			type: "warning",
		});
	} catch (err) {
		return;
	}
	if (!editorView) return;
	const view = editorView;
	view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize).scrollIntoView());
}

function handleCanvasSave(source, title) {
	const current = canvasEditor.value;
	if (!current || !editorView) return;
	const value = String(source || "");
	if (value.trim()) {
		let parsed = null;
		try {
			parsed = JSON.parse(value);
		} catch {
			ElMessage.error("画布数据不是有效的 JSON");
			return;
		}
		const limitErrors = checkCanvasLimits(parsed);
		if (limitErrors.length) {
			ElMessage.error(limitErrors[0]);
			return;
		}
		const decoded = decodeCanvasDocument(current.kind, value);
		if (!decoded.ok) {
			ElMessage.error(decoded.error || "画布数据无法解析");
			return;
		}
	}
	const { state } = editorView;
	let pos = current.pos != null ? current.pos : null;
	let node = pos != null ? state.doc.nodeAt(pos) : null;
	if (!node || node.type.name !== "code_block" || resolveCanvasKind(node.attrs.language) !== current.kind) {
		pos = null;
		node = null;
	}
	const matchesKind = (child) => child.type.name === "code_block" && resolveCanvasKind(child.attrs.language) === current.kind;
	if (!node) {
		state.doc.descendants((child, childPos) => {
			if (node) return;
			if (!matchesKind(child)) return;
			if (child.textContent !== current.originalSource) return;
			pos = childPos;
			node = child;
		});
	}
	if (!node) {
		state.doc.descendants((child, childPos) => {
			if (node) return;
			if (!matchesKind(child)) return;
			pos = childPos;
			node = child;
		});
	}
	if (!node || pos == null) {
		ElMessage.error("原卡片已不存在，无法保存");
		return;
	}
	const tr = state.tr.replaceWith(pos + 1, pos + 1 + node.content.size, value ? state.schema.text(value) : []);
	editorView.dispatch(tr);
	canvasEditor.value = null;
	nextTick(() => {
		scheduleDecorateCodeBlocks();
		refreshCanvasCardPreviews();
	});
	ElMessage.success("已保存");
}

// 按每张卡片自身位置取文本渲染；离屏销毁会让预览面板缺失，按下标配对会串位。
function refreshCanvasCardPreviews() {
	if (!editorView || !ready || disposed) return;
	editorView.dom.querySelectorAll(".ns-canvas-card").forEach((card) => {
		const panel = card.querySelector(".preview-panel .preview");
		if (!panel) return;
		let node = null;
		try {
			const pos = codeBlockPosAt(card);
			node = pos != null ? editorView.state.doc.nodeAt(pos) : null;
		} catch {
			// 卡片在装饰重建过程中可能已脱离文档
			return;
		}
		if (!node || node.type.name !== "code_block") return;
		const kind = resolveCanvasKind(node.attrs.language);
		if (!kind) return;
		panel.innerHTML = canvasCardPreviewHtml(kind, node.textContent);
	});
}

let diagramCtx = null;

// 工具栏入口不清理当前文本块；斜杠入口先清掉 "/查询" 再插入。
function openDiagramMenu(ctx, fromSlash = false) {
	if (fromSlash) ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
	diagramCtx = ctx;
	diagramMenu.value = { ...slashMenuCoords(ctx), step: "language", language: "" };
	nextTick(() => {
		const first = diagramMenuEl.value?.querySelector("button");
		first?.focus();
	});
}

function pickDiagramLanguage(language) {
	if (!diagramMenu.value || diagramMenu.value.step !== "language") return;
	diagramMenu.value = { ...diagramMenu.value, step: "template", language };
	nextTick(() => {
		const first = diagramMenuEl.value?.querySelector(".ns-diagram-menu-item");
		first?.focus();
	});
}

function backToDiagramLanguage() {
	if (!diagramMenu.value) return;
	diagramMenu.value = { ...diagramMenu.value, step: "language", language: "" };
	nextTick(() => {
		const first = diagramMenuEl.value?.querySelector("button");
		first?.focus();
	});
}

function pickDiagramTemplate(templateId) {
	const ctx = diagramCtx;
	const language = diagramMenu.value?.language;
	diagramCtx = null;
	diagramMenu.value = null;
	if (!ctx || !language) return;
	insertDiagram(ctx, language, templateId);
}

// TopBar 只绑定 pointerdown，键盘激活或程序化 click 时补一条 click 通道。
function handleToolbarClick(event) {
	const target = event.target;
	if (!(target instanceof Element)) return;
	const button = target.closest(".top-bar-item");
	if (!button || diagramMenu.value) return;
	const title = button.querySelector("svg title")?.textContent?.trim();
	if (!crepe) return;
	if (title === "文本绘图") {
		openDiagramMenu(crepe.editor.ctx);
	}
}

function handleDiagramMenuOutside(event) {
	if (!diagramMenu.value) return;
	const el = diagramMenuEl.value;
	if (el && el.contains(event.target)) return;
	diagramMenu.value = null;
	diagramCtx = null;
}

// 主题切换后编辑态预览不会自动重跑，这里按文档顺序重新渲染可见绘图卡片。
function refreshDiagramPreviews() {
	if (!editorView || !ready || disposed) return;
	const blocks = [];
	editorView.state.doc.descendants((node) => {
		if (node.type.name === "code_block" && isDiagramLanguage(node.attrs.language)) {
			blocks.push({ language: node.attrs.language, source: node.textContent });
		}
	});
	const panels = editorView.dom.querySelectorAll(".ns-diagram-card .preview-panel .preview");
	blocks.forEach((block, index) => {
		const panel = panels[index];
		if (!panel) return;
		renderDiagram(block.language, block.source)
			.then((svg) => {
				panel.innerHTML = svg || '<div class="ns-diagram-empty">输入语法后自动渲染</div>';
			})
			.catch(() => {
				panel.innerHTML = '<div class="ns-diagram-error">渲染失败，请检查语法</div>';
			});
	});
}

function toggleCodeFullscreenAt(card) {
	if (!editorView) return;
	const inside = editorView.posAtDOM(card, 0);
	const $pos = editorView.state.doc.resolve(inside);
	let pos = null;
	for (let depth = $pos.depth; depth > 0; depth -= 1) {
		if ($pos.node(depth).type.name === "code_block") {
			pos = $pos.before(depth);
			break;
		}
	}
	if (pos == null) return;
	const current = codeFullscreenKey.getState(editorView.state)?.pos ?? null;
	const next = current === pos ? null : pos;
	const tr = editorView.state.tr.setMeta(codeFullscreenKey, next == null ? null : { pos: next });
	if (next != null) tr.setSelection(TextSelection.create(tr.doc, next + 1));
	editorView.dispatch(tr);
	codeFullscreen.value = next != null;
	scheduleDecorateCodeBlocks();
	editorView.focus();
}

function codeBlockPosAt(card) {
	if (!editorView) return null;
	const inside = editorView.posAtDOM(card, 0);
	const $pos = editorView.state.doc.resolve(inside);
	for (let depth = $pos.depth; depth > 0; depth -= 1) {
		if ($pos.node(depth).type.name === "code_block") return $pos.before(depth);
	}
	return null;
}

function cardLanguage(card) {
	return card.querySelector(".language-button")?.firstChild?.textContent?.trim() || "";
}

function diagramNodeAt(card) {
	try {
		const pos = codeBlockPosAt(card);
		if (!editorView || pos == null) return null;
		return editorView.state.doc.nodeAt(pos);
	} catch {
		// 卡片在拖拽或装饰过程中被重建时忽略。
		return null;
	}
}

// 预览区宽度用 CSS 变量落到双列 grid，分隔线位置与之互补。
function applyDiagramWidth(card, ratio) {
	if (ratio === null || ratio === undefined) {
		card.style.removeProperty("--ns-diagram-preview-size");
		card.style.removeProperty("--ns-diagram-split-offset");
		delete card.dataset.diagramWidth;
		return;
	}
	const value = clampDiagramWidth(ratio);
	card.style.setProperty("--ns-diagram-preview-size", `${(value * 100).toFixed(2)}%`);
	card.style.setProperty("--ns-diagram-split-offset", `${((1 - value) * 100).toFixed(2)}%`);
	card.dataset.diagramWidth = String(value);
}

function applyDiagramHeight(card, height) {
	if (height === null || height === undefined) {
		card.style.removeProperty("height");
		card.classList.remove("ns-diagram-fixed-height");
		delete card.dataset.diagramHeight;
		return;
	}
	const value = Math.round(clampDiagramHeight(height));
	card.style.height = `${value}px`;
	card.classList.add("ns-diagram-fixed-height");
	card.dataset.diagramHeight = String(value);
}

function writeCardDiagramLayout(card, patch) {
	const node = diagramNodeAt(card);
	if (!node) return;
	writeDiagramLayout(node.attrs.language, node.textContent, patch);
	card.dataset.diagramLayoutLang = String(node.attrs.language || "");
	card.dataset.diagramLayoutApplied = "1";
	card.dataset.diagramLayoutKey = diagramLayoutKey(node.attrs.language, node.textContent);
}

// 只在首次装饰或源码指纹变化时读取布局，避免同一内容重复应用覆盖拖拽结果。
function applyDiagramLayout(card) {
	const node = diagramNodeAt(card);
	if (!node) return;
	const language = String(node.attrs.language || "");
	const key = diagramLayoutKey(language, node.textContent);
	if (card.dataset.diagramLayoutApplied === "1" && card.dataset.diagramLayoutKey === key) return;
	card.dataset.diagramLayoutApplied = "1";
	card.dataset.diagramLayoutKey = key;
	const layout = readDiagramLayout(language, node.textContent);
	applyDiagramWidth(card, layout.width);
	applyDiagramHeight(card, layout.height);
}

function mapPointerId(target, pointerId) {
	try {
		target.setPointerCapture?.(pointerId);
	} catch {
		// 指针已释放时忽略。
	}
}

function releasePointerId(target, pointerId) {
	try {
		target.releasePointerCapture?.(pointerId);
	} catch {
		// 指针已释放时忽略。
	}
}

// 双列时两侧各留 160px，容器过窄则退回 50%。
function diagramWidthRatioAt(rect, clientX) {
	if (rect.width < 320) return 0.5;
	const minRatio = 160 / rect.width;
	return Math.min(Math.max(clampDiagramWidth((rect.right - clientX) / rect.width), minRatio), 1 - minRatio);
}

function handleDiagramWidthMove(event) {
	const drag = diagramWidthDrag;
	if (!drag) return;
	event.preventDefault();
	drag.ratio = diagramWidthRatioAt(drag.rect, event.clientX);
	applyDiagramWidth(drag.card, drag.ratio);
}

function endDiagramWidthDrag(event) {
	const drag = diagramWidthDrag;
	if (!drag) return;
	const { target, card, ratio } = drag;
	window.removeEventListener("pointermove", handleDiagramWidthMove);
	window.removeEventListener("pointerup", endDiagramWidthDrag);
	window.removeEventListener("pointercancel", endDiagramWidthDrag);
	if (event.type === "pointerup") releasePointerId(target, event.pointerId);
	document.body.classList.remove("ns-diagram-dragging", "ns-diagram-col-resize");
	diagramWidthDrag = null;
	if (event.type === "pointerup" && ratio !== null) writeCardDiagramLayout(card, { width: ratio });
}

function startDiagramWidthDrag(event, card) {
	if (event.button !== 0) return;
	event.stopPropagation();
	const rect = card.getBoundingClientRect();
	if (!rect.width) return;
	const target = event.currentTarget;
	diagramWidthDrag = { card, rect, ratio: null, target };
	mapPointerId(target, event.pointerId);
	window.addEventListener("pointermove", handleDiagramWidthMove);
	window.addEventListener("pointerup", endDiagramWidthDrag);
	window.addEventListener("pointercancel", endDiagramWidthDrag);
	document.body.classList.add("ns-diagram-dragging", "ns-diagram-col-resize");
}

function handleDiagramHeightMove(event) {
	const drag = diagramHeightDrag;
	if (!drag) return;
	event.preventDefault();
	drag.height = Math.round(clampDiagramHeight(drag.startHeight + (event.clientY - drag.startY)));
	applyDiagramHeight(drag.card, drag.height);
}

function endDiagramHeightDrag(event) {
	const drag = diagramHeightDrag;
	if (!drag) return;
	const { target, card, height } = drag;
	window.removeEventListener("pointermove", handleDiagramHeightMove);
	window.removeEventListener("pointerup", endDiagramHeightDrag);
	window.removeEventListener("pointercancel", endDiagramHeightDrag);
	if (event.type === "pointerup") releasePointerId(target, event.pointerId);
	document.body.classList.remove("ns-diagram-dragging", "ns-diagram-row-resize");
	diagramHeightDrag = null;
	if (event.type === "pointerup" && height !== null) writeCardDiagramLayout(card, { height });
}

function startDiagramHeightDrag(event, card) {
	if (event.button !== 0) return;
	event.stopPropagation();
	const target = event.currentTarget;
	diagramHeightDrag = { card, startY: event.clientY, startHeight: card.getBoundingClientRect().height, height: null, target };
	mapPointerId(target, event.pointerId);
	window.addEventListener("pointermove", handleDiagramHeightMove);
	window.addEventListener("pointerup", endDiagramHeightDrag);
	window.addEventListener("pointercancel", endDiagramHeightDrag);
	document.body.classList.add("ns-diagram-dragging", "ns-diagram-row-resize");
}

function clearDiagramDragState() {
	window.removeEventListener("pointermove", handleDiagramWidthMove);
	window.removeEventListener("pointerup", endDiagramWidthDrag);
	window.removeEventListener("pointercancel", endDiagramWidthDrag);
	window.removeEventListener("pointermove", handleDiagramHeightMove);
	window.removeEventListener("pointerup", endDiagramHeightDrag);
	window.removeEventListener("pointercancel", endDiagramHeightDrag);
	diagramWidthDrag = null;
	diagramHeightDrag = null;
	document.body.classList.remove("ns-diagram-dragging", "ns-diagram-col-resize", "ns-diagram-row-resize");
}

// 语言从绘图切回普通代码时清掉手柄与布局残留，避免绝对定位手柄变成普通 grid 子元素。
function clearDiagramCardState(card) {
	card.querySelectorAll(".ns-diagram-split, .ns-diagram-height").forEach((el) => el.remove());
	card.classList.remove("ns-diagram-fixed-height");
	card.style.removeProperty("height");
	card.style.removeProperty("--ns-diagram-preview-size");
	card.style.removeProperty("--ns-diagram-split-offset");
	delete card.dataset.diagramLayoutApplied;
	delete card.dataset.diagramLayoutLang;
	delete card.dataset.diagramLayoutKey;
	delete card.dataset.diagramWidth;
	delete card.dataset.diagramHeight;
}

// 手柄只注入一次；重复 decorate 时命中已有节点，避免 MutationObserver 反复触发。
function ensureDiagramResizers(card) {
	if (!card.querySelector(".ns-diagram-split")) {
		const split = document.createElement("div");
		split.className = "ns-diagram-split";
		split.tabIndex = 0;
		split.setAttribute("role", "separator");
		split.setAttribute("aria-orientation", "vertical");
		split.setAttribute("aria-label", "调整代码区与预览区宽度");
		const handle = document.createElement("span");
		handle.className = "ns-diagram-split-handle";
		handle.setAttribute("aria-hidden", "true");
		split.appendChild(handle);
		// pointerdown 不再 preventDefault，改由 mousedown 拦截，保留浏览器派发 dblclick。
		split.addEventListener("mousedown", (event) => event.preventDefault());
		split.addEventListener("pointerdown", (event) => startDiagramWidthDrag(event, card));
		split.addEventListener("dblclick", (event) => {
			event.preventDefault();
			event.stopPropagation();
			applyDiagramWidth(card, 0.5);
			writeCardDiagramLayout(card, { width: 0.5 });
		});
		card.appendChild(split);
	}
	if (!card.querySelector(".ns-diagram-height")) {
		const height = document.createElement("div");
		height.className = "ns-diagram-height";
		height.tabIndex = 0;
		height.setAttribute("role", "separator");
		height.setAttribute("aria-orientation", "horizontal");
		height.setAttribute("aria-label", "调整卡片高度");
		height.addEventListener("mousedown", (event) => event.preventDefault());
		height.addEventListener("pointerdown", (event) => startDiagramHeightDrag(event, card));
		height.addEventListener("dblclick", (event) => {
			event.preventDefault();
			event.stopPropagation();
			applyDiagramHeight(card, null);
			writeCardDiagramLayout(card, { height: null });
		});
		card.appendChild(height);
	}
}

function updateDiagramLanguage(card, language) {
	const pos = codeBlockPosAt(card);
	if (!editorView || pos == null) return;
	const node = editorView.state.doc.nodeAt(pos);
	if (!node || node.attrs.language === language) return;
	editorView.dispatch(editorView.state.tr.setNodeMarkup(pos, null, { ...node.attrs, language }));
	editorView.focus();
	scheduleDecorateCodeBlocks();
}

async function applyDiagramTemplate(card, templateId) {
	const pos = codeBlockPosAt(card);
	if (!editorView || pos == null) return;
	const node = editorView.state.doc.nodeAt(pos);
	if (!node) return;
	const language = node.attrs.language;
	const source = node.textContent;
	const template = diagramTemplate(language, templateId);
	if (!template) return;
	// 内容为自定义且非空时二次确认；空内容或仍是内置模板时直接替换
	if (source.trim() && !diagramTemplateId(language, source)) {
		try {
			await ElMessageBox.confirm("应用模板会覆盖当前内容，是否继续？", "应用模板", {
				type: "warning",
				confirmButtonText: "覆盖",
				cancelButtonText: "取消",
			});
		} catch {
			return;
		}
	}
	if (!editorView) return;
	const next = editorView.state.doc.nodeAt(pos);
	if (!next) return;
	editorView.dispatch(
		editorView.state.tr.replaceWith(pos, pos + next.nodeSize, next.type.create({ ...next.attrs, language }, editorView.state.schema.text(template))),
	);
	editorView.focus();
	scheduleDecorateCodeBlocks();
}

function cardMenuCoords(anchor) {
	const rect = anchor.getBoundingClientRect();
	const width = 240;
	let x = Math.min(rect.left, window.innerWidth - width - 12);
	x = Math.max(12, x);
	return { x, y: rect.bottom + 6 };
}

function openCardLanguageMenu(card, anchor) {
	cardMenu.value = { ...cardMenuCoords(anchor), kind: "language", language: cardLanguage(card), card };
	nextTick(() => {
		cardMenuEl.value?.querySelector("button")?.focus();
	});
}

function openCardTemplateMenu(card, anchor) {
	const language = cardLanguage(card);
	const pos = codeBlockPosAt(card);
	const node = editorView && pos != null ? editorView.state.doc.nodeAt(pos) : null;
	const templateId = diagramTemplateId(language, node?.textContent || "");
	cardMenu.value = { ...cardMenuCoords(anchor), kind: "template", language, card, templateId };
	nextTick(() => {
		cardMenuEl.value?.querySelector("button")?.focus();
	});
}

function closeCardMenu() {
	cardMenu.value = null;
}

function handleCardMenuOutside(event) {
	if (!cardMenu.value) return;
	const el = cardMenuEl.value;
	if (el && el.contains(event.target)) return;
	closeCardMenu();
}

function pickCardLanguage(language) {
	const card = cardMenu.value?.card;
	closeCardMenu();
	if (!card) return;
	updateDiagramLanguage(card, language);
}

function pickCardTemplate(templateId) {
	const card = cardMenu.value?.card;
	closeCardMenu();
	if (!card) return;
	applyDiagramTemplate(card, templateId);
}

// 全屏按钮图标跟随代码块的 code-block-fullscreen 状态切换，避免重复写入触发 MutationObserver。
function syncCodeFullscreenButton(card, btn) {
	const active = card.classList.contains("code-block-fullscreen");
	const next = active ? "minimize" : "maximize";
	if (btn.dataset.iconState === next) return;
	btn.dataset.iconState = next;
	btn.title = active ? "退出全屏" : "全屏";
	btn.innerHTML = editorIconMarkup(next, 16);
}

// Crepe 代码块自带工具条，普通代码块补自动换行与全屏，绘图卡片再补语言、模板入口。
function decorateCodeBlocks() {
	if (!editorView) return;
	editorView.dom.querySelectorAll(".milkdown-code-block").forEach((card) => {
		const group = card.querySelector(".tools-button-group");
		if (!group) return;
		const isDiagram = card.classList.contains("ns-diagram-card");
		const isCanvas = card.classList.contains("ns-canvas-card");
		let fullscreenBtn = group.querySelector(".ns-code-fullscreen");
		if (!fullscreenBtn) {
			fullscreenBtn = document.createElement("button");
			fullscreenBtn.type = "button";
			fullscreenBtn.className = "ns-code-fullscreen";
			fullscreenBtn.title = "全屏";
			fullscreenBtn.addEventListener("click", (event) => {
				event.preventDefault();
				event.stopPropagation();
				toggleCodeFullscreenAt(card);
			});
			group.appendChild(fullscreenBtn);
		}
		syncCodeFullscreenButton(card, fullscreenBtn);
		if (isCanvas) {
			const pos = codeBlockPosAt(card);
			const node = editorView && pos != null ? editorView.state.doc.nodeAt(pos) : null;
			const kind = resolveCanvasKind(node?.attrs?.language || cardLanguage(card));
			const label = canvasLabelOf(kind);
			const definition = CANVAS_LANGUAGES.find((item) => item.kind === kind);
			const color = definition?.color || "#3370ff";
			const tools = card.querySelector(".tools");
			if (tools && !tools.querySelector(".ns-canvas-title")) {
				const title = document.createElement("span");
				title.className = "ns-canvas-title";
				title.innerHTML = '<i class="ns-canvas-title-dot"></i><span class="ns-canvas-title-text"></span>';
				tools.insertBefore(title, tools.firstChild);
			}
			const titleEl = tools?.querySelector(".ns-canvas-title");
			if (titleEl) {
				const dotEl = titleEl.querySelector(".ns-canvas-title-dot");
				const dotKey = kind || "";
				if (dotEl && dotEl.dataset.kind !== dotKey) {
					dotEl.dataset.kind = dotKey;
					dotEl.innerHTML = definition?.icon || "";
					dotEl.style.color = color;
				}
				const textEl = titleEl.querySelector(".ns-canvas-title-text");
				if (textEl.textContent !== label) textEl.textContent = label;
			}
			let sourceBtn = group.querySelector(".ns-canvas-source-toggle");
			if (!sourceBtn) {
				sourceBtn = document.createElement("button");
				sourceBtn.type = "button";
				sourceBtn.className = "ns-canvas-source-toggle";
				sourceBtn.title = "查看源码";
				sourceBtn.textContent = "源码";
				sourceBtn.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					card.classList.toggle("ns-canvas-show-source");
				});
				group.appendChild(sourceBtn);
			}
			let editBtn = group.querySelector(".ns-canvas-edit");
			if (!editBtn) {
				editBtn = document.createElement("button");
				editBtn.type = "button";
				editBtn.className = "ns-canvas-edit";
				editBtn.title = "编辑画布";
				editBtn.textContent = "编辑";
				editBtn.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					openCanvasCard(card);
				});
				group.insertBefore(editBtn, sourceBtn);
			}
			let deleteBtn = group.querySelector(".ns-canvas-delete");
			if (!deleteBtn) {
				deleteBtn = document.createElement("button");
				deleteBtn.type = "button";
				deleteBtn.className = "ns-canvas-delete";
				deleteBtn.title = "删除画布";
				deleteBtn.textContent = "删除";
				deleteBtn.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					deleteCanvasCard(card);
				});
				group.appendChild(deleteBtn);
			}
			if (!card.dataset.canvasBound) {
				card.dataset.canvasBound = "1";
				card.querySelector(".preview-panel")?.addEventListener("dblclick", (event) => {
					event.preventDefault();
					event.stopPropagation();
					openCanvasCard(card);
				});
			}
		} else if (isDiagram) {
			const tools = card.querySelector(".tools");
			if (tools && !tools.querySelector(".ns-diagram-title")) {
				const title = document.createElement("span");
				title.className = "ns-diagram-title";
				title.textContent = "文本绘图";
				tools.insertBefore(title, tools.firstChild);
			}
			let langBtn = group.querySelector(".ns-diagram-lang");
			if (!langBtn) {
				langBtn = document.createElement("button");
				langBtn.type = "button";
				langBtn.className = "ns-diagram-lang";
				langBtn.title = "选择绘图语言";
				langBtn.innerHTML = '<span class="ns-diagram-dot"></span><span class="ns-diagram-lang-label"></span><span class="ns-diagram-caret" aria-hidden="true">' + editorIconMarkup("chevron-down", 12) + '</span>';
				langBtn.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					openCardLanguageMenu(card, langBtn);
				});
			}
			const language = cardLanguage(card);
			const current = DIAGRAM_LANGUAGES.find((item) => item.aliases.includes(language.toLowerCase())) || DIAGRAM_LANGUAGES[0];
			langBtn.querySelector(".ns-diagram-dot").style.background = current.color;
			const labelEl = langBtn.querySelector(".ns-diagram-lang-label");
			const label = diagramLabel(language);
			// 仅在文案变化时写入，避免 MutationObserver 因无效重写再次触发。
			if (labelEl.textContent !== label) labelEl.textContent = label;
			let templateBtn = group.querySelector(".ns-diagram-template");
			if (!templateBtn) {
				templateBtn = document.createElement("button");
				templateBtn.type = "button";
				templateBtn.className = "ns-diagram-template";
				templateBtn.title = "选择模板";
				templateBtn.innerHTML = '模板<span class="ns-diagram-caret" aria-hidden="true">' + editorIconMarkup("chevron-down", 12) + '</span>';
				templateBtn.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					openCardTemplateMenu(card, templateBtn);
				});
				group.appendChild(templateBtn);
			}
			if (group.firstChild !== langBtn) {
				group.insertBefore(templateBtn, group.firstChild);
				group.insertBefore(langBtn, templateBtn);
			}
			// 语言与模板之间补一条竖分隔线，仅在缺失时插入一次。
			if (!group.querySelector(".ns-diagram-divider")) {
				const divider = document.createElement("span");
				divider.className = "ns-diagram-divider";
				divider.setAttribute("aria-hidden", "true");
				group.insertBefore(divider, templateBtn);
			}
			ensureDiagramResizers(card);
			applyDiagramLayout(card);
		} else {
			clearDiagramCardState(card);
			let wrapBtn = group.querySelector(".ns-code-wrap");
			if (!wrapBtn) {
				wrapBtn = document.createElement("button");
				wrapBtn.type = "button";
				wrapBtn.className = "ns-code-wrap";
				wrapBtn.title = "自动换行";
				wrapBtn.innerHTML = wrapIcon;
				const initialView = EditorView.findFromDOM(card);
				const initialWrapped = initialView ? initialView.contentDOM.classList.contains("cm-lineWrapping") : true;
				wrapBtn.classList.toggle("active", initialWrapped);
				wrapBtn.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					const view = EditorView.findFromDOM(card);
					if (!view) return;
					const wrapped = view.contentDOM.classList.contains("cm-lineWrapping");
					view.dispatch({ effects: codeWrapCompartment.reconfigure(wrapped ? [] : EditorView.lineWrapping) });
					wrapBtn.classList.toggle("active", !wrapped);
				});
				group.insertBefore(wrapBtn, fullscreenBtn);
			}
		}
		if (group.lastChild !== fullscreenBtn) group.appendChild(fullscreenBtn);
	});
}

function scheduleDecorateCodeBlocks() {
	if (diagramDecorRaf != null) return;
	diagramDecorRaf = requestAnimationFrame(() => {
		diagramDecorRaf = null;
		decorateCodeBlocks();
	});
}

function insertMarkerBlock(ctx, marker, cursorBelow = false) {
	const commands = ctx.get(commandsCtx);
	commands.call(clearTextInCurrentBlockCommand.key);
	commands.call(wrapInBlockTypeCommand.key, { nodeType: blockquoteSchema.type(ctx) });
	const view = ctx.get(editorViewCtx);
	const { $from } = view.state.selection;
	let paragraphStart = null;
	for (let depth = $from.depth; depth > 0; depth -= 1) {
		if ($from.node(depth).type.name === "paragraph") {
			paragraphStart = $from.start(depth);
			break;
		}
	}
	if (paragraphStart == null) return;
	let tr = view.state.tr.insertText(marker, paragraphStart);
	let cursor = paragraphStart + marker.length;
	// 标记独占一段时在末尾拆分出新段落，光标落到标记下方的正文行。
	if (cursorBelow) {
		tr = tr.split(cursor);
		cursor += 2;
	}
	tr.setSelection(TextSelection.near(tr.doc.resolve(cursor)));
	view.dispatch(tr.scrollIntoView());
	view.focus();
}

function clearFormat(ctx) {
	const view = ctx.get(editorViewCtx);
	const { state } = view;
	const { from, to, empty } = state.selection;
	const tr = state.tr;
	if (empty) {
		tr.setStoredMarks([]);
	} else {
		const marks = new Set();
		state.doc.nodesBetween(from, to, (node) => {
			node.marks.forEach((mark) => marks.add(mark));
		});
		marks.forEach((mark) => tr.removeMark(from, to, mark));
	}
	view.dispatch(tr);
	view.focus();
}

function imageNodeAt(view, pos) {
	const node = pos == null ? null : view.state.doc.nodeAt(pos);
	return isImageNode(node) ? node : null;
}

function commitImageNode(view, pos, attrs) {
	const tr = view.state.tr.setNodeMarkup(pos, undefined, attrs);
	tr.setSelection(NodeSelection.create(tr.doc, pos));
	view.dispatch(tr);
}

function runImageCommand(handler, pos = imageMenu.value?.pos) {
	if (!crepe || !ready || disposed || pos == null) return;
	crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		const node = imageNodeAt(view, pos);
		if (node) handler(view, node, pos);
	});
}

function applyImageStylePatch(patch, pos = imageMenu.value?.pos) {
	runImageCommand((view, node, nodePos) => {
		const src = withImageStyle(node.attrs.src || "", patch);
		commitImageNode(view, nodePos, { ...node.attrs, src });
	}, pos);
}

function applyImageWidthPreset(percent) {
	applyImageStylePatch({ width: { value: percent, unit: "%" } });
}

function applyOriginalImageWidth() {
	applyImageStylePatch({ width: null });
}

function applyCustomImageWidth() {
	const unit = imageWidthUnit.value === "px" ? "px" : "%";
	const value = Number(imageWidthValue.value);
	if (!Number.isFinite(value) || value <= 0) return;
	const max = unit === "%" ? 100 : 4000;
	applyImageStylePatch({ width: { value: Math.min(Math.round(value), max), unit } });
}

function applyCustomImageHeight() {
	const raw = String(imageHeightValue.value ?? "").trim();
	if (!raw) {
		applyImageStylePatch({ height: null });
		return;
	}
	const value = Number(raw);
	if (!Number.isFinite(value) || value <= 0) return;
	applyImageStylePatch({ height: Math.min(Math.round(value), 4000) });
}

function setImageAlign(align) {
	applyImageStylePatch({ align });
}

function toggleImageBorder() {
	applyImageStylePatch({ border: !imageMenu.value?.style?.border });
}

function toggleImageShadow() {
	applyImageStylePatch({ shadow: !imageMenu.value?.style?.shadow });
}

function setImageRatio() {
	applyImageStylePatch({ ratio: imageRatioValue.value || null });
}

function setImagePos() {
	const value = imagePosValue.value;
	applyImageStylePatch({ pos: value && value !== "c" ? value : null });
}

function rotateImage() {
	const current = imageMenu.value?.style?.rot ?? null;
	const next = current == null ? 90 : current === 90 ? 180 : current === 180 ? 270 : null;
	applyImageStylePatch({ rot: next });
}

function resetImageSize() {
	applyImageStylePatch({
		width: null,
		height: null,
		align: null,
		border: false,
		shadow: false,
		ratio: null,
		pos: null,
		rot: null,
	});
	imageWidthValue.value = "";
	imageWidthUnit.value = "%";
	imageHeightValue.value = "";
	imageRatioValue.value = "";
	imagePosValue.value = "c";
}

const IMAGE_TEXT_PANEL_TITLES = { alt: "图片替代文本（Alt）", link: "图片链接", caption: "图片图注" };

const imagePanelStyle = computed(() => {
	const menu = imageMenu.value;
	if (!menu) return {};
	const estimated = imagePanel.value === "text" ? 112 : imagePanel.value === "more" ? 420 : 210;
	const below = menu.y + IMAGE_TOOLBAR_HEIGHT + 6;
	const above = menu.y - estimated - 6;
	const top = below + estimated > window.innerHeight ? Math.max(8, above) : below;
	return { left: `${menu.centerX}px`, top: `${top}px` };
});

function handleImagePanelOutside(event) {
	if (!imageMenu.value || !imagePanel.value) return;
	const target = event.target;
	if (target instanceof Element && target.closest(".ns-image-toolbar, .ns-image-panel")) return;
	closeImagePanel();
}

function toggleImagePanel(panel) {
	imagePanel.value = imagePanel.value === panel ? "" : panel;
	imageTextField.value = "";
}

function openImageTextPanel(field) {
	const menu = imageMenu.value;
	if (!menu) return;
	imagePanel.value = "text";
	imageTextField.value = field;
	if (field === "alt") imageTextValue.value = menu.alt || "";
	else if (field === "link") imageTextValue.value = menu.style?.link || "";
	else imageTextValue.value = menu.title || "";
	nextTick(() => {
		imageTextInput.value?.focus();
		imageTextInput.value?.select();
	});
}

function closeImagePanel() {
	imagePanel.value = "";
	imageTextField.value = "";
	imageTextValue.value = "";
}

function submitImageText() {
	const field = imageTextField.value;
	const value = imageTextValue.value.trim();
	if (field === "alt") applyImageStylePatch({ alt: value || null });
	else if (field === "link") applyImageStylePatch({ link: value || null });
	else if (field === "caption") {
		runImageCommand((view, node, pos) => {
			const key = node.type.name === "image-block" ? "caption" : "title";
			commitImageNode(view, pos, { ...node.attrs, [key]: value });
		});
	}
	closeImagePanel();
	editorView?.focus();
}

function deleteImage() {
	const pos = imageMenu.value?.pos;
	if (pos == null) return;
	runImageCommand((view, node, nodePos) => {
		const tr = view.state.tr.delete(nodePos, nodePos + node.nodeSize);
		const target = Math.max(1, Math.min(nodePos, tr.doc.content.size));
		tr.setSelection(TextSelection.near(tr.doc.resolve(target), -1));
		view.dispatch(tr);
		clearImageMenu();
		view.focus();
	}, pos);
}

function imageExitSelection(doc, pos) {
	const $target = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
	return TextSelection.findFrom($target, 1, true) || TextSelection.findFrom($target, -1, true) || NodeSelection.create(doc, 0);
}

function deselectImage() {
	runImageCommand((view, node, pos) => {
		const tr = view.state.tr;
		tr.setSelection(imageExitSelection(tr.doc, pos + node.nodeSize));
		clearImageMenu();
		view.dispatch(tr);
		view.focus();
	});
}

async function downloadImage() {
	const src = parseImageStyle(imageMenu.value?.src || "").base;
	if (!src) return;
	const name = imageFileName(src) || "image";
	try {
		const response = await fetch(src);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const blob = await response.blob();
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = name;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	} catch {
		window.open(src, "_blank", "noopener");
	}
}

function replaceImage() {
	const menu = imageMenu.value;
	if (!menu || imageReplaceUploading || typeof props.uploadImage !== "function") return;
	const input = document.createElement("input");
	input.type = "file";
	input.accept = "image/*";
	input.addEventListener("change", async () => {
		const file = input.files?.[0];
		if (!file) return;
		imageReplaceUploading = true;
		imageUpload.value = { x: menu.centerX, y: menu.bottom + 8, text: "正在替换图片…" };
		try {
			const url = await props.uploadImage(file).catch(() => null);
			if (disposed) return;
			if (typeof url !== "string" || !url) {
				ElMessage.error("图片替换失败");
				return;
			}
			const oldStyle = parseImageStyle(menu.src).style;
			const nextSrc = withImageStyle(url, oldStyle);
			runImageCommand((view, node, pos) => commitImageNode(view, pos, { ...node.attrs, src: nextSrc }), menu.pos);
		} finally {
			imageReplaceUploading = false;
			imageUpload.value = null;
		}
	});
	input.click();
}

function openImageLightbox() {
	const src = imageMenu.value?.src;
	if (!src) return;
	imageLightbox.value = parseImageStyle(src).base;
}

function closeImageLightbox() {
	imageLightbox.value = "";
}

function refreshImageMenuPosition() {
	if (!imageMenu.value || !editorView) return;
	const el = editorView.nodeDOM(imageMenu.value.pos);
	if (!(el instanceof Element)) {
		clearImageMenu();
		return;
	}
	const rect = imageDomRect(el);
	const above = rect.top - IMAGE_TOOLBAR_HEIGHT - 8;
	imageMenu.value = {
		...imageMenu.value,
		x: rect.left,
		y: above < 8 ? rect.bottom + 8 : above,
		centerX: rect.left + rect.width / 2,
		width: rect.width,
		height: rect.height,
		top: rect.top,
		bottom: rect.bottom,
		left: rect.left,
		right: rect.right,
	};
}

function imageHandleStyle(corner) {
	const menu = imageMenu.value;
	if (!menu) return {};
	const left = corner === "nw" || corner === "sw" ? menu.left : menu.right;
	const top = corner === "nw" || corner === "ne" ? menu.top : menu.bottom;
	return { left: `${left}px`, top: `${top}px` };
}

function applyImageWidthPercent(value, pos) {
	applyImageStylePatch({ width: { value, unit: "%" } }, pos);
}

function handleImageResizeMove(event) {
	if (!imageResize) return;
	const { startX, startWidth, contentWidth, corner, pos } = imageResize;
	const west = corner === "nw" || corner === "sw";
	const delta = west ? startX - event.clientX : event.clientX - startX;
	const px = Math.min(contentWidth, Math.max(48, startWidth + delta));
	const percent = Math.min(100, Math.max(1, Math.round((px / contentWidth) * 100)));
	imageResize.pending = percent;
	imageResizeHint.value = { percent, px: Math.round((contentWidth * percent) / 100) };
	if (imageResize.raf) return;
	imageResize.raf = requestAnimationFrame(() => {
		if (!imageResize) return;
		imageResize.raf = 0;
		const value = imageResize.pending;
		if (value != null) applyImageWidthPercent(value, pos);
	});
}

function handleImageResizeEnd() {
	if (!imageResize) return;
	window.removeEventListener("pointermove", handleImageResizeMove);
	window.removeEventListener("pointerup", handleImageResizeEnd);
	if (imageResize.raf) cancelAnimationFrame(imageResize.raf);
	const pending = imageResize.pending;
	const { pos } = imageResize;
	imageResize = null;
	imageResizeHint.value = null;
	if (pending != null) applyImageWidthPercent(pending, pos);
}

function startImageResize(event, corner) {
	if (!editorView || !imageMenu.value) return;
	const rect = editorView.dom.getBoundingClientRect();
	const contentWidth = Math.round(editorView.dom.clientWidth || rect.width);
	if (!contentWidth) return;
	imageResize = {
		corner,
		pos: imageMenu.value.pos,
		startX: event.clientX,
		startWidth: imageMenu.value.width,
		contentWidth,
		pending: null,
		raf: 0,
	};
	window.addEventListener("pointermove", handleImageResizeMove);
	window.addEventListener("pointerup", handleImageResizeEnd);
}

function insertSlashFiles(ctx, accept, multiple, clearCurrent = true) {
	if (clearCurrent) ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
	if (slashUploading || disposed || typeof props.uploadFile !== "function") return;
	const input = document.createElement("input");
	input.type = "file";
	input.accept = accept;
	input.multiple = multiple;
	input.addEventListener("change", async () => {
		const files = Array.from(input.files || []);
		if (!files.length) return;
		slashUploading = true;
		try {
			for (const file of files) {
				const result = await props.uploadFile(file).catch(() => null);
				if (!result?.url || disposed) continue;
				insertMarkdown(`[${sanitizeLabel(file.name)}](${withFileSize(result.url, file.size)})\n`);
			}
		} finally {
			slashUploading = false;
		}
	});
	input.click();
}

function slashMenuCoords(ctx) {
	const view = ctx.get(editorViewCtx);
	const coords = view.coordsAtPos(view.state.selection.from);
	return { x: coords.left, y: coords.bottom + 6 };
}

function openEmojiPicker(ctx, clearCurrent = true) {
	if (clearCurrent) ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
	statusMenu.value = null;
	emojiMenu.value = slashMenuCoords(ctx);
}

function openStatusMenu(ctx) {
	ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
	emojiMenu.value = null;
	statusMenu.value = slashMenuCoords(ctx);
}

function formatDateText(date) {
	const pad = (value) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function insertEmoji(emoji) {
	insertMarkdown(emoji);
	emojiMenu.value = null;
}

function pickStatus(option) {
	insertMarkdown(`${option.emoji} ${option.label}`);
	statusMenu.value = null;
}

function handleStatusOutside(event) {
	if (!statusMenu.value) return;
	const el = statusMenuEl.value;
	if (el && el.contains(event.target)) return;
	statusMenu.value = null;
}

const slashActions = {
	attachment: (ctx) => {
		ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
		emit("request-attachment");
	},
	plantuml: (ctx) => openDiagramMenu(ctx, true),
	diagram: (ctx) => openDiagramMenu(ctx, true),
	alert: (ctx) => insertMarkerBlock(ctx, "[!NOTE] ", true),
	collapse: (ctx) => insertMarkerBlock(ctx, COLLAPSE_MARKER + " "),
	file: (ctx) => insertSlashFiles(ctx, "", true),
	audio: (ctx) => insertSlashFiles(ctx, "audio/*", false),
	video: (ctx) => insertSlashFiles(ctx, "video/*", false),
	emoji: (ctx) => openEmojiPicker(ctx),
	date: (ctx) => {
		ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
		insertMarkdown(formatDateText(new Date()));
	},
	status: (ctx) => openStatusMenu(ctx),
};

function blockEditConfig() {
	return {
		textGroup: {
			label: "文本",
			text: { label: "正文 /p" },
			h1: { label: "标题1 /h1" },
			h2: { label: "标题2 /h2" },
			h3: { label: "标题3 /h3" },
			h4: { label: "标题4 /h4" },
			h5: { label: "标题5 /h5" },
			h6: { label: "标题6 /h6" },
			quote: { label: "引用 /quote" },
			divider: { label: "分割线 /hr" },
		},
		listGroup: {
			label: "列表",
			bulletList: { label: "无序列表 /ul" },
			orderedList: { label: "有序列表 /ol" },
			taskList: { label: "任务列表 /task" },
		},
		advancedGroup: {
			label: "基础",
			image: { label: "图片" },
			// 代码块并入首组图标网格，与语雀的常用块排布保持一致。
			codeBlock: null,
			table: { label: "表格" },
			// 公式入口改由自定义图标网格项提供，避免进入「基础」卡片区导致 7×2 网格失效。
			math: null,
		},
		insertGroup: { label: "插入" },
		buildMenu: (builder) => {
			builder.getGroup("text").addItem("codeBlock", {
				label: "代码块 /dm",
				icon: codeBlockIcon,
				onRun: (ctx) => {
					const commands = ctx.get(commandsCtx);
					commands.call(clearTextInCurrentBlockCommand.key);
					commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx) });
				},
			});
			// 公式并入图标网格第二行末位，LaTeX 代码块会被 Crepe 序列化为 $$…$$ 公式。
			builder.getGroup("list").addItem("math", {
				label: "公式 /gs",
				icon: mathIcon,
				onRun: (ctx) => {
					const commands = ctx.get(commandsCtx);
					commands.call(clearTextInCurrentBlockCommand.key);
					commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx), attrs: { language: "LaTeX" } });
				},
			});
			const insertGroup = builder.addGroup("insert", "插入");
			customSlashItems.forEach((item) => {
				const group = item.group === "insert" ? insertGroup : builder.getGroup(item.group);
				group.addItem(item.id, {
					label: item.label,
					icon: item.icon,
					onRun: (ctx) => slashActions[item.id]?.(ctx),
				});
			});
			const canvasGroup = builder.addGroup("canvas", "画板类");
			CANVAS_LANGUAGES.forEach((item) => {
				canvasGroup.addItem(`canvas-${item.kind}`, {
					label: `${item.label} /${item.slash}`,
					icon: item.icon,
					onRun: (ctx) => insertCanvasBlock(ctx, item.kind),
				});
			});
		},
	};
}

function imageBlockConfig() {
	const config = {
		blockUploadButton: "上传图片",
		blockCaptionPlaceholderText: "添加图注",
		blockUploadPlaceholderText: "或粘贴图片链接",
		blockConfirmButton: "确认",
		inlineUploadButton: "上传",
		inlineUploadPlaceholderText: "或粘贴链接",
		inlineConfirmButton: "确认",
		maxWidth: 1600,
		maxHeight: 1600,
		onImageLoadError: handleImageLoadError,
	};
	if (typeof props.uploadImage === "function") config.onUpload = (file) => props.uploadImage(file);
	return config;
}

function handleImageLoadError(event) {
	const img = event?.target;
	if (!(img instanceof HTMLImageElement)) return;
	img.dataset.nsImgError = "1";
}

function handleImageLoad(event) {
	const img = event?.target;
	if (!(img instanceof HTMLImageElement)) return;
	delete img.dataset.nsImgError;
}

async function handleFiles(fileList, event) {
	const files = Array.from(fileList ?? []);
	if (!files.length || disposed) return;
	const others = files.filter((file) => !file.type.startsWith("image/"));
	if (!others.length) return;
	if (!files.some((file) => file.type.startsWith("image/"))) {
		event.preventDefault();
		event.stopPropagation();
	}
	if (typeof props.uploadFile !== "function") return;
	for (const file of others) {
		const result = await props.uploadFile(file).catch(() => null);
		if (!result?.url) continue;
		insertMarkdown(`[${sanitizeLabel(file.name)}](${withFileSize(result.url, file.size)})\n`);
	}
}

function imageFilesOf(fileList) {
	return Array.from(fileList ?? []).filter((file) => file.type.startsWith("image/"));
}

function imageInsertPos(view, pos) {
	const target = Math.max(1, Math.min(pos, view.state.doc.content.size));
	const resolved = view.state.doc.resolve(target);
	return resolved.depth ? resolved.after(1) : target;
}

async function uploadImagesAt(files, insertPos, hintPoint) {
	if (!files.length || imageUploadBusy || disposed || typeof props.uploadImage !== "function") return;
	imageUploadBusy = true;
	imageUpload.value = { x: hintPoint.x, y: hintPoint.y, text: `正在上传图片 (1/${files.length})…` };
	let cursor = insertPos;
	try {
		for (let index = 0; index < files.length; index += 1) {
			const file = files[index];
			imageUpload.value = { x: hintPoint.x, y: hintPoint.y, text: `正在上传图片 (${index + 1}/${files.length})…` };
			const url = await props.uploadImage(file).catch(() => null);
			if (disposed) return;
			if (typeof url !== "string" || !url) {
				ElMessage.error(`图片上传失败：${file.name || "未命名图片"}`);
				continue;
			}
			let inserted = false;
			if (crepe && ready) {
				crepe.editor.action((ctx) => {
					const view = ctx.get(editorViewCtx);
					const nodeType = view.state.schema.nodes["image-block"];
					if (!nodeType) return;
					const pos = imageInsertPos(view, cursor);
					const node = nodeType.create({ src: url, caption: "", ratio: 1 });
					try {
						const tr = view.state.tr.insert(pos, node);
						tr.setSelection(NodeSelection.create(tr.doc, pos));
						view.dispatch(tr.scrollIntoView());
						cursor = pos + node.nodeSize;
						inserted = true;
					} catch {
						inserted = false;
					}
				});
			}
			if (!inserted) insertMarkdown(`![${sanitizeLabel(file.name || "图片")}](${url})\n`);
		}
		if (crepe && ready) crepe.editor.action((ctx) => ctx.get(editorViewCtx).focus());
	} finally {
		imageUploadBusy = false;
		imageUpload.value = null;
	}
}

function handlePaste(event) {
	const images = imageFilesOf(event.clipboardData?.files);
	if (images.length) {
		event.preventDefault();
		event.stopPropagation();
		const pos = editorView ? editorView.state.selection.from : 0;
		let point = { x: window.innerWidth / 2, y: 80 };
		if (editorView) {
			const coords = editorView.coordsAtPos(Math.max(1, Math.min(pos, editorView.state.doc.content.size)));
			point = { x: coords.left, y: coords.bottom + 8 };
		}
		void uploadImagesAt(images, pos, point);
	}
	void handleFiles(event.clipboardData?.files, event);
}

function handleDrop(event) {
	const images = imageFilesOf(event.dataTransfer?.files);
	if (images.length) {
		event.preventDefault();
		event.stopPropagation();
		const pos = editorView?.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? editorView?.state.selection.from ?? 0;
		void uploadImagesAt(images, pos, { x: event.clientX, y: event.clientY });
	}
	void handleFiles(event.dataTransfer?.files, event);
}

function handleWheel(event) {
	const target = event.target;
	if (target instanceof Element && target.closest(".milkdown")) return;
	const scroller = rootEl.value;
	if (!scroller) return;
	const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
	if (!delta) return;
	scroller.scrollTop += delta;
	event.preventDefault();
}

function getMarkdown() {
	if (!crepe || !ready || disposed) return props.modelValue ?? "";
	return crepe.getMarkdown();
}

function insertMarkdown(markdown) {
	if (!markdown || disposed) return;
	if (!crepe || !ready) {
		emit("update:modelValue", `${props.modelValue ?? ""}${markdown}`);
		return;
	}
	crepe.editor.action(insert(markdown));
	focus();
}

function insertReference(markdown) {
	insertMarkdown(markdown);
}

function collectSelectionBlocks(doc) {
	const blocks = [];
	const stack = [];
	let index = 0;
	const add = (node, from, kind, level) => {
		blocks.push({
			from,
			to: from + node.nodeSize,
			text: node.textContent || "",
			headingPath: stack.map((item) => item.text),
			index,
			kind,
			level: level || 0,
		});
		index += 1;
	};
	const walk = (parent, base) => {
		parent.forEach((node, offset) => {
			const from = base + offset;
			const name = node.type.name;
			if (name === "heading") {
				const level = node.attrs.level || 1;
				const text = (node.textContent || "").trim();
				while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
				if (text) stack.push({ level, text });
				index = 0;
				add(node, from, "heading", level);
			} else if (name === "bullet_list" || name === "ordered_list") {
				node.forEach((item, itemOffset) => {
					if (item.type.name === "list_item") add(item, from + 1 + itemOffset, "list", 0);
				});
			} else if (name === "blockquote") {
				node.forEach((child, childOffset) => {
					add(child, from + 1 + childOffset, "quote", 0);
				});
			} else if (name === "table") {
				add(node, from, "table", 0);
			} else if (name === "code_block" || name === "fence") {
				add(node, from, "code", 0);
			} else if (name === "paragraph" || node.isTextblock) {
				add(node, from, "paragraph", 0);
			} else if (node.isBlock && (node.textContent || "").trim()) {
				add(node, from, "paragraph", 0);
			}
		});
	};
	walk(doc, 0);
	return blocks;
}

function selectionAnchorInfo(view) {
	const state = view.state;
	const { from, to } = state.selection;
	const text = state.doc.textBetween(from, to, "\n", "\n");
	const blocks = collectSelectionBlocks(state.doc);
	const pos = Math.min(from, state.doc.content.size);
	const block =
		blocks.find((item) => pos >= item.from && pos < item.to) ||
		blocks.find((item) => pos <= item.to) ||
		blocks[blocks.length - 1];
	const headingPath = block?.headingPath || [];
	const index = block?.index ?? 0;
	const quote = (block?.text || "").trim().slice(0, 80);
	return { text, headingPath, index, quote, anchor: anchorFromBlock({ headingPath, quote, index }) };
}

function getSelectionText() {
	if (!crepe || !ready || disposed) return "";
	const text = crepe.editor.action((ctx) => selectionAnchorInfo(ctx.get(editorViewCtx)).text);
	return typeof text === "string" ? text : "";
}

function getSelectionAnchorInfo() {
	if (!crepe || !ready || disposed) return null;
	return crepe.editor.action((ctx) => selectionAnchorInfo(ctx.get(editorViewCtx))) || null;
}

function copyReferenceSelection(ctx) {
	const info = selectionAnchorInfo(ctx.get(editorViewCtx));
	if (!info?.text?.trim()) {
		ElMessage.info("请先选中需要引用的文字");
		return;
	}
	emit("copy-reference", { text: info.text, anchor: info });
}

function aiActionSelection(ctx) {
	const info = selectionAnchorInfo(ctx.get(editorViewCtx));
	if (!info?.text?.trim()) {
		ElMessage.info("请先选中需要处理的文字");
		return;
	}
	emit("ai-action", { text: info.text, anchor: info.anchor, headingPath: info.headingPath, index: info.index, quote: info.quote });
}

function replaceSelection(markdown) {
	const text = String(markdown ?? "");
	if (!text || disposed) return;
	if (!crepe || !ready) {
		emit("update:modelValue", `${props.modelValue ?? ""}${text}`);
		return;
	}
	crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		const { state } = view;
		const { from, to } = state.selection;
		let slice = null;
		try {
			const node = ctx.get(parserCtx)(text);
			slice = node.slice(0, node.content.size);
		} catch {
			slice = null;
		}
		let tr = null;
		try {
			tr = slice ? state.tr.replaceSelection(slice) : state.tr.insertText(text, from, to);
		} catch {
			tr = state.tr.insertText(text, from, to);
		}
		if (!tr) return;
		view.dispatch(tr.scrollIntoView());
		view.focus();
	});
}

function jumpToAnchor(anchor) {
	const root = rootEl.value;
	if (!root) return { found: false, exact: false };
	const result = resolveAnchorElement(root, anchor);
	if (!result) return { found: false, exact: false };
	result.element.scrollIntoView({ block: "center" });
	highlightAnchor(result.element);
	return { found: true, exact: result.exact };
}

function handleReferenceClick(event) {
	const target = event.target;
	if (!(target instanceof Element)) return;
	const link = target.closest("a[href]");
	if (!link) return;
	const reference = parseReferenceHref(link.getAttribute("href"));
	if (!reference) return;
	event.preventDefault();
	event.stopPropagation();
	emit("open-reference", reference);
}

function undo() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => ctx.get(commandsCtx).call(undoCommand.key));
}

function redo() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => ctx.get(commandsCtx).call(redoCommand.key));
}

function focus() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => ctx.get(editorViewCtx).focus());
}

function focusTitle() {
	void nextTick(() => titleEl.value?.focus());
}

function focusStart() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		const { doc } = view.state;
		const selection = TextSelection.near(doc.resolve(1), 1);
		view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
		view.focus();
	});
}

function toggleCodeFullscreen() {
	if (!crepe || !ready || disposed) return false;
	if (tableFullscreenPos.value != null) exitTableFullscreen();
	const handled = crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		const { state } = view;
		const { $from } = state.selection;
		let pos = null;
		for (let depth = $from.depth; depth > 0; depth -= 1) {
			if ($from.node(depth).type.name === "code_block") {
				pos = $from.before(depth);
				break;
			}
		}
		if (pos == null) return false;
		const current = codeFullscreenKey.getState(state)?.pos ?? null;
		const next = current === pos ? null : pos;
		view.dispatch(state.tr.setMeta(codeFullscreenKey, next == null ? null : { pos: next }));
		codeFullscreen.value = codeFullscreenKey.getState(view.state)?.pos != null;
		scheduleDecorateCodeBlocks();
		view.focus();
		return true;
	});
	return handled === true;
}

function exitCodeFullscreen() {
	codeFullscreen.value = false;
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		view.dispatch(view.state.tr.setMeta(codeFullscreenKey, null));
		scheduleDecorateCodeBlocks();
		view.focus();
	});
}

function blockTypeShortcutLevel(event) {
	const codeMatch = /^(?:Digit|Numpad)([0-6])$/.exec(event.code || "");
	if (codeMatch) return codeMatch[1] === "0" ? null : Number(codeMatch[1]);
	// macOS 上按住 Option 后 event.key 会变成特殊字符，用 event.code 兜底后仍保留 key 匹配
	if (!/^[0-6]$/.test(event.key)) return undefined;
	return event.key === "0" ? null : Number(event.key);
}

// ⌥⌘0–6 / Ctrl+Alt+0–6：在当前段落或标题之间切换块类型
function handleBlockTypeShortcut(event) {
	if (!event.altKey || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.isComposing) return false;
	const level = blockTypeShortcutLevel(event);
	if (level === undefined) return false;
	if (!crepe || !ready || disposed || !editorView) return false;
	const target = event.target;
	if (target instanceof HTMLElement) {
		// 输入框、文本域、代码编辑器内不拦截组合键，避免影响画布/绘图卡片的文本输入
		if (target.closest("input, textarea, select, .cm-editor, .cm-content")) return false;
		if (!rootEl.value?.contains(target)) return false;
	}
	let handled = false;
	crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		const { $from } = view.state.selection;
		if ($from.depth < 1 || !["paragraph", "heading"].includes($from.parent.type.name)) return;
		const pos = $from.before(1);
		view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos + 1), 1)));
		const commands = ctx.get(commandsCtx);
		if (level == null) {
			commands.call(setBlockTypeCommand.key, { nodeType: paragraphSchema.type(ctx) });
		} else {
			commands.call(setBlockTypeCommand.key, { nodeType: headingSchema.type(ctx), attrs: { level } });
		}
		handled = true;
	});
	if (!handled) return false;
	event.preventDefault();
	editorView.focus();
	return true;
}

function handleWindowKeydown(event) {
	if (handleBlockTypeShortcut(event)) return;
	if (event.key !== "Escape") return;
	if (imageLightbox.value) {
		closeImageLightbox();
		return;
	}
	if (imagePanel.value) {
		closeImagePanel();
		return;
	}
	if (imageResize) {
		handleImageResizeEnd();
		return;
	}
	if (diagramMenu.value) {
		diagramMenu.value = null;
		diagramCtx = null;
		return;
	}
	if (cardMenu.value) {
		cardMenu.value = null;
		return;
	}
	if (emojiMenu.value) {
		emojiMenu.value = null;
		return;
	}
	if (statusMenu.value) {
		statusMenu.value = null;
		return;
	}
	if (tableFullscreenPos.value != null) {
		exitTableFullscreen();
		return;
	}
	if (codeFullscreen.value) {
		exitCodeFullscreen();
		return;
	}
	if (imageMenu.value) deselectImage();
}

function blockAtCoords(coords) {
	if (!editorView) return null;
	const doc = editorView.state.doc;
	// 按块的渲染区域定位：图片、表格、代码块等节点视图用 posAtCoords 会落到块边界
	for (const el of editorView.dom.children) {
		const rect = el.getBoundingClientRect();
		if (coords.top < rect.top || coords.top > rect.bottom) continue;
		const raw = editorView.posAtDOM(el, 0);
		const $raw = doc.resolve(raw);
		const pos = $raw.depth >= 1 ? $raw.before(1) : $raw.pos;
		const node = doc.nodeAt(pos);
		if (node) return { pos, node };
	}
	const hit = editorView.posAtCoords(coords);
	if (!hit) return null;
	const $pos = doc.resolve(hit.pos);
	let pos = $pos.pos;
	if ($pos.depth >= 1) {
		pos = $pos.before(1);
	} else if ($pos.nodeAfter) {
		pos = $pos.pos;
	} else if ($pos.nodeBefore) {
		pos = $pos.pos - $pos.nodeBefore.nodeSize;
	} else {
		return null;
	}
	const node = doc.nodeAt(pos);
	if (!node) return null;
	return { pos, node };
}

function topLevelIndexAt(doc, pos) {
	let index = -1;
	doc.forEach((child, offset, i) => {
		if (offset === pos) index = i;
	});
	return index;
}

function blockFromDomNode(target) {
	if (!editorView || !(target instanceof Element)) return null;
	const root = editorView.dom;
	if (target === root || !root.contains(target)) return null;
	let el = target;
	while (el.parentElement && el.parentElement !== root) el = el.parentElement;
	if (el.parentElement !== root) return null;
	const doc = editorView.state.doc;
	const $pos = doc.resolve(editorView.posAtDOM(el, 0));
	const pos = $pos.depth >= 1 ? $pos.before(1) : $pos.pos;
	const node = doc.nodeAt(pos);
	return node ? { pos, node } : null;
}

function handleProseMouseMove(event) {
	const block = blockFromDomNode(event.target);
	if (block) hoveredBlock = block;
	updateTableEdge(event);
}

function handleHandlePointerDown(event) {
	const target = event.target instanceof Element ? event.target.closest(".milkdown-block-handle .operation-item") : null;
	if (!target) return;
	const items = target.parentElement ? target.parentElement.querySelectorAll(".operation-item") : [];
	if (!items.length || items[items.length - 1] !== target) return;
	handlePointerStart = { x: event.clientX, y: event.clientY };
}

function handleHandlePointerUp(event) {
	const start = handlePointerStart;
	handlePointerStart = null;
	if (!start) return;
	if (!(event.target instanceof Element) || !event.target.closest(".milkdown-block-handle")) return;
	if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
	openBlockMenu(event);
}

function buildBlockMenuItems(block) {
	const doc = editorView.state.doc;
	const isConvertible = block.node.type.name === "paragraph" || block.node.type.name === "heading";
	const index = topLevelIndexAt(doc, block.pos);
	const convertChildren = headingOptions.map((option) => ({
		command: option.level ? `heading-${option.level}` : "paragraph",
		label: option.label,
		disabled: !isConvertible,
	}));
	convertChildren.push({ command: "quote", label: "引用", disabled: !isConvertible });
	convertChildren.push({ command: "bullet-list", label: "无序列表", disabled: !isConvertible });
	convertChildren.push({ command: "ordered-list", label: "有序列表", disabled: !isConvertible });
	convertChildren.push({ command: "task-list", label: "任务列表", disabled: !isConvertible });
	convertChildren.push({ command: "code-block", label: "代码块", disabled: !isConvertible });
	convertChildren.push({ command: "divider", label: "分割线" });
	const items = [{ command: "convert", label: "转为", icon: Document, children: convertChildren }];
	items.push({ command: "copy-block", label: "复制块", icon: CopyDocument, divided: true });
	items.push({ command: "move-up", label: "上移", icon: Top, disabled: index <= 0 });
	items.push({ command: "move-down", label: "下移", icon: Bottom, disabled: index < 0 || index >= doc.childCount - 1 });
	items.push({ command: "delete-block", label: "删除块", icon: Delete, danger: true });
	return items;
}

function openBlockMenu(event) {
	if (!editorView) return;
	let block = null;
	const handle = event.target instanceof Element ? event.target.closest(".milkdown-block-handle") : null;
	if (handle) {
		const rect = handle.getBoundingClientRect();
		block = blockAtCoords({ left: rect.right + 2, top: rect.top + rect.height / 2 });
	}
	if (!block && hoveredBlock) {
		const node = editorView.state.doc.nodeAt(hoveredBlock.pos);
		if (node) block = { pos: hoveredBlock.pos, node };
	}
	if (!block) return;
	menuSeq += 1;
	blockMenu.value = { id: menuSeq, x: event.clientX, y: event.clientY, pos: block.pos, items: buildBlockMenuItems(block) };
}

function handleBlockMenuSelect(command) {
	const menu = blockMenu.value;
	blockMenu.value = null;
	if (!menu || !crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		const { state } = view;
		const { pos } = menu;
		const node = state.doc.nodeAt(pos);
		if (!node) return;
		if (command === "copy-block") {
			view.dispatch(state.tr.insert(pos + node.nodeSize, node).scrollIntoView());
			view.focus();
			return;
		}
		if (command === "delete-block") {
			let tr = null;
			if (state.doc.childCount <= 1) {
				// 仅剩一个块时不能留下空文档，替换为空段落
				tr = state.tr.replaceWith(0, state.doc.content.size, paragraphSchema.type(ctx).create());
				tr.setSelection(TextSelection.near(tr.doc.resolve(1), 1));
			} else {
				tr = state.tr.delete(pos, pos + node.nodeSize);
			}
			view.dispatch(tr.scrollIntoView());
			view.focus();
			return;
		}
		if (command === "move-up" || command === "move-down") {
			const blocks = [];
			state.doc.forEach((child) => blocks.push(child));
			const index = topLevelIndexAt(state.doc, pos);
			let tr = null;
			let target = 0;
			if (command === "move-up" && index > 0) {
				const prev = blocks[index - 1];
				target = pos - prev.nodeSize;
				tr = state.tr.replaceWith(target, pos + node.nodeSize, Fragment.fromArray([node, prev]));
			}
			if (command === "move-down" && index >= 0 && index < blocks.length - 1) {
				const next = blocks[index + 1];
				target = pos + next.nodeSize;
				tr = state.tr.replaceWith(pos, pos + node.nodeSize + next.nodeSize, Fragment.fromArray([next, node]));
			}
			if (!tr) return;
			tr.setSelection(TextSelection.near(tr.doc.resolve(target + 1), 1));
			view.dispatch(tr.scrollIntoView());
			view.focus();
			return;
		}
		if (command === "divider") {
			// 分割线对任意块可用；仅当原块位于文档末尾时补一个空段落，保证始终有可输入块
			const hr = hrSchema.type(ctx).create();
			const isLast = pos + node.nodeSize >= state.doc.content.size;
			const replacement = isLast ? Fragment.fromArray([hr, paragraphSchema.type(ctx).create()]) : Fragment.from(hr);
			const tr = state.tr.replaceWith(pos, pos + node.nodeSize, replacement);
			tr.setSelection(TextSelection.near(tr.doc.resolve(pos + hr.nodeSize + (isLast ? 1 : 0)), 1));
			view.dispatch(tr.scrollIntoView());
			view.focus();
			return;
		}
		if (!isConvertCommand(command) || !["paragraph", "heading"].includes(node.type.name)) return;
		view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(pos + 1), 1)));
		const commands = ctx.get(commandsCtx);
		const wrapInList = (listType) => {
			// 列表项只接受段落，标题先降级为正文再包裹，避免 findWrapping 失败
			if (node.type.name === "heading") commands.call(setBlockTypeCommand.key, { nodeType: paragraphSchema.type(ctx) });
			commands.call(wrapInBlockTypeCommand.key, { nodeType: listType });
		};
		if (command === "paragraph") {
			commands.call(setBlockTypeCommand.key, { nodeType: paragraphSchema.type(ctx) });
		} else if (command === "quote") {
			commands.call(wrapInBlockTypeCommand.key, { nodeType: blockquoteSchema.type(ctx) });
		} else if (command === "code-block") {
			commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx), attrs: { language: "" } });
		} else if (command === "bullet-list" || command === "ordered-list") {
			wrapInList((command === "bullet-list" ? bulletListSchema : orderedListSchema).type(ctx));
		} else if (command === "task-list") {
			wrapInList(bulletListSchema.type(ctx));
			const nextState = view.state;
			const listItemType = listItemSchema.type(ctx);
			const { $from } = nextState.selection;
			let itemPos = null;
			for (let depth = $from.depth; depth > 0; depth -= 1) {
				if ($from.node(depth).type === listItemType) {
					itemPos = $from.before(depth);
					break;
				}
			}
			if (itemPos != null) {
				const item = nextState.doc.nodeAt(itemPos);
				// 仅 GFM 的 list_item 带 checked 属性，缺失时保持普通无序列表
				if (item && Object.prototype.hasOwnProperty.call(item.type.attrs, "checked")) {
					view.dispatch(nextState.tr.setNodeMarkup(itemPos, undefined, { ...item.attrs, checked: false }));
				}
			}
		} else {
			commands.call(setBlockTypeCommand.key, { nodeType: headingSchema.type(ctx), attrs: { level: Number(command.slice("heading-".length)) } });
		}
		view.focus();
	});
}

function isConvertCommand(command) {
	return command === "paragraph" || command === "quote" || command === "code-block" || command === "bullet-list" || command === "ordered-list" || command === "task-list" || command === "divider" || command.startsWith("heading-");
}

function tableHeaderMode(info) {
	const headerRow = info.table?.firstChild?.type.name === "table_header_row";
	if (headerRow) return info.headerColumn ? "row-column" : "row";
	return info.headerColumn ? "column" : "none";
}

function tableBlockDom(info) {
	if (!editorView || info.tablePos == null) return null;
	const dom = editorView.nodeDOM(info.tablePos);
	return dom instanceof Element ? dom : null;
}

function buildTableToolbarState(info) {
	const { state } = editorView;
	return {
		...info,
		headerMode: tableHeaderMode(info),
		canMerge: canMergeCells(state),
		canSplit: canSplitCell(state),
		hasContent: tableCommands.hasSelectedCellContent(editorView),
	};
}

function clampTableToolbarPosition(centerX, top) {
	const half = (tableToolbarWidth || 320) / 2;
	const minLeft = 8 + half;
	const maxLeft = Math.max(minLeft, window.innerWidth - 8 - half);
	return {
		left: Math.round(Math.min(Math.max(centerX, minLeft), maxLeft)),
		top: Math.round(Math.max(8, Math.min(top, window.innerHeight - tableToolbarHeight - 8))),
	};
}

function measureTableToolbar() {
	const el = tableToolbarRef.value?.$el;
	if (!(el instanceof HTMLElement)) return false;
	const width = el.offsetWidth;
	const height = el.offsetHeight;
	let changed = false;
	if (width && width !== tableToolbarWidth) {
		tableToolbarWidth = width;
		changed = true;
	}
	if (height && height !== tableToolbarHeight) {
		tableToolbarHeight = height;
		changed = true;
	}
	return changed;
}

function updateTableToolbar() {
	tableToolbarRaf = null;
	if (disposed || !ready || !editorView) return;
	const info = readTableState(editorView.state);
	if (!info.inTable) {
		tableToolbarState.value = null;
		tableToolbarDismissedPos = null;
		return;
	}
	// 光标移到另一张表格时退出全屏，避免固定层停留在旧表格上。
	if (tableFullscreenPos.value != null && tableFullscreenPos.value !== info.tablePos) clearTableFullscreen();
	if (tableToolbarDismissedPos === info.tablePos) {
		tableToolbarState.value = null;
		return;
	}
	tableToolbarState.value = buildTableToolbarState(info);
	// 全屏时工具条固定在表格顶部，不随内容滚动重定位。
	if (tableFullscreenPos.value != null) return;
	const dom = tableBlockDom(info);
	if (!dom) {
		tableToolbarState.value = null;
		return;
	}
	const rect = dom.getBoundingClientRect();
	if (rect.bottom < 0 || rect.top > window.innerHeight) {
		tableToolbarState.value = null;
		return;
	}
	// 上方留给列控制器 26px 高度与 8px 间距，避免与工具条重叠。
	const above = rect.top - tableToolbarHeight - 34;
	tableToolbarPosition.value = clampTableToolbarPosition(rect.left + rect.width / 2, above < 8 ? rect.bottom + 8 : above);
	// 渲染后量取真实宽高（换行会改变高度），尺寸变化时重新钳制；稳定后不再调度。
	void nextTick(() => {
		if (disposed || !measureTableToolbar()) return;
		scheduleTableToolbarUpdate();
	});
}

function scheduleTableToolbarUpdate() {
	if (disposed || tableToolbarRaf != null) return;
	tableToolbarRaf = requestAnimationFrame(() => updateTableToolbar());
}

function dismissTableToolbar() {
	if (tableToolbarState.value) tableToolbarDismissedPos = tableToolbarState.value.tablePos;
	tableToolbarState.value = null;
}

function clearTableFullscreen() {
	if (tableFullscreenEl) tableFullscreenEl.classList.remove("ns-table-fullscreen");
	tableFullscreenEl = null;
	tableFullscreenPos.value = null;
}

function applyTableFullscreenClass(pos) {
	clearTableFullscreen();
	if (!editorView) return;
	const dom = editorView.nodeDOM(pos);
	if (!(dom instanceof Element)) return;
	dom.classList.add("ns-table-fullscreen");
	tableFullscreenEl = dom;
	tableFullscreenPos.value = pos;
}

function exitTableFullscreen() {
	if (tableFullscreenPos.value == null) return;
	clearTableFullscreen();
	tableToolbarDismissedPos = null;
	tableToolbarPosition.value = clampTableToolbarPosition(window.innerWidth / 2, 8);
	scheduleTableToolbarUpdate();
	editorView?.focus();
}

function toggleTableFullscreen() {
	if (!editorView || disposed) return false;
	const info = readTableState(editorView.state);
	if (!info.inTable) return false;
	if (tableFullscreenPos.value === info.tablePos) {
		exitTableFullscreen();
		return true;
	}
	if (codeFullscreen.value) exitCodeFullscreen();
	applyTableFullscreenClass(info.tablePos);
	tableToolbarDismissedPos = null;
	tableToolbarPosition.value = clampTableToolbarPosition(window.innerWidth / 2, 8);
	tableToolbarState.value = buildTableToolbarState(info);
	editorView.focus();
	return true;
}

const TABLE_BACKGROUND_ITEMS = [
	{ command: "cell-bg:none", label: "底色：无", icon: Brush },
	{ command: "cell-bg:#f5f5f5", label: "底色：浅灰", icon: Brush },
	{ command: "cell-bg:#f3faf5", label: "底色：浅绿", icon: Brush },
	{ command: "cell-bg:#f2f7ff", label: "底色：浅蓝", icon: Brush },
	{ command: "cell-bg:#fffbe6", label: "底色：浅黄", icon: Brush },
	{ command: "cell-bg:#fff2f0", label: "底色：浅红", icon: Brush },
];

function buildTableMenuItems() {
	if (!editorView) return [];
	const state = editorView.state;
	const info = readTableState(state);
	if (!info.inTable) return [];
	const canDeleteRow = info.rowCount > 1;
	const canDeleteColumn = info.columnCount > 1;
	const hasContent = tableCommands.hasSelectedCellContent(editorView);
	const items = [
		{ command: "row-above", label: "在上方插入行", icon: Top },
		{ command: "row-below", label: "在下方插入行", icon: Bottom },
		{ command: "col-left", label: "在左侧插入列", icon: DArrowLeft, divided: true },
		{ command: "col-right", label: "在右侧插入列", icon: DArrowRight },
		{ command: "merge-cells", label: "合并单元格", icon: Connection, divided: true, disabled: !canMergeCells(state) },
		{ command: "split-cells", label: "取消合并", icon: ScaleToOriginal, disabled: !canSplitCell(state) },
	];
	TABLE_BACKGROUND_ITEMS.forEach((item, index) => {
		items.push(index === 0 ? { ...item, divided: true } : item);
	});
	items.push({ command: "cell-align:left", label: "左对齐", icon: Back, divided: true });
	items.push({ command: "cell-align:center", label: "居中", icon: Aim });
	items.push({ command: "cell-align:right", label: "右对齐", icon: Right });
	items.push({ command: "cell-align:top", label: "顶端对齐", icon: Top, divided: true });
	items.push({ command: "cell-align:middle", label: "垂直居中", icon: Aim });
	items.push({ command: "cell-align:bottom", label: "底端对齐", icon: Bottom });
	items.push({ command: "clear-cells", label: "清除内容", icon: Remove, divided: true, disabled: !hasContent });
	items.push({ command: "clear-table-format", label: "清除表格样式", icon: Brush });
	items.push({ command: "toggle-fullscreen", label: tableFullscreenPos.value === info.tablePos ? "退出全屏" : "全屏", icon: FullScreen });
	items.push({ command: "delete-row", label: "删除行", icon: Delete, divided: true, danger: true, disabled: !canDeleteRow });
	items.push({ command: "delete-column", label: "删除列", icon: Delete, danger: true, disabled: !canDeleteColumn });
	items.push({ command: "delete-table", label: "删除表格", icon: Delete, danger: true });
	return items;
}

function isPosInSelectedCells(selection, pos) {
	if (!(selection instanceof CellSelection)) return false;
	let inside = false;
	selection.forEachCell((node, cellPos) => {
		if (pos >= cellPos && pos <= cellPos + node.nodeSize) inside = true;
	});
	return inside;
}

function handleTableContextMenu(event) {
	if (!editorView || disposed) return;
	const target = event.target instanceof Element ? event.target.closest("th, td") : null;
	if (!target || !target.closest(".milkdown-table-block")) return;
	event.preventDefault();
	const coords = editorView.posAtCoords({ left: event.clientX, top: event.clientY });
	if (!coords) return;
	const { state } = editorView;
	if (!isPosInSelectedCells(state.selection, coords.pos)) {
		let next = null;
		try {
			next = TextSelection.create(state.doc, coords.pos);
		} catch {
			next = TextSelection.near(state.doc.resolve(coords.pos), 1);
		}
		if (next) editorView.dispatch(state.tr.setSelection(next));
	}
	if (!readTableState(editorView.state).inTable) return;
	menuSeq += 1;
	tableMenu.value = { id: menuSeq, x: event.clientX, y: event.clientY, items: buildTableMenuItems() };
}

function handleTableMenuSelect(command) {
	tableMenu.value = null;
	runTableCommand(command);
}

/** 右键菜单与悬浮工具条共用的表格命令入口。 */
function runTableCommand(command) {
	if (!editorView || disposed) return false;
	const view = editorView;
	const info = readTableState(view.state);
	if (!info.inTable) return false;
	let handled = false;
	if (command === "row-above") handled = tableCommands.insertRowAbove(view);
	else if (command === "row-below") handled = tableCommands.insertRowBelow(view);
	else if (command === "col-left") handled = tableCommands.insertColumnLeft(view);
	else if (command === "col-right") handled = tableCommands.insertColumnRight(view);
	else if (command === "merge-cells") handled = tableCommands.mergeCells(view);
	else if (command === "split-cells") handled = tableCommands.splitCell(view);
	else if (command === "clear-cells") handled = tableCommands.clearCellContents(view);
	else if (command === "clear-table-format") handled = tableCommands.clearTableFormat(view);
	else if (command === "delete-row") handled = tableCommands.deleteRow(view);
	else if (command === "delete-column") handled = tableCommands.deleteColumn(view);
	else if (command === "delete-table") handled = tableCommands.deleteTable(view);
	else if (command === "toggle-border") handled = tableCommands.setTableBorderless(view, !info.borderless);
	else if (command === "toggle-fullscreen") return toggleTableFullscreen();
	else if (command.startsWith("header-mode:")) handled = tableCommands.setHeaderMode(view, command.slice("header-mode:".length));
	else if (command.startsWith("color-scheme:")) handled = tableCommands.setTableColorScheme(view, command.slice("color-scheme:".length));
	else if (command.startsWith("cell-bg:")) {
		const value = command.slice("cell-bg:".length);
		handled = tableCommands.setCellBackground(view, value === "none" ? null : value);
	} else if (command.startsWith("cell-align:")) {
		const value = command.slice("cell-align:".length);
		handled = value === "top" || value === "middle" || value === "bottom" ? tableCommands.setCellVerticalAlign(view, value) : tableCommands.setCellTextAlign(view, value);
	} else if (command.startsWith("width-mode:")) {
		handled = tableCommands.setTableWidthMode(view, command.slice("width-mode:".length));
	}
	view.focus();
	scheduleTableToolbarUpdate();
	return handled;
}

function tableEdgeColumnCount(table) {
	let count = 0;
	Array.from(table.rows).forEach((row) => {
		let total = 0;
		Array.from(row.cells).forEach((cell) => {
			total += cell.colSpan || 1;
		});
		if (total > count) count = total;
	});
	return count;
}

function scheduleHideTableEdge() {
	if (tableEdgeHideTimer != null) return;
	tableEdgeHideTimer = window.setTimeout(() => {
		tableEdgeHideTimer = null;
		tableEdgeCell = null;
		tableEdge.value = null;
	}, 140);
}

function cancelTableEdgeHide() {
	if (tableEdgeHideTimer == null) return;
	window.clearTimeout(tableEdgeHideTimer);
	tableEdgeHideTimer = null;
}

function hideTableEdge() {
	cancelTableEdgeHide();
	if (tableEdgeRaf != null) cancelAnimationFrame(tableEdgeRaf);
	tableEdgeRaf = null;
	tableEdgeCell = null;
	tableEdge.value = null;
}

/** 鼠标在单元格上移动时，按行列矩形给出行/列边缘控制器。 */
function updateTableEdge(event) {
	if (disposed || !editorView || !proseEl) return;
	const cell = event.target instanceof Element ? event.target.closest("td, th") : null;
	if (!cell || !proseEl.contains(cell)) {
		tableEdgeCell = null;
		if (tableEdgeRaf != null) cancelAnimationFrame(tableEdgeRaf);
		tableEdgeRaf = null;
		scheduleHideTableEdge();
		return;
	}
	cancelTableEdgeHide();
	tableEdgeCell = cell;
	if (tableEdgeRaf != null) return;
	tableEdgeRaf = requestAnimationFrame(() => {
		tableEdgeRaf = null;
		applyTableEdge();
	});
}

function applyTableEdge() {
	if (disposed || !editorView) return;
	const cell = tableEdgeCell;
	const table = cell && cell.isConnected ? cell.closest("table") : null;
	if (!table || !cell.parentElement) {
		scheduleHideTableEdge();
		return;
	}
	const tableRect = table.getBoundingClientRect();
	if (!tableRect.width || !tableRect.height) {
		scheduleHideTableEdge();
		return;
	}
	const cellRect = cell.getBoundingClientRect();
	const rowRect = cell.parentElement.getBoundingClientRect();
	const next = {
		pos: editorView.posAtDOM(cell, 0),
		row: {
			left: Math.round(tableRect.left - 6),
			top: Math.round(rowRect.top + rowRect.height / 2),
			canDelete: table.rows.length > 1,
		},
		column: {
			left: Math.round(cellRect.left + cellRect.width / 2),
			top: Math.round(tableRect.top - 6),
			canDelete: tableEdgeColumnCount(table) > 1,
		},
	};
	const prev = tableEdge.value;
	if (
		prev &&
		prev.pos === next.pos &&
		prev.row.left === next.row.left &&
		prev.row.top === next.row.top &&
		prev.row.canDelete === next.row.canDelete &&
		prev.column.left === next.column.left &&
		prev.column.top === next.column.top &&
		prev.column.canDelete === next.column.canDelete
	) {
		return;
	}
	tableEdge.value = next;
}

function runTableEdgeCommand(command) {
	const edge = tableEdge.value;
	if (disposed || !editorView || !edge) return;
	hideTableEdge();
	const { state } = editorView;
	const selection = TextSelection.near(state.doc.resolve(Math.min(edge.pos, state.doc.content.size)), 1);
	editorView.dispatch(state.tr.setSelection(selection));
	runTableCommand(command);
}

// Crepe 的 TableNodeView.update 在节点未变化时返回 false，ProseMirror 视为"无法复用"并销毁重建整个表格
// node view。列宽手柄等内层装饰变化（悬停列边界）就会触发重建，重建期间 DOM 观察器 flush 可能将部分
// 渲染的表格重新解析回文档，导致拖拽列宽时后方行被截断丢失。这里包装工厂函数：节点未变化时直接复用。
function patchTableNodeViewReuse(view) {
	if (!view?.nodeViews) return;
	const factory = view.nodeViews.table;
	if (typeof factory !== "function" || factory.__nsReusePatched) return;
	const wrapped = function (node, viewRef, getPos, outerDeco, innerDeco) {
		const nodeView = factory(node, viewRef, getPos, outerDeco, innerDeco);
		const originalUpdate = nodeView.update;
		nodeView.update = function (nextNode, nextOuterDeco, nextInnerDeco, nextView) {
			if (
				nextNode &&
				nodeView.node &&
				nextNode.type === nodeView.node.type &&
				nextNode.sameMarkup(nodeView.node) &&
				nextNode.content.eq(nodeView.node.content)
			) {
				return true;
			}
			return originalUpdate(nextNode);
		};
		return nodeView;
	};
	wrapped.__nsReusePatched = true;
	view.nodeViews.table = wrapped;
}

function setupBlockInteractions() {
	editorView = crepe.editor.action((ctx) => {
		editorCtx = ctx;
		return ctx.get(editorViewCtx);
	});
	proseEl = editorView?.dom ?? null;
	proseEl?.addEventListener("mousemove", handleProseMouseMove);
	proseEl?.addEventListener("mouseleave", scheduleHideTableEdge);
	proseEl?.addEventListener("contextmenu", handleTableContextMenu);
	const host = rootEl.value;
	if (!host) return;
	// 手柄由 block 插件在悬停时才插入，改为在容器上事件委托，避免组件创建时机不确定。
	host.addEventListener("pointerdown", handleHandlePointerDown);
	host.addEventListener("pointerup", handleHandlePointerUp);
}

// 斜杠菜单按分组标记布局：文本/列表合并为图标网格，「基础」用双列卡片。
// Crepe 菜单位于 SlashProvider 中，首次编辑器更新（防抖 20ms）后才挂载，
// 且会随搜索过滤重建分组节点，因此先等待节点出现，再持续补标记。
function findSlashMenu() {
	return rootEl.value?.querySelector(".milkdown-slash-menu") ?? document.querySelector(".milkdown-slash-menu");
}

function tagSlashMenuGroups() {
	const menu = findSlashMenu();
	if (!menu) return;
	menu.classList.add("slash-menu-compact");
	menu.querySelectorAll(".menu-group").forEach((group) => {
		const label = group.querySelector("h6")?.textContent?.trim() || "";
		group.dataset.slashLayout = label === "基础" || label === "插入" ? "cards" : "grid";
	});
	scheduleSlashMenuPosition();
}

// SlashProvider 首次定位时菜单可能仍隐藏，flip 依据的高度为 0；
// 菜单显示或分组重建后按真实尺寸把浮层钳制到视口内，并由 max-height 转为内部滚动。
function positionSlashMenu() {
	slashMenuPositionRaf = null;
	const menu = findSlashMenu();
	if (!menu || menu.dataset.show === "false") return;
	const margin = 12;
	const viewportWidth = window.innerWidth;
	const viewportHeight = window.innerHeight;
	menu.style.maxHeight = `${Math.max(180, viewportHeight - margin * 2)}px`;
	const rect = menu.getBoundingClientRect();
	if (!rect.width || !rect.height) return;
	let dx = 0;
	let dy = 0;
	if (rect.right > viewportWidth - margin) dx = viewportWidth - margin - rect.right;
	if (rect.left + dx < margin) dx = margin - rect.left;
	if (rect.bottom > viewportHeight - margin) dy = viewportHeight - margin - rect.bottom;
	if (rect.top + dy < margin) dy = margin - rect.top;
	if (!dx && !dy) return;
	menu.style.left = `${(Number.parseFloat(menu.style.left) || 0) + dx}px`;
	menu.style.top = `${(Number.parseFloat(menu.style.top) || 0) + dy}px`;
}

function scheduleSlashMenuPosition() {
	if (slashMenuPositionRaf != null) return;
	slashMenuPositionRaf = window.requestAnimationFrame(positionSlashMenu);
}

function attachSlashMenuObserver() {
	const menu = findSlashMenu();
	if (!menu) return false;
	if (!slashMenuObserver) {
		tagSlashMenuGroups();
		slashMenuObserver = new MutationObserver(tagSlashMenuGroups);
		slashMenuObserver.observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-show"] });
	}
	return true;
}

function setupSlashMenuLayout() {
	if (attachSlashMenuObserver()) return;
	menuWaitObserver = new MutationObserver(() => {
		if (!attachSlashMenuObserver()) return;
		menuWaitObserver?.disconnect();
		menuWaitObserver = null;
	});
	menuWaitObserver.observe(document.body, { childList: true, subtree: true });
}

function blockTypeShortcutHint(index) {
	const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
	return mac ? `⌥⌘${index}` : `Ctrl+Alt+${index}`;
}

// Crepe 固定了分组顺序（块类型 → 行内格式 → 列表 → 插入 → 代码块 → 更多），
// 这里用 flex order 调成「块类型/撤销 → 行内格式 → 插入 → 代码块 → 列表 → 更多」，保持 DOM 不变。
function layoutTopBarGroups() {
	const inner = rootEl.value?.querySelector(".milkdown-top-bar .top-bar-inner");
	if (!inner) return;
	const groups = [];
	let current = null;
	[...inner.children].forEach((el) => {
		if (el.classList.contains("top-bar-divider")) {
			current = { divider: el, items: [] };
			groups.push(current);
			return;
		}
		if (!current) {
			current = { divider: null, items: [] };
			groups.push(current);
		}
		current.items.push(el);
	});
	if (groups.length < 3) return;
	const orderMap = [1, 2, 5, 3, 4, 6];
	groups.forEach((group, index) => {
		const order = String(orderMap[index] ?? index + 1);
		if (group.divider) group.divider.style.order = order;
		group.items.forEach((el) => { el.style.order = order; });
	});
}

// 块类型下拉项的快捷键提示（⌥⌘0–6 / Ctrl+Alt+0–6），顺带给触发按钮补 title。
function decorateBlockTypeShortcuts() {
	const topBar = rootEl.value?.querySelector(".milkdown-top-bar");
	if (!topBar) return;
	topBar.querySelectorAll(".top-bar-heading-option").forEach((option, index) => {
		const hint = blockTypeShortcutHint(index);
		let span = option.querySelector(".ns-block-shortcut");
		if (!span) {
			span = document.createElement("span");
			span.className = "ns-block-shortcut";
			span.textContent = hint;
			option.appendChild(span);
		} else if (span.textContent !== hint) {
			span.textContent = hint;
		}
		const label = headingOptions[index]?.label ?? "";
		const title = `${label}（${hint}）`;
		if (option.getAttribute("title") !== title) option.setAttribute("title", title);
	});
	const trigger = topBar.querySelector(".top-bar-heading-button");
	if (!trigger) return;
	const label = trigger.querySelector(".top-bar-heading-label")?.textContent?.trim() || headingOptions[0].label;
	const index = Math.max(0, headingOptions.findIndex((option) => option.label === label));
	const title = `${label}（${blockTypeShortcutHint(index)}）`;
	if (trigger.getAttribute("title") !== title) trigger.setAttribute("title", title);
}

// 工具栏改为横向滚动容器后，绝对定位的下拉会被裁掉，这里按按钮位置改成 fixed 定位。
function placeTopBarDropdown() {
	const topBar = rootEl.value?.querySelector(".milkdown-top-bar");
	const dropdown = topBar?.querySelector(".top-bar-heading-dropdown");
	const trigger = topBar?.querySelector(".top-bar-heading-button");
	if (!dropdown || !trigger) return;
	const rect = trigger.getBoundingClientRect();
	const width = dropdown.offsetWidth;
	const height = dropdown.offsetHeight;
	let left = rect.left;
	if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
	let top = rect.bottom + 2;
	if (top + height > window.innerHeight - 8) top = rect.top - height - 2;
	dropdown.style.position = "fixed";
	dropdown.style.left = `${Math.max(8, left)}px`;
	dropdown.style.top = `${Math.max(8, top)}px`;
}

function setupTopBarLayout() {
	const topBar = rootEl.value?.querySelector(".milkdown-top-bar");
	if (!topBar) return;
	const refresh = () => {
		layoutTopBarGroups();
		decorateBlockTypeShortcuts();
		placeTopBarDropdown();
	};
	refresh();
	topBarObserver = new MutationObserver(refresh);
	topBarObserver.observe(topBar, { childList: true, subtree: true, characterData: true });
}

onMounted(async () => {
	await nextTick();
	if (disposed || !rootEl.value) return;
	const initial = props.modelValue ?? "";
	const featureConfigs = {
		[CrepeFeature.TopBar]: {
			headingOptions,
			buildTopBar: (builder) => {
				const headingGroup = builder.getGroup("heading");
				headingGroup.addItem("undo", {
					icon: withTooltip(undoIcon, "撤销"),
					active: () => false,
					onRun: (ctx) => ctx.get(commandsCtx).call(undoCommand.key),
				});
				headingGroup.addItem("redo", {
					icon: withTooltip(redoIcon, "重做"),
					active: () => false,
					onRun: (ctx) => ctx.get(commandsCtx).call(redoCommand.key),
				});
				headingGroup.addItem("clear-format", {
					icon: withTooltip(clearFormatIcon, "清除格式"),
					active: () => false,
					onRun: (ctx) => clearFormat(ctx),
				});
				builder.getGroup("formatting").addItem("inline-math", {
					icon: withTooltip(inlineMathIcon, "行内公式"),
					active: () => false,
					onRun: (ctx) => insertInlineMath(ctx),
				});
				const insertGroup = builder.getGroup("insert");
				insertGroup.addItem("attachment", {
					icon: withTooltip(attachIcon, "附件"),
					active: () => false,
					onRun: () => emit("request-attachment"),
				});
				insertGroup.addItem("diagram", {
					icon: withTooltip(diagramIcon, "文本绘图"),
					active: () => false,
					onRun: (ctx) => openDiagramMenu(ctx),
				});
				CANVAS_LANGUAGES.forEach((item) => {
					insertGroup.addItem(`canvas-${item.kind}`, {
						icon: withTooltip(item.icon.replaceAll("currentColor", item.color), item.label),
						active: () => false,
						onRun: (ctx) => insertCanvasBlock(ctx, item.kind),
					});
				});
				insertGroup.addItem("local-file", {
					icon: withTooltip(localFileIcon, "本地文件"),
					active: () => false,
					onRun: (ctx) => insertSlashFiles(ctx, "", true, false),
				});
				insertGroup.addItem("emoji", {
					icon: withTooltip(emojiToolIcon, "表情"),
					active: () => false,
					onRun: (ctx) => openEmojiPicker(ctx, false),
				});
			},
		},
		[CrepeFeature.Toolbar]: {
			boldLabel: "加粗",
			italicLabel: "斜体",
			strikethroughLabel: "删除线",
			codeLabel: "行内代码",
			linkLabel: "链接",
			buildToolbar: (builder) => {
				builder.getGroup("function").addItem("clearFormat", {
					icon: clearFormatIcon,
					label: "清除格式",
					active: () => false,
					onRun: (ctx) => clearFormat(ctx),
				});
				builder.getGroup("function").addItem("copyReference", {
					icon: referenceIcon,
					label: "复制引用",
					active: () => false,
					onRun: (ctx) => copyReferenceSelection(ctx),
				});
				builder.getGroup("function").addItem("aiAction", {
					icon: aiActionIcon,
					label: "AI 处理",
					active: () => false,
					onRun: (ctx) => aiActionSelection(ctx),
				});
			},
		},
		[CrepeFeature.Placeholder]: { text: props.placeholder, mode: "block" },
		// 虚拟光标按选区矩形叠加定位，配合自定义行高和中文输入法时容易与文字错行，改回浏览器原生光标。
		[CrepeFeature.Cursor]: { virtual: false },
		[CrepeFeature.BlockEdit]: blockEditConfig(),
		[CrepeFeature.CodeMirror]: {
			extensions: [codeWrapCompartment.of(EditorView.lineWrapping)],
			copyText: "复制",
			searchPlaceholder: "搜索语言",
			noResultText: "无匹配语言",
			languages: CODE_LANGUAGES,
			previewLabel: "预览",
			previewLoading: '<div class="ns-diagram-loading">正在渲染图形…</div>',
			previewToggleIcon: (previewOnlyMode) => editorIconMarkup(previewOnlyMode ? "pencil" : "eye", 16),
			previewToggleText: (previewOnlyMode) => (previewOnlyMode ? "编辑" : "预览"),
			renderPreview: renderDiagramPreview,
		},
		[CrepeFeature.ImageBlock]: imageBlockConfig(),
	};

	crepe = new Crepe({
		root: rootEl.value,
		defaultValue: initial,
		features: {
			[CrepeFeature.TopBar]: true,
			[CrepeFeature.Toolbar]: true,
			[CrepeFeature.Placeholder]: true,
			[CrepeFeature.Table]: true,
			[CrepeFeature.CodeMirror]: true,
			[CrepeFeature.ImageBlock]: true,
			[CrepeFeature.ListItem]: true,
			[CrepeFeature.LinkTooltip]: true,
			[CrepeFeature.Cursor]: true,
			[CrepeFeature.BlockEdit]: true,
			[CrepeFeature.Latex]: true,
			[CrepeFeature.AI]: false,
		},
		featureConfigs,
	});
	crepe.on((listener) => {
		listener.markdownUpdated((_ctx, markdown) => {
			if (disposed || markdown === lastMarkdown) return;
			lastMarkdown = markdown;
			emit("update:modelValue", markdown);
		});
		listener.updated(() => scheduleTableToolbarUpdate());
		listener.selectionUpdated(() => scheduleTableToolbarUpdate());
	});
	crepe.editor.use(codeFullscreenPlugin);
	// 表格 schema、右键菜单与单元格交互插件。
	crepe.editor.use(richTableExtensions);
	// 表格粘贴/复制挂到 EditorView 级 props：milkdown 内置 clipboard 插件的 handlePaste
	// 与 clipboardTextSerializer 会抢先消费，插件级 props 无法命中；非表格数据仍回落给 pasteCleanPlugin。
	crepe.editor.config(installTableClipboardProps);
	crepe.editor.use(pasteCleanPlugin);
	crepe.editor.use(listFoldPlugin);
	crepe.editor.use(linkCardPlugin);
	crepe.editor.use(cardMarkerPlugin);
	crepe.editor.use(imageStylePlugin);
	crepe.editor.use(imageMenuPlugin);
	crepe.editor.use(attachmentLinkPlugin);
	crepe.editor.use(diagramCardPlugin);
	crepe.editor.use(canvasCardPlugin);
	// Crepe 7.23 的 table feature 只注册 tableBlock，未启用 prosemirror-tables 的列宽拖拽，这里补一次。
	crepe.editor.use(columnResizingPlugin);
	await crepe.create();
	patchTableNodeViewReuse(crepe.editor.action((ctx) => ctx.get(editorViewCtx)));
	if (disposed) {
		crepe.destroy();
		crepe = null;
		return;
	}
	ready = true;
	lastMarkdown = crepe.getMarkdown();
	if (props.modelValue !== initial) applyExternalMarkdown(props.modelValue);
	setupBlockInteractions();
	if (editorView) normalizeHtmlTables(editorView);
	if (editorView) syncTableDom(editorView);
	scheduleTableToolbarUpdate();
	setupSlashMenuLayout();
	setupTopBarLayout();
	decorateCodeBlocks();
	if (editorView) {
		diagramToolsObserver = new MutationObserver(scheduleDecorateCodeBlocks);
		diagramToolsObserver.observe(editorView.dom, { childList: true, subtree: true });
	}
	window.addEventListener("keydown", handleWindowKeydown);
	window.addEventListener("resize", refreshImageMenuPosition);
	window.addEventListener("scroll", refreshImageMenuPosition, true);
	window.addEventListener("resize", scheduleTableToolbarUpdate);
	window.addEventListener("scroll", scheduleTableToolbarUpdate, true);
	window.addEventListener("resize", hideTableEdge);
	window.addEventListener("scroll", hideTableEdge, true);
	document.addEventListener("pointerdown", handleStatusOutside, true);
	document.addEventListener("pointerdown", handleImagePanelOutside, true);
	document.addEventListener("pointerdown", handleDiagramMenuOutside, true);
	document.addEventListener("pointerdown", handleCardMenuOutside, true);
});

onBeforeUnmount(() => {
	disposed = true;
	ready = false;
	window.removeEventListener("keydown", handleWindowKeydown);
	window.removeEventListener("resize", refreshImageMenuPosition);
	window.removeEventListener("scroll", refreshImageMenuPosition, true);
	window.removeEventListener("resize", scheduleTableToolbarUpdate);
	window.removeEventListener("scroll", scheduleTableToolbarUpdate, true);
	window.removeEventListener("resize", hideTableEdge);
	window.removeEventListener("scroll", hideTableEdge, true);
	document.removeEventListener("pointerdown", handleStatusOutside, true);
	document.removeEventListener("pointerdown", handleImagePanelOutside, true);
	document.removeEventListener("pointerdown", handleDiagramMenuOutside, true);
	canvasEditor.value = null;
	document.removeEventListener("pointerdown", handleCardMenuOutside, true);
	diagramToolsObserver?.disconnect();
	diagramToolsObserver = null;
	if (diagramDecorRaf != null) cancelAnimationFrame(diagramDecorRaf);
	diagramDecorRaf = null;
	clearDiagramDragState();
	window.removeEventListener("pointermove", handleImageResizeMove);
	window.removeEventListener("pointerup", handleImageResizeEnd);
	if (imageResize?.raf) cancelAnimationFrame(imageResize.raf);
	imageResize = null;
	clearImageMenu();
	imageLightbox.value = "";
	menuWaitObserver?.disconnect();
	menuWaitObserver = null;
	topBarObserver?.disconnect();
	topBarObserver = null;
	slashMenuObserver?.disconnect();
	slashMenuObserver = null;
	if (slashMenuPositionRaf != null) cancelAnimationFrame(slashMenuPositionRaf);
	slashMenuPositionRaf = null;
	if (tableToolbarRaf != null) cancelAnimationFrame(tableToolbarRaf);
	tableToolbarRaf = null;
	hideTableEdge();
	clearTableFullscreen();
	tableToolbarState.value = null;
	tableToolbarDismissedPos = null;
	tableToolbarWidth = 0;
	tableToolbarHeight = 38;
	tableEdge.value = null;
	proseEl?.removeEventListener("mousemove", handleProseMouseMove);
	proseEl?.removeEventListener("mouseleave", scheduleHideTableEdge);
	proseEl?.removeEventListener("contextmenu", handleTableContextMenu);
	rootEl.value?.removeEventListener("pointerdown", handleHandlePointerDown);
	rootEl.value?.removeEventListener("pointerup", handleHandlePointerUp);
	proseEl = null;
	hoveredBlock = null;
	editorView = null;
	if (crepe) {
		crepe.destroy();
		crepe = null;
	}
});

watch(
	() => props.modelValue,
	(value) => applyExternalMarkdown(value),
);

watch(isDark, () => {
	refreshDiagramPreviews();
	refreshCanvasCardPreviews();
});

defineExpose({ getMarkdown, insertMarkdown, insertReference, replaceSelection, getSelectionText, getSelectionAnchorInfo, jumpToAnchor, undo, redo, focus, focusTitle, focusStart, toggleCodeFullscreen });
</script>

<template>
	<div class="wysiwyg-editor" @wheel="handleWheel" @click.capture="handleReferenceClick" @click="handleToolbarClick" @dragover.prevent @paste.capture="handlePaste" @drop.capture="handleDrop" @load.capture="handleImageLoad">
		<div ref="titleHost" class="editor-title-host">
			<input ref="titleEl" class="editor-title-input" :value="title" :placeholder="titlePlaceholder" aria-label="笔记标题" spellcheck="false" @input="emit('update:title', $event.target.value)" @keydown.enter.prevent="emit('title-enter')" @blur="emit('title-commit')" />
			<div class="editor-title-meta">
				<span v-if="metaUpdated">{{ metaUpdated }}</span>
				<span>{{ wordCount }} 字</span>
				<span v-if="todoStats.total">待办 {{ todoStats.checked }} / {{ todoStats.total }}</span>
				<span v-if="saveStatus">{{ saveStatus }}</span>
			</div>
		</div>
		<div ref="rootEl" class="wysiwyg-editor-body">
		</div>
		<button v-if="codeFullscreen" type="button" class="code-fullscreen-exit" @click="exitCodeFullscreen">退出全屏 (Esc)</button>
		<div v-if="imageUpload" class="ns-image-upload" :style="{ left: imageUpload.x + 'px', top: imageUpload.y + 'px' }">{{ imageUpload.text }}</div>
		<div v-if="imageResizeHint && imageMenu" class="ns-image-size-hint" :style="{ left: imageMenu.centerX + 'px', top: imageMenu.top - 34 + 'px' }">宽度 {{ imageResizeHint.percent }} % · 约 {{ imageResizeHint.px }} px</div>
		<div v-if="imageMenu" class="ns-image-toolbar" :style="{ left: imageMenu.centerX + 'px', top: imageMenu.y + 'px' }" @mousedown.stop>
			<button type="button" class="ns-image-icon" :class="{ active: (imageMenu.style.align || 'c') === 'l' }" title="左对齐" @mousedown.prevent="setImageAlign('l')"><EditorIcon name="align-left" :size="18" /></button>
			<button type="button" class="ns-image-icon" :class="{ active: (imageMenu.style.align || 'c') === 'c' }" title="居中" @mousedown.prevent="setImageAlign('c')"><EditorIcon name="align-center" :size="18" /></button>
			<button type="button" class="ns-image-icon" :class="{ active: imageMenu.style.align === 'r' }" title="右对齐" @mousedown.prevent="setImageAlign('r')"><EditorIcon name="align-right" :size="18" /></button>
			<span class="ns-image-divider"></span>
			<button type="button" class="ns-image-icon" :class="{ active: imagePanel === 'size' }" title="尺寸" @mousedown.prevent="toggleImagePanel('size')"><EditorIcon name="image-size" :size="18" /></button>
			<button type="button" class="ns-image-icon" :class="{ active: imagePanel === 'text' && imageTextField === 'caption' }" title="图注" @mousedown.prevent="openImageTextPanel('caption')"><EditorIcon name="caption" :size="18" /></button>
			<button type="button" class="ns-image-icon" title="替换图片" @mousedown.prevent="replaceImage"><EditorIcon name="image-replace" :size="18" /></button>
			<span class="ns-image-divider"></span>
			<button type="button" class="ns-image-icon" :class="{ active: imagePanel === 'more' }" title="更多" @mousedown.prevent="toggleImagePanel('more')"><EditorIcon name="more-horizontal" :size="18" /></button>
		</div>
		<div v-if="imageMenu && imagePanel === 'size'" class="ns-image-panel ns-image-panel-size" :style="imagePanelStyle" @mousedown.stop>
			<div class="ns-image-panel-row">
				<button v-for="preset in IMAGE_WIDTH_PRESETS" :key="preset" type="button" class="ns-image-chip" :class="{ active: imageMenu.style.width?.value === preset && imageMenu.style.width?.unit === '%' }" @mousedown.prevent="applyImageWidthPreset(preset)">{{ preset }} %</button>
				<button type="button" class="ns-image-chip" :class="{ active: !imageMenu.style.width }" @mousedown.prevent="applyOriginalImageWidth">原始</button>
			</div>
			<div class="ns-image-panel-row">
				<label class="ns-image-field">
					<span>宽</span>
					<input v-model="imageWidthValue" class="ns-image-number" type="number" min="1" max="4000" placeholder="自动" aria-label="自定义宽度" @keydown.enter.prevent="applyCustomImageWidth" />
				</label>
				<select v-model="imageWidthUnit" class="ns-image-select" aria-label="宽度单位">
					<option value="%">%</option>
					<option value="px">px</option>
				</select>
				<button type="button" class="ns-image-chip" @mousedown.prevent="applyCustomImageWidth">应用</button>
			</div>
			<div class="ns-image-panel-row">
				<label class="ns-image-field">
					<span>高</span>
					<input v-model="imageHeightValue" class="ns-image-number" type="number" min="1" max="4000" placeholder="自动" aria-label="自定义高度" @keydown.enter.prevent="applyCustomImageHeight" />
				</label>
				<span class="ns-image-unit">px</span>
				<button type="button" class="ns-image-chip" @mousedown.prevent="applyCustomImageHeight">应用</button>
			</div>
		</div>
		<div v-if="imageMenu && imagePanel === 'more'" class="ns-image-panel ns-image-panel-more" :style="imagePanelStyle" @mousedown.stop>
			<div v-if="imageMenu.fileName || (imageMenu.naturalWidth && imageMenu.naturalHeight)" class="ns-image-info">
				<span v-if="imageMenu.fileName" class="ns-image-info-name">{{ imageMenu.fileName }}</span>
				<span v-if="imageMenu.naturalWidth && imageMenu.naturalHeight" class="ns-image-info-size">{{ imageMenu.naturalWidth }} × {{ imageMenu.naturalHeight }}</span>
			</div>
			<div class="ns-image-section">
				<div class="ns-image-section-title">文本</div>
				<button type="button" class="ns-image-row" @mousedown.prevent="openImageTextPanel('alt')"><EditorIcon name="alt-text" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">Alt 文本</span> <span class="ns-image-row-value">{{ imageMenu.alt || '未设置' }}</span> <span class="ns-image-row-arrow">›</span></button>
				<button type="button" class="ns-image-row" @mousedown.prevent="openImageTextPanel('link')"><EditorIcon name="link" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">链接</span> <span class="ns-image-row-value">{{ imageMenu.style.link || '未设置' }}</span> <span class="ns-image-row-arrow">›</span></button>
			</div>
			<div class="ns-image-section">
				<div class="ns-image-section-title">外观</div>
				<div class="ns-image-row">
					<EditorIcon name="ratio" class="ns-image-row-icon" :size="16" />
					<span class="ns-image-row-label">比例</span>
					<select v-model="imageRatioValue" class="ns-image-row-select" aria-label="展示比例" @mousedown.stop @change="setImageRatio">
						<option v-for="option in IMAGE_RATIO_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
					</select>
				</div>
				<div class="ns-image-row">
					<EditorIcon name="focus" class="ns-image-row-icon" :size="16" />
					<span class="ns-image-row-label">焦点</span>
					<select v-model="imagePosValue" class="ns-image-row-select" aria-label="焦点位置" @mousedown.stop @change="setImagePos">
						<option v-for="option in IMAGE_POS_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
					</select>
				</div>
				<button type="button" class="ns-image-row" @mousedown.prevent="toggleImageBorder"><EditorIcon name="image-border" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">描边</span> <span v-if="!imageMenu.style.border" class="ns-image-row-value">关</span> <EditorIcon v-else name="check" class="ns-image-row-check" :size="16" /></button>
				<button type="button" class="ns-image-row" @mousedown.prevent="toggleImageShadow"><EditorIcon name="shadow" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">阴影</span> <span v-if="!imageMenu.style.shadow" class="ns-image-row-value">关</span> <EditorIcon v-else name="check" class="ns-image-row-check" :size="16" /></button>
				<button type="button" class="ns-image-row" @mousedown.prevent="rotateImage"><EditorIcon name="rotate" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">旋转</span> <span class="ns-image-row-value">{{ imageMenu.style.rot != null ? imageMenu.style.rot + '°' : '未旋转' }}</span></button>
			</div>
			<div class="ns-image-section">
				<div class="ns-image-section-title">操作</div>
				<button type="button" class="ns-image-row" @mousedown.prevent="openImageLightbox"><EditorIcon name="maximize" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">全屏查看</span></button>
				<button type="button" class="ns-image-row" @mousedown.prevent="downloadImage"><EditorIcon name="download" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">下载图片</span></button>
				<button type="button" class="ns-image-row" @mousedown.prevent="resetImageSize"><EditorIcon name="reset" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">重置</span></button>
				<span class="ns-image-divider-horizontal"></span>
				<button type="button" class="ns-image-row ns-image-row-danger" @mousedown.prevent="deleteImage"><EditorIcon name="trash" class="ns-image-row-icon" :size="16" /> <span class="ns-image-row-label">删除</span></button>
			</div>
		</div>
		<div v-if="imageMenu && imagePanel === 'text'" class="ns-image-panel ns-image-panel-text" :style="imagePanelStyle" @mousedown.stop>
			<div class="ns-image-panel-title">{{ IMAGE_TEXT_PANEL_TITLES[imageTextField] }}</div>
			<input ref="imageTextInput" v-model="imageTextValue" class="ns-image-text-input" :placeholder="imageTextField === 'link' ? 'https://' : '请输入内容'" @keydown.enter.prevent="submitImageText" @keydown.esc.prevent="closeImagePanel" />
			<div class="ns-image-panel-row">
				<button type="button" class="ns-image-chip" @mousedown.prevent="submitImageText">确定</button>
				<button type="button" class="ns-image-chip" @mousedown.prevent="closeImagePanel">取消</button>
			</div>
		</div>
		<template v-if="imageMenu"><button v-for="corner in IMAGE_HANDLE_CORNERS" :key="corner" type="button" class="ns-image-handle" :class="'ns-image-handle-' + corner" :style="imageHandleStyle(corner)" @pointerdown.prevent="startImageResize($event, corner)"></button></template>
		<div v-if="imageLightbox" class="ns-image-lightbox" @click="closeImageLightbox">
			<img :src="imageLightbox" alt="" @click.stop />
			<button type="button" class="ns-image-lightbox-close" @click.stop="closeImageLightbox">×</button>
		</div>
		<EmojiPicker v-if="emojiMenu" :x="emojiMenu.x" :y="emojiMenu.y" @select="insertEmoji" @close="emojiMenu = null" />
		<div v-if="statusMenu" ref="statusMenuEl" class="ns-status-menu" :style="{ left: statusMenu.x + 'px', top: statusMenu.y + 'px' }" @mousedown.stop>
			<button v-for="option in statusOptions" :key="option.label" type="button" class="ns-status-option" @mousedown.prevent="pickStatus(option)"><span class="ns-status-emoji">{{ option.emoji }}</span> {{ option.label }}</button>
		</div>
		<div v-if="diagramMenu" ref="diagramMenuEl" class="ns-diagram-menu" :style="{ left: diagramMenu.x + 'px', top: diagramMenu.y + 'px' }" @mousedown.stop>
			<template v-if="diagramMenu.step === 'language'"><button v-for="item in DIAGRAM_LANGUAGES" :key="item.id" type="button" class="ns-diagram-menu-item" @mousedown.prevent="pickDiagramLanguage(item.id)"><span class="ns-diagram-menu-dot" :style="{ background: item.color }"></span> <span class="ns-diagram-menu-text"><span class="ns-diagram-menu-label">{{ item.label }}</span> <span class="ns-diagram-menu-hint">{{ DIAGRAM_MENU_HINTS[item.id] }}</span></span></button></template>
			<template v-else>
				<div class="ns-diagram-menu-head">
					<span>{{ diagramLabel(diagramMenu.language) }}</span>
					<button type="button" class="ns-diagram-menu-back" @mousedown.prevent="backToDiagramLanguage">返回</button>
				</div>
				<button v-for="template in diagramTemplates(diagramMenu.language)" :key="template.id" type="button" class="ns-diagram-menu-item" @mousedown.prevent="pickDiagramTemplate(template.id)">{{ template.label }}</button>
			</template>
		</div>
		<div v-if="cardMenu" ref="cardMenuEl" class="ns-diagram-menu" :style="{ left: cardMenu.x + 'px', top: cardMenu.y + 'px' }" @mousedown.stop>
			<template v-if="cardMenu.kind === 'language'"><button v-for="item in DIAGRAM_LANGUAGES" :key="item.id" type="button" class="ns-diagram-menu-item" @mousedown.prevent="pickCardLanguage(item.id)"><span class="ns-diagram-menu-dot" :style="{ background: item.color }"></span> <span class="ns-diagram-menu-label">{{ item.label }}</span> <span v-if="diagramLabel(item.id) === diagramLabel(cardMenu.language)" class="ns-diagram-menu-check">✓</span></button></template>
			<template v-else><button v-for="template in diagramTemplates(cardMenu.language)" :key="template.id" type="button" class="ns-diagram-menu-item" @mousedown.prevent="pickCardTemplate(template.id)"><span class="ns-diagram-menu-label">{{ template.label }}</span> <span v-if="template.id === cardMenu.templateId" class="ns-diagram-menu-check">✓</span></button></template>
		</div>
		<TableToolbar v-if="tableToolbarState" ref="tableToolbarRef" :state="tableToolbarState" :position="tableToolbarPosition" :fullscreen="tableFullscreenPos != null" @command="runTableCommand" @close="dismissTableToolbar" />
		<Teleport to="body">
			<div v-if="tableEdge" class="ns-table-edge-layer">
				<div v-if="tableEdge.row" class="ns-table-edge ns-table-edge-row" :style="{ left: tableEdge.row.left + 'px', top: tableEdge.row.top + 'px' }" @mouseenter="cancelTableEdgeHide" @mouseleave="scheduleHideTableEdge">
					<button type="button" class="ns-table-edge-btn" title="在下方插入行" @mousedown.prevent.stop="runTableEdgeCommand('row-below')"><el-icon><Plus /></el-icon></button>
					<button type="button" class="ns-table-edge-btn" :disabled="!tableEdge.row.canDelete" title="删除行" @mousedown.prevent.stop="runTableEdgeCommand('delete-row')"><el-icon><Delete /></el-icon></button>
				</div>
				<div v-if="tableEdge.column" class="ns-table-edge ns-table-edge-column" :style="{ left: tableEdge.column.left + 'px', top: tableEdge.column.top + 'px' }" @mouseenter="cancelTableEdgeHide" @mouseleave="scheduleHideTableEdge">
					<button type="button" class="ns-table-edge-btn" title="在右侧插入列" @mousedown.prevent.stop="runTableEdgeCommand('col-right')"><el-icon><Plus /></el-icon></button>
					<button type="button" class="ns-table-edge-btn" :disabled="!tableEdge.column.canDelete" title="删除列" @mousedown.prevent.stop="runTableEdgeCommand('delete-column')"><el-icon><Delete /></el-icon></button>
				</div>
			</div>
		</Teleport>
		<ContextMenu v-if="blockMenu" :key="blockMenu.id" :x="blockMenu.x" :y="blockMenu.y" :items="blockMenu.items" @select="handleBlockMenuSelect" @close="blockMenu = null" />
		<ContextMenu v-if="tableMenu" :key="tableMenu.id" :x="tableMenu.x" :y="tableMenu.y" :items="tableMenu.items" @select="handleTableMenuSelect" @close="tableMenu = null" />
		<CanvasEditor v-if="canvasEditor" :kind="canvasEditor.kind" :source="canvasEditor.source" :title="canvasEditor.title" :dark="isDark" :upload-image="uploadImage" @save="handleCanvasSave" @close="closeCanvasEditor" />
	</div>
</template>

<style scoped>
.wysiwyg-editor {
	display: grid;
	grid-template-rows: auto minmax(auto, 1fr);
	flex: 1;
	min-width: 0;
	overflow: auto;
}
.wysiwyg-editor-body {
	display: flex;
	flex-direction: column;
	overflow: visible;
}
.wysiwyg-editor :deep(.milkdown) {
	display: flex;
	flex: 1;
	flex-direction: column;
}
.wysiwyg-editor :deep(.milkdown .editor) {
	flex: 1;
	overflow: visible;
}
.wysiwyg-editor :deep(.ProseMirror .code-block-fullscreen) {
	position: fixed;
	inset: 24px;
	z-index: 4000;
	display: flex;
	flex-direction: column;
	margin: 0;
	padding: 16px;
	overflow: auto;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 12px;
	box-shadow: 0 20px 60px rgba(0, 0, 0, 0.18);
}
.wysiwyg-editor :deep(.ProseMirror .code-block-fullscreen .cm-editor) {
	flex: 1;
	min-height: 0;
	height: 100%;
}
.wysiwyg-editor :deep(.ProseMirror .code-block-fullscreen .cm-scroller) {
	max-height: none;
}
/* 表格全屏：固定层铺满视口，内部表格拉伸到容器宽度 */
.wysiwyg-editor :deep(.ProseMirror .ns-table-fullscreen) {
	position: fixed;
	inset: 24px;
	z-index: 3000;
	overflow: auto;
	margin: 0;
	padding: 24px;
	background: var(--el-bg-color, #fff);
	border-radius: 12px;
	box-shadow: 0 20px 60px rgba(0, 0, 0, 0.18);
}
.wysiwyg-editor :deep(.ProseMirror .ns-table-fullscreen table) {
	width: 100%;
}
/* 表格宽度模式：默认自适应（100% + 固定布局），fixed 时按列宽/内容宽度 */
.wysiwyg-editor :deep(.milkdown-table-block:not(.ns-table-fullscreen) table.children) {
	width: 100%;
	max-width: 100%;
	table-layout: fixed;
}
.wysiwyg-editor :deep(.milkdown-table-block:not(.ns-table-fullscreen) table.children[data-width="fixed"]) {
	width: auto;
	table-layout: auto;
}
/* 表格行/列边缘控制器：悬停单元格时在表格左缘与上缘浮出 */
.ns-table-edge-layer {
	position: fixed;
	inset: 0;
	z-index: 3555;
	pointer-events: none;
}
.ns-table-edge {
	position: fixed;
	display: flex;
	gap: 1px;
	padding: 2px;
	pointer-events: auto;
	background: var(--el-bg-color, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 8px;
	box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}
.ns-table-edge-row {
	transform: translate(-100%, -50%);
}
.ns-table-edge-column {
	transform: translate(-50%, -100%);
}
.ns-table-edge-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	padding: 0;
	border: none;
	border-radius: 5px;
	background: transparent;
	color: var(--el-text-color-primary, #2f3b34);
	font-size: 13px;
	cursor: pointer;
}
.ns-table-edge-btn:hover:not(:disabled) {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-table-edge-btn:disabled {
	opacity: 0.35;
	cursor: not-allowed;
}
.wysiwyg-editor :deep(.ProseMirror li.list-item-foldable) {
	position: relative;
}
.wysiwyg-editor :deep(.ProseMirror li.list-item-foldable::before) {
	content: "▾";
	position: absolute;
	left: -20px;
	top: 1px;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 14px;
	height: 16px;
	font-size: 10px;
	color: #8a9a90;
	cursor: pointer;
	user-select: none;
}
.wysiwyg-editor :deep(.ProseMirror li.list-item-foldable.list-item-folded::before) {
	content: "▸";
}
.wysiwyg-editor :deep(.ProseMirror li.list-item-folded > ul),
.wysiwyg-editor :deep(.ProseMirror li.list-item-folded > ol) {
	display: none;
}
.code-fullscreen-exit {
	position: fixed;
	top: 34px;
	right: 34px;
	z-index: 4001;
	padding: 7px 14px;
	border: 0;
	border-radius: 6px;
	background: var(--el-color-primary, #409eff);
	color: #fff;
	font-size: 13px;
	cursor: pointer;
	box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
}
.code-fullscreen-exit:hover {
	background: var(--el-color-primary-light-3, #79bbff);
}
/* 编辑态图片：装饰同时覆盖 Crepe 外层 node view 与内部 img。 */
.wysiwyg-editor :deep(.ProseMirror .milkdown-image-block) {
	/* 与预览的 figure 间距保持一致 */
	margin: 0 0 var(--doc-paragraph-gap);
}
.wysiwyg-editor :deep(.ProseMirror .milkdown-image-block > .image-wrapper img) {
	/* 覆盖 Crepe 的 100px 最小高度，小图与预览保持同样尺寸 */
	min-height: 0;
}
.wysiwyg-editor :deep(.ProseMirror .milkdown-image-block > .image-wrapper > .image-resize-handle) {
	/* 统一由图片工具栏与四角手柄缩放，隐藏 Crepe 纵向手柄避免产生预览不支持的 ratio */
	display: none;
}
.wysiwyg-editor :deep(.ProseMirror .milkdown-image-block > .caption-input) {
	/* 图注字号、颜色与预览 figcaption 对齐 */
	margin-top: 6px;
	color: var(--el-text-color-secondary, #909399);
	font-size: 12px;
	line-height: 1.5;
}
/* 图片加载失败占位 */
.wysiwyg-editor :deep(.image-wrapper:has(img[data-ns-img-error="1"])) {
	position: relative;
	min-height: 120px;
	border: 1px dashed var(--el-border-color, #dcdfe6);
	border-radius: 8px;
	background: var(--el-fill-color-lighter, #f6f8f7);
}
.wysiwyg-editor :deep(.image-wrapper:has(img[data-ns-img-error="1"]))::after {
	content: "图片加载失败\n可替换或删除该图片";
	white-space: pre;
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 12px;
	pointer-events: none;
	color: var(--el-text-color-secondary, #909399);
	font-size: 12px;
	line-height: 1.6;
	text-align: center;
}
.wysiwyg-editor :deep(img[data-ns-img-error="1"]) {
	opacity: 0;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image > .image-wrapper) {
	max-width: 100%;
	margin-left: auto;
	margin-right: auto;
	border-radius: 7px;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image) {
	max-width: 100%;
	border-radius: 7px;
	object-fit: cover;
	object-position: var(--ns-img-pos, center);
	transform: rotate(var(--ns-img-rot, 0deg));
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image[style*="--ns-img-width"] > .image-wrapper) {
	width: 100%;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image[style*="--ns-img-width"] img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image[style*="--ns-img-width"]) {
	width: 100%;
	height: auto !important;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image[style*="--ns-img-height"] img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image[style*="--ns-img-height"]) {
	height: var(--ns-img-height) !important;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image[style*="--ns-img-ratio"]) > .image-wrapper {
	width: 100%;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image[style*="--ns-img-ratio"] img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image[style*="--ns-img-ratio"]) {
	width: 100%;
	height: auto !important;
	aspect-ratio: var(--ns-img-ratio);
	object-fit: cover;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-align-l),
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-align-l > .image-wrapper) {
	margin-left: 0;
	margin-right: auto;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-align-c),
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-align-c > .image-wrapper) {
	margin-left: auto;
	margin-right: auto;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-align-r),
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-align-r > .image-wrapper) {
	margin-left: auto;
	margin-right: 0;
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-border img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image.ns-img-border) {
	border: 1px solid var(--el-border-color, #dcdfe6);
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-shadow),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image.ns-img-shadow) {
	box-shadow: 0 6px 20px rgba(20, 40, 32, 0.16);
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-rot-90 img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image.ns-img-rot-90) {
	transform: rotate(90deg);
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-rot-180 img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image.ns-img-rot-180) {
	transform: rotate(180deg);
}
.wysiwyg-editor :deep(.ProseMirror .ns-editor-image.ns-img-rot-270 img),
.wysiwyg-editor :deep(.ProseMirror img.ns-editor-image.ns-img-rot-270) {
	transform: rotate(270deg);
}
/* 编辑态附件链接标记 */
.wysiwyg-editor :deep(.ProseMirror .ns-attachment-link::before) {
	content: "📎";
	margin-right: 3px;
	font-size: 12px;
}
/* 图片上传提示浮层 */
.ns-image-upload {
	position: fixed;
	z-index: 3500;
	padding: 6px 10px;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 8px;
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
	pointer-events: none;
	transform: translate(-50%, 0);
}
/* 图片拖拽尺寸提示 */
.ns-image-size-hint {
	position: fixed;
	z-index: 3501;
	padding: 4px 8px;
	background: rgba(32, 45, 38, 0.92);
	border-radius: 6px;
	color: #fff;
	font-size: 12px;
	line-height: 1.2;
	pointer-events: none;
	white-space: nowrap;
	transform: translateX(-50%);
}
/* 图片单行操作条 */
.ns-image-toolbar {
	position: fixed;
	z-index: 3500;
	display: flex;
	align-items: center;
	gap: 2px;
	padding: 4px 6px;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 10px;
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
	transform: translateX(-50%);
}
.ns-image-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 30px;
	height: 30px;
	padding: 0;
	border: none;
	border-radius: 8px;
	background: transparent;
	color: var(--el-text-color-primary, #2f3b34);
	cursor: pointer;
}
.ns-image-icon:hover {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-image-icon.active {
	background: var(--el-color-primary-light-9, #eaf2ed);
	color: var(--el-color-primary, #4d7260);
}
.ns-image-icon .ns-editor-icon {
	width: 18px;
	height: 18px;
	color: inherit;
}
.ns-image-divider {
	width: 1px;
	height: 16px;
	margin: 0 2px;
	background: var(--el-border-color-light, #e0e7e3);
}
.ns-image-panel {
	position: fixed;
	z-index: 3500;
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 220px;
	max-height: calc(100vh - 24px);
	overflow: auto;
	padding: 8px;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 10px;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
	transform: translateX(-50%);
}
.ns-image-panel-title {
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
}
.ns-image-panel-more {
	width: 252px;
	gap: 2px;
	padding: 6px;
}
.ns-image-panel-more .ns-image-info {
	flex-direction: column;
	align-items: flex-start;
	gap: 2px;
	padding: 4px 8px 6px;
	line-height: 1.3;
}
.ns-image-info-size {
	font-size: 11px;
	opacity: 0.8;
}
.ns-image-section {
	display: flex;
	flex-direction: column;
	gap: 1px;
}
.ns-image-section + .ns-image-section {
	margin-top: 4px;
	padding-top: 4px;
	border-top: 1px solid var(--el-border-color-lighter, #edf1ee);
}
.ns-image-section-title {
	padding: 2px 8px 3px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 11px;
	line-height: 1.4;
}
.ns-image-row {
	display: flex;
	align-items: center;
	gap: 8px;
	width: 100%;
	height: 32px;
	padding: 0 8px;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--el-text-color-primary, #2f3b34);
	font-family: inherit;
	font-size: 13px;
	line-height: 1;
	text-align: left;
}
button.ns-image-row {
	cursor: pointer;
}
.ns-image-row:hover {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-image-row-icon {
	flex: none;
	width: 16px;
	height: 16px;
	color: inherit;
}
.ns-image-row-label {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ns-image-row-value {
	flex: none;
	max-width: 116px;
	overflow: hidden;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ns-image-row-arrow {
	flex: none;
	color: var(--el-text-color-placeholder, #a8b5ae);
	font-size: 14px;
	line-height: 1;
}
.ns-image-row-select {
	flex: none;
	max-width: 104px;
	height: 24px;
	padding: 0 2px;
	border: none;
	border-radius: 4px;
	background: transparent;
	color: var(--el-text-color-secondary, #7f9187);
	font-family: inherit;
	font-size: 12px;
	cursor: pointer;
}
.ns-image-row-select:hover {
	background: var(--el-fill-color, #f5f7f6);
}
.ns-image-row-check {
	flex: none;
	width: 16px;
	height: 16px;
	color: var(--el-color-primary, #4d7260);
}
.ns-image-row-danger {
	color: #c45656;
}
.ns-image-row-danger .ns-image-row-icon {
	color: #c45656;
}
.ns-image-row-danger:hover {
	background: rgba(196, 86, 86, 0.1);
}
.ns-image-divider-horizontal {
	height: 1px;
	margin: 4px 8px;
	background: var(--el-border-color-lighter, #edf1ee);
}
.ns-image-panel-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px;
}
.ns-image-info {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 0 2px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ns-image-info-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ns-image-field {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
}
.ns-image-unit {
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
}
.ns-image-chip {
	min-width: 30px;
	height: 26px;
	padding: 0 8px;
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 6px;
	background: transparent;
	color: var(--el-text-color-primary, #2f3b34);
	font-size: 12px;
	cursor: pointer;
}
.ns-image-chip:hover {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-image-chip.active {
	border-color: var(--el-color-primary, #4d7260);
	background: var(--el-color-primary, #4d7260);
	color: #fff;
}
.ns-image-number {
	width: 64px;
	height: 26px;
	padding: 0 6px;
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 6px;
	background: transparent;
	color: inherit;
	font-size: 12px;
}
.ns-image-select {
	height: 26px;
	padding: 0 4px;
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 6px;
	background: transparent;
	color: inherit;
	font-size: 12px;
}
.ns-image-text-input {
	width: 100%;
	height: 28px;
	padding: 0 8px;
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 6px;
	background: transparent;
	color: inherit;
	font-size: 13px;
}
.ns-image-text-input:focus {
	outline: none;
	border-color: var(--el-color-primary, #4d7260);
}
/* 绘图卡片：代码左、预览右 */
.wysiwyg-editor :deep(.milkdown .milkdown-code-block.ns-diagram-card) {
	--ns-diagram-head-bg: #f4f5f5;
	--ns-diagram-line: #e6ece7;
	--ns-diagram-panel-bg: #ffffff;
	--ns-diagram-surface: #fdfffe;
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, var(--ns-diagram-preview-size, 50%));
	grid-template-rows: auto auto;
	min-height: 336px;
	padding: 0;
	overflow: hidden;
	border: 1px solid var(--ns-diagram-line, #e6ece7);
	border-radius: 9px;
	background: var(--ns-diagram-surface, #fdfffe);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card.code-block-fullscreen) {
	grid-template-rows: auto minmax(0, 1fr);
	min-height: 0;
	height: auto !important;
	padding: 16px;
	overflow: auto;
}
/* 固定高度：头部固定，代码区与预览区各自滚动。 */
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card.ns-diagram-fixed-height:not(.code-block-fullscreen)) {
	grid-template-rows: 38px minmax(0, 1fr);
	min-height: 0;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card.ns-diagram-fixed-height:not(.code-block-fullscreen) > .codemirror-host),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card.ns-diagram-fixed-height:not(.code-block-fullscreen) > .preview-panel) {
	min-height: 0;
	overflow: auto;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .tools) {
	grid-column: 1 / -1;
	gap: 8px;
	height: 38px;
	min-height: 38px;
	padding: 0 11px 0 18px;
	background: var(--ns-diagram-head-bg, #f4f5f5);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .language-button),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .language-picker),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .copy-button) {
	display: none !important;
}
.wysiwyg-editor :deep(.ns-diagram-title) {
	flex: none;
	margin-right: auto;
	font-size: 12px;
	font-weight: 600;
	color: var(--el-text-color-secondary, #7f9187);
	white-space: nowrap;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group) {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group > button) {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	height: 28px;
	max-height: 28px;
	margin: 0;
	padding: 0 8px;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--el-text-color-regular, #5d7066);
	font-size: 12px;
	font-weight: 500;
	line-height: 1;
	opacity: 1;
	cursor: pointer;
	transition: background-color 0.15s ease, color 0.15s ease;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group > button:first-child),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group > button:last-child) {
	border-radius: 6px;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group > button:hover) {
	background: rgba(77, 114, 96, 0.08);
	color: var(--el-color-primary, #4d7260);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .preview-toggle-button .milkdown-icon) {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 12px;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group button.ns-diagram-lang),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group button.ns-diagram-template) {
	gap: 6px;
	padding: 0 8px;
	white-space: nowrap;
}
.wysiwyg-editor :deep(.ns-diagram-divider) {
	flex: none;
	width: 1px;
	height: 14px;
	margin: 0 2px;
	background: var(--ns-diagram-line, #e6ece7);
}
.wysiwyg-editor :deep(.ns-diagram-dot) {
	width: 8px;
	height: 8px;
	border-radius: 50%;
	flex: none;
}
.wysiwyg-editor :deep(.ns-diagram-caret) {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	font-size: 10px;
	line-height: 1;
	opacity: 0.65;
}
.wysiwyg-editor :deep(.ns-diagram-caret svg) {
	width: 12px;
	height: 12px;
	display: block;
}
.wysiwyg-editor :deep(.ns-code-wrap),
.wysiwyg-editor :deep(.ns-code-fullscreen) {
	display: inline-flex;
	align-items: center;
	justify-content: center;
}
.wysiwyg-editor :deep(.ns-code-wrap svg),
.wysiwyg-editor :deep(.ns-code-fullscreen svg) {
	width: 16px;
	height: 16px;
}
.wysiwyg-editor :deep(.milkdown-code-block .tools .tools-button-group button.ns-code-wrap.active) {
	color: var(--el-color-primary, #4d7260);
	background: var(--el-color-primary-light-9, #eef5f1);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .codemirror-host) {
	grid-column: 1;
	grid-row: 2;
	min-width: 0;
	padding: 12px 16px 14px;
	border-right: 1px solid var(--ns-diagram-line, #e6ece7);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .preview-panel) {
	grid-column: 2;
	grid-row: 2;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	min-width: 0;
	min-height: 0;
	padding: 12px;
	overflow: auto;
	background: var(--ns-diagram-panel-bg, #ffffff);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .preview-panel .preview-divider),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .preview-panel .preview-label) {
	display: none;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .preview-panel > .preview) {
	display: block;
	flex: none;
	width: fit-content;
	max-width: 100%;
	margin: auto;
	padding: 16px 20px;
	overflow-x: auto;
	text-align: center;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card:has(> .codemirror-host.hidden)) {
	grid-template-columns: minmax(0, 1fr);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .codemirror-host.hidden + .preview-panel) {
	grid-column: 1;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card > .codemirror-host.hidden + .preview-panel > .preview) {
	width: 100%;
}
/* 绘图卡片拖拽手柄：默认隐去，卡片 hover 或聚焦时显示。 */
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card:not(.code-block-fullscreen)) {
	position: relative;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .ns-diagram-split) {
	position: absolute;
	top: 38px;
	bottom: 0;
	left: var(--ns-diagram-split-offset, 50%);
	z-index: 3;
	width: 9px;
	margin-left: -4.5px;
	cursor: col-resize;
	touch-action: none;
}
.wysiwyg-editor :deep(.ns-diagram-split:focus) {
	outline: none;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .ns-diagram-split-handle) {
	position: absolute;
	top: 50%;
	left: 50%;
	width: 11px;
	height: 40px;
	border-radius: 5.5px;
	background: #e7e9e8;
	transform: translate(-50%, -50%);
	opacity: 0;
	pointer-events: none;
	transition: opacity 0.15s ease;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card:hover .ns-diagram-split-handle),
.wysiwyg-editor :deep(.ns-diagram-split:focus .ns-diagram-split-handle) {
	opacity: 1;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .ns-diagram-height) {
	position: absolute;
	bottom: 0;
	left: 50%;
	z-index: 3;
	width: 56px;
	height: 8px;
	margin-left: -28px;
	border-radius: 4px;
	background: #d8dad9;
	cursor: row-resize;
	opacity: 0;
	touch-action: none;
	transition: opacity 0.15s ease;
}
.wysiwyg-editor :deep(.ns-diagram-height:focus) {
	outline: none;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card:hover .ns-diagram-height),
.wysiwyg-editor :deep(.ns-diagram-height:focus) {
	opacity: 1;
}
/* 仅预览模式与全屏下不提供分栏/高度手柄。 */
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card:has(> .codemirror-host.hidden) .ns-diagram-split),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card.code-block-fullscreen .ns-diagram-split),
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card.code-block-fullscreen .ns-diagram-height) {
	display: none;
}
/* 拖拽期间锁定选择与光标，避免划过内容时选中文本。 */
:global(body.ns-diagram-dragging) {
	user-select: none;
}
:global(body.ns-diagram-col-resize),
:global(body.ns-diagram-col-resize *) {
	cursor: col-resize !important;
}
:global(body.ns-diagram-row-resize),
:global(body.ns-diagram-row-resize *) {
	cursor: row-resize !important;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .preview svg) {
	display: block;
	max-width: 100%;
	height: auto;
	margin: 0 auto;
}
.wysiwyg-editor :deep(.ns-diagram-empty) {
	padding: 8px 12px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 13px;
	text-align: center;
}
.wysiwyg-editor :deep(.ns-diagram-error) {
	color: #c15e5e;
	text-align: left;
}
/* 文本绘图语言选择 */
.ns-diagram-menu {
	position: fixed;
	z-index: 3600;
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 220px;
	max-height: 340px;
	overflow-y: auto;
	padding: 6px;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 10px;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
}
.ns-diagram-menu-item {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 10px;
	border: none;
	border-radius: 8px;
	background: transparent;
	color: var(--el-text-color-primary, #2f3b34);
	text-align: left;
	cursor: pointer;
}
.ns-diagram-menu-item:hover,
.ns-diagram-menu-item:focus-visible {
	background: var(--el-fill-color-light, #f2f7f4);
	outline: none;
}
.ns-diagram-menu-text {
	display: flex;
	flex-direction: column;
}
.ns-diagram-menu-label {
	font-size: 13px;
	font-weight: 600;
}
.ns-diagram-menu-hint {
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
}
.ns-diagram-menu-dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;
	flex: none;
}
.ns-diagram-menu-check {
	margin-left: auto;
	color: var(--el-color-primary, #4d7260);
	font-size: 12px;
}
.ns-diagram-menu-head {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 8px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
}
.ns-diagram-menu-back {
	margin-left: auto;
	border: none;
	background: transparent;
	color: var(--el-color-primary, #4d7260);
	font-size: 12px;
	cursor: pointer;
}
/* 四角缩放手柄 */
.ns-image-handle {
	position: fixed;
	z-index: 3500;
	width: 9px;
	height: 9px;
	padding: 0;
	border: 1px solid var(--el-color-primary, #4d7260);
	border-radius: 2px;
	background: #fff;
	transform: translate(-50%, -50%);
	cursor: nwse-resize;
}
.ns-image-handle-ne,
.ns-image-handle-sw {
	cursor: nesw-resize;
}
html.dark .ns-image-upload,
html.dark .ns-image-toolbar,
html.dark .ns-image-panel,
html.dark .ns-diagram-menu {
	background: #1f2a25;
	border-color: #364640;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
}
html.dark .wysiwyg-editor :deep(.image-wrapper:has(img[data-ns-img-error="1"])) {
	background: #1f2a25;
	border-color: #364640;
}
html.dark .ns-image-icon:hover,
html.dark .ns-image-chip:hover,
html.dark .ns-diagram-menu-item:hover,
html.dark .ns-diagram-menu-item:focus-visible {
	background: rgba(255, 255, 255, 0.08);
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block .tools .tools-button-group button.ns-code-wrap.active) {
	background: rgba(126, 176, 152, 0.18);
	color: #a8d3bd;
}
html.dark .wysiwyg-editor :deep(.milkdown .milkdown-code-block.ns-diagram-card) {
	--ns-diagram-head-bg: #232d28;
	--ns-diagram-line: #2c373d;
	--ns-diagram-panel-bg: #1b2227;
	--ns-diagram-surface: #1b2227;
	border-color: #2c373d;
	background: #1b2227;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card.ns-diagram-fixed-height) {
	background: #1b2227;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .ns-diagram-split-handle) {
	background: #3a4740;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .ns-diagram-height) {
	background: #3a4740;
}
html.dark .wysiwyg-editor :deep(.ns-diagram-title) {
	color: #94a69b;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group > button) {
	color: #b7c7be;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-diagram-card .tools .tools-button-group > button:hover) {
	background: rgba(255, 255, 255, 0.08);
	color: #a8d3bd;
}
html.dark .wysiwyg-editor :deep(.ns-diagram-empty) {
	color: #94a69b;
}
html.dark .wysiwyg-editor :deep(.ns-diagram-error) {
	color: #f08c8c;
}
html.dark .ns-diagram-menu-check,
html.dark .ns-diagram-menu-back {
	color: #a8d3bd;
}
html.dark .ns-image-icon.active {
	background: rgba(126, 176, 152, 0.18);
	color: #a8d3bd;
}
html.dark .ns-image-divider {
	background: #364640;
}
html.dark .ns-image-divider-horizontal {
	background: #364640;
}
html.dark .ns-image-section + .ns-image-section {
	border-top-color: #364640;
}
html.dark .ns-image-row-danger,
html.dark .ns-image-row-danger .ns-image-row-icon {
	color: #f08c8c;
}
html.dark .ns-image-row-danger:hover {
	background: rgba(240, 140, 140, 0.14);
}
html.dark .ns-image-info {
	color: #a8b5ae;
}
html.dark .ns-image-handle {
	background: #1f2a25;
}
/* 画布卡片：默认只展示预览，源码按需展开 */
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card) {
	display: block;
	min-height: 320px;
	padding: 0;
	overflow: hidden;
	border: 1px solid var(--el-border-color-light, #e6ece7);
	border-radius: 10px;
	background: var(--doc-paper, #ffffff);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .tools) {
	display: flex;
	align-items: center;
	gap: 8px;
	height: 38px;
	min-height: 38px;
	padding: 0 11px 0 14px;
	border-bottom: 1px solid var(--el-border-color-light, #e6ece7);
	background: var(--el-fill-color-lighter, #f4f5f5);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .language-button),
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .language-picker),
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .copy-button),
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .preview-toggle-button) {
	display: none !important;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .ns-canvas-title) {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin-right: auto;
	font-size: 12px;
	font-weight: 600;
	color: var(--el-text-color-secondary, #7f9187);
	white-space: nowrap;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .ns-canvas-title-dot) {
	flex: none;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 14px;
	height: 14px;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .ns-canvas-title-dot svg) {
	display: block;
	width: 14px;
	height: 14px;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .tools-button-group) {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .tools-button-group > button) {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	height: 28px;
	max-height: 28px;
	margin: 0;
	padding: 0 8px;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--el-text-color-regular, #5d7066);
	font-size: 12px;
	font-weight: 500;
	line-height: 1;
	cursor: pointer;
	transition: background-color 0.15s ease, color 0.15s ease;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .tools-button-group > button:hover) {
	background: rgba(77, 114, 96, 0.08);
	color: var(--el-color-primary, #4d7260);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .tools-button-group > button.ns-canvas-edit) {
	color: var(--el-color-primary, #4d7260);
	font-weight: 600;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .codemirror-host) {
	max-height: 320px;
	padding: 10px 16px 14px;
	overflow: auto;
	border-bottom: 1px solid var(--el-border-color-light, #e6ece7);
	background: var(--el-fill-color-lighter, #f8f9f9);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card:not(.ns-canvas-show-source) > .codemirror-host) {
	display: none;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card.ns-canvas-show-source > .codemirror-host.hidden) {
	display: block !important;
}
/* 懒渲染占位符默认显示围栏原始文本；对画板卡片隐藏原始 JSON，改用与预览区一致的网格底色，
   避免卡片销毁重建 / 未初始化时「源码闪现」。 */
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .milkdown-code-block-placeholder) {
	min-height: 260px;
	margin: 0;
	padding: 0;
	background-color: #fbfcfc;
	background-image: radial-gradient(#dfe5e1 1px, transparent 1px);
	background-size: 16px 16px;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .milkdown-code-block-placeholder > code) {
	display: none;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .milkdown-code-block-placeholder) {
	background-color: #171e23;
	background-image: radial-gradient(#2c373d 1px, transparent 1px);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .preview-panel),
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .preview-panel.hidden) {
	display: flex !important;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	width: 100%;
	min-height: 0;
	padding: 0;
	overflow: hidden;
	background: var(--doc-paper, #ffffff);
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .preview-panel .preview-divider),
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .preview-panel .preview-label) {
	display: none;
}
.wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .preview-panel > .preview) {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	min-height: 260px;
	margin: 0;
	padding: 16px;
	overflow: hidden;
	background-color: #fbfcfc;
	background-image: radial-gradient(#dfe5e1 1px, transparent 1px);
	background-size: 16px 16px;
}
.wysiwyg-editor :deep(.ns-canvas-card-preview) {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	max-height: 520px;
	overflow: hidden;
}
.wysiwyg-editor :deep(.ns-canvas-card-preview svg) {
	display: block;
	width: 100%;
	height: auto;
	max-height: 520px;
}
.wysiwyg-editor :deep(.ns-canvas-card-empty) {
	padding: 24px 16px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 13px;
	text-align: center;
}
.wysiwyg-editor :deep(.ns-canvas-card-loading) {
	padding: 24px 16px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 13px;
	text-align: center;
}
.wysiwyg-editor :deep(.ns-canvas-card-error) {
	padding: 24px 16px;
	color: #c15e5e;
	font-size: 12px;
	line-height: 1.7;
	text-align: left;
	white-space: pre-wrap;
	word-break: break-word;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card) {
	border-color: #2c373d;
	background: #1b2227;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .tools) {
	border-bottom-color: #2c373d;
	background: #232d28;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .ns-canvas-title) {
	color: #94a69b;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .tools-button-group > button) {
	color: #b7c7be;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card .tools .tools-button-group > button:hover) {
	background: rgba(255, 255, 255, 0.08);
	color: #a8d3bd;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .codemirror-host) {
	border-bottom-color: #2c373d;
	background: #171e23;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .preview-panel) {
	background: #1b2227;
}
html.dark .wysiwyg-editor :deep(.milkdown-code-block.ns-canvas-card > .preview-panel > .preview) {
	background-color: #171e23;
	background-image: radial-gradient(#2c373d 1px, transparent 1px);
}
html.dark .wysiwyg-editor :deep(.ns-canvas-card-empty) {
	color: #94a69b;
}
html.dark .wysiwyg-editor :deep(.ns-canvas-card-error) {
	color: #f08c8c;
}
/* 顶部格式工具栏：单行不换行，窄窗口横向滚动；块类型下拉补快捷键提示 */
.wysiwyg-editor :deep(.milkdown .milkdown-top-bar) {
	flex-wrap: nowrap;
	overflow-x: auto;
	overflow-y: hidden;
	scrollbar-width: thin;
}
.wysiwyg-editor :deep(.milkdown .milkdown-top-bar::-webkit-scrollbar) {
	height: 4px;
}
.wysiwyg-editor :deep(.milkdown .milkdown-top-bar::-webkit-scrollbar-thumb) {
	border-radius: 2px;
	background: var(--el-border-color, #d8e0da);
}
.wysiwyg-editor :deep(.milkdown .milkdown-top-bar .top-bar-inner) {
	flex-wrap: nowrap;
	width: auto;
	min-width: max-content;
}
.wysiwyg-editor :deep(.ns-block-shortcut) {
	margin-left: auto;
	padding-left: 24px;
	color: var(--el-text-color-secondary, #8b9a90);
	font-size: 11px;
	line-height: 20px;
}
</style>
