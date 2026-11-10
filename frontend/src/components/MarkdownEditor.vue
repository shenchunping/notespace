<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Crepe, CrepeFeature } from "@milkdown/crepe";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import { commandsCtx, editorViewCtx } from "@milkdown/kit/core";
import { $prose, insert, replaceAll } from "@milkdown/kit/utils";
import { blockquoteSchema, clearTextInCurrentBlockCommand, codeBlockSchema, headingSchema, paragraphSchema, setBlockTypeCommand, wrapInBlockTypeCommand } from "@milkdown/kit/preset/commonmark";
import { redoCommand, undoCommand } from "@milkdown/kit/plugin/history";
import { DOMParser as ProseDOMParser, Fragment, Slice } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { Bottom, ChatLineSquare, CopyDocument, Delete, Document, Top } from "@element-plus/icons-vue";
import { EditorView } from "@codemirror/view";
import ContextMenu from "./ContextMenu.vue";
import EmojiPicker from "./EmojiPicker.vue";
import { ALERT_TYPE_PATTERN, COLLAPSE_MARKER, customSlashItems } from "../utils/editor-extensions.js";
import { countTaskItems } from "../utils/markdown-headings.js";
import { isLinkCardUrl, linkCardInfo } from "../utils/link-card.js";
import { listFoldPlugin } from "../utils/list-fold.js";
import { extractPastedHtml } from "../utils/paste-clean.js";
import { parseAttachmentUrl, withFileSize } from "../utils/attachments.js";
import { IMAGE_WIDTH_PRESETS, hasImageStyle, imageStyleClassList, parseImageStyle, withImageStyle } from "../utils/image-style.js";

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
const emit = defineEmits(["update:modelValue", "update:title", "title-commit", "title-enter", "request-attachment"]);

