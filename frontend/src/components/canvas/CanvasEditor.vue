<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { ArrowLeft, ChevronDown, Code, Copy, Download, Hand, HelpCircle, Minus, Plus, Redo2, Save, Scan, Undo2, X } from "lucide-vue-next";
import CanvasStage from "./CanvasStage.vue";
import CanvasToolbar from "./CanvasToolbar.vue";
import CanvasSelectionToolbar from "./CanvasSelectionToolbar.vue";
import CanvasPropertyPanel from "./CanvasPropertyPanel.vue";
import CanvasImageCrop from "./CanvasImageCrop.vue";
import CanvasShapeLibrary from "./CanvasShapeLibrary.vue";
import CanvasTemplatePicker from "./CanvasTemplatePicker.vue";
import CanvasShortcutSheet from "./CanvasShortcutSheet.vue";
import CanvasContextMenu from "./CanvasContextMenu.vue";
import CanvasPresentation from "./CanvasPresentation.vue";
import MindmapOutline from "./MindmapOutline.vue";
import {
	CANVAS_LIMITS,
	DEFAULT_NODE_STYLE,
	GRID_SIZE,
	STICKY_COLORS,
	ZOOM_MAX,
	ZOOM_MIN,
	canvasLabelOf,
	createId
} from "../../utils/canvas/constants.js";
import {
	canvasSourceBytes,
	checkCanvasLimits,
	decodeCanvasDocument,
	encodeCanvasDocument,
	hashCanvasSource
} from "../../utils/canvas/codec.js";
import {
	anchorPoint,
	clampNumber,
	computeSnap,
	distance,
	getBoundsCenter,
	getNodeBounds,
	getNodeVisualBounds,
	getNodesBounds,
	normalizeRect,
	pointInRect,
	resizeRect,
	snapToGrid
} from "../../utils/canvas/geometry.js";
import { createHistory } from "../../utils/canvas/history.js";
import { buildEdgeGeometry } from "../../utils/canvas/route.js";
import { measureText, sectionTextRequiredHeight, splitSectionText, splitTextLines } from "../../utils/canvas/text.js";
import {
	edgeWaypoints,
	insertEdgeWaypoint,
	nearestEdgeSegment,
	removeEdgeWaypoint
} from "../../utils/canvas/edge.js";
import {
	addEdge,
	alignSelection,
	assignLaneMembership,
	assignSectionMembership,
	bringForward,
	bringToFront,
	cloneDoc,
	distributeSelection,
	duplicateSelection,
	findEdge,
	findNode,
	groupSelection,
	matchSelectionSize,
	moveSelection,
	nodesInRect,
	removeSelection,
	sendBackward,
	sendToBack,
	setNodesHidden,
	setNodesLocked,
	ungroup
} from "../../utils/canvas/scene.js";
import { layoutMindmap } from "../../utils/canvas/layout.js";
import {
	addMindChild,
	addMindSibling,
	createMindNode,
	findMindNode,
	findMindNodeByText,
	findMindParent,
	flattenMindmap,
	mindmapToOutline,
	moveMindNode,
	outlineToMindmap,
	removeMindNode,
	toggleMindCollapsed
} from "../../utils/canvas/mindmap.js";
import { renderCanvasSvg } from "../../utils/canvas/render.js";
import { BOARD_SHAPES, FLOWCHART_SHAPES, shapeSupportsSections } from "../../utils/canvas/shapes.js";
import { canvasTemplates } from "../../utils/canvas/templates.js";
import {
	copyCanvasSelection,
	pasteCanvasClipboard,
	readCanvasClipboard,
	readSystemClipboardJson,
	writeSystemClipboardJson
} from "../../utils/canvas/clipboard.js";
import { copyCanvasPng, downloadCanvasPdf, downloadCanvasPng, downloadCanvasSvg } from "../../utils/canvas/export.js";
import { isEditableTarget, shortcutAction } from "../../utils/canvas/shortcuts.js";
import { canvasDraftKey, clearCanvasDraft, readCanvasDraft, saveCanvasDraft } from "../../utils/canvas/drafts.js";

const props = defineProps({
	kind: { type: String, required: true },
	source: { type: String, required: true },
	title: { type: String, default: "" },
	dark: { type: Boolean, default: false },
	uploadImage: { type: Function, default: null },
	initialTemplate: { type: String, default: "" }
});
const emit = defineEmits(["save", "close", "change"]);

const NODE_STYLE_KEYS = new Set([
	"fill",
	"stroke",
	"strokeWidth",
	"strokeStyle",
	"radius",
	"color",
	"fontSize",
	"fontWeight",
	"fontStyle",
	"fontFamily",
	"underline",
	"strikethrough",
	"highlight",
	"lineHeight",
	"align",
	"valign",
	"opacity",
	"shadow",
	"fit",
	"imageFit",
	"flipH",
	"flipV",
	"crop"
]);
const EDGE_STYLE_KEYS = new Set(["stroke", "strokeWidth", "strokeStyle"]);
const STICKER_EMOJIS = ["💡", "✅", "⭐", "🔥", "📌", "📎", "🚀", "🎯", "📝", "❗", "❓", "👍", "👀", "⏰", "📊", "🧩", "☕", "🎉", "🧠", "🔔"];

// ---------- 基础状态 ----------
const doc = ref(null);
const error = ref("");
const errorSource = ref("");
const titleDraft = ref("");
const penColor = ref("#3370ff");
const penWidth = ref(3);

const stageHost = ref(null);
const stageRef = ref(null);
const fileInput = ref(null);
const stageSize = reactive({ w: 1000, h: 700 });
const viewport = reactive({ x: 0, y: 0, zoom: 1 });
const userZoomed = ref(false);
const isNarrow = ref(false);

const selection = ref([]);
const selectedEdges = ref([]);
const hover = ref(null);
const marquee = ref(null);
const guides = ref([]);
const connectPreview = ref(null);
const drawPreview = ref(null);
const editingText = ref(null);
const dropHint = ref(null);
const pathAnchors = ref([]);
const pathDraft = ref(null);
const tool = ref("select");
const mindAnimVersion = ref(0);
const drag = ref(null);
let autoPanFrame = 0;
let autoPanVector = { x: 0, y: 0 };
let lastPointerClient = null;
let lastPointerScreen = null;
let lastPointerWorld = null;
let lastShiftKey = false;
const spacePressed = ref(false);

const dirty = ref(false);
const savedFlash = ref(false);
const draftBanner = ref(null);
const conflictBanner = ref(false);
const externalSource = ref("");
const panelCollapsed = ref(false);
const outlineVisible = ref(false);
const outlineSearch = ref("");

const shapeLib = reactive({ visible: false, x: 52, y: 80 });
const templatePickerVisible = ref(false);
const shortcutVisible = ref(false);
const stickerVisible = ref(false);
const exportVisible = ref(false);
const presenting = ref(false);
const sourceDrawer = ref(false);
const sourceDrawerText = ref("");
const outlineImportVisible = ref(false);
const outlineImportText = ref("");
const contextMenu = reactive({ visible: false, x: 0, y: 0, items: [] });
const mindEditor = reactive({ visible: false, nodeId: "", tree: null, rows: [] });
const cropState = reactive({ visible: false, nodeId: "" });

let history = createHistory({}, { limit: 80 });
let historyTick = ref(0);
let draftTimer = 0;
let flashTimer = 0;
let draftKey = "";
let draftSourceHash = "";
let initialSource = "";
let lastSourceRef = "";
let lastCommitLabel = "";
let lastCommitAt = 0;
let lastShapeId = "process";
let pendingShapeId = "";
let pendingImageNodeId = "";
let pendingImagePoint = null;

// ---------- 派生数据 ----------
const kindLabel = computed(() => canvasLabelOf(props.kind));
const isDark = computed(() => !!props.dark);
const canUndo = computed(() => {
	historyTick.value;
	return history.canUndo();
});
const canRedo = computed(() => {
	historyTick.value;
	return history.canRedo();
});
const zoomPercent = computed(() => Math.round(viewport.zoom * 100));
const zoomText = computed(() => `${zoomPercent.value}%`);
const emptyScene = { svg: "", width: 0, height: 0, viewBox: "0 0 0 0", bounds: { x: 0, y: 0, w: 0, h: 0 } };
const scene = computed(() => {
	if (!doc.value) return emptyScene;
	try {
		return renderCanvasSvg(props.kind, doc.value, { dark: isDark.value, background: false });
	} catch (err) {
		return emptyScene;
	}
});
const mindmapLayout = computed(() => {
	if (props.kind !== "mindmap" || !doc.value) return { nodes: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } };
	return layoutMindmap(doc.value);
});
const mindmapNodes = computed(() => mindmapLayout.value.nodes);
const sceneBounds = computed(() => {
	if (!doc.value) return { x: 0, y: 0, w: 0, h: 0 };
	if (props.kind === "mindmap") return mindmapLayout.value.bounds;
	return getNodesBounds(doc.value.nodes);
});
// 演示分页：分区节点按坐标排序交给演示组件，没有分区时由组件使用整块画布。
const presentSections = computed(() => {
	if (!doc.value || props.kind !== "board") return [];
	return (doc.value.nodes || [])
		.filter(node => node && node.type === "section" && !node.hidden)
		.map(node => {
			const bounds = getNodeBounds(node);
			return { id: node.id, title: String(node.text ?? ""), x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h };
		});
});

// 场景原点会随内容包围盒移动，同步补偿视口，避免拖拽或编辑时画布整体跳动。
watch(
	() => sceneOrigin().x,
	(next, prev) => {
		if (prev === undefined) return;
		viewport.x += (next - prev) * viewport.zoom;
	},
	{ flush: "sync" }
);
watch(
	() => sceneOrigin().y,
	(next, prev) => {
		if (prev === undefined) return;
		viewport.y += (next - prev) * viewport.zoom;
	},
	{ flush: "sync" }
);

const backgroundSettings = computed(() => doc.value?.background || {});
const gridType = computed(() => {
	if (props.kind === "mindmap") return "dot";
	const value = backgroundSettings.value.grid;
	if (value === "line" || value === "none") return value;
	return value === false ? "none" : "dot";
});
const gridColor = computed(() => String(backgroundSettings.value.gridColor || ""));
const backgroundColor = computed(() => String(backgroundSettings.value.color || ""));
const gridSnapEnabled = computed(() => gridType.value !== "none" && backgroundSettings.value.snap !== false);
const nodeCount = computed(() => (doc.value?.nodes || []).length);
const edgeCount = computed(() => (doc.value?.edges || []).length);
const selectionCount = computed(() => selection.value.length + selectedEdges.value.length);
const selectedNodes = computed(() => {
	if (!doc.value) return [];
	const ids = new Set(selection.value);
	return (doc.value.nodes || []).filter(node => ids.has(node.id));
});
const selectedBounds = computed(() => getNodesBounds(selectedNodes.value));

// 多选时在选中框上方浮出对齐/分布/编组操作条；导图选中节点时显示节点快捷操作。
const selectionToolbar = computed(() => {
	if (!doc.value || !stageRef.value?.worldToScreen) return null;
	if (drag.value || editingText.value) return null;
	if (props.kind === "mindmap") {
		const items = selection.value
			.map(id => mindmapNodes.value.find(node => node.id === id))
			.filter(Boolean);
		if (!items.length) return null;
		let left = Infinity;
		let top = Infinity;
		let right = -Infinity;
		for (const item of items) {
			left = Math.min(left, item.x);
			top = Math.min(top, item.y);
			right = Math.max(right, item.x + item.w);
		}
		const point = stageRef.value.worldToScreen((left + right) / 2, top);
		return { left: point.x, top: Math.max(8, point.y - 42) };
	}
	if (selection.value.length < 2 || !selectedNodes.value.length) return null;
	const bounds = getNodesBounds(selectedNodes.value);
	const point = stageRef.value.worldToScreen(bounds.x + bounds.w / 2, bounds.y);
	return { left: point.x, top: Math.max(8, point.y - 42) };
});
const mindRoot = computed(() => (props.kind === "mindmap" ? doc.value?.root || null : null));
const mindSelection = computed(() => (props.kind === "mindmap" ? selection.value[0] || "" : ""));
const toolHint = computed(() => {
	const hints = {
		select: "选择：点击选中，拖拽移动，空白处框选",
		pan: "抓手：拖拽平移画布",
		pen: "画笔：按住拖动手绘",
		eraser: "橡皮：按住划过删除手绘线条",
		edge: "连线：从节点拖到另一个节点",
		text: "文本：点击创建文本",
		shape: "形状：拖拽绘制，点击使用默认尺寸",
		sticky: "便签：点击创建便签",
		note: "便签：点击创建便签",
		lane: "泳道：拖拽创建泳道",
		section: "分区：点击或拖拽创建分区",
		path: "路径：单击添加锚点，双击完成",
		mindmap: props.kind === "mindmap" ? "导图：拖拽主题调整层级" : "导图：点击插入内嵌导图"
	};
	return hints[tool.value] || "选择工具开始编辑";
});
const draftTimeText = computed(() => (draftBanner.value ? formatTime(draftBanner.value.updatedAt) : ""));

// ---------- 工具函数 ----------
function formatTime(value) {
	if (!value) return "未知时间";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return String(value);
	const pad = num => String(num).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function clampPoint(point) {
	return { x: Number(point?.x) || 0, y: Number(point?.y) || 0 };
}

function viewportCenterWorld() {
	return toWorld({ x: stageSize.w / 2, y: stageSize.h / 2 });
}

// 与 CanvasStage 的坐标原点保持一致：场景左上角内缩 32px。
function sceneOrigin() {
	const bounds = scene.value?.bounds || { x: 0, y: 0 };
	return {
		x: (Number(bounds.x) || 0) - 32,
		y: (Number(bounds.y) || 0) - 32
	};
}

function toWorld(screen) {
	const point = screen || { x: 0, y: 0 };
	const origin = sceneOrigin();
	return {
		x: (point.x - viewport.x) / viewport.zoom + origin.x,
		y: (point.y - viewport.y) / viewport.zoom + origin.y
	};
}

function fromPayloadPoint(payload) {
	if (payload?.point) return clampPoint(payload.point);
	return toWorld(payload?.screen);
}

function nodeFromPayload(node) {
	if (!node) return null;
	if (typeof node === "string") return findNode(doc.value, node);
	if (node.id && doc.value) return findNode(doc.value, node.id) || null;
	return null;
}

function mindIdFromPayload(node) {
	if (!node) return "";
	if (typeof node === "string") return node;
	return String(node.id || node.nodeId || node.node?.id || "");
}

function draftKeyFor(title) {
	return canvasDraftKey({ kind: props.kind, title, sourceHash: draftSourceHash });
}

// ---------- 文档初始化 ----------
function decodeOrTemplate(source) {
	if (!String(source || "").trim()) {
		const list = canvasTemplates(props.kind) || [];
		const picked =
			list.find(item => item.id === (props.initialTemplate || "blank")) ||
			list.find(item => item.id === "blank") ||
			list[0];
		return picked ? { ok: true, doc: picked.create() } : { ok: false, error: "没有可用的画布模板" };
	}
	return decodeCanvasDocument(props.kind, source);
}

function initEditor() {
	const result = decodeOrTemplate(props.source);
	if (!result.ok) {
		error.value = result.error || "画布数据无法解析";
		errorSource.value = String(props.source || "");
		doc.value = null;
		return;
	}
	error.value = "";
	doc.value = result.doc;
	if (props.title) doc.value.title = props.title;
	titleDraft.value = doc.value.title || props.title || kindLabel.value;
	initialSource = String(props.source || "");
	lastSourceRef = initialSource;
	draftSourceHash = hashCanvasSource(initialSource);
	history = createHistory(cloneDoc(doc.value), { limit: 80 });
	historyTick.value += 1;
	dirty.value = false;
	selection.value = props.kind === "mindmap" && doc.value.root ? [doc.value.root.id] : [];
	selectedEdges.value = [];
	draftKey = draftKeyFor(doc.value.title);
	tool.value = "select";
	nextTick(() => {
		measureStage();
		fit();
		checkDraft();
	});
}

function retryParse() {
	const next = String(errorSource.value || "").trim();
	const parsed = next ? decodeCanvasDocument(props.kind, next) : decodeOrTemplate("");
	if (!parsed.ok) {
		error.value = parsed.error || "画布数据无法解析";
		return;
	}
	error.value = "";
	errorSource.value = next;
	doc.value = parsed.doc;
	titleDraft.value = parsed.doc.title || kindLabel.value;
	initialSource = next;
	lastSourceRef = next;
	draftSourceHash = hashCanvasSource(next);
	history = createHistory(cloneDoc(doc.value), { limit: 80 });
	historyTick.value += 1;
	selection.value = props.kind === "mindmap" && parsed.doc.root ? [parsed.doc.root.id] : [];
	selectedEdges.value = [];
	draftKey = draftKeyFor(parsed.doc.title);
	afterChange();
	tool.value = "select";
	nextTick(() => {
		measureStage();
		fit();
	});
}

// ---------- 变更与历史 ----------
function afterChange() {
	dirty.value = true;
	historyTick.value += 1;
	scheduleDraft();
	emitChange();
}

function emitChange() {
	if (!doc.value) return;
	try {
		emit("change", encodeCanvasDocument(props.kind, doc.value));
	} catch (err) {
		// 序列化失败时不影响编辑流程
	}
}

function commit(label, mutator) {
	if (!doc.value) return null;
	const clone = cloneDoc(doc.value);
	const result = mutator ? mutator(clone) : undefined;
	doc.value = clone;
	history.push(clone, label);
	lastCommitLabel = label;
	lastCommitAt = Date.now();
	afterChange();
	return result;
}

// 方向键微移等高频操作：300ms 内同标签合并为一次历史记录。
function commitTransient(label, mutator) {
	if (!doc.value) return;
	const clone = cloneDoc(doc.value);
	mutator(clone);
	doc.value = clone;
	const now = Date.now();
	if (label === lastCommitLabel && now - lastCommitAt < 300) history.replace(clone);
	else history.push(clone, label);
	lastCommitLabel = label;
	lastCommitAt = now;
	afterChange();
}

function undo() {
	const state = history.undo();
	if (!state) return;
	doc.value = state;
	pruneSelection();
	dirty.value = true;
	historyTick.value += 1;
	scheduleDraft();
	emitChange();
}

function redo() {
	const state = history.redo();
	if (!state) return;
	doc.value = state;
	pruneSelection();
	dirty.value = true;
	historyTick.value += 1;
	scheduleDraft();
	emitChange();
}

function pruneSelection() {
	const nodeIds = new Set((doc.value?.nodes || []).map(node => node.id));
	const edgeIds = new Set((doc.value?.edges || []).map(edge => edge.id));
	const floatingIds = new Set((doc.value?.floating || []).map(item => item.id));
	const keepId = id => props.kind === "mindmap"
		? !!findMindNode(doc.value.root, id) || floatingIds.has(id)
		: nodeIds.has(id);
	selection.value = selection.value.filter(keepId);
	selectedEdges.value = selectedEdges.value.filter(id => edgeIds.has(id));
}

function scheduleDraft() {
	if (!doc.value) return;
	window.clearTimeout(draftTimer);
	draftTimer = window.setTimeout(() => {
		if (!doc.value) return;
		try {
			draftKey = draftKeyFor(doc.value.title);
			saveCanvasDraft(draftKey, encodeCanvasDocument(props.kind, doc.value));
		} catch (err) {
			// 草稿写入失败不打断编辑
		}
	}, 600);
}

function checkDraft() {
	const stored = readCanvasDraft(draftKey);
	if (!stored) return;
	if (String(stored.source || "").trim() === initialSource.trim()) {
		clearCanvasDraft(draftKey);
		return;
	}
	draftBanner.value = { source: stored.source, updatedAt: stored.updatedAt, key: draftKey };
}

function restoreDraft() {
	if (!draftBanner.value) return;
	const result = decodeCanvasDocument(props.kind, draftBanner.value.source);
	if (!result.ok) {
		ElMessage.error(result.error || "草稿无法解析");
		return;
	}
	doc.value = result.doc;
	titleDraft.value = result.doc.title || kindLabel.value;
	history = createHistory(cloneDoc(doc.value), { limit: 80 });
	historyTick.value += 1;
	selection.value = props.kind === "mindmap" && result.doc.root ? [result.doc.root.id] : [];
	selectedEdges.value = [];
	dirty.value = true;
	draftKey = draftKeyFor(result.doc.title);
	draftBanner.value = null;
	nextTick(fit);
}

function dismissDraft() {
	if (draftBanner.value?.key) clearCanvasDraft(draftBanner.value.key);
	draftBanner.value = null;
}

function commitTitle() {
	if (!doc.value) return;
	const next = String(titleDraft.value || "").trim();
	if (!next) {
		titleDraft.value = doc.value.title;
		return;
	}
	if (next === doc.value.title) return;
	commit("重命名", draft => {
		draft.title = next;
	});
}

// ---------- 视口 ----------
function measureStage() {
	const host = stageHost.value;
	if (host) {
		const rect = host.getBoundingClientRect();
		stageSize.w = Math.max(1, Math.round(rect.width));
		stageSize.h = Math.max(1, Math.round(rect.height));
	}
	isNarrow.value = typeof window !== "undefined" && window.innerWidth < 900;
}

function fit() {
	const w = stageSize.w || 1000;
	const h = stageSize.h || 700;
	const bounds = sceneBounds.value;
	const bw = Math.max(1, bounds.w || 0);
	const bh = Math.max(1, bounds.h || 0);
	const zoom = clampNumber(Math.min((w - 96) / bw, (h - 96) / bh, 1), ZOOM_MIN, ZOOM_MAX);
	const center = getBoundsCenter(bounds);
	const origin = sceneOrigin();
	viewport.zoom = zoom;
	viewport.x = w / 2 - (center.x - origin.x) * zoom;
	viewport.y = h / 2 - (center.y - origin.y) * zoom;
	userZoomed.value = false;
}

function setZoom(next, anchorScreen) {
	const zoom = clampNumber(next, ZOOM_MIN, ZOOM_MAX);
	const anchor = anchorScreen || { x: stageSize.w / 2, y: stageSize.h / 2 };
	const world = toWorld(anchor);
	const origin = sceneOrigin();
	viewport.zoom = zoom;
	viewport.x = anchor.x - (world.x - origin.x) * zoom;
	viewport.y = anchor.y - (world.y - origin.y) * zoom;
	userZoomed.value = true;
}

function zoomIn() {
	setZoom(viewport.zoom * 1.2);
}

function zoomOut() {
	setZoom(viewport.zoom / 1.2);
}

function zoomReset() {
	setZoom(1);
}

function centerOnWorld(point) {
	if (!point) return;
	const origin = sceneOrigin();
	viewport.x = stageSize.w / 2 - (point.x - origin.x) * viewport.zoom;
	viewport.y = stageSize.h / 2 - (point.y - origin.y) * viewport.zoom;
}

// ---------- 节点构造 ----------
function maxZ(target) {
	return (target?.nodes || []).reduce((max, node) => Math.max(max, Number(node.z) || 0), 0);
}

function themeTextColor() {
	return isDark.value ? "#e6e8eb" : "#1f2329";
}

function buildNode(partial = {}) {
	const type = partial.type || "shape";
	const fallbackShape =
		type === "text"
			? "text"
			: type === "sticky"
				? "sticky"
				: type === "image"
					? "image"
					: type === "lane"
						? "lane"
						: type === "section"
							? "section"
							: type === "mindmap"
							? "mindmap"
							: type === "pen"
								? "pen"
								: type === "path"
									? "path"
									: type === "group"
										? "group"
										: "roundRect";
	const node = {
		id: partial.id || createId("n"),
		type,
		shape: partial.shape || fallbackShape,
		x: Number(partial.x) || 0,
		y: Number(partial.y) || 0,
		w: Math.max(1, Number(partial.w) || 160),
		h: Math.max(1, Number(partial.h) || 80),
		rotation: Number(partial.rotation) || 0,
		text: String(partial.text ?? ""),
		style: { ...DEFAULT_NODE_STYLE, ...(partial.style || {}) },
		link: partial.link || "",
		locked: !!partial.locked,
		hidden: !!partial.hidden,
		z: Number.isFinite(partial.z) ? partial.z : 0,
		parentId: partial.parentId || null
	};
	if (type === "pen" || type === "path") node.points = Array.isArray(partial.points) ? partial.points : [];
	if (type === "path") {
		node.closed = !!partial.closed;
		node.smooth = true;
	}
	if (type === "image") node.src = partial.src || "";
	if (type === "lane") node.orientation = partial.orientation === "vertical" ? "vertical" : "horizontal";
	if (type === "mindmap") {
		node.mindmap = partial.mindmap || {
			root: createMindNode("中心主题"),
			layout: "right",
			theme: "default",
			lineStyle: "curve"
		};
	}
	return node;
}

function shapeGroups() {
	return props.kind === "flowchart" ? FLOWCHART_SHAPES : BOARD_SHAPES;
}

function shapeItem(id) {
	for (const group of shapeGroups()) {
		const found = (group.items || []).find(item => item.id === id);
		if (found) return found;
	}
	return null;
}

const LANE_SHAPE_IDS = new Set(["laneH", "laneV", "swimlane-horizontal", "swimlane-vertical"]);

function isLaneShape(id) {
	return LANE_SHAPE_IDS.has(id);
}

function laneOrientationOf(id) {
	return id === "laneV" || id === "swimlane-vertical" ? "vertical" : "horizontal";
}

function defaultShapeId() {
	return props.kind === "flowchart" ? lastShapeId : "roundRect";
}

function shapeDefaultStyle() {
	if (props.kind === "flowchart") return { fill: "#e8f3ff", stroke: "#3370ff" };
	return { fill: "#ffffff", stroke: "#c9d1cc" };
}

// 手绘颜色/粗细优先沿用当前选中节点的样式。
function currentPenStyle() {
	const node = selectedNodes.value[0];
	return {
		color: node?.style?.stroke || penColor.value,
		width: Number(node?.style?.strokeWidth) || penWidth.value
	};
}

// ---------- 选择 ----------
function selectNode(id) {
	if (!id) return;
	selection.value = [id];
	selectedEdges.value = [];
}

function setSelection(ids) {
	selection.value = ids;
	selectedEdges.value = [];
	if (props.kind === "mindmap") {
		const item = mindmapNodes.value.find(node => node.id === ids[0]);
		if (item) centerOnWorld({ x: item.x + item.w / 2, y: item.y + item.h / 2 });
	}
}

function clearSelection() {
	selection.value = [];
	selectedEdges.value = [];
}

function payloadScreen(payload, point) {
	if (payload?.screen) return payload.screen;
	if (stageRef.value?.worldToScreen) {
		try {
			return stageRef.value.worldToScreen(point.x, point.y);
		} catch (err) {
			// 忽略组件未就绪
		}
	}
	return { x: (point.x - sceneOrigin().x) * viewport.zoom + viewport.x, y: (point.y - sceneOrigin().y) * viewport.zoom + viewport.y };
}

function detectHandle(node, point) {
	// 画笔/路径使用顶点手柄编辑，跳过缩放手柄检测。
	if (node && (node.type === "pen" || node.type === "path")) return "";
	const box = getNodeBounds(node);
	const tolerance = 9 / viewport.zoom;
	const handles = {
		nw: { x: box.x, y: box.y },
		n: { x: box.x + box.w / 2, y: box.y },
		ne: { x: box.x + box.w, y: box.y },
		w: { x: box.x, y: box.y + box.h / 2 },
		e: { x: box.x + box.w, y: box.y + box.h / 2 },
		sw: { x: box.x, y: box.y + box.h },
		s: { x: box.x + box.w / 2, y: box.y + box.h },
		se: { x: box.x + box.w, y: box.y + box.h },
		rotate: { x: box.x + box.w / 2, y: box.y - 26 / viewport.zoom }
	};
	for (const name of Object.keys(handles)) {
		if (distance(handles[name], point) <= tolerance) return name;
	}
	return "";
}

function normalizeHandle(handle) {
	if (!handle) return "";
	if (typeof handle === "string") return handle;
	return String(handle.id || handle.name || handle.dir || handle.type || "");
}

function nearestAnchor(node, point) {
	const anchors = ["n", "e", "s", "w", "ne", "se", "sw", "nw"];
	let best = "auto";
	let bestDistance = Infinity;
	for (const anchor of anchors) {
		const current = anchorPoint(node, anchor);
		const dist = distance(current, point);
		if (dist < bestDistance) {
			bestDistance = dist;
			best = anchor;
		}
	}
	return best;
}

// ---------- 指针状态机 ----------
function onPointerDown(payload) {
	if (!doc.value || error.value) return;
	const event = payload?.event;
	if (!event) return;
	contextMenu.visible = false;
	stickerVisible.value = false;
	if (tool.value === "path" && pathDraft.value) {
		// 路径绘制中优先处理锚点
		if (event.button === 0) addPathPoint(fromPayloadPoint(payload));
		return;
	}
	if (event.button === 1 || spacePressed.value || tool.value === "pan" || tool.value === "hand") {
		startPan(payload);
		return;
	}
	if (event.button !== 0) return;
	const point = fromPayloadPoint(payload);
	const node = nodeFromPayload(payload.node);
	if (props.kind === "mindmap") {
		onMindDown(payload, point);
		return;
	}
	if (tool.value === "select") return onSelectDown(payload, point, node);
	if (tool.value === "shape" || tool.value === "lane") {
		if (node) {
			selection.value = [node.id];
			selectedEdges.value = [];
			return startMove(payload, point, node);
		}
		return placeShapeAt(point, tool.value);
	}
	if (tool.value === "section") return startSectionCreate(payload, point);
	if (tool.value === "text") return createTextAt(point, "text");
	if (tool.value === "sticky" || tool.value === "note") return createTextAt(point, "sticky");
	if (tool.value === "pen") return startPen(point);
	if (tool.value === "eraser") return startErase(payload, node);
	if (tool.value === "edge") return startConnect(payload, node, point, payload.anchor);
	if (tool.value === "mindmap") {
		if (props.kind === "board") createMindmapNode(point);
	}
}

function onSelectDown(payload, point, node) {
	const handle = normalizeHandle(payload.handle);
	// Alt 拖拽已选中节点：复制副本并拖动副本，原对象留在原位（优先于缩放/旋转手柄）。
	if (node && payload.event?.altKey && selection.value.includes(node.id)) {
		return startAltCopyMove(payload, point);
	}
	if (handle) {
		if (handle === "rotate") return startRotate(point);
		return startResize(payload, point, handle);
	}
	if (payload.radiusControl && node) {
		return startRadius(payload, point, node);
	}
	if (payload.pathVertex) {
		return startPathVertexDrag(payload, point, payload.pathVertex);
	}
	if (payload.edgeControl) {
		return startEdgeControlDrag(payload, point, payload.edgeControl);
	}
	if (payload.anchor && node) {
		return startConnect(payload, node, point, payload.anchor);
	}
	if (selection.value.length === 1 && node && node.id === selection.value[0]) {
		const detected = detectHandle(node, point);
		if (detected) return detected === "rotate" ? startRotate(point) : startResize(payload, point, detected);
	}
	if (node) {
		if (payload.event?.shiftKey) {
			selection.value = selection.value.includes(node.id)
				? selection.value.filter(id => id !== node.id)
				: [...selection.value, node.id];
			return;
		}
		if (!selection.value.includes(node.id)) selection.value = [node.id];
		selectedEdges.value = [];
		return startMove(payload, point, node);
	}
	const edge = payload.edge ? (typeof payload.edge === "string" ? findEdge(doc.value, payload.edge) : payload.edge) : null;
	if (edge) {
		const previousSelection = selection.value.slice();
		const previousEdges = selectedEdges.value.slice();
		selectedEdges.value = [edge.id];
		selection.value = [];
		if (payload.event?.altKey) return startAltEdgeCopy(payload, point, edge, previousSelection, previousEdges);
		return startEdgeBodyDrag(payload, point, edge);
	}
	startMarquee(payload, point);
}

function startPan(payload) {
	drag.value = {
		mode: "pan",
		startScreen: { ...payloadScreen(payload, fromPayloadPoint(payload)) },
		startViewport: { x: viewport.x, y: viewport.y }
	};
}

function startMove(payload, point, node) {
	const ids = collectMovingIds(selection.value);
	const starts = new Map();
	for (const item of doc.value.nodes || []) {
		if (!ids.includes(item.id)) continue;
		starts.set(item.id, { x: item.x, y: item.y, w: item.w, h: item.h, visual: getNodeVisualBounds(item) });
	}
	drag.value = {
		mode: "move",
		nodeId: node.id,
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		starts,
		moved: false,
		baseDoc: cloneDoc(doc.value)
	};
}

// Alt 拖拽复制：先复制选中节点（含内部连线）到临时文档，再复用移动逻辑拖动副本。
function startAltCopyMove(payload, point) {
	if (!doc.value) return;
	const originalSelection = selection.value.slice();
	const originalEdges = selectedEdges.value.slice();
	const baseDoc = cloneDoc(doc.value);
	// 全部锁定时不复制，避免产生无法拖动的重叠副本。
	if (!originalSelection.some(id => !findNode(baseDoc, id)?.locked)) return;
	const draft = cloneDoc(doc.value);
	const result = duplicateSelection(draft, originalSelection, originalEdges, 0);
	if (!result.nodeIds.length) return;
	doc.value = draft;
	const starts = new Map();
	for (const item of draft.nodes || []) {
		if (!result.nodeIds.includes(item.id)) continue;
		starts.set(item.id, { x: item.x, y: item.y, w: item.w, h: item.h, visual: getNodeVisualBounds(item) });
	}
	selection.value = result.nodeIds;
	selectedEdges.value = result.edgeIds;
	drag.value = {
		mode: "move-copy",
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		starts,
		moved: false,
		baseDoc,
		originalSelection,
		originalEdges
	};
}

// 泳道/编组移动时，其子节点需要一起移动。
function collectMovingIds(ids) {
	const set = new Set(ids || []);
	let changed = true;
	while (changed) {
		changed = false;
		for (const node of doc.value?.nodes || []) {
			if (node.parentId && set.has(node.parentId) && !set.has(node.id)) {
				set.add(node.id);
				changed = true;
			}
		}
	}
	return [...set];
}

function startResize(payload, point, handle) {
	const node = findNode(doc.value, selection.value[0]);
	if (!node) return;
	drag.value = {
		mode: "resize",
		nodeId: node.id,
		handle,
		startRect: getNodeBounds(node),
		startScreen: { ...payloadScreen(payload, point) },
		moved: false,
		baseDoc: cloneDoc(doc.value)
	};
}

// 圆角手柄：沿左上角对角方向拖动，实时更新 style.radius，松手统一提交。
function startRadius(payload, point, node) {
	const target = node || findNode(doc.value, payload?.node?.id);
	if (!target) return;
	const bounds = getNodeBounds(target);
	drag.value = {
		mode: "radius",
		nodeId: target.id,
		startRadius: Number(target.style?.radius) || 0,
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		maxRadius: Math.min(bounds.w, bounds.h) / 2,
		moved: false,
		baseDoc: cloneDoc(doc.value)
	};
}

// 路径顶点拖拽：实时改写点坐标，松手统一提交一次历史。
function startPathVertexDrag(payload, point, vertex) {
	const node = findNode(doc.value, vertex?.nodeId);
	if (!node || !Array.isArray(node.points) || !Array.isArray(node.points[vertex?.index])) return;
	selection.value = [node.id];
	selectedEdges.value = [];
	drag.value = {
		mode: "path-vertex",
		nodeId: node.id,
		index: vertex.index,
		offsetX: Number(node.x) || 0,
		offsetY: Number(node.y) || 0,
		startScreen: { ...payloadScreen(payload, point) },
		moved: false,
		baseDoc: cloneDoc(doc.value)
	};
}

// 点数据为节点局部坐标，保留 1 位小数与手绘创建时一致。
function roundPathValue(value) {
	return Math.round((Number(value) || 0) * 10) / 10;
}

function startRotate(point) {
	const node = findNode(doc.value, selection.value[0]);
	if (!node) return;
	const center = getBoundsCenter(getNodeBounds(node));
	drag.value = {
		mode: "rotate",
		nodeId: node.id,
		center,
		startAngle: (Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI,
		startRotation: Number(node.rotation) || 0,
		moved: false,
		baseDoc: cloneDoc(doc.value)
	};
}

function startMarquee(payload, point) {
	drag.value = {
		mode: "marquee",
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		additive: !!payload.event?.shiftKey,
		baseSelection: selection.value.slice(),
		moved: false
	};
	marquee.value = { x: point.x, y: point.y, w: 0, h: 0 };
}

// 放置形状：优先使用形状库/工具条选中的形状，放置一次后自动回到选择工具。
function placeShapeAt(point, type, override) {
	const forceLane = type === "lane";
	const pending = override?.id || pendingShapeId;
	const shape = forceLane ? (pending && isLaneShape(pending) ? pending : "laneH") : pending || defaultShapeId();
	pendingShapeId = "";
	const lane = forceLane || isLaneShape(shape);
	const sticky = shape === "sticky";
	const item = override?.w ? { w: Number(override.w) || 160, h: Number(override.h) || 80 } : shapeItem(shape) || (lane ? { w: 480, h: 180 } : { w: 160, h: 80 });
	if (props.kind === "flowchart" && !lane && shape) lastShapeId = shape;
	const left = point.x - item.w / 2;
	const top = point.y - item.h / 2;
	const node = buildNode({
		type: lane ? "lane" : sticky ? "sticky" : "shape",
		shape,
		orientation: laneOrientationOf(shape),
		x: gridSnapEnabled.value ? snapToGrid(left, GRID_SIZE) : Math.round(left),
		y: gridSnapEnabled.value ? snapToGrid(top, GRID_SIZE) : Math.round(top),
		w: item.w,
		h: item.h,
		style: lane
			? { fill: "#f7f8fa", stroke: "#d9dedb", radius: 6 }
			: sticky
				? { fill: STICKY_COLORS[0], stroke: "#e8d9a8" }
				: shapeDefaultStyle()
	});
	node.z = maxZ(doc.value) + 1;
	node.text = "";
	commit(lane ? "插入泳道" : "插入形状", draft => {
		draft.nodes.push(node);
		if (lane) {
			sendToBack(draft, [node.id]);
			assignLaneMembership(draft);
		}
	});
	selection.value = [node.id];
	selectedEdges.value = [];
	tool.value = "select";
}

// 分区：点击使用默认尺寸，拖拽则按框选范围创建；创建后置底并自动选中。
function startSectionCreate(payload, point) {
	drag.value = {
		mode: "section",
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		moved: false
	};
	marquee.value = { x: point.x, y: point.y, w: 0, h: 0 };
}

function finishSectionCreate(current, point) {
	const rect = current.moved
		? normalizeRect(current.startWorld, point)
		: { x: point.x - 260, y: point.y - 180, w: 520, h: 360 };
	if (gridSnapEnabled.value) {
		rect.x = snapToGrid(rect.x, GRID_SIZE);
		rect.y = snapToGrid(rect.y, GRID_SIZE);
	}
	marquee.value = null;
	drag.value = null;
	createSection(rect);
}

function createSection(rect) {
	let created = null;
	commit("插入分区", draft => {
		created = buildNode({
			type: "section",
			shape: "section",
			x: Math.round(rect.x),
			y: Math.round(rect.y),
			w: Math.max(120, Math.round(rect.w)),
			h: Math.max(80, Math.round(rect.h)),
			text: "",
			z: 0,
			style: { fill: "#eef3ff", stroke: "#a9bde0", strokeWidth: 1.5, strokeStyle: "dashed", radius: 10 }
		});
		draft.nodes.push(created);
		sendToBack(draft, [created.id]);
		assignSectionMembership(draft, created.id);
	});
	if (created) {
		selection.value = [created.id];
		selectedEdges.value = [];
	}
	tool.value = "select";
}

function startPen(point) {
	const pen = currentPenStyle();
	drag.value = {
		mode: "pen",
		points: [[point.x, point.y]],
		pen,
		startWorld: { ...point },
		moved: false
	};
	drawPreview.value = { type: "pen", points: drag.value.points, closed: false, color: pen.color, width: pen.width };
}

function startConnect(payload, node, point, anchorHint) {
	if (!node || node.type === "section") return;
	const anchor = anchorHint || nearestAnchor(node, point);
	connectPreview.value = { from: anchorPoint(node, anchor), to: { ...point } };
	drag.value = {
		mode: "connect",
		fromId: node.id,
		anchor,
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		moved: false
	};
}

function startEdgeControlDrag(payload, point, control) {
	const edge = findEdge(doc.value, control?.edgeId);
	if (!edge) return;
	selectedEdges.value = [edge.id];
	selection.value = [];
	const base = {
		edgeId: edge.id,
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		moved: false,
		baseDoc: cloneDoc(doc.value)
	};
	if (control.kind === "waypoint") {
		drag.value = { ...base, mode: "edge-waypoint", index: control.index };
		return;
	}
	drag.value = { ...base, mode: "edge-end", end: control.kind === "to" ? "to" : "from", targetNodeId: null };
}

// 拖动连线主体时在落点插入折点，实现语雀式路径微调。
function startEdgeBodyDrag(payload, point, edge) {
	if (!edge) return;
	drag.value = {
		mode: "edge-body",
		edgeId: edge.id,
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		moved: false,
		index: -1,
		baseDoc: cloneDoc(doc.value)
	};
}

// Alt 拖拽连线：复制一条端点不变的连线并拖动副本，原连线保留。
function startAltEdgeCopy(payload, point, edge, previousSelection, previousEdges) {
	if (!doc.value || !edge) return;
	const baseDoc = cloneDoc(doc.value);
	const draft = cloneDoc(doc.value);
	const used = new Set((draft.edges || []).map(item => item?.id));
	let id = createId("e");
	while (used.has(id) || findNode(draft, id)) id = createId("e");
	const copy = JSON.parse(JSON.stringify(edge));
	copy.id = id;
	draft.edges.push(copy);
	doc.value = draft;
	selectedEdges.value = [copy.id];
	selection.value = [];
	drag.value = {
		mode: "edge-body",
		edgeId: copy.id,
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		moved: false,
		index: -1,
		baseDoc,
		altCopy: true,
		originalSelection: previousSelection,
		originalEdges: previousEdges
	};
}

// ---------- 拖拽到画布边缘自动平移 ----------
function stopAutoPan() {
	autoPanVector = { x: 0, y: 0 };
	if (autoPanFrame) cancelAnimationFrame(autoPanFrame);
	autoPanFrame = 0;
}

function maybeAutoPan(payload) {
	const rect = stageRef.value?.stageRect?.();
	const screen = payload?.screen;
	if (!rect || !screen) {
		stopAutoPan();
		return;
	}
	const margin = 36;
	let dx = 0;
	let dy = 0;
	if (screen.x < margin) dx = -Math.ceil(((margin - screen.x) / margin) * 14);
	else if (screen.x > rect.width - margin) dx = Math.ceil(((screen.x - (rect.width - margin)) / margin) * 14);
	if (screen.y < margin) dy = -Math.ceil(((margin - screen.y) / margin) * 14);
	else if (screen.y > rect.height - margin) dy = Math.ceil(((screen.y - (rect.height - margin)) / margin) * 14);
	autoPanVector = {
		x: Math.max(-18, Math.min(18, dx)),
		y: Math.max(-18, Math.min(18, dy))
	};
	if (!autoPanVector.x && !autoPanVector.y) {
		stopAutoPan();
		return;
	}
	if (!autoPanFrame) autoPanFrame = requestAnimationFrame(runAutoPan);
}

function runAutoPan() {
	autoPanFrame = 0;
	const vector = autoPanVector;
	if (!vector.x && !vector.y) return;
	const current = drag.value;
	if (!current) {
		stopAutoPan();
		return;
	}
	const zoom = Number(viewport.zoom) || 1;
	viewport.x -= vector.x;
	viewport.y -= vector.y;
	const world = lastPointerClient && typeof stageRef.value?.screenToWorld === "function"
		? stageRef.value.screenToWorld(lastPointerClient.x, lastPointerClient.y)
		: null;
	if (current && world) {
		const dx = vector.x / zoom;
		const dy = vector.y / zoom;
		switch (current.mode) {
			case "move":
			case "move-copy":
				// 平移画布后同步补偿起点，让节点保持跟随指针。
				current.startWorld.x += dx;
				current.startWorld.y += dy;
				applyMove(current, { screen: lastPointerScreen || { x: 0, y: 0 }, event: { shiftKey: lastShiftKey, altKey: current.mode === "move-copy" } }, world);
				break;
			case "marquee":
				marquee.value = normalizeRect(current.startWorld, world);
				current.moved = true;
				break;
			case "connect":
				if (connectPreview.value) connectPreview.value = { from: connectPreview.value.from, to: { ...world } };
				break;
			case "edge-end": {
				const edge = findEdge(doc.value, current.edgeId);
				if (!edge) break;
				const target = findNodeAtPoint(world);
				const otherId = current.end === "from" ? edge.to?.nodeId : edge.from?.nodeId;
				if (target && target.id !== otherId) {
					edge[current.end] = { nodeId: target.id, anchor: nearestAnchor(target, world) };
					current.targetNodeId = target.id;
					current.moved = true;
				}
				break;
			}
			case "edge-waypoint":
			case "edge-body": {
				const edge = findEdge(doc.value, current.edgeId);
				const list = edge ? edgeWaypoints(edge) : [];
				if (list[current.index]) {
					list[current.index] = { x: Math.round(world.x), y: Math.round(world.y) };
					edge.waypoints = list;
					current.moved = true;
				}
				break;
			}
			case "mindmap":
				current.moved = true;
				dropHint.value = computeMindDrop(current, world);
				break;
			case "mindmap-float": {
				const item = (doc.value?.floating || []).find(entry => entry.id === current.nodeId);
				if (item) {
					item.x = Math.round(current.startX + (world.x - current.startWorld.x));
					item.y = Math.round(current.startY + (world.y - current.startWorld.y));
					current.moved = true;
				}
				break;
			}
			default:
				break;
		}
	}
	autoPanFrame = requestAnimationFrame(runAutoPan);
}

function onPointerMove(payload) {
	if (!doc.value) return;
	const point = fromPayloadPoint(payload);
	const current = drag.value;
	if (payload?.event) {
		lastPointerClient = { x: payload.event.clientX, y: payload.event.clientY };
		lastShiftKey = !!payload.event.shiftKey;
	}
	if (payload?.screen) lastPointerScreen = payload.screen;
	if (!current) {
		if (props.kind === "mindmap") {
			const id = mindIdFromPayload(payload.node);
			hover.value = id ? { nodeId: id, anchor: payload.anchor || null, edgeId: null } : null;
		} else {
			const node = nodeFromPayload(payload.node);
			const edge = payload.edge ? (typeof payload.edge === "string" ? findEdge(doc.value, payload.edge) : payload.edge) : null;
			hover.value = node
				? { nodeId: node.id, anchor: payload.anchor || null, edgeId: edge?.id || null }
				: edge
					? { nodeId: null, anchor: null, edgeId: edge.id }
					: null;
		}
		return;
	}
	hover.value = null;
	if (["move", "move-copy", "marquee", "section", "connect", "edge-end", "edge-waypoint", "edge-body", "mindmap", "mindmap-float"].includes(current.mode)) maybeAutoPan(payload);
	switch (current.mode) {
		case "pan": {
			const screen = payloadScreen(payload, point);
			viewport.x = current.startViewport.x + (screen.x - current.startScreen.x);
			viewport.y = current.startViewport.y + (screen.y - current.startScreen.y);
			break;
		}
		case "marquee": {
			const rect = normalizeRect(current.startWorld, point);
			marquee.value = rect;
			const screen = payloadScreen(payload, point);
			if (Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) > 3) current.moved = true;
			break;
		}
		case "section": {
			const rect = normalizeRect(current.startWorld, point);
			marquee.value = rect;
			const screen = payloadScreen(payload, point);
			if (Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) > 3) current.moved = true;
			break;
		}
		case "move":
		case "move-copy": {
			applyMove(current, payload, point);
			break;
		}
		case "resize": {
			const node = findNode(doc.value, current.nodeId);
			if (!node) break;
			const resizePoint = gridSnapEnabled.value
				? { x: snapToGrid(point.x, GRID_SIZE), y: snapToGrid(point.y, GRID_SIZE) }
				: point;
			const next = resizeRect(current.startRect, current.handle, resizePoint, !!payload.event?.shiftKey);
			node.x = next.x;
			node.y = next.y;
			node.w = next.w;
			node.h = next.h;
			current.moved = true;
			break;
		}
		case "radius": {
			const node = findNode(doc.value, current.nodeId);
			if (!node) break;
			const screen = payloadScreen(payload, point);
			if (!current.moved) {
				if (Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) < 3) break;
				current.moved = true;
			}
			const delta = (point.x - current.startWorld.x + point.y - current.startWorld.y) / 2;
			node.style.radius = Math.round(clampNumber(current.startRadius + delta, 0, current.maxRadius));
			break;
		}
		case "path-vertex": {
			const node = findNode(doc.value, current.nodeId);
			if (!node || !Array.isArray(node.points) || !node.points[current.index]) break;
			const screen = payloadScreen(payload, point);
			if (!current.moved) {
				if (Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) < 3) break;
				current.moved = true;
			}
			node.points[current.index] = [
				roundPathValue(point.x - current.offsetX),
				roundPathValue(point.y - current.offsetY)
			];
			break;
		}
		case "rotate": {
			const node = findNode(doc.value, current.nodeId);
			if (!node) break;
			const angle = (Math.atan2(point.y - current.center.y, point.x - current.center.x) * 180) / Math.PI;
			const next = ((current.startRotation + angle - current.startAngle) % 360 + 360) % 360;
			node.rotation = Math.round(next * 10) / 10;
			current.moved = true;
			break;
		}
		case "pen": {
			const last = current.points[current.points.length - 1];
			const threshold = 2 / viewport.zoom;
			if (!last || Math.hypot(point.x - last[0], point.y - last[1]) >= threshold) {
				current.points.push([point.x, point.y]);
				current.moved = true;
				drawPreview.value = {
					type: "pen",
					points: current.points,
					closed: false,
					color: current.pen?.color,
					width: current.pen?.width
				};
			}
			break;
		}
		case "erase": {
			eraseAt(findNodeAtPoint(point));
			break;
		}
		case "connect": {
			const preview = connectPreview.value;
			if (preview) {
				const target = nodeFromPayload(payload.node) || findNodeAtPoint(point);
				const snap = target && target.id !== current.fromId ? anchorPoint(target, nearestAnchor(target, point)) : null;
				connectPreview.value = { from: preview.from, to: snap ? { ...snap } : { ...point } };
			}
			current.moved = true;
			break;
		}
		case "edge-end": {
			const edge = findEdge(doc.value, current.edgeId);
			if (!edge) break;
			const target = nodeFromPayload(payload.node) || findNodeAtPoint(point);
			const otherId = current.end === "from" ? edge.to?.nodeId : edge.from?.nodeId;
			if (target && target.type !== "section" && target.id !== otherId) {
				edge[current.end] = { nodeId: target.id, anchor: nearestAnchor(target, point) };
				current.targetNodeId = target.id;
				current.moved = true;
			} else {
				const baseEdge = findEdge(current.baseDoc, current.edgeId);
				if (baseEdge && baseEdge[current.end]) edge[current.end] = { ...baseEdge[current.end] };
				current.targetNodeId = null;
				current.moved = false;
			}
			break;
		}
		case "edge-waypoint": {
			const edge = findEdge(doc.value, current.edgeId);
			if (!edge) break;
			const list = edgeWaypoints(edge);
			if (!list[current.index]) break;
			list[current.index] = { x: Math.round(point.x), y: Math.round(point.y) };
			edge.waypoints = list;
			current.moved = true;
			break;
		}
		case "edge-body": {
			const edge = findEdge(doc.value, current.edgeId);
			if (!edge) break;
			const screen = payloadScreen(payload, point);
			if (!current.moved) {
				if (Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) < 3) break;
				const nearest = nearestEdgeSegment(doc.value, edge, current.startWorld);
				current.index = insertEdgeWaypoint(edge, nearest ? nearest.index : edgeWaypoints(edge).length, { x: current.startWorld.x, y: current.startWorld.y });
				current.moved = true;
			}
			const list = edgeWaypoints(edge);
			if (list[current.index]) list[current.index] = { x: Math.round(point.x), y: Math.round(point.y) };
			edge.waypoints = list;
			break;
		}
		case "mindmap-float": {
			const item = (doc.value?.floating || []).find(entry => entry.id === current.nodeId);
			if (!item) break;
			if (!current.moved) {
				const screen = payloadScreen(payload, point);
				if (Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) < 3) break;
				current.moved = true;
			}
			item.x = Math.round(current.startX + (point.x - current.startWorld.x));
			item.y = Math.round(current.startY + (point.y - current.startWorld.y));
			break;
		}
		case "mindmap": {
			updateMindDrop(current, payload, point);
			break;
		}
		default:
			break;
	}
}