const headingOptions = [
	{ label: "正文", level: null },
	{ label: "一级标题", level: 1 },
	{ label: "二级标题", level: 2 },
	{ label: "三级标题", level: 3 },
	{ label: "四级标题", level: 4 },
	{ label: "五级标题", level: 5 },
	{ label: "六级标题", level: 6 },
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

const rootEl = ref(null);
const titleHost = ref(null);
const titleEl = ref(null);
const blockMenu = ref(null);
const codeFullscreen = ref(false);
const imageMenu = ref(null);
const emojiMenu = ref(null);
const statusMenu = ref(null);
const statusMenuEl = ref(null);
const imageLightbox = ref("");
const imageWidthValue = ref("");
const imageWidthUnit = ref("%");
const imageHeightValue = ref("");
const imageRatioValue = ref("");
const imagePosValue = ref("c");
let crepe = null;
let editorView = null;
let proseEl = null;
let hoveredBlock = null;
let handlePointerStart = null;
let menuSeq = 0;
let lastMarkdown = props.modelValue ?? "";
let disposed = false;
let ready = false;
let slashMenuObserver = null;
let menuWaitObserver = null;
let activeImagePos = null;
let imageResize = null;
let slashUploading = false;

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

function isImageNode(node) {
	return !!node && IMAGE_NODE_NAMES.has(node.type.name);
}

function imageStyleOf(node) {
	return parseImageStyle(node?.attrs?.src || "").style;
}

function editorImageStyle(style) {
	const parts = [];
	if (style.width) {
		parts.push(`width:${style.width.value}${style.width.unit}`);
		parts.push("max-width:100%");
		parts.push("--ns-img-width:1");
	}
	if (style.height != null) {
		parts.push(`height:${style.height}px`);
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

const pasteCleanPlugin = $prose(
	() =>
		new Plugin({
			props: {
				handlePaste(view, event) {
					if (event.clipboardData?.files?.length) return false;
					if (view.state.selection.$from.parent.type.spec.code) return false;
					const raw = event.clipboardData?.getData("text/html");
					if (!raw) return false;
					const html = extractPastedHtml(event.clipboardData).html;
					if (!html) return false;
					const container = document.createElement("div");
					container.innerHTML = html;
					const parsed = ProseDOMParser.fromSchema(view.state.schema).parse(container);
					if (!parsed.content.size) return false;
					view.dispatch(view.state.tr.replaceSelection(new Slice(parsed.content, 0, 0)).scrollIntoView());
					return true;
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
	const style = imageStyleOf(node);
	imageMenu.value = {
		pos,
		x: rect.left,
		y: rect.bottom + 8,
		width: rect.width,
		height: rect.height,
		top: rect.top,
		bottom: rect.bottom,
		left: rect.left,
		right: rect.right,
		src: node.attrs.src || "",
		alt: style.alt || node.attrs.alt || "",
		title: node.type.name === "image-block" ? node.attrs.caption || "" : node.attrs.title || "",
		style,
	};
	if (activeImagePos !== pos) {
		activeImagePos = pos;
		imageWidthValue.value = style.width ? style.width.value : "";
		imageWidthUnit.value = style.width ? style.width.unit : "%";
		imageHeightValue.value = style.height != null ? style.height : "";
		imageRatioValue.value = style.ratio || "";
		imagePosValue.value = style.pos || "c";
	}
}

function clearImageMenu() {
	imageMenu.value = null;
	activeImagePos = null;
}

const imageMenuKey = new PluginKey("imageMenu");
const imageMenuPlugin = $prose(
	() =>
		new Plugin({
			key: imageMenuKey,
			props: {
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
	crepe.editor.action(replaceAll(value));
	lastMarkdown = crepe.getMarkdown();
}

function insertPlantUml(ctx) {
	const commands = ctx.get(commandsCtx);
	commands.call(clearTextInCurrentBlockCommand.key);
	commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx), attrs: { language: "plantuml" } });
	const view = ctx.get(editorViewCtx);
	const { from } = view.state.selection;
	const tr = view.state.tr.insertText("@startuml\n\n@enduml", from);
	tr.setSelection(TextSelection.create(tr.doc, from + "@startuml\n".length));
	view.dispatch(tr.scrollIntoView());
	view.focus();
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

function promptImageAlt() {
	const current = imageMenu.value?.style?.alt || "";
	const value = window.prompt("图片替代文本（Alt）（留空清除）", current);
	if (value === null) return;
	applyImageStylePatch({ alt: value.trim() || null });
}

function promptImageTitle() {
	runImageCommand((view, node, pos) => {
		const key = node.type.name === "image-block" ? "caption" : "title";
		const value = window.prompt("图片图注（留空清除）", node.attrs[key] || "");
		if (value === null) return;
		commitImageNode(view, pos, { ...node.attrs, [key]: value.trim() });
	});
}

function promptImageLink() {
	const current = imageMenu.value?.style?.link || "";
	const value = window.prompt("图片链接（留空清除）", current);
	if (value === null) return;
	applyImageStylePatch({ link: value.trim() || null });
}

function replaceImage() {
	const menu = imageMenu.value;
	if (!menu || typeof props.uploadImage !== "function") return;
	const input = document.createElement("input");
	input.type = "file";
	input.accept = "image/*";
	input.addEventListener("change", async () => {
		const file = input.files?.[0];
		if (!file) return;
		const result = await props.uploadImage(file).catch(() => null);
		if (!result?.url || disposed) return;
		const oldStyle = parseImageStyle(menu.src).style;
		const nextSrc = withImageStyle(result.url, oldStyle);
		runImageCommand((view, node, pos) => commitImageNode(view, pos, { ...node.attrs, src: nextSrc }), menu.pos);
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
	imageMenu.value = {
		...imageMenu.value,
		x: rect.left,
		y: rect.bottom + 8,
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

function insertSlashFiles(ctx, accept, multiple) {
	ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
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

function openEmojiPicker(ctx) {
	ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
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
	plantuml: (ctx) => insertPlantUml(ctx),
	alert: (ctx) => insertMarkerBlock(ctx, "[!NOTE] ", true),
	collapse: (ctx) => insertMarkerBlock(ctx, COLLAPSE_MARKER + " "),
	file: (ctx) => insertSlashFiles(ctx, "", true),
	audio: (ctx) => insertSlashFiles(ctx, "audio/*", false),
	video: (ctx) => insertSlashFiles(ctx, "video/*", false),
	emoji: (ctx) => openEmojiPicker(ctx),
	date: () => insertMarkdown(formatDateText(new Date())),
	status: (ctx) => openStatusMenu(ctx),
};

function blockEditConfig() {
	return {
		textGroup: {
			label: "文本",
			text: { label: "正文 /p" },
			h1: { label: "一级标题 /h1" },
			h2: { label: "二级标题 /h2" },
			h3: { label: "三级标题 /h3" },
			h4: { label: "四级标题 /h4" },
			h5: { label: "五级标题 /h5" },
			h6: { label: "六级标题 /h6" },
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
	};
	if (typeof props.uploadImage === "function") config.onUpload = (file) => props.uploadImage(file);
	return config;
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

function handlePaste(event) {
	void handleFiles(event.clipboardData?.files, event);
}

function handleDrop(event) {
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
		view.focus();
	});
}

function handleWindowKeydown(event) {
	if (event.key !== "Escape") return;
	if (imageLightbox.value) {
		closeImageLightbox();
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
	if (!codeFullscreen.value) return;
	exitCodeFullscreen();
}

function blockAtCoords(coords) {
	if (!editorView) return null;
	const hit = editorView.posAtCoords(coords);
	if (!hit) return null;
	const $pos = editorView.state.doc.resolve(hit.pos);
	if ($pos.depth < 1) return null;
	const pos = $pos.before(1);
	const node = editorView.state.doc.nodeAt(pos);
	if (!node) return null;
	return { pos, node };
}

function handleProseMouseMove(event) {
	const block = blockAtCoords({ left: event.clientX, top: event.clientY });
	if (block) hoveredBlock = block;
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
	const index = doc.content.findIndex(block.pos).index;
	const items = headingOptions.map((option) => ({
		command: option.level ? `heading-${option.level}` : "paragraph",
		label: option.label,
		icon: Document,
		disabled: !isConvertible,
	}));
	items.push({ command: "quote", label: "引用", icon: ChatLineSquare, disabled: !isConvertible });
	items.push({ command: "copy-block", label: "复制块", icon: CopyDocument, divided: true });
	items.push({ command: "move-up", label: "上移", icon: Top, disabled: index <= 0 });
	items.push({ command: "move-down", label: "下移", icon: Bottom, disabled: index < 0 || index >= doc.childCount - 1 });
	items.push({ command: "delete-block", label: "删除块", icon: Delete, danger: true, disabled: doc.childCount <= 1 });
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
			if (state.doc.childCount > 1) view.dispatch(state.tr.delete(pos, pos + node.nodeSize).scrollIntoView());
			view.focus();
			return;
		}
		if (command === "move-up" || command === "move-down") {
			const blocks = [];
			state.doc.forEach((child) => blocks.push(child));
			const index = state.doc.content.findIndex(pos).index;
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
		if (!isConvertCommand(command) || !["paragraph", "heading"].includes(node.type.name)) return;
		view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(pos + 1), 1)));
		const commands = ctx.get(commandsCtx);
		if (command === "paragraph") {
			commands.call(setBlockTypeCommand.key, { nodeType: paragraphSchema.type(ctx) });
		} else if (command === "quote") {
			commands.call(wrapInBlockTypeCommand.key, { nodeType: blockquoteSchema.type(ctx) });
		} else {
			commands.call(setBlockTypeCommand.key, { nodeType: headingSchema.type(ctx), attrs: { level: Number(command.slice("heading-".length)) } });
		}
		view.focus();
	});
}

function isConvertCommand(command) {
	return command === "paragraph" || command === "quote" || command.startsWith("heading-");
}

function setupBlockInteractions() {
	editorView = crepe.editor.action((ctx) => ctx.get(editorViewCtx));
	proseEl = editorView?.dom ?? null;
	proseEl?.addEventListener("mousemove", handleProseMouseMove);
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
}

function attachSlashMenuObserver() {
	const menu = findSlashMenu();
	if (!menu) return false;
	if (!slashMenuObserver) {
		tagSlashMenuGroups();
		slashMenuObserver = new MutationObserver(tagSlashMenuGroups);
		slashMenuObserver.observe(menu, { childList: true, subtree: true });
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

onMounted(async () => {
	await nextTick();
	if (disposed || !rootEl.value) return;
	const initial = props.modelValue ?? "";
	const featureConfigs = {
		[CrepeFeature.TopBar]: {
			headingOptions,
			buildTopBar: (builder) => {
				const group = builder.getGroup("heading");
				group.addItem("undo", { icon: undoIcon, active: () => false, onRun: (ctx) => ctx.get(commandsCtx).call(undoCommand.key) });
				group.addItem("redo", { icon: redoIcon, active: () => false, onRun: (ctx) => ctx.get(commandsCtx).call(redoCommand.key) });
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
			},
		},
		[CrepeFeature.Placeholder]: { text: props.placeholder, mode: "block" },
		// 虚拟光标按选区矩形叠加定位，配合自定义行高和中文输入法时容易与文字错行，改回浏览器原生光标。
		[CrepeFeature.Cursor]: { virtual: false },
		[CrepeFeature.BlockEdit]: blockEditConfig(),
		[CrepeFeature.CodeMirror]: {
			extensions: [EditorView.lineWrapping],
			copyText: "复制",
			searchPlaceholder: "搜索语言",
			noResultText: "无匹配语言",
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
	});
	crepe.editor.use(codeFullscreenPlugin);
	crepe.editor.use(pasteCleanPlugin);
	crepe.editor.use(listFoldPlugin);
	crepe.editor.use(linkCardPlugin);
	crepe.editor.use(cardMarkerPlugin);
	crepe.editor.use(imageStylePlugin);
	crepe.editor.use(imageMenuPlugin);
	crepe.editor.use(attachmentLinkPlugin);
	await crepe.create();
	if (disposed) {
		crepe.destroy();
		crepe = null;
		return;
	}
	ready = true;
	lastMarkdown = crepe.getMarkdown();
	if (props.modelValue !== initial) applyExternalMarkdown(props.modelValue);
	setupBlockInteractions();
	setupSlashMenuLayout();
	window.addEventListener("keydown", handleWindowKeydown);
	window.addEventListener("resize", refreshImageMenuPosition);
	window.addEventListener("scroll", refreshImageMenuPosition, true);
	document.addEventListener("pointerdown", handleStatusOutside, true);
});

onBeforeUnmount(() => {
	disposed = true;
	ready = false;
	window.removeEventListener("keydown", handleWindowKeydown);
	window.removeEventListener("resize", refreshImageMenuPosition);
	window.removeEventListener("scroll", refreshImageMenuPosition, true);
	document.removeEventListener("pointerdown", handleStatusOutside, true);
	window.removeEventListener("pointermove", handleImageResizeMove);
	window.removeEventListener("pointerup", handleImageResizeEnd);
	if (imageResize?.raf) cancelAnimationFrame(imageResize.raf);
	imageResize = null;
	clearImageMenu();
	imageLightbox.value = "";
	menuWaitObserver?.disconnect();
	menuWaitObserver = null;
	slashMenuObserver?.disconnect();
	slashMenuObserver = null;
	proseEl?.removeEventListener("mousemove", handleProseMouseMove);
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

defineExpose({ getMarkdown, insertMarkdown, undo, redo, focus, focusTitle, focusStart, toggleCodeFullscreen });
</script>

<template>
	<div class="wysiwyg-editor" @wheel="handleWheel" @dragover.prevent @paste.capture="handlePaste" @drop.capture="handleDrop">
		<div ref="titleHost" class="editor-title-host">
			<input ref="titleEl" class="editor-title-input" :value="title" :placeholder="titlePlaceholder" aria-label="笔记标题" spellcheck="false" @input="emit('update:title', $event.target.value)" @keydown.enter.prevent="emit('title-enter')" @blur="emit('title-commit')" />
			<div class="editor-title-meta">
				<span v-if="metaUpdated">{{ metaUpdated }}</span>
				<span>{{ wordCount }} 字</span>
				<span v-if="todoStats.total">待办 {{ todoStats.checked }}/{{ todoStats.total }}</span>
				<span v-if="saveStatus">{{ saveStatus }}</span>
			</div>
		</div>
		<div ref="rootEl" class="wysiwyg-editor-body">
		</div>
		<button v-if="codeFullscreen" type="button" class="code-fullscreen-exit" @click="exitCodeFullscreen">退出全屏 (Esc)</button>
		<div v-if="imageMenu" class="ns-image-toolbar" :style="{ left: imageMenu.x + 'px', top: imageMenu.y + 'px' }" @mousedown.stop>
			<div class="ns-image-toolbar-row">
				<button v-for="preset in IMAGE_WIDTH_PRESETS" :key="preset" type="button" class="ns-image-tool" :class="{ active: imageMenu.style.width?.value === preset && imageMenu.style.width?.unit === '%' }" @mousedown.prevent="applyImageWidthPreset(preset)">{{ preset }}%</button>
				<button type="button" class="ns-image-tool" :class="{ active: !imageMenu.style.width }" @mousedown.prevent="applyOriginalImageWidth">原始</button>
			</div>
			<div class="ns-image-toolbar-row">
				<input v-model="imageWidthValue" class="ns-image-number" type="number" min="1" max="4000" placeholder="宽度" aria-label="自定义宽度" @keydown.enter.prevent="applyCustomImageWidth" />
				<select v-model="imageWidthUnit" class="ns-image-select" aria-label="宽度单位">
					<option value="%">%</option>
					<option value="px">px</option>
				</select>
				<button type="button" class="ns-image-tool" @mousedown.prevent="applyCustomImageWidth">应用</button>
				<input v-model="imageHeightValue" class="ns-image-number" type="number" min="1" max="4000" placeholder="高度" aria-label="自定义高度" @keydown.enter.prevent="applyCustomImageHeight" />
				<button type="button" class="ns-image-tool" @mousedown.prevent="applyCustomImageHeight">应用</button>
			</div>
			<div class="ns-image-toolbar-row">
				<span class="ns-image-label">对齐</span>
				<button type="button" class="ns-image-tool" :class="{ active: imageMenu.style.align === 'l' }" @mousedown.prevent="setImageAlign('l')">左</button>
				<button type="button" class="ns-image-tool" :class="{ active: imageMenu.style.align === 'c' }" @mousedown.prevent="setImageAlign('c')">中</button>
				<button type="button" class="ns-image-tool" :class="{ active: imageMenu.style.align === 'r' }" @mousedown.prevent="setImageAlign('r')">右</button>
				<span class="ns-image-label">样式</span>
				<button type="button" class="ns-image-tool" :class="{ active: imageMenu.style.border }" @mousedown.prevent="toggleImageBorder">描边</button>
				<button type="button" class="ns-image-tool" :class="{ active: imageMenu.style.shadow }" @mousedown.prevent="toggleImageShadow">阴影</button>
			</div>
			<div class="ns-image-toolbar-row">
				<select v-model="imageRatioValue" class="ns-image-select" aria-label="展示比例" @change="setImageRatio">
					<option v-for="option in IMAGE_RATIO_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
				</select>
				<select v-model="imagePosValue" class="ns-image-select" aria-label="焦点位置" @change="setImagePos">
					<option v-for="option in IMAGE_POS_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
				</select>
				<button type="button" class="ns-image-tool" @mousedown.prevent="rotateImage">旋转</button>
				<button type="button" class="ns-image-tool" @mousedown.prevent="resetImageSize">重置尺寸</button>
			</div>
			<div class="ns-image-toolbar-row">
				<button type="button" class="ns-image-tool" @mousedown.prevent="replaceImage">替换</button>
				<button type="button" class="ns-image-tool" @mousedown.prevent="promptImageLink">链接</button>
				<button type="button" class="ns-image-tool" @mousedown.prevent="promptImageAlt">Alt</button>
				<button type="button" class="ns-image-tool" @mousedown.prevent="promptImageTitle">图注</button>
				<button type="button" class="ns-image-tool" @mousedown.prevent="openImageLightbox">全屏</button>
			</div>
		</div>
		<template v-if="imageMenu">
			<button v-for="corner in IMAGE_HANDLE_CORNERS" :key="corner" type="button" class="ns-image-handle" :class="'ns-image-handle-' + corner" :style="imageHandleStyle(corner)" @pointerdown.prevent="startImageResize($event, corner)"></button>
		</template>
		<div v-if="imageLightbox" class="ns-image-lightbox" @click="closeImageLightbox">
			<img :src="imageLightbox" alt="" @click.stop />
			<button type="button" class="ns-image-lightbox-close" @click.stop="closeImageLightbox">×</button>
		</div>
		<EmojiPicker v-if="emojiMenu" :x="emojiMenu.x" :y="emojiMenu.y" @select="insertEmoji" @close="emojiMenu = null" />
		<div v-if="statusMenu" ref="statusMenuEl" class="ns-status-menu" :style="{ left: statusMenu.x + 'px', top: statusMenu.y + 'px' }" @mousedown.stop>
			<button v-for="option in statusOptions" :key="option.label" type="button" class="ns-status-option" @mousedown.prevent="pickStatus(option)"><span class="ns-status-emoji">{{ option.emoji }}</span> {{ option.label }}</button>
		</div>
		<ContextMenu v-if="blockMenu" :key="blockMenu.id" :x="blockMenu.x" :y="blockMenu.y" :items="blockMenu.items" @select="handleBlockMenuSelect" @close="blockMenu = null" />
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
/* 图片浮动工具栏 */
.ns-image-toolbar {
	position: fixed;
	z-index: 3500;
	display: flex;
	flex-direction: column;
	gap: 4px;
	max-width: min(520px, 92vw);
	padding: 8px;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 10px;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
}
.ns-image-toolbar-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px;
}
.ns-image-tool {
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
.ns-image-tool:hover {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-image-tool.active {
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
.ns-image-label {
	margin: 0 2px;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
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
html.dark .ns-image-toolbar {
	background: #1f2a25;
	border-color: #364640;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
}
html.dark .ns-image-tool:hover {
	background: rgba(255, 255, 255, 0.08);
}
html.dark .ns-image-handle {
	background: #1f2a25;
}
</style>