function applyMove(current, payload, point) {
	let dx = point.x - current.startWorld.x;
	let dy = point.y - current.startWorld.y;
	const screen = payloadScreen(payload, point);
	if (!current.moved) {
		if (Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) < 3) return;
		current.moved = true;
	}
	const movingIds = new Set(current.starts.keys());
	let bounds = { x: Infinity, y: Infinity, w: 0, h: 0 };
	let maxRight = -Infinity;
	let maxBottom = -Infinity;
	for (const [id, start] of current.starts) {
		const visual = start.visual || { x: start.x, y: start.y, w: start.w, h: start.h };
		bounds.x = Math.min(bounds.x, visual.x + dx);
		bounds.y = Math.min(bounds.y, visual.y + dy);
		maxRight = Math.max(maxRight, visual.x + dx + visual.w);
		maxBottom = Math.max(maxBottom, visual.y + dy + visual.h);
	}
	if (bounds.x === Infinity) return;
	bounds.w = maxRight - bounds.x;
	bounds.h = maxBottom - bounds.y;
	guides.value = [];
	if (!payload.event?.altKey) {
		const others = (doc.value.nodes || [])
			.filter(node => !movingIds.has(node.id) && !node.hidden)
			.map(node => getNodeBounds(node));
		const snap = computeSnap(bounds, others, {
			grid: gridSnapEnabled.value && !payload.event?.shiftKey,
			gridSize: GRID_SIZE,
			threshold: 6 / viewport.zoom
		});
		dx += snap.dx;
		dy += snap.dy;
		guides.value = snap.guides;
	}
	if (payload.event?.shiftKey) {
		if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
		else dx = 0;
	}
	for (const [id, start] of current.starts) {
		const node = findNode(doc.value, id);
		if (!node || node.locked) continue;
		node.x = start.x + dx;
		node.y = start.y + dy;
	}
}

function onPointerUp(payload) {
	stopAutoPan();
	const current = drag.value;
	if (!current) return;
	const point = fromPayloadPoint(payload);
	switch (current.mode) {
		case "pan":
			drag.value = null;
			break;
		case "marquee":
			finishMarquee(current);
			break;
		case "section":
			finishSectionCreate(current, point);
			break;
		case "move":
			if (current.moved) commit("移动");
			guides.value = [];
			drag.value = null;
			break;
		case "move-copy":
			// 副本已随拖动落在临时文档中，松手只提交一次历史。
			if (current.moved) {
				commit("复制并移动");
			} else {
				doc.value = current.baseDoc;
				restoreAltOriginal(current);
			}
			guides.value = [];
			drag.value = null;
			break;
		case "resize":
			if (current.moved) commit("缩放");
			drag.value = null;
			break;
		case "radius":
			if (current.moved) commit("调整圆角");
			drag.value = null;
			break;
		case "path-vertex":
			if (current.moved) commit("编辑路径");
			drag.value = null;
			break;
		case "rotate":
			if (current.moved) commit("旋转");
			drag.value = null;
			break;
		case "pen":
			finishPen(current);
			break;
		case "erase":
			if (current.erased.size) commit("擦除");
			drag.value = null;
			break;
		case "connect":
			finishConnect(payload, point);
			break;
		case "edge-end":
			if (current.moved) commit("重连连线");
			drag.value = null;
			break;
		case "edge-waypoint":
			if (current.moved) commit("调整折点");
			drag.value = null;
			break;
		case "edge-body":
			if (current.moved) commit(current.altCopy ? "复制并移动" : "调整连线");
			else if (current.altCopy) {
				doc.value = current.baseDoc;
				restoreAltOriginal(current);
			}
			drag.value = null;
			break;
		case "mindmap-float":
			if (current.moved) commit("移动自由主题");
			drag.value = null;
			break;
		case "mindmap":
			finishMindDrag(current);
			break;
		default:
			drag.value = null;
			break;
	}
}

function finishMarquee(current) {
	if (!current.moved) {
		if (!current.additive) clearSelection();
	}
	else {
		const rect = marquee.value || { x: 0, y: 0, w: 0, h: 0 };
		const ids = props.kind === "mindmap"
			? mindmapNodesInRect(rect).map(item => item.id)
			: nodesInRect(doc.value, rect).map(node => node.id);
		selection.value = current.additive ? [...new Set([...current.baseSelection, ...ids])] : ids;
		selectedEdges.value = [];
	}
	marquee.value = null;
	drag.value = null;
}

function finishPen(current) {
	drawPreview.value = null;
	drag.value = null;
	if (current.points.length < 2) return;
	const pen = currentPenStyle();
	const style = {
		stroke: pen.color,
		strokeWidth: pen.width,
		fill: "none"
	};
	const node = buildNode({
		type: "pen",
		points: current.points.map(point => [Math.round(point[0] * 10) / 10, Math.round(point[1] * 10) / 10]),
		style,
		z: maxZ(doc.value) + 1,
		x: 0,
		y: 0,
		w: 1,
		h: 1
	});
	doc.value.nodes.push(node);
	selection.value = [node.id];
	selectedEdges.value = [];
	commit("自由绘制");
}

function finishConnect(payload, point) {
	const current = drag.value;
	drag.value = null;
	connectPreview.value = null;
	if (!current) return;
	const target = nodeFromPayload(payload.node) || findNodeAtPoint(point);
	if (!target || target.type === "section" || target.id === current.fromId) return;
	const duplicated = (doc.value?.edges || []).find(edge =>
		(edge.from?.nodeId === current.fromId && edge.to?.nodeId === target.id) ||
		(edge.from?.nodeId === target.id && edge.to?.nodeId === current.fromId));
	if (duplicated) {
		selection.value = [];
		selectedEdges.value = [duplicated.id];
		return;
	}
	let created = null;
	commit("添加连线", draft => {
		created = addEdge(draft, {
			from: { nodeId: current.fromId, anchor: current.anchor },
			to: { nodeId: target.id, anchor: nearestAnchor(target, point) },
			type: props.kind === "flowchart" ? "elbow" : "curve",
			arrowStart: "none",
			arrowEnd: "arrow"
		});
	});
	if (created) {
		selection.value = [];
		selectedEdges.value = [created.id];
	}
}

function findNodeAtPoint(point) {
	const list = (doc.value?.nodes || []).filter(node => !node.hidden).sort((a, b) => (b.z || 0) - (a.z || 0));
	return list.find(node => pointInRect(point, getNodeBounds(node))) || null;
}

// 橡皮擦：按下即擦除，拖动途中继续命中；松手时统一提交一次历史。
function startErase(payload, node) {
	drag.value = { mode: "erase", erased: new Set(), baseDoc: cloneDoc(doc.value) };
	eraseAt(node || findNodeAtPoint(fromPayloadPoint(payload)));
}

function eraseAt(target) {
	if (!target || (target.type !== "pen" && target.type !== "path")) return;
	const current = drag.value;
	if (current?.erased?.has(target.id)) return;
	removeSelection(doc.value, [target.id], []);
	if (current?.erased) current.erased.add(target.id);
	selection.value = selection.value.filter(id => id !== target.id);
	selectedEdges.value = [];
}

// 取消 Alt 复制拖动时恢复复制前的选择与连线选择。
function restoreAltOriginal(current) {
	if (!current) return;
	if (Array.isArray(current.originalSelection)) selection.value = current.originalSelection.slice();
	if (Array.isArray(current.originalEdges)) selectedEdges.value = current.originalEdges.slice();
}

// 取消当前拖拽并回到起点快照。
function cancelDrag() {
	stopAutoPan();
	const current = drag.value;
	if (!current) return;
	if (current.baseDoc) doc.value = current.baseDoc;
	if (current.mode === "move-copy" || current.altCopy) restoreAltOriginal(current);
	marquee.value = null;
	guides.value = [];
	connectPreview.value = null;
	drawPreview.value = null;
	dropHint.value = null;
	drag.value = null;
}

// ---------- 路径工具 ----------
function addPathPoint(point) {
	if (!pathDraft.value) {
		pathDraft.value = { points: [[point.x, point.y]], closed: false };
	} else {
		const first = pathDraft.value.points[0];
		if (pathDraft.value.points.length > 2 && Math.hypot(point.x - first[0], point.y - first[1]) <= 10 / viewport.zoom) {
			pathDraft.value.closed = true;
			finishPath();
			return;
		}
		pathDraft.value.points.push([point.x, point.y]);
	}
	updatePathPreview();
}

function updatePathPreview() {
	if (!pathDraft.value) {
		pathAnchors.value = [];
		drawPreview.value = null;
		return;
	}
	pathAnchors.value = pathDraft.value.points.map(point => ({ x: point[0], y: point[1] }));
	const pen = currentPenStyle();
	drawPreview.value = {
		type: "path",
		points: pathDraft.value.points,
		closed: pathDraft.value.closed,
		color: pen.color,
		width: pen.width
	};
}

function finishPath() {
	const draftPath = pathDraft.value;
	pathDraft.value = null;
	pathAnchors.value = [];
	drawPreview.value = null;
	if (!draftPath || draftPath.points.length < 2) return;
	const pen = currentPenStyle();
	const node = buildNode({
		type: "path",
		points: draftPath.points,
		closed: draftPath.closed,
		z: maxZ(doc.value) + 1,
		x: 0,
		y: 0,
		w: 1,
		h: 1,
		style: {
			stroke: pen.color,
			strokeWidth: pen.width,
			fill: draftPath.closed ? "rgba(51, 112, 255, 0.12)" : "none"
		}
	});
	doc.value.nodes.push(node);
	selection.value = [node.id];
	selectedEdges.value = [];
	commit("绘制路径");
}

function cancelPath() {
	pathDraft.value = null;
	pathAnchors.value = [];
	drawPreview.value = null;
}

// 双击顶点删除，至少保留 2 个点，闭合状态保持不变。
function removePathVertex(vertex) {
	const node = findNode(doc.value, vertex?.nodeId);
	if (!node || !Array.isArray(node.points)) return;
	if (node.points.length <= 2) return;
	const index = Number(vertex.index);
	if (!Number.isInteger(index) || index < 0 || index >= node.points.length) return;
	commit("删除路径顶点", draft => {
		const target = findNode(draft, node.id);
		if (target && Array.isArray(target.points) && target.points.length > 2) target.points.splice(index, 1);
	});
}

// 双击线段在命中位置插入顶点，保持点顺序与闭合状态。
function insertPathVertex(segment) {
	const node = findNode(doc.value, segment?.nodeId);
	if (!node || !Array.isArray(node.points) || !segment.point) return;
	const index = Number(segment.index);
	if (!Number.isInteger(index) || index < 0 || index >= node.points.length) return;
	const point = [
		roundPathValue(segment.point.x - (Number(node.x) || 0)),
		roundPathValue(segment.point.y - (Number(node.y) || 0))
	];
	commit("新增路径顶点", draft => {
		const target = findNode(draft, node.id);
		if (!target || !Array.isArray(target.points)) return;
		target.points.splice(index + 1, 0, point);
	});
}

// ---------- 滚轮 ----------
function onWheel(payload) {
	const event = payload?.event || payload;
	if (!event) return;
	if (typeof event.preventDefault === "function") event.preventDefault();
	if (event.ctrlKey || event.metaKey) {
		const delta = Number(event.deltaY) || 0;
		const factor = Math.min(1.4, Math.max(0.7, Math.pow(1.0016, -delta)));
		setZoom(viewport.zoom * factor, payload?.screen);
		return;
	}
	viewport.x -= Number(event.deltaX) || 0;
	viewport.y -= Number(event.deltaY) || 0;
}

// ---------- 文本编辑 ----------
function startTextEdit(node, initialText) {
	if (!node) return;
	const text = initialText !== undefined ? initialText : String(node.text || "");
	if (node.type === "section") {
		// 分区标题固定在左上角，编辑框只覆盖标题条。
		editingText.value = {
			nodeId: node.id,
			id: node.id,
			text,
			replace: initialText !== undefined,
			multiline: false,
			mindmap: false,
			x: node.x + 8,
			y: node.y + 2,
			w: Math.max(120, Math.min(320, node.w - 16)),
			h: 28,
			fontSize: 13,
			fontWeight: 600,
			align: "left",
			original: { w: node.w, h: node.h, text: node.text }
		};
		selection.value = [node.id];
		return;
	}
	if (node.type === "lane") {
		// 泳道名称只占顶部标题条：横向覆盖标题条，纵向用顶部小浮框，避免编辑框盖住整条泳道。
		const vertical = node.orientation === "vertical";
		editingText.value = {
			nodeId: node.id,
			id: node.id,
			text,
			replace: initialText !== undefined,
			multiline: false,
			mindmap: false,
			x: vertical ? node.x + 2 : node.x + 8,
			y: node.y + 2,
			w: vertical ? 200 : Math.max(80, node.w - 16),
			h: 28,
			fontSize: 13,
			fontWeight: 600,
			align: "left",
			original: { w: node.w, h: node.h, text: node.text }
		};
		selection.value = [node.id];
		return;
	}
	editingText.value = {
		nodeId: node.id,
		id: node.id,
		text,
		replace: initialText !== undefined,
		multiline: node.type === "text" || node.type === "sticky" || node.type === "note" || node.type === "shape" || props.kind === "mindmap",
		enterCommits: node.type === "shape" || props.kind === "mindmap",
		mindmap: props.kind === "mindmap",
		lineHeight: Number(node.style?.lineHeight) || 1.4,
		original: { w: node.w, h: node.h, text: node.text }
	};
	if (node.id) selection.value = [node.id];
}

function startEdgeLabelEdit(edge) {
	if (!edge) return;
	const geometry = buildEdgeGeometry(doc.value, edge);
	const label = geometry.label || { x: 0, y: 0 };
	selection.value = [];
	selectedEdges.value = [edge.id];
	editingText.value = {
		edgeId: edge.id,
		id: `edge:${edge.id}`,
		text: String(edge.label || ""),
		replace: false,
		multiline: false,
		x: label.x - 60,
		y: label.y - 14,
		w: 120,
		h: 28,
		fontSize: 13,
		align: "center"
	};
}

function findMindElement(id) {
	if (!doc.value || !id) return null;
	return findMindNode(doc.value.root, id) || (doc.value.floating || []).find(item => item.id === id) || null;
}

function startMindEdit(id) {
	const node = doc.value ? findMindElement(id) : null;
	if (node) startTextEdit({ id: node.id, text: node.text }, node.text);
}

// 双击导图空白处创建自由主题。
function createMindFloatingAt(point) {
	let created = null;
	commit("添加自由主题", draft => {
		if (!Array.isArray(draft.floating)) draft.floating = [];
		const width = 180;
		const height = 48;
		const item = {
			id: createId("m"),
			x: Math.round(point.x - width / 2),
			y: Math.round(point.y - height / 2),
			w: width,
			h: height,
			text: "",
			style: {}
		};
		draft.floating.push(item);
		created = item.id;
	});
	if (created) {
		selection.value = [created];
		nextTick(() => {
			focusMindNode(created);
			startMindEdit(created);
		});
	}
}

// 编辑时按输入内容实时撑开文本/便签尺寸，形状保持外框只换行。
function onTextInput(value) {
	const edit = editingText.value;
	if (!edit) return;
	const text = String(value ?? "");
	const next = { ...edit, text };
	const node = edit.edgeId ? null : findNode(doc.value, edit.nodeId);
	if (node && !edit.mindmap && ["text", "sticky", "shape"].includes(node.type)) {
		const fontSize = Number(node.style?.fontSize) || 15;
		const fontWeight = Number(node.style?.fontWeight) || 400;
		const fontFamily = String(node.style?.fontFamily || "");
		const lineHeight = Number(node.style?.lineHeight) || 1.4;
		const pad = node.type === "sticky" ? 24 : 16;
		if (node.type === "shape") {
			if (shapeSupportsSections(node.shape) && splitSectionText(text).length > 1) {
				// 分栏形状按各段行数计算最小高度，编辑过程中同步撑开。
				const needed = sectionTextRequiredHeight(text, node.w, fontSize, fontWeight, fontFamily, lineHeight);
				node.h = Math.max(node.h, Math.ceil(needed));
				next.h = node.h;
			} else if (props.kind === "board") {
				// 画板形状随换行增高；流程图形保持外框，只做换行。
				const lines = splitTextLines(text, Math.max(40, node.w - pad), fontSize, fontWeight, fontFamily);
				node.h = Math.max(node.h, Math.round(lines.length * fontSize * lineHeight + pad));
				next.h = node.h;
			}
		} else if (node.type === "sticky") {
			const lines = splitTextLines(text, Math.max(60, node.w - pad), fontSize, fontWeight, fontFamily);
			node.h = Math.max(80, Math.round(lines.length * fontSize * lineHeight + pad));
			next.h = node.h;
		} else {
			const maxWidth = 320;
			const naturalWidth = Math.max(...splitTextLines(text || " ", maxWidth, fontSize, fontWeight, fontFamily).map(line => measureText(line, fontSize, fontWeight, fontFamily)));
			const width = Math.max(40, Math.min(maxWidth, Math.round(naturalWidth + pad)));
			const lines = splitTextLines(text, width - pad, fontSize, fontWeight, fontFamily);
			node.w = width;
			node.h = Math.max(28, Math.round(lines.length * fontSize * lineHeight + 8));
			next.w = node.w;
			next.h = node.h;
		}
		node.text = text;
	}
	editingText.value = next;
}

function onTextCommit(value) {
	const edit = editingText.value;
	if (!edit) return;
	const text = typeof value === "string" ? value : edit.text;
	editingText.value = null;
	if (edit.edgeId) {
		const trimmed = String(text || "").trim();
		commit("编辑连线标签", draft => {
			const edge = findEdge(draft, edit.edgeId);
			if (!edge) return;
			if (trimmed) edge.label = trimmed;
			else delete edge.label;
		});
		return;
	}
	if (props.kind === "mindmap") {
		commit("编辑主题", draft => {
			const node = findMindNode(draft.root, edit.nodeId);
			if (node) {
				node.text = text;
				return;
			}
			const floating = (draft.floating || []).find(item => item.id === edit.nodeId);
			if (floating) floating.text = text;
		});
		return;
	}
	commit("编辑文本", draft => {
		const node = findNode(draft, edit.nodeId);
		if (!node) return;
		node.text = text;
		if (node.type === "shape" && shapeSupportsSections(node.shape)) {
			// 分栏形状只增高不缩小，保留用户手动设置的高度。
			const fontSize = Number(node.style?.fontSize) || 14;
			const fontWeight = Number(node.style?.fontWeight) || 400;
			const fontFamily = String(node.style?.fontFamily || "");
			const lineHeight = Number(node.style?.lineHeight) || 1.4;
			const needed = sectionTextRequiredHeight(text, node.w, fontSize, fontWeight, fontFamily, lineHeight);
			if (needed > node.h) node.h = Math.ceil(needed);
		}
	});
}

function onTextCancel() {
	const edit = editingText.value;
	if (edit && !edit.edgeId && edit.original) {
		const node = findNode(doc.value, edit.nodeId);
		if (node) {
			node.w = edit.original.w;
			node.h = edit.original.h;
			node.text = edit.original.text;
		}
	}
	editingText.value = null;
}

function confirmEditing() {
	if (editingText.value) onTextCommit(editingText.value.text);
}

function cancelEditing() {
	editingText.value = null;
}

// ---------- 创建节点 ----------
function createTextAt(point, type) {
	if (!doc.value) return;
	const sticky = type === "sticky";
	const size = sticky ? { w: 180, h: 120 } : { w: 180, h: 44 };
	const left = point.x - size.w / 2;
	const top = point.y - size.h / 2;
	let created = null;
	commit(sticky ? "创建便签" : "创建文本", draft => {
		created = buildNode({
			type: sticky ? "sticky" : "text",
			shape: sticky ? "sticky" : "text",
			x: gridSnapEnabled.value ? snapToGrid(left, GRID_SIZE) : Math.round(left),
			y: gridSnapEnabled.value ? snapToGrid(top, GRID_SIZE) : Math.round(top),
			w: size.w,
			h: size.h,
			text: "",
			z: maxZ(draft) + 1,
			style: sticky
				? { fill: STICKY_COLORS[0], stroke: "#e8d9a8", valign: "top", align: "left", fontSize: 15 }
				: { fill: "transparent", stroke: "", color: themeTextColor(), fontSize: 16, align: "left", valign: "top" }
		});
		draft.nodes.push(created);
		selection.value = [created.id];
		selectedEdges.value = [];
	});
	if (created) startTextEdit(created, "");
}

function createMindmapNode(point) {
	if (!doc.value) return;
	commit("插入导图", draft => {
		const node = buildNode({
			type: "mindmap",
			shape: "mindmap",
			x: Math.round(point.x - 140),
			y: Math.round(point.y - 90),
			w: 280,
			h: 180,
			text: "思维导图",
			z: maxZ(draft) + 1,
			style: { fill: "#f7f8ff", stroke: "#c7d2fe", radius: 10, color: themeTextColor() },
			mindmap: {
				root: createMindNode("中心主题"),
				layout: "right",
				theme: "default",
				lineStyle: "curve"
			}
		});
		draft.nodes.push(node);
		selection.value = [node.id];
		selectedEdges.value = [];
	});
}

function mindmapNodesInRect(rect) {
	return mindmapNodes.value.filter(item => {
		const box = { x: item.x, y: item.y, w: item.w, h: item.h };
		return box.x < rect.x + rect.w && box.x + box.w > rect.x && box.y < rect.y + rect.h && box.y + box.h > rect.y;
	});
}

// ---------- 思维导图交互 ----------
function onMindDown(payload, point) {
	const id = mindIdFromPayload(payload.node);
	if (!id) {
		// 空白拖拽框选主题
		startMarquee(payload, point);
		return;
	}
	if (payload.event?.shiftKey) {
		selection.value = selection.value.includes(id)
			? selection.value.filter(item => item !== id)
			: [...selection.value, id];
		selectedEdges.value = [];
		return;
	}
	selection.value = [id];
	selectedEdges.value = [];
	const item = mindmapNodes.value.find(node => node.id === id);
	if (item?.floating) {
		drag.value = {
			mode: "mindmap-float",
			nodeId: id,
			startWorld: { ...point },
			startScreen: { ...payloadScreen(payload, point) },
			startX: item.x,
			startY: item.y,
			moved: false,
			baseDoc: cloneDoc(doc.value)
		};
		return;
	}
	if (doc.value?.root?.id === id) return;
	drag.value = {
		mode: "mindmap",
		nodeId: id,
		startWorld: { ...point },
		startScreen: { ...payloadScreen(payload, point) },
		moved: false
	};
}

function isMindDescendant(node, id) {
	if (!node) return false;
	for (const child of node.children || []) {
		if (child.id === id || isMindDescendant(child, id)) return true;
	}
	return false;
}

function computeMindDrop(current, point) {
	const source = doc.value ? findMindNode(doc.value.root, current.nodeId) : null;
	let target = null;
	let targetArea = Infinity;
	for (const item of mindmapNodes.value) {
		if (item.id === current.nodeId) continue;
		if (item.floating) continue;
		if (source && isMindDescendant(source, item.id)) continue;
		const rect = { x: item.x, y: item.y, w: item.w, h: item.h };
		if (!pointInRect(point, rect)) continue;
		const area = rect.w * rect.h;
		if (area < targetArea) {
			targetArea = area;
			target = item;
		}
	}
	if (!target) return null;
	const ratio = (point.y - target.y) / Math.max(1, target.h);
	let position = ratio < 0.34 ? "before" : ratio > 0.66 ? "after" : "child";
	if (target.level === 0) position = "child";
	return { nodeId: target.id, position };
}

function updateMindDrop(current, payload, point) {
	const screen = payloadScreen(payload, point);
	if (!current.moved && Math.hypot(screen.x - current.startScreen.x, screen.y - current.startScreen.y) < 3) return;
	current.moved = true;
	dropHint.value = computeMindDrop(current, point);
}

function finishMindDrag(current) {
	const hint = dropHint.value;
	dropHint.value = null;
	drag.value = null;
	if (!current?.moved || !hint) return;
	commit("移动主题", draft => {
		moveMindNode(draft.root, current.nodeId, hint.nodeId, hint.position);
	});
	selection.value = [current.nodeId];
}

function focusMindNode(id) {
	const item = mindmapNodes.value.find(node => node.id === id);
	if (item) centerOnWorld({ x: item.x + item.w / 2, y: item.y + item.h / 2 });
}

function mindTargetId() {
	return selection.value[0] || doc.value?.root?.id || "";
}

function addChildToSelection() {
	const parentId = mindTargetId();
	if (!parentId) return;
	let created = null;
	commit("添加子主题", draft => {
		created = addMindChild(draft.root, parentId);
	});
	if (created) {
		selection.value = [created.id];
		nextTick(() => {
			focusMindNode(created.id);
			startMindEdit(created.id);
		});
	}
}

function addSiblingToSelection() {
	const id = selection.value[0];
	if (!id || id === doc.value?.root?.id) {
		addChildToSelection();
		return;
	}
	let created = null;
	commit("添加同级主题", draft => {
		created = addMindSibling(draft.root, id);
	});
	if (created) {
		selection.value = [created.id];
		nextTick(() => {
			focusMindNode(created.id);
			startMindEdit(created.id);
		});
	}
}

function liftMindSelection() {
	const id = selection.value[0];
	if (!id || !doc.value || id === doc.value.root.id) return;
	const parent = findMindParent(doc.value.root, id);
	if (!parent || parent.id === doc.value.root.id) return;
	commit("提升层级", draft => {
		moveMindNode(draft.root, id, parent.id, "after");
	});
	selection.value = [id];
}

function deleteMindSelection() {
	if (!doc.value?.root) return;
	const rootId = doc.value.root.id;
	const ids = selection.value.filter(id => id && id !== rootId);
	if (!ids.length) return;
	commit("删除主题", draft => {
		for (const id of ids) removeMindNode(draft.root, id);
		if (Array.isArray(draft.floating)) {
			draft.floating = draft.floating.filter(item => !ids.includes(item.id));
		}
		const removed = new Set(ids);
		draft.summaries = (draft.summaries || []).filter(
			item => !(item.nodeIds || []).some(id => removed.has(id))
		);
		draft.relationships = (draft.relationships || []).filter(
			item => !removed.has(item.fromId) && !removed.has(item.toId)
		);
	});
	selection.value = [rootId];
}

// 概要只覆盖同一父节点下的一段同级主题，过滤掉不同父节点的选中项。
function mindSummarySelectionIds() {
	if (!doc.value?.root) return [];
	const rootId = doc.value.root.id;
	const floatingIds = new Set((doc.value.floating || []).map(item => item.id));
	const ids = selection.value.filter(
		id => id && id !== rootId && (findMindNode(doc.value.root, id) || floatingIds.has(id))
	);
	if (!ids.length) return [];
	const parentKeyOf = id =>
		floatingIds.has(id) ? "__floating__" : findMindParent(doc.value.root, id)?.id || "";
	const target = parentKeyOf(ids[0]);
	return ids.filter(id => parentKeyOf(id) === target);
}

async function createMindSummary() {
	const ids = mindSummarySelectionIds();
	if (!ids.length) {
		ElMessage.info("请选择同级主题后再添加概要");
		return;
	}
	if ((doc.value?.summaries || []).length >= 50) {
		ElMessage.warning("概要数量已达上限");
		return;
	}
	let text = "";
	try {
		const result = await ElMessageBox.prompt("输入概要文字", "添加概要", {
			confirmButtonText: "创建",
			cancelButtonText: "取消",
			inputPlaceholder: "概要"
		});
		text = String(result?.value || "").trim();
	} catch (err) {
		return;
	}
	if (!text) return;
	commit("添加概要", draft => {
		const floatingIds = new Set((draft.floating || []).map(item => item.id));
		const valid = ids.filter(id => findMindNode(draft.root, id) || floatingIds.has(id));
		if (!valid.length) return;
		if (!Array.isArray(draft.summaries)) draft.summaries = [];
		if (draft.summaries.length >= 50) return;
		draft.summaries.push({ id: createId("s"), nodeIds: valid, text });
	});
}

async function createMindRelationship() {
	const ids = selection.value.filter(id => id && findMindElement(id));
	if (ids.length !== 2) {
		ElMessage.info("请选择两个主题后再添加关系线");
		return;
	}
	if ((doc.value?.relationships || []).length >= 200) {
		ElMessage.warning("关系线数量已达上限");
		return;
	}
	let label = "";
	try {
		const result = await ElMessageBox.prompt("输入关系线标签，可留空", "添加关系线", {
			confirmButtonText: "创建",
			cancelButtonText: "取消",
			inputPlaceholder: "关系说明"
		});
		label = String(result?.value || "").trim();
	} catch (err) {
		return;
	}
	commit("添加关系线", draft => {
		if (!Array.isArray(draft.relationships)) draft.relationships = [];
		if (draft.relationships.length >= 200) return;
		draft.relationships.push({ id: createId("r"), fromId: ids[0], toId: ids[1], label });
	});
}

function collapseMindSelection() {
	const id = selection.value[0];
	if (!id) return;
	commit("折叠主题", draft => {
		toggleMindCollapsed(draft.root, id);
	});
}

function editMindSelection() {
	const id = selection.value[0];
	if (!id) return;
	startMindEdit(id);
}

function navigateMind(key) {
	if (!mindmapNodes.value.length || !doc.value) return;
	const currentId = selection.value[0] || doc.value.root.id;
	const currentItem = mindmapNodes.value.find(item => item.id === currentId);
	if (!currentItem) return;
	const cx = currentItem.x + currentItem.w / 2;
	const cy = currentItem.y + currentItem.h / 2;
	const horizontal = key === "ArrowLeft" || key === "ArrowRight";
	const sign = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
	let best = null;
	let bestScore = Infinity;
	for (const item of mindmapNodes.value) {
		if (item.id === currentId) continue;
		const dx = item.x + item.w / 2 - cx;
		const dy = item.y + item.h / 2 - cy;
		const primary = horizontal ? dx : dy;
		const secondary = horizontal ? dy : dx;
		if (primary * sign <= 0) continue;
		if (Math.abs(secondary) > Math.abs(primary)) continue;
		const score = Math.abs(primary) + Math.abs(secondary) * 2;
		if (score < bestScore) {
			bestScore = score;
			best = item;
		}
	}
	if (best) {
		selection.value = [best.id];
		centerOnWorld({ x: best.x + best.w / 2, y: best.y + best.h / 2 });
	}
}

function toggleMindNodeById(id) {
	if (!id || !doc.value) return;
	commit("折叠主题", draft => {
		toggleMindCollapsed(draft.root, id);
	});
}

async function searchMindmap() {
	if (props.kind !== "mindmap" || !doc.value) return;
	let word = "";
	try {
		const result = await ElMessageBox.prompt("输入要查找的主题文字", "搜索主题", {
			confirmButtonText: "查找",
			cancelButtonText: "取消",
			inputValue: outlineSearch.value || ""
		});
		word = String(result?.value || "").trim();
	} catch (err) {
		return;
	}
	if (!word) return;
	outlineSearch.value = word;
	const found = findMindNodeByText(doc.value.root, word);
	if (!found) {
		ElMessage.info("没有找到匹配的主题");
		return;
	}
	selection.value = [found.id];
	outlineVisible.value = true;
	nextTick(() => focusMindNode(found.id));
}

function onMindmapAdd(id, position) {
	const parentId = id || mindTargetId();
	if (!parentId || !doc.value) return;
	let created = null;
	if (position === "sibling" || position === "after") {
		commit("添加同级主题", draft => {
			created = addMindSibling(draft.root, parentId) || addMindChild(draft.root, parentId);
		});
	} else {
		commit("添加子主题", draft => {
			created = addMindChild(draft.root, parentId);
		});
	}
	if (created) {
		selection.value = [created.id];
		nextTick(() => {
			focusMindNode(created.id);
			startMindEdit(created.id);
		});
	}
}

// 悬停「+」：在源图形右侧创建默认图形，并用 east→west 锚点连线。
function onQuickCreate(nodeId) {
	if (!doc.value || props.kind === "mindmap") return;
	const source = findNode(doc.value, nodeId);
	if (!source || source.locked || source.type !== "shape") return;
	const shape = defaultShapeId();
	const item = shapeItem(shape) || { w: 160, h: 80 };
	const gap = 80;
	const node = buildNode({
		type: "shape",
		shape,
		x: Math.round(source.x + source.w + gap),
		y: Math.round(source.y + (source.h - item.h) / 2),
		w: item.w,
		h: item.h,
		style: shapeDefaultStyle()
	});
	node.z = maxZ(doc.value) + 1;
	commit("快速创建", draft => {
		draft.nodes.push(node);
		addEdge(draft, {
			from: { nodeId: source.id, anchor: "e" },
			to: { nodeId: node.id, anchor: "w" },
			type: props.kind === "flowchart" ? "elbow" : "curve",
			arrowStart: "none",
			arrowEnd: "arrow"
		});
	});
	selection.value = [node.id];
	selectedEdges.value = [];
}

// ---------- 图片 ----------
function readImageSize(url) {
	return new Promise((resolve, reject) => {
		if (typeof Image === "undefined") {
			resolve({ w: 480, h: 320 });
			return;
		}
		const image = new Image();
		image.onload = () => resolve({ w: image.naturalWidth || image.width || 480, h: image.naturalHeight || image.height || 320 });
		image.onerror = () => reject(new Error("图片加载失败"));
		image.src = url;
	});
}

async function uploadFile(file) {
	if (typeof props.uploadImage !== "function") throw new Error("当前笔记未开启图片上传");
	const result = await props.uploadImage(file);
	const url = typeof result === "string" ? result : result?.url;
	if (!url) throw new Error("图片上传返回为空");
	return url;
}

async function insertImageFile(file, point) {
	if (!file || !String(file.type || "").startsWith("image/")) return;
	try {
		const url = await uploadFile(file);
		const size = await readImageSize(url);
		const scale = Math.min(1, 480 / Math.max(1, size.w, size.h));
		const w = Math.max(60, Math.round(size.w * scale));
		const h = Math.max(60, Math.round(size.h * scale));
		const center = point || viewportCenterWorld();
		commit("插入图片", draft => {
			const node = buildNode({
				type: "image",
				shape: "image",
				src: url,
				x: Math.round(center.x - w / 2),
				y: Math.round(center.y - h / 2),
				w,
				h,
				z: maxZ(draft) + 1,
				style: { radius: 6, imageFit: "cover" }
			});
			draft.nodes.push(node);
			selection.value = [node.id];
			selectedEdges.value = [];
		});
	} catch (err) {
		ElMessage.error(err?.message || "插入图片失败");
	}
}

async function replaceImageNode(file, nodeId) {
	if (!file || !String(file.type || "").startsWith("image/")) return;
	const node = doc.value ? findNode(doc.value, nodeId) : null;
	if (!node) return;
	try {
		const url = await uploadFile(file);
		commit("替换图片", draft => {
			const target = findNode(draft, nodeId);
			if (target) {
				target.src = url;
				target.style = { ...target.style, imageFit: target.style?.imageFit || target.style?.fit || "cover" };
			}
		});
	} catch (err) {
		ElMessage.error(err?.message || "替换图片失败");
	}
}

function requestImageInsert() {
	pendingImageNodeId = "";
	pendingImagePoint = viewportCenterWorld();
	fileInput.value?.click();
}

function requestReplaceImage(nodeId) {
	pendingImageNodeId = nodeId;
	pendingImagePoint = null;
	fileInput.value?.click();
}

const cropTarget = computed(() => {
	if (!cropState.visible || !doc.value) return null;
	const node = findNode(doc.value, cropState.nodeId);
	return node && node.type === "image" ? node : null;
});

function openImageCrop() {
	const id = selection.value.length === 1 ? selection.value[0] : "";
	const node = id && doc.value ? findNode(doc.value, id) : null;
	if (!node || node.type !== "image" || !node.src) return;
	cropState.nodeId = node.id;
	cropState.visible = true;
}

function closeImageCrop() {
	cropState.visible = false;
}

// 裁剪确认后只写入一次历史，取消/关闭不产生改动。
function applyImageCrop(crop) {
	const id = cropState.nodeId;
	cropState.visible = false;
	if (!id || !doc.value) return;
	const node = findNode(doc.value, id);
	if (!node || node.type !== "image") return;
	commit("裁剪图片", draft => {
		const target = findNode(draft, id);
		if (target) target.style = { ...target.style, crop: { ...crop } };
	});
}

function onFilePicked(event) {
	const file = event?.target?.files?.[0];
	if (event?.target) event.target.value = "";
	if (!file) return;
	const nodeId = pendingImageNodeId;
	const point = pendingImagePoint;
	pendingImageNodeId = "";
	pendingImagePoint = null;
	if (nodeId) replaceImageNode(file, nodeId);
	else insertImageFile(file, point);
}

function onStageDrop(payload) {
	const event = payload?.event || payload;
	let point = null;
	if (typeof stageRef.value?.screenToWorld === "function" && Number.isFinite(event?.clientX)) {
		point = stageRef.value.screenToWorld(event.clientX, event.clientY);
	}
	const shapeRaw = event?.dataTransfer?.getData?.("application/x-ns-shape");
	if (shapeRaw) {
		event.preventDefault?.();
		try {
			const shape = JSON.parse(shapeRaw);
			if (shape?.id) {
				placeShapeAt(point || viewportCenterWorld(), isLaneShape(shape.id) ? "lane" : "shape", shape);
			}
		} catch {
			// 非法拖拽数据直接忽略
		}
		return;
	}
	const files = event?.dataTransfer?.files;
	if (!files || !files.length) return;
	insertImageFile(files[0], point || viewportCenterWorld());
}

function onWindowPaste(event) {
	if (!doc.value || error.value) return;
	if (isEditableTarget(event.target)) return;
	const files = Array.from(event.clipboardData?.files || []);
	const image = files.find(file => String(file.type || "").startsWith("image/"));
	if (!image) return;
	event.preventDefault();
	insertImageFile(image, viewportCenterWorld());
}

// ---------- 工具栏 ----------
function openShapeLibrary() {
	shapeLib.x = 64;
	shapeLib.y = 54;
	shapeLib.visible = true;
}

function setTool(id) {
	const next = String(id || "");
	if (!next) return;
	if (next === "image") {
		requestImageInsert();
		return;
	}
	if (props.kind === "mindmap" && ["text", "shape", "sticky", "lane", "pen", "edge", "path", "eraser"].includes(next)) return;
	if (next === "shape" && tool.value === "shape") {
		openShapeLibrary();
		return;
	}
	// 进入形状模式时确定本次待放置的形状：优先沿用形状库刚选的形状。
	if (next === "shape" && !pendingShapeId) pendingShapeId = defaultShapeId();
	cancelPath();
	cancelDrag();
	editingText.value = null;
	tool.value = next;
}

function openPresentation() {
	if (props.kind !== "board" || !doc.value) return;
	contextMenu.visible = false;
	editingText.value = null;
	presenting.value = true;
}

function closePresentation() {
	presenting.value = false;
}

function onToolbarTool(id) {
	setTool(id);
}

function onToolbarAction(id) {
	const action = String(id || "");
	if (action === "present") {
		openPresentation();
		return;
	}
	if (action.includes("undo")) return undo();
	if (action.includes("redo")) return redo();
	if (action.includes("template")) {
		templatePickerVisible.value = true;
		return;
	}
	if (action.includes("sticker")) {
		stickerVisible.value = !stickerVisible.value;
		exportVisible.value = false;
		outlineVisible.value = false;
		return;
	}
	if (action === "image" || action.includes("insert-image")) {
		requestImageInsert();
		return;
	}
	if (action.includes("shape")) {
		openShapeLibrary();
		return;
	}
	if (action.includes("export")) {
		exportVisible.value = true;
		stickerVisible.value = false;
		outlineVisible.value = false;
		return;
	}
	if (action.includes("shortcut") || action.includes("help")) {
		shortcutVisible.value = true;
		return;
	}
	if (action.includes("fit")) {
		fit();
		return;
	}
	if (action.includes("zoom-out")) {
		zoomOut();
		return;
	}
	if (action.includes("zoom-in")) {
		zoomIn();
		return;
	}
	if (action.includes("outline")) {
		if (props.kind !== "mindmap") return;
		outlineVisible.value = !outlineVisible.value;
		exportVisible.value = false;
		stickerVisible.value = false;
		return;
	}
	if (action.includes("property") || action.includes("panel")) {
		panelCollapsed.value = !panelCollapsed.value;
		return;
	}
	if (action === "theme") {
		if (props.kind !== "mindmap") return;
		const themes = ["default", "blue", "green", "orange", "purple", "dark"];
		const labels = { default: "默认", blue: "蓝色", green: "绿色", orange: "橙色", purple: "紫色", dark: "深色" };
		const current = String(doc.value?.theme || "default");
		const next = themes[(Math.max(0, themes.indexOf(current)) + 1) % themes.length];
		onPatchDoc({ attrs: { theme: next } });
		ElMessage.success(`主题：${labels[next]}`);
		return;
	}
	if (action === "layout") {
		if (props.kind !== "mindmap") return;
		const layouts = ["both", "right", "left", "org", "tree"];
		const labels = { both: "双向", right: "右侧", left: "左侧", org: "组织架构", tree: "树形" };
		const current = String(doc.value?.layout || "both");
		const next = layouts[(Math.max(0, layouts.indexOf(current)) + 1) % layouts.length];
		onPatchDoc({ attrs: { layout: next } });
		ElMessage.success(`布局：${labels[next]}`);
		return;
	}
	if (action === "search") {
		if (props.kind !== "mindmap") return;
		searchMindmap();
		return;
	}
	if (action.includes("mind-add")) {
		addChildToSelection();
		return;
	}
	if (action.includes("sibling")) {
		addSiblingToSelection();
		return;
	}
	if (action.includes("mindmap-delete")) deleteMindSelection();
}

function onShapePick(shapeId, item) {
	shapeLib.visible = false;
	if (!doc.value) return;
	if (props.kind === "flowchart" && !isLaneShape(shapeId)) lastShapeId = shapeId;
	pendingShapeId = shapeId;
	tool.value = isLaneShape(shapeId) ? "lane" : "shape";
	ElMessage.info(`点击画布放置${item?.label || "形状"}`);
}

function onTemplatePick(templateId) {
	templatePickerVisible.value = false;
	const list = canvasTemplates(props.kind) || [];
	const picked = list.find(item => item.id === templateId);
	if (!picked) return;
	const next = picked.create();
	commit("应用模板", draft => {
		for (const key of Object.keys(draft)) delete draft[key];
		Object.assign(draft, cloneDoc(next));
	});
	selection.value = props.kind === "mindmap" && next.root ? [next.root.id] : [];
	selectedEdges.value = [];
	nextTick(fit);
}

function insertSticker(emoji) {
	stickerVisible.value = false;
	if (!doc.value) return;
	const center = viewportCenterWorld();
	commit("插入贴纸", draft => {
		const node = buildNode({
			type: "text",
			shape: "text",
			text: emoji,
			x: Math.round(center.x - 30),
			y: Math.round(center.y - 30),
			w: 60,
			h: 60,
			z: maxZ(draft) + 1,
			style: { fill: "transparent", stroke: "", fontSize: 24, align: "center", valign: "middle" }
		});
		draft.nodes.push(node);
		selection.value = [node.id];
		selectedEdges.value = [];
	});
}

// ---------- 剪贴板与对象操作 ----------
function copySelection() {
	if (!doc.value || (!selection.value.length && !selectedEdges.value.length)) return false;
	const payload = copyCanvasSelection(doc.value, selection.value, selectedEdges.value);
	if (!payload) return false;
	writeSystemClipboardJson(payload);
	return true;
}

function cutSelection() {
	if (!copySelection()) return;
	commit("剪切", draft => {
		removeSelection(draft, selection.value.slice(), selectedEdges.value.slice());
	});
	clearSelection();
}

function deleteSelection() {
	if (!doc.value || (!selection.value.length && !selectedEdges.value.length)) return;
	commit("删除", draft => {
		removeSelection(draft, selection.value.slice(), selectedEdges.value.slice());
	});
	clearSelection();
}

function duplicateSelected() {
	if (!doc.value || (!selection.value.length && !selectedEdges.value.length)) return;
	commit("创建副本", draft => {
		const result = duplicateSelection(draft, selection.value.slice(), selectedEdges.value.slice());
		selection.value = result.nodeIds;
		selectedEdges.value = result.edgeIds;
	});
}

function selectAll() {
	if (!doc.value) return;
	if (props.kind === "mindmap") {
		selection.value = mindmapNodes.value.map(item => item.id);
		selectedEdges.value = [];
		return;
	}
	selection.value = (doc.value.nodes || []).filter(node => !node.hidden).map(node => node.id);
	selectedEdges.value = [];
}

async function pasteClipboard() {
	if (!doc.value) return;
	if (readCanvasClipboard()) {
		commit("粘贴", draft => {
			const result = pasteCanvasClipboard(draft, 24);
			selection.value = result.nodeIds;
			selectedEdges.value = result.edgeIds;
		});
		return;
	}
	let external = null;
	try {
		external = await readSystemClipboardJson();
	} catch (err) {
		external = null;
	}
	if (external && Array.isArray(external.nodes) && external.nodes.length) {
		insertPayload(external);
		return;
	}
	ElMessage.info("剪贴板中没有可粘贴的画布内容");
}

// 外部 JSON（系统剪贴板）插入：重新生成 id 并保持内部连线关系。
function insertPayload(payload) {
	if (!doc.value || !Array.isArray(payload?.nodes)) return;
	commit("粘贴", draft => {
		const idMap = new Map();
		const used = new Set();
		const makeId = prefix => {
			let id = createId(prefix);
			while (used.has(id) || findNode(draft, id) || findEdge(draft, id)) id = createId(prefix);
			used.add(id);
			return id;
		};
		const maxLayer = maxZ(draft);
		const nodes = [];
		payload.nodes.forEach(raw => {
			if (!raw || typeof raw !== "object") return;
			const copy = JSON.parse(JSON.stringify(raw));
			copy.id = makeId(copy.type === "group" ? "g" : copy.type === "lane" ? "l" : "n");
			idMap.set(raw.id, copy.id);
			copy.x = (Number(copy.x) || 0) + 24;
			copy.y = (Number(copy.y) || 0) + 24;
			nodes.push(copy);
		});
		nodes.forEach((node, index) => {
			node.z = maxLayer + 1 + index;
			node.parentId = node.parentId && idMap.has(node.parentId) ? idMap.get(node.parentId) : null;
			draft.nodes.push(node);
		});
		const edgeIds = [];
		(payload.edges || []).forEach(raw => {
			if (!raw || !idMap.has(raw?.from?.nodeId) || !idMap.has(raw?.to?.nodeId)) return;
			const copy = JSON.parse(JSON.stringify(raw));
			copy.id = makeId("e");
			copy.from.nodeId = idMap.get(raw.from.nodeId);
			copy.to.nodeId = idMap.get(raw.to.nodeId);
			draft.edges.push(copy);
			edgeIds.push(copy.id);
		});
		selection.value = nodes.map(node => node.id);
		selectedEdges.value = edgeIds;
	});
}

function toggleGroup() {
	if (!doc.value || !selection.value.length) return;
	const groupNode = selectedNodes.value.find(node => node.type === "group");
	if (groupNode && selection.value.length === 1) {
		commit("解组", draft => {
			ungroup(draft, groupNode.id);
		});
		return;
	}
	commit("编组", draft => {
		const id = groupSelection(draft, selection.value.slice());
		if (id) selection.value = [id];
	});
}

function ungroupSelected() {
	if (!doc.value) return;
	const groups = selectedNodes.value.filter(node => node.type === "group");
	if (!groups.length) return;
	commit("解组", draft => {
		groups.forEach(node => ungroup(draft, node.id));
	});
}

function nudge(dx, dy) {
	if (!doc.value || props.kind === "mindmap" || !selection.value.length) return;
	const ids = selection.value.slice();
	commitTransient("微移", draft => {
		moveSelection(draft, ids, dx, dy);
	});
}

function cancelInteraction() {
	if (drag.value) {
		cancelDrag();
		return;
	}
	if (pathDraft.value) {
		cancelPath();
		return;
	}
	if (editingText.value) {
		editingText.value = null;
		return;
	}
	if (contextMenu.visible) {
		contextMenu.visible = false;
		return;
	}
	clearSelection();
}

// ---------- 快捷键 ----------
// 保存快捷键用捕获阶段拦截：画布打开时 Ctrl/Cmd+S 应保存画布，而不是只刷新笔记正文。
function onSaveShortcut(event) {
	if (!doc.value) return;
	if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
	if (String(event.key).toLowerCase() !== "s") return;
	event.preventDefault();
	event.stopImmediatePropagation();
	if (mindEditor.visible) saveMindEditor();
	saveDocument();
}

function onKeyDown(event) {
	if (!doc.value) return;
	// 演示模式由演示组件接管键盘，避免翻页/退出时触发编辑快捷键。
	if (presenting.value) return;
	if (isEditableTarget(event.target)) {
		if (event.key === "Escape") {
			event.preventDefault();
			cancelEditing();
		} else if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
			event.preventDefault();
			confirmEditing();
		}
		return;
	}
	if (contextMenu.visible && event.key === "Escape") {
		contextMenu.visible = false;
		return;
	}
	if (event.key === " " && !spacePressed.value) {
		spacePressed.value = true;
		event.preventDefault();
		return;
	}
	if (props.kind === "mindmap" && onMindKeyDown(event)) return;
	if (event.key === "Enter" && pathDraft.value) {
		event.preventDefault();
		finishPath();
		return;
	}
	if (event.key === "Escape" && pathDraft.value) {
		event.preventDefault();
		cancelPath();
		return;
	}
	if ((event.key === "Delete" || event.key === "Backspace") && selectionCount.value) {
		event.preventDefault();
		deleteSelection();
		return;
	}
	const action = shortcutAction(event);
	if (!action) return;
	event.preventDefault();
	runAction(action);
}

function onMindKeyDown(event) {
	const key = event.key;
	const mod = event.metaKey || event.ctrlKey;
	if (mod) {
		if (key === "/") {
			event.preventDefault();
			collapseMindSelection();
			return true;
		}
		return false;
	}
	if (key === "Tab") {
		event.preventDefault();
		if (event.shiftKey) liftMindSelection();
		else addChildToSelection();
		return true;
	}
	if (key === "Enter") {
		event.preventDefault();
		addSiblingToSelection();
		return true;
	}
	if (key === "Delete" || key === "Backspace") {
		event.preventDefault();
		deleteMindSelection();
		return true;
	}
	if (key === "F2") {
		event.preventDefault();
		editMindSelection();
		return true;
	}
	if (key === "Escape") {
		event.preventDefault();
		clearSelection();
		return true;
	}
	if (key.startsWith("Arrow")) {
		event.preventDefault();
		navigateMind(key);
		return true;
	}
	if (!event.altKey && key.length === 1 && key.trim()) {
		const target = mindTargetId();
		if (!target) return true;
		event.preventDefault();
		startTextEdit({ id: target, text: key }, key);
		return true;
	}
	return false;
}

function onKeyUp(event) {
	if (event.key === " ") spacePressed.value = false;
}

function runAction(action) {
	switch (action) {
		case "tool.select":
			setTool("select");
			break;
		case "tool.pan":
			setTool("pan");
			break;
		case "tool.pen":
			if (props.kind !== "mindmap") setTool("pen");
			break;
		case "tool.edge":
			if (props.kind !== "mindmap") setTool("edge");
			break;
		case "tool.text":
			if (props.kind === "mindmap") addChildToSelection();
			else setTool("text");
			break;
		case "tool.shape":
			if (props.kind === "mindmap") addChildToSelection();
			else if (props.kind === "flowchart" && tool.value === "shape") openShapeLibrary();
			else setTool("shape");
			break;
		case "tool.path":
			if (props.kind === "board") setTool("path");
			break;
		case "tool.eraser":
			if (props.kind === "board") setTool("eraser");
			break;
		case "tool.sticky":
			if (props.kind !== "mindmap") setTool("sticky");
			break;
		case "tool.lane":
			if (props.kind !== "mindmap") setTool("lane");
			break;
		case "tool.mindmap":
			if (props.kind === "board") setTool("mindmap");
			break;
		case "edit.undo":
			undo();
			break;
		case "edit.redo":
			redo();
			break;
		case "edit.save":
			saveDocument();
			break;
		case "edit.copy":
			copySelection();
			break;
		case "edit.cut":
			cutSelection();
			break;
		case "edit.paste":
			pasteClipboard();
			break;
		case "edit.duplicate":
			duplicateSelected();
			break;
		case "edit.delete":
			deleteSelection();
			break;
		case "edit.selectAll":
			selectAll();
			break;
		case "edit.nudgeUp":
			nudge(0, -1);
			break;
		case "edit.nudgeDown":
			nudge(0, 1);
			break;
		case "edit.nudgeLeft":
			nudge(-1, 0);
			break;
		case "edit.nudgeRight":
			nudge(1, 0);
			break;
		case "object.group":
			toggleGroup();
			break;
		case "edit.cancel":
			cancelInteraction();
			break;
		case "edit.confirm":
			confirmEditing();
			break;
		case "view.zoomIn":
			zoomIn();
			break;
		case "view.zoomOut":
			zoomOut();
			break;
		case "view.zoomReset":
			zoomReset();
			break;
		default:
			if (typeof action === "string" && action.startsWith("tool.")) setTool(action.slice(5));
			break;
	}
}

// ---------- 画布事件 ----------
// 泳道标题条命中：横向为顶部 32px，纵向为左侧 32px，优先于泳道内的子节点。
function findLaneHeaderAt(point) {
	if (!doc.value || !point) return null;
	const lanes = doc.value.nodes
		.filter(node => node && node.type === "lane" && !node.hidden)
		.sort((left, right) => (Number(right.z) || 0) - (Number(left.z) || 0));
	for (const lane of lanes) {
		const vertical = lane.orientation === "vertical";
		const rect = vertical
			? { x: lane.x, y: lane.y, w: 32, h: lane.h }
			: { x: lane.x, y: lane.y, w: lane.w, h: 32 };
		if (
			point.x >= rect.x &&
			point.x <= rect.x + rect.w &&
			point.y >= rect.y &&
			point.y <= rect.y + rect.h
		) return lane;
	}
	return null;
}

// 分区标题条命中：左上角约 260×32 的区域，优先于分区内的子节点。
function findSectionTitleAt(point) {
	if (!doc.value || !point) return null;
	const sections = doc.value.nodes
		.filter(node => node && node.type === "section" && !node.hidden)
		.sort((left, right) => (Number(right.z) || 0) - (Number(left.z) || 0));
	for (const section of sections) {
		const box = getNodeBounds(section);
		const rect = { x: box.x, y: box.y, w: Math.min(box.w, 260), h: 32 };
		if (pointInRect(point, rect)) return section;
	}
	return null;
}

function onDblClick(payload) {
	if (!doc.value) return;
	const point = fromPayloadPoint(payload);
	if (props.kind === "mindmap") {
		const id = mindIdFromPayload(payload.node);
		if (id) {
			startMindEdit(id);
			return;
		}
		createMindFloatingAt(point);
		return;
	}
	if (payload.pathVertex) {
		removePathVertex(payload.pathVertex);
		return;
	}
	if (payload.pathSegment) {
		insertPathVertex(payload.pathSegment);
		return;
	}
	if (payload.edgeControl?.kind === "waypoint") {
		commit("删除折点", draft => {
			const edge = findEdge(draft, payload.edgeControl.edgeId);
			removeEdgeWaypoint(edge, payload.edgeControl.index);
		});
		return;
	}
	const edge = payload.edge ? (typeof payload.edge === "string" ? findEdge(doc.value, payload.edge) : payload.edge) : null;
	if (edge) {
		startEdgeLabelEdit(edge);
		return;
	}
	const node = nodeFromPayload(payload.node);
	const headerSection = findSectionTitleAt(point);
	if (headerSection) {
		startTextEdit(headerSection);
		return;
	}
	const headerLane = props.kind === "flowchart" ? findLaneHeaderAt(point) : null;
	if (headerLane && (!node || node.type === "lane" || node.parentId === headerLane.id)) {
		startTextEdit(headerLane);
		return;
	}
	if (node) {
		if (node.type === "image") {
			requestReplaceImage(node.id);
			return;
		}
		if (node.type === "mindmap") {
			openMindEditor(node.id);
			return;
		}
		if (["shape", "text", "sticky", "lane"].includes(node.type)) {
			startTextEdit(node);
			return;
		}
		return;
	}
	if (pathDraft.value) {
		finishPath();
		return;
	}
	if (props.kind === "board") {
		createTextAt(point, "text");
		return;
	}
	if (props.kind === "flowchart") insertRecentShape(point);
}

function insertRecentShape(point) {
	const item = shapeItem(lastShapeId) || shapeItem("process") || { w: 160, h: 64 };
	const center = point || viewportCenterWorld();
	commit("插入形状", draft => {
		const node = buildNode({
			type: "shape",
			shape: lastShapeId,
			x: Math.round(center.x - item.w / 2),
			y: Math.round(center.y - item.h / 2),
			w: item.w,
			h: item.h,
			z: maxZ(draft) + 1,
			style: shapeDefaultStyle()
		});
		draft.nodes.push(node);
		selection.value = [node.id];
		selectedEdges.value = [];
	});
}

function onContextMenu(payload) {
	if (!doc.value) return;
	const event = payload?.event || {};
	const rect = stageHost.value?.getBoundingClientRect();
	const screen = payload?.screen || { x: 0, y: 0 };
	contextMenu.x = Number(event.clientX) || (rect ? rect.left + screen.x : 0);
	contextMenu.y = Number(event.clientY) || (rect ? rect.top + screen.y : 0);
	if (props.kind === "mindmap") {
		const id = mindIdFromPayload(payload.node);
		if (id) {
			selection.value = [id];
			selectedEdges.value = [];
		}
		contextMenu.items = buildMindMenuItems(id);
		contextMenu.visible = true;
		return;
	}
	const node = nodeFromPayload(payload.node);
	const edge = payload?.edge ? (typeof payload.edge === "string" ? findEdge(doc.value, payload.edge) : payload.edge) : null;
	if (node) {
		if (!selection.value.includes(node.id)) selection.value = [node.id];
		selectedEdges.value = [];
	} else if (edge) {
		selectedEdges.value = [edge.id];
		selection.value = [];
	}
	contextMenu.items = buildMenuItems(node, edge);
	contextMenu.visible = true;
}

function buildMindMenuItems(id) {
	if (!id) {
		return [
			{ id: "outline", label: "显示大纲" },
			{ id: "export-all", label: "导出整个画布" },
			{ id: "fit", label: "适应画布" }
		];
	}
	const isRoot = id === doc.value?.root?.id;
	return [
		{ id: "add-child", label: "添加子主题" },
		{ id: "add-sibling", label: "添加同级主题", disabled: isRoot },
		{ id: "edit-mind", label: "编辑主题" },
		{ id: "divider-1", label: "", divider: true },
		{ id: "toggle-collapse", label: "展开 / 折叠" },
		{ id: "copy-outline", label: "复制 Markdown 大纲" },
		{ id: "divider-2", label: "", divider: true },
		{ id: "delete-mind", label: "删除主题", disabled: isRoot }
	];
}

function buildMenuItems(node, edge) {
	if (node) {
		return [
			{ id: "copy", label: "复制" },
			{ id: "cut", label: "剪切" },
			{ id: "paste", label: "粘贴" },
			{ id: "duplicate", label: "创建副本" },
			{ id: "delete", label: "删除" },
			{ id: "divider-1", label: "", divider: true },
			{ id: "group", label: "编组" },
			{ id: "ungroup", label: "解组", disabled: node.type !== "group" },
			{ id: "divider-2", label: "", divider: true },
			{ id: "front", label: "置顶" },
			{ id: "back", label: "置底" },
			{ id: node.locked ? "unlock" : "lock", label: node.locked ? "解锁" : "锁定" },
			{ id: "hide", label: "隐藏" },
			{ id: "divider-3", label: "", divider: true },
			{ id: "align-left", label: "左对齐" },
			{ id: "align-hcenter", label: "水平居中" },
			{ id: "align-right", label: "右对齐" },
			{ id: "align-top", label: "顶部对齐" },
			{ id: "align-vmiddle", label: "垂直居中" },
			{ id: "align-bottom", label: "底部对齐" },
			{ id: "distribute-horizontal", label: "水平分布" },
			{ id: "distribute-vertical", label: "垂直分布" },
			{ id: "divider-4", label: "", divider: true },
			{ id: "export-selection", label: "导出画布" }
		];
	}
	if (edge) {
		return [
			{ id: "copy", label: "复制" },
			{ id: "cut", label: "剪切" },
			{ id: "delete", label: "删除" },
			{ id: "divider-1", label: "", divider: true },
			{ id: "edge-type-curve", label: "曲线" },
			{ id: "edge-type-elbow", label: "折线" },
			{ id: "edge-type-straight", label: "直线" }
		];
	}
	return [
		{ id: "paste", label: "粘贴", disabled: !readCanvasClipboard() },
		{ id: "select-all", label: "全选" },
		{ id: "divider-1", label: "", divider: true },
		{ id: "fit", label: "适应画布" },
		{ id: "export-all", label: "导出整个画布" }
	];
}

function onContextSelect(id) {
	const action = String(id || "");
	contextMenu.visible = false;
	if (!action || action.startsWith("divider")) return;
	if (action === "fit") return fit();
	if (action === "outline") {
		outlineVisible.value = true;
		return;
	}
	if (action === "add-child") return addChildToSelection();
	if (action === "add-sibling") return addSiblingToSelection();
	if (action === "edit-mind") return editMindSelection();
	if (action === "toggle-collapse") return collapseMindSelection();
	if (action === "delete-mind") return deleteMindSelection();
	if (action === "copy-outline") return copyMindmapOutline();
	if (action === "export-all" || action === "export-selection") return handleExport("svg");
	if (action.startsWith("edge-type-")) {
		const type = action.replace("edge-type-", "");
		commit("修改连线类型", draft => {
			for (const edgeId of selectedEdges.value) {
				const edge = findEdge(draft, edgeId);
				if (edge) edge.type = type;
			}
		});
		return;
	}
	onPanelAction(action);
}

// 行高变化后按需撑高文本/便签/形状，只增不减，保留用户手动高度。
function growNodeForLineHeight(node) {
	if (!node || !["text", "sticky", "shape"].includes(node.type)) return;
	const style = node.style || {};
	const fontSize = Number(style.fontSize) || (node.type === "sticky" ? 15 : 14);
	const fontWeight = Number(style.fontWeight) || 400;
	const fontFamily = String(style.fontFamily || "");
	const lineHeight = Number(style.lineHeight) || 1.4;
	const text = String(node.text ?? "");
	if (node.type === "shape") {
		if (shapeSupportsSections(node.shape) && splitSectionText(text).length > 1) {
			const needed = sectionTextRequiredHeight(text, node.w, fontSize, fontWeight, fontFamily, lineHeight);
			node.h = Math.max(node.h, Math.ceil(needed));
			return;
		}
		const lines = splitTextLines(text, Math.max(40, node.w - 16), fontSize, fontWeight, fontFamily);
		node.h = Math.max(node.h, Math.round(lines.length * fontSize * lineHeight + 16));
		return;
	}
	const pad = node.type === "sticky" ? 24 : 16;
	const lines = splitTextLines(text, Math.max(node.type === "sticky" ? 60 : 40, node.w - pad), fontSize, fontWeight, fontFamily);
	const minHeight = node.type === "sticky" ? 80 : 28;
	node.h = Math.max(node.h, minHeight, Math.round(lines.length * fontSize * lineHeight + pad));
}

// ---------- 属性面板 ----------
function onPatchStyle(payload) {
	const style = payload?.style || payload || {};
	if (props.kind === "mindmap") {
		patchMindNode({ style }, selection.value);
		return;
	}
	const adjustHeight = Object.prototype.hasOwnProperty.call(style, "lineHeight");
	commit("修改样式", draft => {
		for (const id of selection.value) {
			const node = findNode(draft, id);
			if (node) {
				node.style = { ...node.style, ...style };
				if (adjustHeight) growNodeForLineHeight(node);
			}
		}
		for (const id of selectedEdges.value) {
			const edge = findEdge(draft, id);
			if (!edge) continue;
			const edgeStyle = {};
			for (const [key, value] of Object.entries(style)) {
				if (EDGE_STYLE_KEYS.has(key)) edgeStyle[key] = value;
			}
			edge.style = { ...edge.style, ...edgeStyle };
		}
	});
}

// 便签尺寸预设：保持各节点中心点不变，一次提交便于撤销。
function onApplyStickySize(payload) {
	const width = Number(payload?.w);
	const height = Number(payload?.h);
	if (!(width > 0) || !(height > 0)) return;
	commit("调整便签尺寸", draft => {
		for (const id of selection.value) {
			const node = findNode(draft, id);
			if (!node || node.type !== "sticky") continue;
			const centerX = node.x + node.w / 2;
			const centerY = node.y + node.h / 2;
			node.w = width;
			node.h = height;
			node.x = centerX - width / 2;
			node.y = centerY - height / 2;
		}
	});
}

function onPatchEdge(payload) {
	const attrs = payload?.attrs || payload || {};
	commit("修改连线", draft => {
		for (const id of selectedEdges.value) {
			const edge = findEdge(draft, id);
			if (!edge) continue;
			if (attrs.style && typeof attrs.style === "object") {
				edge.style = { ...edge.style, ...attrs.style };
			}
			for (const [key, value] of Object.entries(attrs)) {
				if (key === "style") continue;
				if (EDGE_STYLE_KEYS.has(key)) edge.style[key] = value;
				else edge[key] = value;
			}
		}
	});
}

function onPatchNode(payload) {
	const attrs = payload?.attrs || payload || {};
	const requestedIds = Array.isArray(payload?.ids) ? payload.ids.map(String) : [];
	const targetId = String(payload?.id || "");
	if (props.kind === "mindmap") {
		return patchMindNode(attrs, requestedIds.length ? requestedIds : targetId ? [targetId] : selection.value);
	}
	const ids = requestedIds.length ? requestedIds : targetId ? [targetId] : selection.value;
	commit("修改节点", draft => {
		for (const id of ids) {
			const node = findNode(draft, id);
			if (!node) continue;
			const style = attrs.style && typeof attrs.style === "object" ? attrs.style : {};
			for (const [key, value] of Object.entries(attrs)) {
				if (key === "style") continue;
				if (NODE_STYLE_KEYS.has(key)) node.style[key] = value;
				else node[key] = value;
			}
			if (Object.keys(style).length) node.style = { ...node.style, ...style };
		}
	});
}

function patchMindNode(attrs, explicitId) {
	const ids = (Array.isArray(explicitId) ? explicitId : [explicitId || selection.value[0]]).filter(Boolean);
	if (!ids.length) return;
	commit("修改主题", draft => {
		for (const id of ids) {
			const node = findMindNode(draft.root, id) || (draft.floating || []).find(item => item.id === id);
			if (!node) continue;
			const style = attrs.style && typeof attrs.style === "object" ? attrs.style : {};
			for (const [key, value] of Object.entries(attrs)) {
				if (key === "style") continue;
				if (["note", "link", "icons", "image", "collapsed", "boundary", "text"].includes(key)) node[key] = value;
				else if (NODE_STYLE_KEYS.has(key) || ["bold", "italic", "shape"].includes(key)) {
					node.style = { ...(node.style || {}), [key]: value };
				}
			}
			if (Object.keys(style).length) node.style = { ...(node.style || {}), ...style };
		}
	});
}

function onPatchDoc(payload) {
	const attrs = payload?.attrs || payload || {};
	commit("更新画布设置", draft => {
		for (const [key, value] of Object.entries(attrs)) {
			if (key === "background" && value && typeof value === "object") {
				draft.background = { ...(draft.background || {}), ...value };
			} else if (key === "title") {
				draft.title = String(value);
				titleDraft.value = draft.title;
			} else {
				draft[key] = value;
			}
		}
	});
	if ("layout" in attrs || "theme" in attrs) {
		mindAnimVersion.value += 1;
	}
	if ("layout" in attrs) nextTick(fit);
}

function onPanelAction(id) {
	const action = String(id || "");
	if (!doc.value) return;
	if (action === "copy") return copySelection();
	if (action === "cut") return cutSelection();
	if (action === "paste") return pasteClipboard();
	if (action === "duplicate") return duplicateSelected();
	if (action === "delete") return deleteSelection();
	if (action === "select-all") return selectAll();
	if (action === "group") return toggleGroup();
	if (action === "ungroup") return ungroupSelected();
	if (action.includes("outline-toggle")) {
		if (props.kind !== "mindmap") return;
		toggleMindNodeById(selection.value[0]);
		return;
	}
	if (action.includes("export")) return handleExport(action === "export" ? "svg" : action);
	if (action.includes("import-outline")) return openOutlineImport();
	if (props.kind === "mindmap") return mindPanelAction(action);
	if (action === "replace-image") {
		const id = selection.value.length === 1 ? selection.value[0] : "";
		const node = id && doc.value ? findNode(doc.value, id) : null;
		if (node && node.type === "image") requestReplaceImage(node.id);
		return;
	}
	if (action === "crop-image") {
		openImageCrop();
		return;
	}
	const ids = selection.value.slice();
	if (action.startsWith("align-")) {
		commit("对齐", draft => alignSelection(draft, ids, action.replace("align-", "")));
		return;
	}
	if (action.startsWith("distribute-")) {
		const axis = action.includes("vertical") ? "vertical" : "horizontal";
		commit("分布", draft => distributeSelection(draft, ids, axis));
		return;
	}
	if (action === "match-width" || action === "match-height" || action === "match-size") {
		const key = action === "match-width" ? "w" : action === "match-height" ? "h" : "both";
		commit("统一尺寸", draft => matchSelectionSize(draft, ids, { key }));
		return;
	}
	if (action === "lock" || action === "unlock") {
		const lock = action === "lock";
		commit(lock ? "锁定" : "解锁", draft => setNodesLocked(draft, ids, lock));
		return;
	}
	if (action === "hide") {
		commit("隐藏", draft => setNodesHidden(draft, ids, true));
		clearSelection();
		return;
	}
	if (action === "front") {
		commit("置顶", draft => bringToFront(draft, ids));
		return;
	}
	if (action === "back") {
		commit("置底", draft => sendToBack(draft, ids));
		return;
	}
	if (action === "forward") {
		commit("上移一层", draft => bringForward(draft, ids));
		return;
	}
	if (action === "backward") {
		commit("下移一层", draft => sendBackward(draft, ids));
		return;
	}
	if (action.includes("lane-add")) {
		addLane(action.includes("vertical") ? "vertical" : "horizontal");
		return;
	}
	if (action.includes("lane-remove")) {
		commit("移出泳道", draft => {
			const laneIds = new Set(ids.filter(id => findNode(draft, id)?.type === "lane"));
			for (const node of draft.nodes) {
				if (node?.parentId && laneIds.has(node.parentId)) node.parentId = null;
			}
			draft.nodes = draft.nodes.filter(node => !laneIds.has(node.id));
			for (const id of ids) {
				const node = findNode(draft, id);
				if (node) node.parentId = null;
			}
			if (laneIds.size) assignLaneMembership(draft);
		});
		return;
	}
}

// 按当前选择范围创建泳道；无选中节点时，新泳道紧贴已有泳道排列，避免完全重叠。
function addLane(orientation) {
	if (!doc.value) return;
	const vertical = orientation === "vertical";
	const lanes = doc.value.nodes.filter(node => node && node.type === "lane" && !node.hidden);
	const targets = selectedNodes.value.filter(node => node.type !== "lane" && !node.hidden);
	const bounds = targets.length ? getNodesBounds(targets) : null;
	let x = 0;
	let y = 0;
	let w = 0;
	let h = 0;
	if (bounds) {
		const center = getBoundsCenter(bounds);
		w = vertical ? 240 : Math.max(520, Math.round(bounds.w + 120));
		h = vertical ? Math.max(480, Math.round(bounds.h + 120)) : Math.max(260, Math.round(bounds.h + 120));
		x = Math.round(center.x - w / 2);
		y = Math.round(center.y - h / 2);
	} else if (lanes.length) {
		const left = Math.min(...lanes.map(lane => lane.x));
		const top = Math.min(...lanes.map(lane => lane.y));
		const right = Math.max(...lanes.map(lane => lane.x + lane.w));
		const bottom = Math.max(...lanes.map(lane => lane.y + lane.h));
		if (vertical) {
			const last = lanes.reduce((acc, lane) => (lane.x + lane.w > acc.x + acc.w ? lane : acc), lanes[0]);
			w = last.w;
			h = bottom - top;
			x = Math.round(last.x + last.w + 16);
			y = Math.round(top);
		} else {
			const last = lanes.reduce((acc, lane) => (lane.y + lane.h > acc.y + acc.h ? lane : acc), lanes[0]);
			w = right - left;
			h = last.h;
			x = Math.round(left);
			y = Math.round(last.y + last.h + 16);
		}
	} else {
		const center = viewportCenterWorld();
		w = vertical ? 240 : 520;
		h = vertical ? 480 : 260;
		x = Math.round(center.x - w / 2);
		y = Math.round(center.y - h / 2);
	}
	if (gridSnapEnabled.value) {
		x = snapToGrid(x, GRID_SIZE);
		y = snapToGrid(y, GRID_SIZE);
	}
	let created = null;
	commit("插入泳道", draft => {
		created = buildNode({
			type: "lane",
			shape: vertical ? "laneV" : "laneH",
			orientation: vertical ? "vertical" : "horizontal",
			text: lanes.length ? `泳道 ${lanes.length + 1}` : "泳道",
			x,
			y,
			w,
			h,
			z: 0,
			style: { fill: "#f7f8fa", stroke: "#d9dedb", radius: 6 }
		});
		draft.nodes.push(created);
		sendToBack(draft, [created.id]);
		assignLaneMembership(draft);
	});
	if (created) {
		selection.value = [created.id];
		selectedEdges.value = [];
	}
}

function mindPanelAction(action) {
	if (action === "mind-summary") {
		createMindSummary();
		return;
	}
	if (action === "mind-relationship") {
		createMindRelationship();
		return;
	}
	if (action.includes("mind-add")) {
		addChildToSelection();
		return;
	}
	if (action.includes("sibling")) {
		addSiblingToSelection();
		return;
	}
	if (action.includes("mindmap-delete")) {
		deleteMindSelection();
		return;
	}
	if (action.includes("add-child")) {
		addChildToSelection();
		return;
	}
	if (action.includes("add-sibling")) {
		addSiblingToSelection();
		return;
	}
	if (action === "collapse-all" || action.includes("collapse")) {
		if (!doc.value) return;
		commit("全部折叠", draft => {
			const walk = node => {
				if (!node) return;
				if ((node.children || []).length) node.collapsed = true;
				(node.children || []).forEach(walk);
			};
			walk(draft.root);
		});
		return;
	}
	if (action === "expand-all" || action.includes("expand")) {
		if (!doc.value) return;
		commit("全部展开", draft => {
			const walk = node => {
				if (!node) return;
				node.collapsed = false;
				(node.children || []).forEach(walk);
			};
			walk(draft.root);
		});
		return;
	}
	if (action === "delete") {
		deleteMindSelection();
		return;
	}
	if (action.includes("export")) {
		handleExport("svg");
		return;
	}
	if (action.includes("import-outline")) openOutlineImport();
}

function onPanelSelectNode(id) {
	if (!id) return;
	selection.value = [id];
	selectedEdges.value = [];
}

function onPanelSelectNodes(ids) {
	if (!doc.value) return;
	const list = Array.isArray(ids) ? ids.map(String) : [];
	const available = new Set((doc.value.nodes || []).map(node => node.id));
	selection.value = list.filter(id => available.has(id));
	selectedEdges.value = [];
}

function onPanelDeleteNodes(ids) {
	if (!doc.value) return;
	const list = (Array.isArray(ids) ? ids.map(String) : []).filter(id => findNode(doc.value, id));
	if (!list.length) return;
	commit("删除", draft => removeSelection(draft, list, []));
	pruneSelection();
}

// 判断 ancestorId 是否为 nodeId 的祖先，用于阻止把容器拖入自身后代。
function isNodeAncestor(ancestorId, nodeId) {
	const seen = new Set();
	let cursor = findNode(doc.value, nodeId);
	while (cursor && cursor.parentId && !seen.has(cursor.parentId)) {
		if (cursor.parentId === ancestorId) return true;
		seen.add(cursor.parentId);
		cursor = findNode(doc.value, cursor.parentId);
	}
	return false;
}

// 图层树拖拽落点：inside 放入容器顶部，before / after 调整同级顺序。
function onLayerMove(payload) {
	if (!doc.value || props.kind === "mindmap") return;
	const requested = Array.isArray(payload?.ids) ? payload.ids.map(String) : [];
	const targetParentId = payload?.parentId ? String(payload.parentId) : null;
	if (targetParentId && !findNode(doc.value, targetParentId)) return;
	const valid = [...new Set(requested)].filter(id => {
		const node = findNode(doc.value, id);
		if (!node || id === targetParentId) return false;
		if (targetParentId && isNodeAncestor(id, targetParentId)) return false;
		return true;
	});
	// 多选容器与其子节点时只移动最上层容器，子节点通过 parentId 跟随。
	const moved = valid.filter(id => !valid.some(other => other !== id && isNodeAncestor(other, id)));
	if (!moved.length) return;
	const beforeId = payload?.beforeId ? String(payload.beforeId) : "";
	const position = String(payload?.position || "");
	commit("调整图层", draft => {
		let siblings = draft.nodes
			.filter(node => node && !moved.includes(node.id) && (node.parentId || null) === targetParentId)
			.sort((left, right) => (Number(left.z) || 0) - (Number(right.z) || 0));
		let index = 0;
		if (position === "inside") {
			index = siblings.length;
		} else if (beforeId) {
			// beforeId 是显示顺序中应位于被移动节点下方的同级节点，升序插入位置为它的下一位。
			const found = siblings.findIndex(node => node.id === beforeId);
			index = found >= 0 ? found + 1 : siblings.length;
		}
		for (const id of moved) {
			const node = findNode(draft, id);
			if (!node) continue;
			node.parentId = targetParentId;
			const lower = siblings[index - 1];
			const upper = siblings[index];
			if (!lower && !upper) node.z = 0;
			else if (!lower) node.z = (Number(upper.z) || 0) - 1;
			else if (!upper) node.z = (Number(lower.z) || 0) + 1;
			else node.z = ((Number(lower.z) || 0) + (Number(upper.z) || 0)) / 2;
			siblings = [...siblings.slice(0, index), node, ...siblings.slice(index)];
			index += 1;
		}
	});
}

function onPanelFocusNode(id) {
	if (!id) return;
	onPanelSelectNode(id);
	if (props.kind === "mindmap") {
		focusMindNode(id);
		return;
	}
	const node = doc.value ? findNode(doc.value, id) : null;
	if (node) centerOnWorld(getBoundsCenter(getNodeBounds(node)));
}

function onPanelOutlineToggle(id) {
	if (props.kind !== "mindmap") return;
	const target = id || selection.value[0];
	if (target) toggleMindNodeById(target);
}

function onPanelSearch(text) {
	const word = String(text || "").trim();
	outlineSearch.value = word;
	if (!word || !doc.value) return;
	if (props.kind === "mindmap") {
		const found = findMindNodeByText(doc.value.root, word);
		if (found) selection.value = [found.id];
		return;
	}
	const node = (doc.value.nodes || []).find(item => String(item.text || "").toLowerCase().includes(word.toLowerCase()));
	if (!node) return;
	selection.value = [node.id];
	selectedEdges.value = [];
	centerOnWorld(getBoundsCenter(getNodeBounds(node)));
}

function onPanelExport(id) {
	handleExport(id);
}

async function copyMindmapOutline() {
	if (props.kind !== "mindmap" || !doc.value?.root) {
		ElMessage.info("仅思维导图支持复制 Markdown 大纲");
		return;
	}
	try {
		await navigator.clipboard.writeText(mindmapToOutline(doc.value.root));
		ElMessage.success("已复制 Markdown 大纲");
	} catch (err) {
		ElMessage.error("复制失败，请检查剪贴板权限");
	}
}

// ---------- 导出与源码 ----------
async function handleExport(id) {
	const action = String(id || "");
	exportVisible.value = false;
	if (!doc.value) return;
	try {
		if (action.includes("import-outline")) {
			openOutlineImport();
			return;
		}
		if (action.includes("markdown")) {
			if (props.kind !== "mindmap" || !doc.value.root) {
				ElMessage.info("仅思维导图支持导出 Markdown 大纲");
				return;
			}
			const text = mindmapToOutline(doc.value.root);
			await navigator.clipboard.writeText(text);
			ElMessage.success("已复制 Markdown 大纲");
			return;
		}
		if (action.includes("copy") && (action.includes("png") || action.includes("image"))) {
			const ok = await copyCanvasPng(props.kind, doc.value, { scale: 2 });
			if (ok) ElMessage.success("已复制为图片");
			else ElMessage.warning("当前环境不支持复制图片");
			return;
		}
		if (action.includes("svg")) {
			downloadCanvasSvg(props.kind, doc.value, doc.value.title);
			ElMessage.success("已导出 SVG");
			return;
		}
		if (action.includes("png")) {
			const matched = action.match(/png-(\d)x/);
			const scale = matched ? Number(matched[1]) : 2;
			await downloadCanvasPng(props.kind, doc.value, { filename: doc.value.title, scale });
			ElMessage.success(`已导出 PNG（${scale}x）`);
			return;
		}
		if (action.includes("pdf")) {
			const selectionOnly = action.includes("selection");
			if (selectionOnly && !selection.value.length && !selectedEdges.value.length) {
				ElMessage.info("请先选择要导出的内容");
				return;
			}
			await downloadCanvasPdf(props.kind, doc.value, {
				filename: doc.value.title,
				selectionOnly,
				selection: [...selection.value],
				edges: [...selectedEdges.value]
			});
			ElMessage.success("已打开打印窗口，请选择“另存为 PDF”");
			return;
		}
		if (action.includes("json")) {
			copyJsonSource();
			return;
		}
	} catch (err) {
		ElMessage.error(err?.message || "导出失败");
	}
}

async function copyJsonSource() {
	if (!doc.value) return;
	try {
		const source = encodeCanvasDocument(props.kind, doc.value);
		await navigator.clipboard.writeText(source);
		ElMessage.success("已复制画布 JSON");
	} catch (err) {
		ElMessage.error("复制失败，请检查剪贴板权限");
	}
}

function openSourceDrawer() {
	if (!doc.value) return;
	try {
		sourceDrawerText.value = encodeCanvasDocument(props.kind, doc.value);
	} catch (err) {
		sourceDrawerText.value = "";
	}
	sourceDrawer.value = true;
}

function applySourceDrawer() {
	const text = String(sourceDrawerText.value || "");
	const result = decodeCanvasDocument(props.kind, text);
	if (!result.ok) {
		ElMessage.error(result.error || "源码无法解析");
		return;
	}
	commit("源码修改", draft => {
		for (const key of Object.keys(draft)) delete draft[key];
		Object.assign(draft, result.doc);
	});
	pruneSelection();
	titleDraft.value = result.doc.title || titleDraft.value;
	sourceDrawer.value = false;
	nextTick(fit);
	ElMessage.success("已应用源码");
}

function openOutlineImport() {
	if (props.kind !== "mindmap") {
		ElMessage.info("大纲导入仅支持思维导图");
		return;
	}
	outlineImportText.value = "";
	outlineImportVisible.value = true;
}

function applyOutlineImport() {
	const text = String(outlineImportText.value || "");
	if (!text.trim() || !doc.value) return;
	const next = outlineToMindmap(text, { title: doc.value.title });
	if (!next) {
		ElMessage.error("大纲内容为空");
		return;
	}
	commit("导入大纲", draft => {
		for (const key of Object.keys(draft)) delete draft[key];
		Object.assign(draft, next);
	});
	selection.value = next.root ? [next.root.id] : [];
	selectedEdges.value = [];
	outlineImportVisible.value = false;
	nextTick(fit);
	ElMessage.success("已导入大纲");
}

// ---------- 内嵌导图编辑 ----------
function openMindEditor(nodeId) {
	const node = doc.value ? findNode(doc.value, nodeId) : null;
	if (!node) return;
	const source =
		node.mindmap && node.mindmap.root && typeof node.mindmap.root === "object"
			? node.mindmap.root
			: createMindNode(node.text || "中心主题");
	mindEditor.nodeId = nodeId;
	mindEditor.tree = JSON.parse(JSON.stringify(source));
	mindEditor.rows = flattenMindmap(mindEditor.tree);
	mindEditor.visible = true;
}

function refreshMindRows() {
	mindEditor.rows = flattenMindmap(mindEditor.tree);
}

function addEmbeddedChild(row) {
	if (!mindEditor.tree) return;
	const node = addMindChild(mindEditor.tree, row.id);
	if (node) refreshMindRows();
}

function removeEmbeddedChild(row) {
	if (!mindEditor.tree || row.depth === 0) return;
	removeMindNode(mindEditor.tree, row.id);
	refreshMindRows();
}

function saveMindEditor() {
	if (!mindEditor.tree) return;
	const tree = JSON.parse(JSON.stringify(mindEditor.tree));
	commit("编辑内嵌导图", draft => {
		const node = findNode(draft, mindEditor.nodeId);
		if (!node) return;
		node.mindmap = {
			...(node.mindmap || {}),
			root: tree,
			layout: node.mindmap?.layout || "right",
			theme: node.mindmap?.theme || "default",
			lineStyle: node.mindmap?.lineStyle || "curve"
		};
		node.text = tree.text || node.text;
	});
	mindEditor.visible = false;
}

// ---------- 保存 / 冲突 / 关闭 ----------
function saveDocument() {
	if (!doc.value) return;
	const errors = checkCanvasLimits(doc.value);
	if (errors.length) {
		ElMessage.error(errors.slice(0, 2).join("；"));
		scheduleDraft();
		return;
	}
	let source = "";
	try {
		source = encodeCanvasDocument(props.kind, doc.value);
	} catch (err) {
		ElMessage.error("画布数据序列化失败，请检查内容");
		return;
	}
	if (canvasSourceBytes(source) > CANVAS_LIMITS.sourceBytes) {
		ElMessage.error("画布数据超过 2 MB，无法保存");
		return;
	}
	emit("save", source, doc.value.title);
	lastSourceRef = source;
	initialSource = source;
	draftSourceHash = hashCanvasSource(source);
	if (draftKey) clearCanvasDraft(draftKey);
	dirty.value = false;
	conflictBanner.value = false;
	savedFlash.value = true;
	window.clearTimeout(flashTimer);
	flashTimer = window.setTimeout(() => {
		savedFlash.value = false;
	}, 2000);
}

function overwriteSave() {
	saveDocument();
}

function reloadExternal() {
	const result = decodeCanvasDocument(props.kind, props.source);
	if (!result.ok) {
		ElMessage.error(result.error || "正文版本无法解析");
		return;
	}
	doc.value = result.doc;
	titleDraft.value = result.doc.title || kindLabel.value;
	initialSource = String(props.source || "");
	lastSourceRef = initialSource;
	draftSourceHash = hashCanvasSource(initialSource);
	history = createHistory(cloneDoc(doc.value), { limit: 80 });
	historyTick.value += 1;
	selection.value = props.kind === "mindmap" && result.doc.root ? [result.doc.root.id] : [];
	selectedEdges.value = [];
	dirty.value = false;
	conflictBanner.value = false;
	externalSource.value = "";
	draftKey = draftKeyFor(result.doc.title);
	clearCanvasDraft(draftKey);
	nextTick(fit);
	ElMessage.success("已重新加载正文版本");
}

async function requestClose() {
	if (dirty.value) {
		try {
			await ElMessageBox.confirm("画布还有未保存的修改，确定关闭吗？", "关闭画布", {
				confirmButtonText: "丢弃并关闭",
				cancelButtonText: "继续编辑",
				type: "warning",
				confirmButtonClass: "el-button--danger"
			});
		} catch (err) {
			return;
		}
		if (draftKey) clearCanvasDraft(draftKey);
	}
	emit("close");
}

function onTitleEnter(event) {
	event?.target?.blur?.();
}

// ---------- 生命周期 ----------
function onResize() {
	const previous = { w: stageSize.w, h: stageSize.h };
	measureStage();
	if (!userZoomed.value && (stageSize.w !== previous.w || stageSize.h !== previous.h)) fit();
}

function onWindowBlur() {
	spacePressed.value = false;
}

let stageObserver = null;

watch(
	() => props.source,
	value => {
		const next = String(value || "");
		if (!doc.value) return;
		if (next.trim() === String(lastSourceRef || "").trim()) {
			lastSourceRef = next;
			return;
		}
		if (dirty.value) {
			externalSource.value = next;
			conflictBanner.value = true;
			return;
		}
		const result = decodeCanvasDocument(props.kind, next);
		if (!result.ok) return;
		doc.value = result.doc;
		titleDraft.value = result.doc.title || kindLabel.value;
		initialSource = next;
		lastSourceRef = next;
		draftSourceHash = hashCanvasSource(next);
		history = createHistory(cloneDoc(doc.value), { limit: 80 });
		historyTick.value += 1;
		selection.value = props.kind === "mindmap" && result.doc.root ? [result.doc.root.id] : [];
		selectedEdges.value = [];
		if (draftKey) clearCanvasDraft(draftKey);
		draftKey = draftKeyFor(result.doc.title);
		nextTick(fit);
	}
);

watch(
	() => doc.value?.title,
	value => {
		if (value && value !== titleDraft.value) titleDraft.value = value;
	}
);

onMounted(() => {
	isNarrow.value = typeof window !== "undefined" && window.innerWidth < 900;
	initEditor();
	window.addEventListener("keydown", onSaveShortcut, true);
	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("keyup", onKeyUp);
	window.addEventListener("resize", onResize);
	window.addEventListener("paste", onWindowPaste);
	window.addEventListener("blur", onWindowBlur);
	if (typeof ResizeObserver !== "undefined" && stageHost.value) {
		stageObserver = new ResizeObserver(() => {
			const previous = { w: stageSize.w, h: stageSize.h };
			measureStage();
			if (!userZoomed.value && (stageSize.w !== previous.w || stageSize.h !== previous.h)) fit();
		});
		stageObserver.observe(stageHost.value);
	}
});

onBeforeUnmount(() => {
	window.removeEventListener("keydown", onSaveShortcut, true);
	window.removeEventListener("keydown", onKeyDown);
	window.removeEventListener("keyup", onKeyUp);
	window.removeEventListener("resize", onResize);
	window.removeEventListener("paste", onWindowPaste);
	window.removeEventListener("blur", onWindowBlur);
	window.clearTimeout(draftTimer);
	window.clearTimeout(flashTimer);
	if (dirty.value && doc.value) {
		try {
			draftKey = draftKeyFor(doc.value.title);
			saveCanvasDraft(draftKey, encodeCanvasDocument(props.kind, doc.value));
		} catch (err) {
			// 关闭时草稿写入失败不阻塞退出
		}
	}
	if (stageObserver) {
		stageObserver.disconnect();
		stageObserver = null;
	}
});
</script>

<template>
	<div class="ns-canvas-editor" :class="{ 'is-dark': isDark }" @contextmenu.prevent.stop>
		<div v-if="error" class="ns-canvas-error">
			<div class="ns-canvas-error-card">
				<div class="ns-canvas-error-title">无法打开 {{ kindLabel }}</div>
				<p class="ns-canvas-error-message">{{ error }}</p>
				<p class="ns-canvas-error-tip">可以修改下方源码后重新解析，或关闭返回笔记。</p>
				<textarea v-model="errorSource" class="ns-canvas-error-source" spellcheck="false">
				</textarea>
				<div class="ns-canvas-error-actions">
					<el-button @click="requestClose">关闭</el-button>
					<el-button type="primary" @click="retryParse">重新解析</el-button>
				</div>
			</div>
		</div>
		<template v-else>
			<header class="ns-canvas-topbar">
				<div class="ns-canvas-topbar-left">
					<button type="button" class="ns-canvas-icon-btn" title="返回笔记" @click="requestClose"><ArrowLeft :size="18" :stroke-width="1.8" /></button>
					<span class="ns-canvas-kind">{{ kindLabel }}</span>
					<input v-model="titleDraft" class="ns-canvas-title" :placeholder="kindLabel" spellcheck="false" @blur="commitTitle" @keydown.enter.prevent="onTitleEnter" />
					<span class="ns-canvas-save-state" :class="{ 'is-dirty': dirty }">{{ dirty ? "未保存" : "已保存" }}</span>
				</div>
				<div class="ns-canvas-topbar-right">
					<button type="button" class="ns-canvas-text-btn" title="查看源码" @click="openSourceDrawer"><Code :size="15" :stroke-width="1.8" /> <span>源码</span></button>
					<button type="button" class="ns-canvas-text-btn" title="复制画布 JSON" @click="copyJsonSource"><Copy :size="15" :stroke-width="1.8" /> <span>复制 JSON</span></button>
					<el-dropdown trigger="click" placement="bottom-end" @command="handleExport">
						<button type="button" class="ns-canvas-text-btn"><Download :size="15" :stroke-width="1.8" /> <span>导出</span> <ChevronDown :size="13" :stroke-width="1.8" /></button>
						<template #dropdown>
							<el-dropdown-menu>
								<el-dropdown-item command="svg">导出 SVG</el-dropdown-item>
								<el-dropdown-item command="png-1x">导出 PNG（1x）</el-dropdown-item>
								<el-dropdown-item command="png-2x">导出 PNG（2x）</el-dropdown-item>
								<el-dropdown-item command="png-3x">导出 PNG（3x）</el-dropdown-item>
								<el-dropdown-item command="pdf-all">导出 PDF（整块）</el-dropdown-item>
								<el-dropdown-item command="pdf-selection">导出 PDF（选中）</el-dropdown-item>
								<el-dropdown-item command="copy-png">复制为图片</el-dropdown-item>
								<template v-if="kind === 'mindmap'"><el-dropdown-item command="copy-markdown" divided>复制 Markdown 大纲</el-dropdown-item> <el-dropdown-item command="import-outline">导入大纲</el-dropdown-item></template>
								<el-dropdown-item command="copy-json" divided>复制 JSON</el-dropdown-item>
							</el-dropdown-menu>
						</template>
					</el-dropdown>
					<button type="button" class="ns-canvas-icon-btn" title="快捷键" @click="shortcutVisible = true"><HelpCircle :size="17" :stroke-width="1.8" /></button>
					<button type="button" class="ns-canvas-save-btn" :class="{ 'is-flash': savedFlash }" @click="saveDocument"><Save v-if="!savedFlash" :size="15" :stroke-width="1.8" /> <span>{{ savedFlash ? "已保存" : "保存" }}</span></button>
				</div>
			</header>
			<div v-if="draftBanner" class="ns-canvas-banner">
				<span class="ns-canvas-banner-text">发现未保存的草稿（ {{ draftTimeText }} ）</span>
				<div class="ns-canvas-banner-actions">
					<button type="button" class="ns-canvas-banner-btn" @click="restoreDraft">恢复</button>
					<button type="button" class="ns-canvas-banner-btn" @click="dismissDraft">使用正文版本</button>
				</div>
			</div>
			<div v-if="conflictBanner" class="ns-canvas-banner is-warning">
				<span class="ns-canvas-banner-text">正文已被其他位置修改，请选择处理方式</span>
				<div class="ns-canvas-banner-actions">
					<button type="button" class="ns-canvas-banner-btn" @click="overwriteSave">覆盖保存</button>
					<button type="button" class="ns-canvas-banner-btn" @click="reloadExternal">重新加载</button>
				</div>
			</div>
			<div class="ns-canvas-body">
				<div ref="stageHost" class="ns-canvas-stage-host">
					<CanvasStage v-if="doc && scene" ref="stageRef" :scene="scene" :doc="doc" :kind="kind" :viewport="viewport" :selection="selection" :selected-edges="selectedEdges" :hover="hover" :marquee="marquee" :guides="guides" :connect-preview="connectPreview" :draw-preview="drawPreview" :editing-text="editingText" :mindmap-nodes="mindmapNodes" :drop-hint="dropHint" :path-anchors="pathAnchors" :dark="isDark" :read-only="false" :grid="gridType" :grid-color="gridColor" :background="backgroundColor" :grid-size="GRID_SIZE" :tool="tool" :animate-version="mindAnimVersion" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @dblclick="onDblClick" @contextmenu="onContextMenu" @wheel="onWheel" @text-input="onTextInput" @text-commit="onTextCommit" @text-cancel="onTextCancel" @mindmap-toggle="toggleMindNodeById" @mindmap-add="onMindmapAdd" @quick-create="onQuickCreate" @drop="onStageDrop" />
					<div class="ns-canvas-float-history">
						<button type="button" class="ns-canvas-float-btn" title="撤销" :disabled="!canUndo" @click="undo"><Undo2 :size="16" :stroke-width="1.8" /></button>
						<button type="button" class="ns-canvas-float-btn" title="重做" :disabled="!canRedo" @click="redo"><Redo2 :size="16" :stroke-width="1.8" /></button>
					</div>
					<CanvasToolbar class="ns-canvas-float-tools" variant="vertical" :kind="kind" :tool="tool" :can-undo="canUndo" :can-redo="canRedo" :selection-count="selectionCount" @tool="onToolbarTool" @action="onToolbarAction" />
					<div class="ns-canvas-float-view">
						<button type="button" class="ns-canvas-float-btn" :class="{ active: tool === 'pan' }" title="抓手（按住空格临时平移）" @click="setTool('pan')"><Hand :size="16" :stroke-width="1.8" /></button>
						<button type="button" class="ns-canvas-float-btn" title="适应画布" @click="fit"><Scan :size="16" :stroke-width="1.8" /></button>
						<span class="ns-canvas-view-divider"></span>
						<button type="button" class="ns-canvas-float-btn" title="缩小" @click="zoomOut"><Minus :size="15" :stroke-width="1.8" /></button>
						<button type="button" class="ns-canvas-float-btn is-value" title="重置为 100%" @click="zoomReset">{{ zoomText }}</button>
						<button type="button" class="ns-canvas-float-btn" title="放大" @click="zoomIn"><Plus :size="15" :stroke-width="1.8" /></button>
						<span class="ns-canvas-view-divider"></span>
						<button type="button" class="ns-canvas-float-btn" title="快捷键与帮助" @click="shortcutVisible = true"><HelpCircle :size="16" :stroke-width="1.8" /></button>
					</div>
					<CanvasSelectionToolbar v-if="selectionToolbar" :left="selectionToolbar.left" :top="selectionToolbar.top" :kind="kind" :count="selection.length" @action="onPanelAction" />
					<div v-if="outlineVisible" class="ns-canvas-outline">
						<div class="ns-canvas-float-head">
							<span>大纲</span>
							<button type="button" class="ns-canvas-close-btn" title="关闭" @click="outlineVisible = false"><X :size="14" :stroke-width="1.8" /></button>
						</div>
						<MindmapOutline :root="mindRoot" :selected-id="mindSelection" :search="outlineSearch" @select="setSelection([$event])" @toggle="toggleMindNodeById" @rename="startMindEdit($event.id)" />
					</div>
					<div v-if="stickerVisible" class="ns-canvas-stickers">
						<div class="ns-canvas-float-head">
							<span>贴纸</span>
							<button type="button" class="ns-canvas-close-btn" title="关闭" @click="stickerVisible = false"><X :size="14" :stroke-width="1.8" /></button>
						</div>
						<div class="ns-canvas-sticker-grid">
							<button v-for="emoji in STICKER_EMOJIS" :key="emoji" type="button" class="ns-canvas-sticker" @click="insertSticker(emoji)">{{ emoji }}</button>
						</div>
					</div>
					<div v-if="exportVisible" class="ns-canvas-export">
						<div class="ns-canvas-float-head">
							<span>导出</span>
							<button type="button" class="ns-canvas-close-btn" title="关闭" @click="exportVisible = false"><X :size="14" :stroke-width="1.8" /></button>
						</div>
						<div class="ns-canvas-export-list">
							<button type="button" class="ns-canvas-export-item" @click="handleExport('svg')">导出 SVG</button>
							<button type="button" class="ns-canvas-export-item" @click="handleExport('png-1x')">导出 PNG（1x）</button>
							<button type="button" class="ns-canvas-export-item" @click="handleExport('png-2x')">导出 PNG（2x）</button>
							<button type="button" class="ns-canvas-export-item" @click="handleExport('png-3x')">导出 PNG（3x）</button>
							<button type="button" class="ns-canvas-export-item" @click="handleExport('pdf-all')">导出 PDF（整块）</button>
							<button type="button" class="ns-canvas-export-item" @click="handleExport('pdf-selection')">导出 PDF（选中）</button>
							<button type="button" class="ns-canvas-export-item" @click="handleExport('copy-png')">复制为图片</button>
							<button v-if="kind === 'mindmap'" type="button" class="ns-canvas-export-item" @click="handleExport('copy-markdown')">复制 Markdown 大纲</button>
							<button v-if="kind === 'mindmap'" type="button" class="ns-canvas-export-item" @click="openOutlineImport">导入大纲</button>
							<button type="button" class="ns-canvas-export-item" @click="handleExport('copy-json')">复制 JSON</button>
						</div>
					</div>
				</div>
				<aside v-if="!panelCollapsed" class="ns-canvas-panel" :class="{ 'is-floating': isNarrow }">
					<div class="ns-canvas-panel-head">
						<span>{{ kind === 'mindmap' ? '导图设置' : '属性' }}</span>
						<button type="button" class="ns-canvas-close-btn" title="收起面板" @click="panelCollapsed = true"><X :size="14" :stroke-width="1.8" /></button>
					</div>
					<CanvasPropertyPanel v-if="doc" class="ns-canvas-panel-body" :kind="kind" :doc="doc" :selection="selection" :selected-edges="selectedEdges" :dark="isDark" @patch-style="onPatchStyle" @patch-edge="onPatchEdge" @patch-node="onPatchNode" @patch-doc="onPatchDoc" @apply-sticky-size="onApplyStickySize" @action="onPanelAction" @select-node="onPanelSelectNode" @select-nodes="onPanelSelectNodes" @delete-nodes="onPanelDeleteNodes" @layer-move="onLayerMove" @focus-node="onPanelFocusNode" @outline-toggle="onPanelOutlineToggle" @search="onPanelSearch" @export="onPanelExport" @import-outline="openOutlineImport" @copy-outline="copyMindmapOutline" />
				</aside>
				<button v-else type="button" class="ns-canvas-panel-fab" :class="{ 'is-floating': isNarrow }" title="展开属性面板" @click="panelCollapsed = false">属性</button>
			</div>
			<footer class="ns-canvas-status">
				<span class="ns-canvas-status-tool">{{ toolHint }}</span>
				<span class="ns-canvas-status-item">已选 {{ selectionCount }}</span>
				<span v-if="kind === 'mindmap'" class="ns-canvas-status-item">主题 {{ mindmapNodes.length }}</span>
				<span v-else class="ns-canvas-status-item">节点 {{ nodeCount }} · 连线 {{ edgeCount }}</span>
				<span class="ns-canvas-status-item">{{ zoomText }}</span>
				<span class="ns-canvas-status-hint">空格拖拽平移 · Cmd/Ctrl+滚轮缩放 · 双击编辑</span>
			</footer>
		</template>
		<CanvasShapeLibrary :kind="kind" :x="shapeLib.x" :y="shapeLib.y" :visible="shapeLib.visible" @pick="onShapePick" @close="shapeLib.visible = false" />
		<CanvasTemplatePicker :kind="kind" :visible="templatePickerVisible" @pick="onTemplatePick" @close="templatePickerVisible = false" />
		<CanvasShortcutSheet :visible="shortcutVisible" @close="shortcutVisible = false" />
		<CanvasImageCrop v-if="cropTarget" :src="cropTarget.src" :crop="cropTarget.style?.crop" :aspect="(Number(cropTarget.w) || 1) / (Number(cropTarget.h) || 1)" @confirm="applyImageCrop" @cancel="closeImageCrop" />
		<CanvasContextMenu v-if="contextMenu.visible" :x="contextMenu.x" :y="contextMenu.y" :items="contextMenu.items" @select="onContextSelect" @close="contextMenu.visible = false" />
		<CanvasPresentation v-if="presenting" :sections="presentSections" :scene="scene" :bounds="sceneBounds" :dark="isDark" :background="backgroundColor" :grid="gridType" :grid-color="gridColor" @close="closePresentation" />
		<el-drawer v-model="sourceDrawer" title="画布源码" size="520px" append-to-body :z-index="3100">
			<div class="ns-canvas-drawer">
				<p class="ns-canvas-drawer-tip">修改后点击「应用」会按当前类型重新解析，解析失败会保留原画布。</p>
				<textarea v-model="sourceDrawerText" class="ns-canvas-source" spellcheck="false">
				</textarea>
			</div>
			<template #footer>
				<el-button @click="sourceDrawer = false">取消</el-button>
				<el-button type="primary" @click="applySourceDrawer">应用</el-button>
			</template>
		</el-drawer>
		<el-dialog v-model="outlineImportVisible" title="导入 Markdown 大纲" width="560px" append-to-body :z-index="3100">
			<p class="ns-canvas-drawer-tip">使用「# 标题」和「- 缩进列表」描述层级，导入后可继续编辑。</p>
			<textarea v-model="outlineImportText" class="ns-canvas-source is-short" spellcheck="false" placeholder="# 中心主题&#10;- 分支一&#10;  - 子主题">
			</textarea>
			<template #footer>
				<el-button @click="outlineImportVisible = false">取消</el-button>
				<el-button type="primary" @click="applyOutlineImport">导入</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="mindEditor.visible" title="编辑内嵌思维导图" width="560px" append-to-body :z-index="3100">
			<div class="ns-canvas-mind-editor">
				<div v-for="row in mindEditor.rows" :key="row.id" class="ns-canvas-mind-row" :style="{ paddingLeft: 8 + row.depth * 18 + 'px' }">
					<input v-model="row.node.text" class="ns-canvas-mind-input" :placeholder="row.depth === 0 ? '中心主题' : '主题'" />
					<button type="button" class="ns-canvas-mini-btn" title="添加子主题" @click="addEmbeddedChild(row)">+</button>
					<button v-if="row.depth > 0" type="button" class="ns-canvas-mini-btn is-danger" title="删除" @click="removeEmbeddedChild(row)"><X :size="12" :stroke-width="2" /></button>
				</div>
			</div>
			<template #footer>
				<el-button @click="mindEditor.visible = false">取消</el-button>
				<el-button type="primary" @click="saveMindEditor">确定</el-button>
			</template>
		</el-dialog>
		<input ref="fileInput" class="ns-canvas-file" type="file" accept="image/*" @change="onFilePicked" />
	</div>
</template>

<style scoped>
.ns-canvas-editor {
	--ns-bg: var(--el-bg-color, #ffffff);
	--ns-surface: var(--el-bg-color, #ffffff);
	--ns-subtle: #f5f7fa;
	--ns-border: #e5e7eb;
	--ns-border-soft: #f0f2f5;
	--ns-text: #1f2329;
	--ns-text-secondary: #646a73;
	--ns-text-muted: #8f959e;
	--ns-primary: var(--el-color-primary, #3370ff);
	--ns-primary-soft: #eef3ff;
	--ns-danger: #f54a45;
	--ns-warning-bg: #fff8e6;
	--ns-warning-border: #ffe1a8;
	--ns-warning-text: #8a5a00;
	--ns-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
	position: fixed;
	inset: 0;
	z-index: 3000;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	background: var(--ns-bg);
	color: var(--ns-text);
	font-size: 13px;
	line-height: 1.5;
}

.ns-canvas-editor.is-dark {
	--ns-bg: #191b1f;
	--ns-surface: #22252b;
	--ns-subtle: #262a31;
	--ns-border: #33373f;
	--ns-border-soft: #2b2f36;
	--ns-text: #e6e8eb;
	--ns-text-secondary: #a9b0ba;
	--ns-text-muted: #7c848f;
	--ns-primary-soft: #233157;
	--ns-warning-bg: #3a2f17;
	--ns-warning-border: #5c4a21;
	--ns-warning-text: #e8c97a;
	--ns-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
	--el-bg-color: #22252b;
	--el-bg-color-overlay: #262a31;
	--el-text-color-primary: #e6e8eb;
	--el-text-color-regular: #c4cad3;
	--el-text-color-secondary: #a9b0ba;
	--el-border-color: #3a3f48;
	--el-border-color-light: #33373f;
	--el-border-color-lighter: #2b2f36;
	--el-fill-color-light: #262a31;
	--el-fill-color-blank: #22252b;
}

/* ---------- 顶部栏 ---------- */
.ns-canvas-topbar {
	flex: 0 0 48px;
	display: flex;
	align-items: center;
	gap: 8px;
	height: 48px;
	padding: 0 10px;
	border-bottom: 1px solid var(--ns-border);
	background: var(--ns-surface);
}

.ns-canvas-topbar-left {
	flex: 1 1 auto;
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.ns-canvas-topbar-right {
	flex: 1 1 auto;
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 6px;
	min-width: 0;
}

.ns-canvas-kind {
	flex-shrink: 0;
	padding: 1px 8px;
	border-radius: 10px;
	background: var(--ns-primary-soft);
	color: var(--ns-primary);
	font-size: 12px;
	line-height: 18px;
}

.ns-canvas-title {
	flex: 0 1 240px;
	min-width: 80px;
	max-width: 320px;
	height: 28px;
	padding: 0 8px;
	border: 1px solid transparent;
	border-radius: 6px;
	background: transparent;
	color: var(--ns-text);
	font: inherit;
	font-size: 14px;
	font-weight: 600;
	outline: none;
}

.ns-canvas-title:hover {
	background: var(--ns-subtle);
}

.ns-canvas-title:focus {
	border-color: var(--ns-primary);
	background: var(--ns-surface);
}

.ns-canvas-save-state {
	flex-shrink: 0;
	font-size: 12px;
	color: var(--ns-text-muted);
}

.ns-canvas-save-state.is-dirty {
	color: #e6a23c;
}

.ns-canvas-icon-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	padding: 0;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--ns-text-secondary);
	cursor: pointer;
}

.ns-canvas-icon-btn:hover {
	background: var(--ns-subtle);
	color: var(--ns-text);
}

.ns-canvas-icon-btn:disabled {
	background: transparent;
	opacity: 0.35;
	cursor: default;
}

.ns-canvas-text-btn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	height: 28px;
	padding: 0 8px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--ns-text-secondary);
	font-size: 12px;
	cursor: pointer;
}

.ns-canvas-text-btn:hover {
	background: var(--ns-subtle);
	color: var(--ns-text);
}

.ns-canvas-divider {
	width: 1px;
	height: 18px;
	margin: 0 4px;
	background: var(--ns-border);
}

.ns-canvas-zoom {
	min-width: 48px;
	height: 28px;
	padding: 0 4px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--ns-text-secondary);
	font-size: 12px;
	cursor: pointer;
}

.ns-canvas-zoom:hover {
	background: var(--ns-subtle);
}

.ns-canvas-save-btn {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	height: 30px;
	margin-left: 4px;
	padding: 0 14px;
	border: 0;
	border-radius: 6px;
	background: var(--ns-primary);
	color: #ffffff;
	font-size: 13px;
	cursor: pointer;
}

.ns-canvas-save-btn:hover {
	filter: brightness(1.05);
}

.ns-canvas-save-btn.is-flash {
	background: #00b42a;
}

/* ---------- 提示横幅 ---------- */
.ns-canvas-banner {
	flex: 0 0 auto;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 7px 14px;
	border-bottom: 1px solid var(--ns-border-soft);
	background: var(--ns-primary-soft);
	color: var(--ns-text-secondary);
	font-size: 12px;
}

.ns-canvas-banner.is-warning {
	border-bottom-color: var(--ns-warning-border);
	background: var(--ns-warning-bg);
	color: var(--ns-warning-text);
}

.ns-canvas-banner-text {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.ns-canvas-banner-actions {
	display: flex;
	gap: 8px;
	flex-shrink: 0;
}

.ns-canvas-banner-btn {
	height: 24px;
	padding: 0 10px;
	border: 1px solid var(--ns-border);
	border-radius: 5px;
	background: var(--ns-surface);
	color: inherit;
	font-size: 12px;
	cursor: pointer;
}

.ns-canvas-banner-btn:hover {
	border-color: var(--ns-primary);
	color: var(--ns-primary);
}

/* ---------- 主体 ---------- */
.ns-canvas-body {
	position: relative;
	flex: 1 1 auto;
	display: flex;
	align-items: stretch;
	min-height: 0;
	background: var(--ns-subtle);
}

.ns-canvas-stage-host {
	position: relative;
	flex: 1 1 auto;
	min-width: 0;
	min-height: 0;
	overflow: hidden;
	background: var(--ns-bg);
}

/* 左上角撤销/重做浮条 */
.ns-canvas-float-history {
	position: absolute;
	left: 12px;
	top: 10px;
	z-index: 7;
	display: flex;
	align-items: center;
	gap: 2px;
	height: 32px;
	padding: 0 4px;
	border: 1px solid var(--ns-border);
	border-radius: 8px;
	background: var(--ns-surface);
	box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
}

/* 左侧竖向主工具条，贴合语雀的悬浮布局 */
.ns-canvas-float-tools {
	position: absolute;
	left: 12px;
	top: 54px;
	z-index: 7;
	max-height: calc(100% - 70px);
	overflow-y: auto;
	overflow-x: hidden;
	border: 1px solid var(--ns-border);
	border-radius: 10px;
	background: var(--ns-surface);
	box-shadow: 0 6px 18px rgba(15, 23, 42, 0.1);
	scrollbar-width: none;
}

.ns-canvas-float-tools::-webkit-scrollbar {
	display: none;
}

/* 右上角视图控制簇 */
.ns-canvas-float-view {
	position: absolute;
	right: 12px;
	top: 10px;
	z-index: 7;
	display: flex;
	align-items: center;
	gap: 1px;
	height: 32px;
	padding: 0 4px;
	border: 1px solid var(--ns-border);
	border-radius: 8px;
	background: var(--ns-surface);
	box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
}

.ns-canvas-float-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 26px;
	height: 26px;
	padding: 0;
	border: 0;
	border-radius: 5px;
	background: transparent;
	color: var(--ns-text-secondary);
	font: inherit;
	font-size: 12px;
	cursor: pointer;
}

.ns-canvas-float-btn:hover {
	background: var(--ns-subtle);
	color: var(--ns-text);
}

.ns-canvas-float-btn.active {
	background: rgba(51, 112, 255, 0.12);
	color: var(--ns-primary);
}

.ns-canvas-float-btn:disabled {
	opacity: 0.35;
	cursor: not-allowed;
}

.ns-canvas-float-btn.is-value {
	width: auto;
	min-width: 44px;
	padding: 0 4px;
	font-variant-numeric: tabular-nums;
}

.ns-canvas-view-divider {
	width: 1px;
	height: 16px;
	margin: 0 3px;
	background: var(--ns-border);
}

.ns-canvas-panel {
	flex: 0 0 280px;
	display: flex;
	flex-direction: column;
	min-height: 0;
	border-left: 1px solid var(--ns-border);
	background: var(--ns-surface);
}

.ns-canvas-panel.is-floating {
	position: absolute;
	left: 0;
	right: 0;
	top: auto;
	bottom: 0;
	z-index: 6;
	width: auto;
	max-height: 52%;
	border-top: 1px solid var(--ns-border);
	border-left: 0;
	border-radius: 12px 12px 0 0;
	box-shadow: var(--ns-shadow);
}

.ns-canvas-panel-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex: 0 0 36px;
	height: 36px;
	padding: 0 8px 0 12px;
	border-bottom: 1px solid var(--ns-border-soft);
	color: var(--ns-text-secondary);
	font-size: 12px;
	font-weight: 600;
}

.ns-canvas-panel-body {
	flex: 1 1 auto;
	min-height: 0;
	overflow: auto;
}

.ns-canvas-panel-fab {
	position: absolute;
	right: 12px;
	bottom: 16px;
	z-index: 6;
	height: 30px;
	padding: 0 12px;
	border: 1px solid var(--ns-border);
	border-radius: 15px;
	background: var(--ns-surface);
	box-shadow: var(--ns-shadow);
	color: var(--ns-text-secondary);
	font-size: 12px;
	cursor: pointer;
}

.ns-canvas-close-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	padding: 0;
	border: 0;
	border-radius: 5px;
	background: transparent;
	color: var(--ns-text-muted);
	cursor: pointer;
}

.ns-canvas-close-btn:hover {
	background: var(--ns-subtle);
	color: var(--ns-text);
}

/* ---------- 底部状态栏 ---------- */
.ns-canvas-status {
	flex: 0 0 28px;
	display: flex;
	align-items: center;
	gap: 14px;
	height: 28px;
	padding: 0 12px;
	border-top: 1px solid var(--ns-border);
	background: var(--ns-surface);
	color: var(--ns-text-muted);
	font-size: 11px;
	white-space: nowrap;
	overflow: hidden;
}

.ns-canvas-status-tool {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	color: var(--ns-text-secondary);
}

.ns-canvas-status-item {
	flex-shrink: 0;
}

.ns-canvas-status-hint {
	flex-shrink: 0;
	margin-left: auto;
}

/* ---------- 错误面板 ---------- */
.ns-canvas-error {
	flex: 1 1 auto;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 24px;
	background: var(--ns-subtle);
}

.ns-canvas-error-card {
	display: flex;
	flex-direction: column;
	gap: 10px;
	width: min(680px, 100%);
	max-height: 100%;
	padding: 20px;
	border: 1px solid var(--ns-border);
	border-radius: 12px;
	background: var(--ns-surface);
	box-shadow: var(--ns-shadow);
}

.ns-canvas-error-title {
	color: var(--ns-text);
	font-size: 16px;
	font-weight: 700;
}

.ns-canvas-error-message {
	margin: 0;
	color: var(--ns-danger);
	font-size: 13px;
}

.ns-canvas-error-tip {
	margin: 0;
	color: var(--ns-text-muted);
	font-size: 12px;
}

.ns-canvas-error-source {
	min-height: 240px;
	padding: 10px;
	border: 1px solid var(--ns-border);
	border-radius: 8px;
	background: var(--ns-subtle);
	color: var(--ns-text);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 12px;
	line-height: 1.6;
	resize: vertical;
	outline: none;
}

.ns-canvas-error-source:focus {
	border-color: var(--ns-primary);
}

.ns-canvas-error-actions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
}

/* ---------- 浮动面板 ---------- */
.ns-canvas-outline {
	position: absolute;
	top: 10px;
	left: 64px;
	z-index: 8;
	display: flex;
	flex-direction: column;
	width: 320px;
	max-height: calc(100% - 24px);
}

.ns-canvas-outline :deep(.ns-mindmap-outline) {
	flex: 1 1 auto;
	min-height: 0;
	margin-top: -1px;
	border-radius: 0 0 10px 10px;
	box-shadow: var(--ns-shadow);
}

.ns-canvas-float-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	height: 34px;
	padding: 0 8px 0 12px;
	border: 1px solid var(--ns-border);
	border-radius: 10px 10px 0 0;
	background: var(--ns-surface);
	color: var(--ns-text-secondary);
	font-size: 12px;
	font-weight: 600;
}

.ns-canvas-stickers {
	position: absolute;
	top: 54px;
	right: 12px;
	z-index: 8;
	width: 260px;
	overflow: hidden;
	border-radius: 10px;
	background: var(--ns-surface);
	box-shadow: var(--ns-shadow);
}

.ns-canvas-stickers .ns-canvas-float-head {
	border: 0;
	border-bottom: 1px solid var(--ns-border-soft);
	border-radius: 0;
}

.ns-canvas-sticker-grid {
	display: grid;
	grid-template-columns: repeat(5, 1fr);
	gap: 4px;
	padding: 8px;
}

.ns-canvas-sticker {
	height: 36px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	font-size: 20px;
	cursor: pointer;
}

.ns-canvas-sticker:hover {
	background: var(--ns-subtle);
}

.ns-canvas-export {
	position: absolute;
	top: 54px;
	right: 12px;
	z-index: 8;
	width: 200px;
	overflow: hidden;
	border-radius: 10px;
	background: var(--ns-surface);
	box-shadow: var(--ns-shadow);
}

.ns-canvas-export .ns-canvas-float-head {
	border: 0;
	border-bottom: 1px solid var(--ns-border-soft);
	border-radius: 0;
}

.ns-canvas-export-list {
	display: flex;
	flex-direction: column;
	padding: 6px;
}

.ns-canvas-export-item {
	height: 30px;
	padding: 0 10px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--ns-text-secondary);
	font-size: 12px;
	text-align: left;
	cursor: pointer;
}

.ns-canvas-export-item:hover {
	background: var(--ns-subtle);
	color: var(--ns-text);
}

/* ---------- 弹层内容 ---------- */
.ns-canvas-drawer {
	display: flex;
	flex-direction: column;
	gap: 8px;
	height: 100%;
}

.ns-canvas-drawer-tip {
	margin: 0 0 8px;
	color: #8f959e;
	font-size: 12px;
	line-height: 1.6;
}

.ns-canvas-source {
	width: 100%;
	min-height: 320px;
	padding: 10px;
	border: 1px solid #e5e7eb;
	border-radius: 8px;
	background: #f5f7fa;
	color: #1f2329;
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 12px;
	line-height: 1.6;
	resize: vertical;
	outline: none;
}

.ns-canvas-source:focus {
	border-color: #3370ff;
}

.ns-canvas-source.is-short {
	min-height: 200px;
}

.ns-canvas-mind-editor {
	display: flex;
	flex-direction: column;
	gap: 6px;
	max-height: 52vh;
	overflow: auto;
}

.ns-canvas-mind-row {
	display: flex;
	align-items: center;
	gap: 4px;
}

.ns-canvas-mind-input {
	flex: 1 1 auto;
	height: 28px;
	padding: 0 8px;
	border: 1px solid #e5e7eb;
	border-radius: 5px;
	background: #ffffff;
	color: #1f2329;
	font-size: 13px;
	outline: none;
}

.ns-canvas-mind-input:focus {
	border-color: #3370ff;
}

.ns-canvas-mini-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	padding: 0;
	border: 1px solid #e5e7eb;
	border-radius: 5px;
	background: #ffffff;
	color: #646a73;
	font-size: 14px;
	line-height: 1;
	cursor: pointer;
}

.ns-canvas-mini-btn:hover {
	border-color: #3370ff;
	color: #3370ff;
}

.ns-canvas-mini-btn.is-danger {
	color: #f54a45;
}

.ns-canvas-file {
	display: none;
}

@media (max-width: 900px) {
	.ns-canvas-text-btn span {
		display: none;
	}

	.ns-canvas-outline {
		left: 12px;
		right: 12px;
		width: auto;
	}
}
</style>
