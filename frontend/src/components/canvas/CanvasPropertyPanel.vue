<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { MINDMAP_THEMES, STICKY_PRESETS, STICKY_SIZE_PRESETS } from "../../utils/canvas/constants.js";
import { findMindNode, flattenMindmap } from "../../utils/canvas/mindmap.js";
import { BOARD_SHAPES, FLOWCHART_SHAPES } from "../../utils/canvas/shapes.js";
import CanvasLayerPanel from "./CanvasLayerPanel.vue";

const MIXED = Symbol("mixed");

const props = defineProps({
	kind: { type: String, default: "board" },
	doc: { type: Object, required: true },
	selection: { type: Array, default: () => [] },
	selectedEdges: { type: Array, default: () => [] },
	dark: { type: Boolean, default: false },
});

const emit = defineEmits([
	"patch-style",
	"apply-sticky-size",
	"patch-edge",
	"patch-node",
	"patch-doc",
	"action",
	"select-node",
	"select-nodes",
	"delete-nodes",
	"layer-move",
	"focus-node",
	"outline-toggle",
	"search",
	"export",
	"import-outline",
	"copy-outline",
]);

const collapsed = ref(false);
const tab = ref("style");
const query = ref("");
const renamingId = ref("");
const renameValue = ref("");
let renameInputEl = null;

function setRenameInput(element) {
	renameInputEl = element;
}

const TABS = computed(() =>
	props.kind === "mindmap"
		? [
				{ id: "style", label: "样式" },
				{ id: "theme", label: "主题" },
				{ id: "outline", label: "大纲" },
			]
		: [
				{ id: "style", label: "样式" },
				{ id: "layers", label: "图层" },
				{ id: "page", label: "页面" },
			],
);

const panelTitle = computed(() => {
	if (props.kind === "mindmap") return "导图属性";
	if (props.kind === "flowchart") return "流程属性";
	return "画板属性";
});

watch(
	() => props.kind,
	() => {
		tab.value = "style";
	},
);

const docNodes = computed(() => props.doc?.nodes || []);
const selectedNodes = computed(() =>
	(props.selection || [])
		.map(id => docNodes.value.find(node => node && node.id === id) || findMindNode(props.doc?.root, id) || null)
		.filter(Boolean),
);
const selectedEdgeList = computed(() =>
	(props.selectedEdges || []).map(id => (props.doc?.edges || []).find(edge => edge && edge.id === id)).filter(Boolean),
);
const onlyLanes = computed(() => selectedNodes.value.length > 0 && selectedNodes.value.every(node => node?.type === "lane"));
const onlySections = computed(() => selectedNodes.value.length > 0 && selectedNodes.value.every(node => node?.type === "section"));
const onlySticky = computed(() => selectedNodes.value.length > 0 && selectedNodes.value.every(node => node?.type === "sticky"));
const laneOrientation = computed(() => {
	const value = commonOf(selectedNodes.value, node => node?.orientation || "horizontal");
	return value === MIXED ? "" : value;
});
const mindNode = computed(() => (props.kind === "mindmap" ? selectedNodes.value[0] || null : null));
const mindStyle = computed(() => mindNode.value?.style || {});
const mindNodeTextById = computed(() => {
	const map = new Map();
	for (const row of flattenMindmap(props.doc?.root)) map.set(row.id, row.text);
	for (const item of props.doc?.floating || []) map.set(item.id, item.text);
	return map;
});
const relatedSummaries = computed(() => {
	const id = mindNode.value?.id;
	if (props.kind !== "mindmap" || !id) return [];
	return (props.doc?.summaries || []).filter(item => Array.isArray(item?.nodeIds) && item.nodeIds.includes(id));
});
const relatedRelationships = computed(() => {
	const id = mindNode.value?.id;
	if (props.kind !== "mindmap" || !id) return [];
	return (props.doc?.relationships || []).filter(item => item && (item.fromId === id || item.toId === id));
});
const primaryEdge = computed(() => selectedEdgeList.value[0] || null);
const singleImageNode = computed(() =>
	props.kind !== "mindmap" && selectedNodes.value.length === 1 && selectedNodes.value[0]?.type === "image"
		? selectedNodes.value[0]
		: null,
);
const imageFitValue = computed(() => {
	const style = singleImageNode.value?.style || {};
	const value = String(style.imageFit || style.fit || "cover");
	return IMAGE_FITS.some(item => item.id === value) ? value : "cover";
});

function commonOf(list, getter) {
	if (!list.length) return undefined;
	const first = getter(list[0]);
	return list.every(item => {
		const value = getter(item);
		return value === first || JSON.stringify(value) === JSON.stringify(first);
	})
		? first
		: MIXED;
}

function styleCommon(key) {
	return commonOf(selectedNodes.value, node => node?.style?.[key]);
}

function styleValue(key, fallback = "") {
	const value = styleCommon(key);
	return value === MIXED || value === undefined || value === null ? fallback : value;
}

function styleMixed(key) {
	return styleCommon(key) === MIXED;
}

function colorValue(key, fallback = "#ffffff") {
	const value = String(styleValue(key, fallback));
	return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function numberValue(key, fallback = 0) {
	const value = Number(styleValue(key, fallback));
	return Number.isFinite(value) ? value : fallback;
}

function nodeAttr(key, fallback = "") {
	const value = commonOf(selectedNodes.value, node => node?.[key]);
	return value === MIXED || value === undefined || value === null ? fallback : value;
}

function nodeAttrMixed(key) {
	return commonOf(selectedNodes.value, node => node?.[key]) === MIXED;
}

function edgeAttr(key, fallback = "") {
	const value = commonOf(selectedEdgeList.value, edge => edge?.[key]);
	return value === MIXED || value === undefined || value === null ? fallback : value;
}

function edgeStyleAttr(key, fallback = "") {
	const value = commonOf(selectedEdgeList.value, edge => edge?.style?.[key]);
	return value === MIXED || value === undefined || value === null ? fallback : value;
}

const opacityPercent = computed(() => Math.round(numberValue("opacity", 1) * 100));
const compactValue = computed(() => {
	const value = Number(props.doc?.meta?.compact);
	return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 50;
});

const FILL_COLORS = ["#ffffff", "#f7f8fa", "#e8f3ff", "#eef2ff", "#eefbf3", "#fff7e8", "#ffece8", "#fff3b0"];
const STROKE_COLORS = ["#c9d1cc", "#3370ff", "#7b61ff", "#00a870", "#ff7d00", "#f54a45", "#1f2329", "#8f959e"];
const ICON_OPTIONS = ["⭐", "🔴", "🟡", "🟢", "🚩", "❗", "❓", "✅", "❌", "⏰", "🔥", "💡", "📌", "📎", "🔖", "👍", "🚀"];

const STROKE_STYLES = [
	{ id: "solid", label: "实线" },
	{ id: "dashed", label: "虚线" },
	{ id: "dotted", label: "点线" },
];
const EDGE_TYPES = [
	{ id: "straight", label: "直线" },
	{ id: "elbow", label: "折线" },
	{ id: "curve", label: "曲线" },
];
const EDGE_ARROWS = [
	{ id: "none", label: "无" },
	{ id: "arrow", label: "实心箭头" },
	{ id: "openArrow", label: "空心箭头" },
	{ id: "dot", label: "圆点" },
	{ id: "diamond", label: "菱形" },
];
const MINDMAP_SHAPES = [
	{ id: "roundRect", label: "圆角矩形" },
	{ id: "rect", label: "直角矩形" },
	{ id: "ellipse", label: "椭圆" },
	{ id: "diamond", label: "菱形" },
	{ id: "underline", label: "下划线" },
];
const THEME_OPTIONS = [
	{ id: "default", label: "默认" },
	{ id: "blue", label: "蓝色" },
	{ id: "green", label: "绿色" },
	{ id: "orange", label: "橙色" },
	{ id: "purple", label: "紫色" },
	{ id: "dark", label: "深色" },
];
const LAYOUT_OPTIONS = [
	{ id: "both", label: "双向" },
	{ id: "right", label: "右侧" },
	{ id: "left", label: "左侧" },
	{ id: "org", label: "组织架构" },
	{ id: "tree", label: "树形" },
];
const LINE_STYLES = [
	{ id: "curve", label: "曲线" },
	{ id: "straight", label: "直线" },
	{ id: "elbow", label: "折线" },
];
const GRID_TYPES = [
	{ id: "dot", label: "点阵" },
	{ id: "line", label: "线格" },
	{ id: "none", label: "无" },
];
const BACKGROUND_PRESETS = ["#fafbfc", "#ffffff", "#f7f8fa", "#eef2ff", "#eefbf3", "#fff7e8"];
const LANE_ORIENTATIONS = [
	{ id: "horizontal", label: "横向" },
	{ id: "vertical", label: "纵向" },
];
const IMAGE_FITS = [
	{ id: "cover", label: "裁剪填充" },
	{ id: "contain", label: "完整显示" },
	{ id: "stretch", label: "拉伸填满" },
];
const FONT_FAMILIES = [
	{ id: "", label: "系统默认" },
	{ id: "'Source Han Sans SC', 'Noto Sans SC', 'PingFang SC', sans-serif", label: "思源黑体" },
	{ id: "'Songti SC', 'SimSun', serif", label: "宋体" },
	{ id: "'Kaiti SC', 'KaiTi', serif", label: "楷体" },
	{ id: "'SFMono-Regular', Menlo, Consolas, monospace", label: "等宽" },
];

function lineIcon(paths) {
	return `<svg viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

const ALIGN_ICONS = {
	left: lineIcon('<path d="M3 4h12M3 9h8M3 14h12"/>'),
	center: lineIcon('<path d="M3 4h12M5 9h8M3 14h12"/>'),
	right: lineIcon('<path d="M3 4h12M7 9h8M3 14h12"/>'),
	top: lineIcon('<path d="M4 3v12M9 3v8M14 3v12"/>'),
	middle: lineIcon('<path d="M4 3v12M9 5v8M14 3v12"/>'),
	bottom: lineIcon('<path d="M4 3v12M9 7v8M14 3v12"/>'),
	eye: lineIcon('<path d="M1.5 9S4.4 4 9 4s7.5 5 7.5 5S13.6 14 9 14 1.5 9 1.5 9z"/><circle cx="9" cy="9" r="2.1"/>'),
	"eye-off": lineIcon('<path d="M1.5 9S4.4 4 9 4c1.3 0 2.5.4 3.5 1M16.5 9S13.6 14 9 14c-1.3 0-2.5-.4-3.5-1"/><path d="M3 15L15 3"/>'),
	lock: lineIcon('<rect x="4" y="8" width="10" height="7" rx="1.4"/><path d="M6 8V6a3 3 0 0 1 6 0v2"/>'),
	unlock: lineIcon('<rect x="4" y="8" width="10" height="7" rx="1.4"/><path d="M6 8V6a3 3 0 0 1 5.6-1.4"/>'),
	"flip-h": lineIcon('<path d="M9 3v12"/><path d="M7 6L3.5 9 7 12"/><path d="M11 6l3.5 3L11 12"/>'),
	"flip-v": lineIcon('<path d="M3 9h12"/><path d="M6 7l3-3.5 3 3.5"/><path d="M6 11l3 3.5 3-3.5"/>'),
	underline: lineIcon('<path d="M5 3v6a4 4 0 0 0 8 0V3"/><path d="M3.5 15h11"/>'),
	strikethrough: lineIcon('<path d="M5 4.5c0-1.4 1.6-2.5 4-2.5s3.6.9 3.8 2.2M5 13.4c.2 1.4 1.8 2.3 4 2.3 2.2 0 3.8-.9 3.8-2.2"/><path d="M2.5 9h13"/>'),
};

const shapeOptions = computed(() => {
	if (props.kind === "mindmap") return MINDMAP_SHAPES;
	const groups = props.kind === "flowchart" ? FLOWCHART_SHAPES : BOARD_SHAPES;
	const seen = new Set();
	const options = [];
	for (const group of groups) {
		for (const item of group.items) {
			if (seen.has(item.id)) continue;
			seen.add(item.id);
			options.push({ id: item.id, label: item.label });
		}
	}
	return options;
});

const pageStats = computed(() => {
	if (props.kind === "mindmap") {
		return { first: "主题", second: "节点", firstValue: 1, secondValue: Math.max(0, flattenMindmap(props.doc?.root).length - 1) };
	}
	return {
		first: "节点",
		second: "连线",
		firstValue: docNodes.value.length,
		secondValue: (props.doc?.edges || []).length,
	};
});
const backgroundSettings = computed(() => props.doc?.background || {});
const gridType = computed(() => {
	const value = backgroundSettings.value.grid;
	if (value === "line" || value === "none") return value;
	return value === false ? "none" : "dot";
});

const zoomPercent = computed(() => {
	const value = Number(props.doc?.viewport?.zoom);
	return `${Math.round((Number.isFinite(value) ? value : 1) * 100)}%`;
});

const selectedOutlineId = computed(() => (props.kind === "mindmap" ? props.selection?.[0] || "" : ""));

const outlineRows = computed(() => {
	const keyword = query.value.trim().toLowerCase();
	const rows = [];
	const walk = (node, depth) => {
		if (!node) return;
		const children = node.children || [];
		rows.push({ id: node.id, text: node.text, depth, node, count: children.length, collapsed: !!node.collapsed });
		if (keyword || !node.collapsed) {
			for (const child of children) walk(child, depth + 1);
		}
	};
	walk(props.doc?.root, 0);
	if (!keyword) return rows;
	return rows.filter(row => String(row.text || "").toLowerCase().includes(keyword));
});

function patchStyle(key, value) {
	emit("patch-style", { style: { [key]: value } });
}

// 便签预设同时写入底色与可读文字色，一次提交可整体撤销。
function applyStickyPreset(preset) {
	if (!preset) return;
	emit("patch-style", { style: { fill: preset.fill, color: preset.color } });
}

function applyStickySize(preset) {
	if (!preset) return;
	emit("apply-sticky-size", { w: preset.w, h: preset.h });
}

function setLineHeight(event) {
	const raw = String(event.target.value ?? "").trim();
	if (!raw) return;
	const value = Number(raw);
	if (!Number.isFinite(value)) return;
	const next = Math.round(Math.min(3, Math.max(1, value)) * 10) / 10;
	patchStyle("lineHeight", next);
	event.target.value = String(next);
}

function replaceImage() {
	if (!singleImageNode.value) return;
	emit("action", "replace-image");
}

function setImageFit(event) {
	const value = String(event.target.value || "");
	if (!IMAGE_FITS.some(item => item.id === value)) return;
	patchStyle("imageFit", value);
}

function openCrop() {
	if (!singleImageNode.value?.src) return;
	emit("action", "crop-image");
}

function toggleStyleFlag(key, fallback = false) {
	patchStyle(key, !Boolean(styleValue(key, fallback)));
}

function setFontFamily(event) {
	patchStyle("fontFamily", String(event.target.value || ""));
}

function patchNodeAttrs(attrs, id) {
	emit("patch-node", id ? { id, attrs } : { attrs });
}

// 切换泳道方向只更新方向与形状，保持 x/y/w/h 与泳道内节点归属不变。
function setLaneOrientation(orientation) {
	if (!LANE_ORIENTATIONS.some(item => item.id === orientation)) return;
	if (laneOrientation.value === orientation) return;
	patchNodeAttrs({ orientation, shape: orientation === "vertical" ? "laneV" : "laneH" });
}

function patchDocAttrs(attrs) {
	emit("patch-doc", { attrs });
}

function patchBackground(attrs) {
	patchDocAttrs({ background: { ...backgroundSettings.value, ...attrs } });
}

function patchEdgeAttrs(attrs) {
	emit("patch-edge", { attrs });
}

function setStyleNumber(key, event, min, max, fallback) {
	const value = Number(event.target.value);
	if (!Number.isFinite(value)) return;
	patchStyle(key, Math.min(max, Math.max(min, value)));
	if (fallback !== undefined) event.target.value = String(Math.min(max, Math.max(min, value)));
}

function setOpacity(event) {
	const value = Number(event.target.value);
	if (!Number.isFinite(value)) return;
	patchStyle("opacity", Math.min(1, Math.max(0, value / 100)));
}

function setLink(event) {
	patchNodeAttrs({ link: String(event.target.value || "") });
}

function setNodeText(event) {
	patchNodeAttrs({ text: String(event.target.value ?? "") });
}

function setText(event) {
	if (!mindNode.value) return;
	patchNodeAttrs({ text: String(event.target.value ?? "") }, mindNode.value.id);
}

function setNote(event) {
	if (!mindNode.value) return;
	patchNodeAttrs({ note: String(event.target.value ?? "") }, mindNode.value.id);
}

function setMindLink(event) {
	if (!mindNode.value) return;
	patchNodeAttrs({ link: String(event.target.value || "") }, mindNode.value.id);
}

function setMindImage(event) {
	if (!mindNode.value) return;
	patchNodeAttrs({ image: String(event.target.value || "") || null }, mindNode.value.id);
}

const imageInput = ref(null);

function pickMindImage() {
	imageInput.value?.click?.();
}

function onMindImage(event) {
	const file = event?.target?.files?.[0];
	if (!file || !mindNode.value) return;
	const targetId = mindNode.value.id;
	const reader = new FileReader();
	reader.onload = () => {
		patchNodeAttrs({ image: String(reader.result || "") || null }, targetId);
	};
	reader.readAsDataURL(file);
	event.target.value = "";
}

function toggleIcon(icon) {
	if (!mindNode.value) return;
	const current = Array.isArray(mindNode.value.icons) ? mindNode.value.icons : [];
	const next = current.includes(icon) ? current.filter(item => item !== icon) : [...current, icon];
	patchNodeAttrs({ icons: next }, mindNode.value.id);
}

function toggleMindStyle(key) {
	const next = key === "bold" ? !mindStyle.value.bold : mindStyle.value.italic ? "normal" : "italic";
	patchStyle(key, next);
}

function toggleMindFlag(key) {
	patchStyle(key, !Boolean(mindStyle.value[key]));
}

function toggleCollapsed() {
	if (!mindNode.value) return;
	emit("outline-toggle", mindNode.value.id);
}

function edgeValue(key, fallback = "") {
	return edgeAttr(key, fallback);
}

function edgeStyleValue(key, fallback = "") {
	return edgeStyleAttr(key, fallback);
}

function edgeColorValue(key, fallback = "#646a73") {
	const value = String(edgeStyleValue(key, fallback));
	return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function setEdgeNumber(key, event, min, max) {
	const value = Number(event.target.value);
	if (!Number.isFinite(value)) return;
	patchEdgeAttrs({ style: { ...(primaryEdge.value?.style || {}), [key]: Math.min(max, Math.max(min, value)) } });
}

function themeStyle(theme) {
	const palette = MINDMAP_THEMES[theme] || MINDMAP_THEMES.default;
	const colors = palette.levelColors || [];
	const gradient = `linear-gradient(135deg, ${palette.rootFill} 0%, ${palette.rootFill} 42%, ${colors[1] || palette.line} 42%, ${colors[1] || palette.line} 70%, ${colors[2] || palette.line} 70%, ${colors[2] || palette.line} 100%)`;
	return { background: gradient };
}

function startRename(row) {
	renamingId.value = row.id;
	renameValue.value = row.text;
	nextTick(() => {
		renameInputEl?.focus?.();
		renameInputEl?.select?.();
	});
}

function commitRename() {
	const id = renamingId.value;
	if (!id) return;
	const text = renameValue.value;
	renamingId.value = "";
	const row = outlineRows.value.find(item => item.id === id);
	if (row && row.text === text) return;
	patchNodeAttrs({ text }, id);
}

function cancelRename() {
	renamingId.value = "";
}

function onQuery(event) {
	query.value = event.target.value;
	emit("search", query.value);
}

function setCompact(event) {
	const value = Number(event.target.value);
	if (!Number.isFinite(value)) return;
	patchDocAttrs({ meta: { ...(props.doc?.meta || {}), compact: Math.min(100, Math.max(0, value)) } });
}

function setSummaryText(item, event) {
	const text = String(event.target.value ?? "");
	if (!item || text === item.text) return;
	patchDocAttrs({
		summaries: (props.doc?.summaries || []).map(entry => (entry.id === item.id ? { ...entry, text } : entry)),
	});
}

function removeSummary(item) {
	if (!item) return;
	patchDocAttrs({ summaries: (props.doc?.summaries || []).filter(entry => entry.id !== item.id) });
}

function relationshipEnds(item) {
	if (!item) return "";
	const from = mindNodeTextById.value.get(item.fromId) || "未命名主题";
	const to = mindNodeTextById.value.get(item.toId) || "未命名主题";
	return `${from} → ${to}`;
}

function setRelationshipLabel(item, event) {
	const label = String(event.target.value ?? "");
	if (!item || label === item.label) return;
	patchDocAttrs({
		relationships: (props.doc?.relationships || []).map(entry =>
			entry.id === item.id ? { ...entry, label } : entry,
		),
	});
}

function removeRelationship(item) {
	if (!item) return;
	patchDocAttrs({ relationships: (props.doc?.relationships || []).filter(entry => entry.id !== item.id) });
}
</script>

<template>
	<aside class="ns-canvas-panel" :class="{ 'is-collapsed': collapsed, 'is-dark': dark }">
		<div class="ns-canvas-panel-head">
			<span v-if="!collapsed" class="ns-canvas-panel-title">{{ panelTitle }}</span>
			<button type="button" class="ns-canvas-panel-collapse" :title="collapsed ? '展开属性面板' : '收起属性面板'" @click="collapsed = !collapsed">{{ collapsed ? "‹" : "›" }}</button>
		</div>
		<template v-if="!collapsed">
			<div class="ns-canvas-panel-tabs">
				<button v-for="item in TABS" :key="item.id" type="button" class="ns-canvas-panel-tab" :class="{ active: tab === item.id }" @click="tab = item.id">{{ item.label }}</button>
			</div>
			<div class="ns-canvas-panel-body">
				<template v-if="tab === 'style'">
					<template v-if="kind === 'mindmap'">
						<template v-if="mindNode">
							<p class="ns-canvas-panel-section">主题节点</p>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">文本</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-input" :value="mindNode.text" placeholder="输入主题文本" @change="setText" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">备注</span>
								<div class="ns-canvas-panel-field">
									<textarea class="ns-canvas-panel-textarea" :value="mindNode.note" placeholder="添加备注" @change="setNote">
									</textarea>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">图标</span>
								<div class="ns-canvas-panel-field ns-canvas-icon-list">
									<button v-for="icon in ICON_OPTIONS" :key="icon" type="button" class="ns-canvas-icon" :class="{ active: (mindNode.icons || []).includes(icon) }" :title="'图标 ' + icon" @click="toggleIcon(icon)">{{ icon }}</button>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">链接</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-input" :value="mindNode.link" placeholder="https://" @change="setMindLink" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">图片</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-input" :value="mindNode.image || ''" placeholder="图片地址或上传" @change="setMindImage" />
									<button type="button" class="ns-canvas-toggle" title="上传图片" @click="pickMindImage">上传</button>
									<button v-if="mindNode.image" type="button" class="ns-canvas-toggle" title="清除图片" @click="patchNodeAttrs({ image: null }, mindNode.id)">清除</button>
								</div>
							</div>
							<input ref="imageInput" type="file" accept="image/*" class="ns-canvas-file-input" @change="onMindImage" />
							<p class="ns-canvas-panel-section">外观</p>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">填充</span>
								<div class="ns-canvas-panel-field">
									<input type="color" class="ns-canvas-panel-color" :value="colorValue('fill', '#ffffff')" title="填充色" @input="patchStyle('fill', $event.target.value)" />
									<span v-if="styleMixed('fill')" class="ns-canvas-panel-mixed">多个值</span>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">文字色</span>
								<div class="ns-canvas-panel-field">
									<input type="color" class="ns-canvas-panel-color" :value="colorValue('color', '#1f2329')" title="文字颜色" @input="patchStyle('color', $event.target.value)" />
									<span v-if="styleMixed('color')" class="ns-canvas-panel-mixed">多个值</span>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">字号</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-number" type="number" min="10" max="48" :value="numberValue('fontSize', 14)" @change="setStyleNumber('fontSize', $event, 10, 48)" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">行高</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-number" type="number" min="1" max="3" step="0.1" :value="styleMixed('lineHeight') ? '' : numberValue('lineHeight', 1.4)" placeholder="多个值" @change="setLineHeight" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">高亮</span>
								<div class="ns-canvas-panel-field">
									<input type="color" class="ns-canvas-panel-color" :value="colorValue('highlight', '#ffe58f')" title="文字高亮" @input="patchStyle('highlight', $event.target.value)" />
									<button type="button" class="ns-canvas-panel-action" title="清除高亮" @click="patchStyle('highlight', '')">无</button>
									<span v-if="styleMixed('highlight')" class="ns-canvas-panel-mixed">多个值</span>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">字形</span>
								<div class="ns-canvas-panel-field">
									<button type="button" class="ns-canvas-toggle ns-canvas-toggle-text" :class="{ active: mindStyle.bold }" title="加粗" @click="toggleMindStyle('bold')">B</button>
									<button type="button" class="ns-canvas-toggle ns-canvas-toggle-text ns-canvas-italic" :class="{ active: mindStyle.italic }" title="斜体" @click="toggleMindStyle('italic')">I</button>
									<button type="button" class="ns-canvas-toggle" :class="{ active: mindStyle.underline }" title="下划线" v-html="ALIGN_ICONS.underline" @click="toggleMindFlag('underline')"></button>
									<button type="button" class="ns-canvas-toggle" :class="{ active: mindStyle.strikethrough }" title="删除线" v-html="ALIGN_ICONS.strikethrough" @click="toggleMindFlag('strikethrough')"></button>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">字体</span>
								<div class="ns-canvas-panel-field">
									<select class="ns-canvas-panel-select" :value="mindStyle.fontFamily || ''" @change="setFontFamily">
										<option v-for="item in FONT_FAMILIES" :key="item.id" :value="item.id">{{ item.label }}</option>
									</select>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">形状</span>
								<div class="ns-canvas-panel-field">
									<select class="ns-canvas-panel-select" :value="mindStyle.shape || 'roundRect'" @change="patchStyle('shape', $event.target.value)">
										<option v-for="item in MINDMAP_SHAPES" :key="item.id" :value="item.id">{{ item.label }}</option>
									</select>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">折叠</span>
								<div class="ns-canvas-panel-field">
									<button type="button" class="ns-canvas-panel-action ns-canvas-panel-action-wide" @click="toggleCollapsed">{{ mindNode.collapsed ? "展开子节点" : "折叠子节点" }}</button>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">边界</span>
								<div class="ns-canvas-panel-field">
									<el-switch size="small" :model-value="Boolean(mindNode.boundary)" @change="patchNodeAttrs({ boundary: $event }, mindNode.id)" />
								</div>
							</div>
							<p class="ns-canvas-panel-section">概要</p>
							<div v-if="relatedSummaries.length" class="ns-canvas-panel-list">
								<div v-for="item in relatedSummaries" :key="item.id" class="ns-canvas-panel-row ns-canvas-panel-item">
									<input class="ns-canvas-panel-input" :value="item.text" placeholder="概要文字" @change="setSummaryText(item, $event)" />
									<button type="button" class="ns-canvas-panel-action" title="删除概要" @click="removeSummary(item)">删除</button>
								</div>
							</div>
							<p v-else class="ns-canvas-panel-hint">选中同级主题后可添加概要</p>
							<p class="ns-canvas-panel-section">关系线</p>
							<div v-if="relatedRelationships.length" class="ns-canvas-panel-list">
								<div v-for="item in relatedRelationships" :key="item.id" class="ns-canvas-panel-item">
									<div class="ns-canvas-panel-row">
										<input class="ns-canvas-panel-input" :value="item.label" placeholder="关系标签" @change="setRelationshipLabel(item, $event)" />
										<button type="button" class="ns-canvas-panel-action" title="删除关系线" @click="removeRelationship(item)">删除</button>
									</div>
									<p class="ns-canvas-panel-item-hint">{{ relationshipEnds(item) }}</p>
								</div>
							</div>
							<p v-else class="ns-canvas-panel-hint">选中两个主题后可添加关系线</p>
						</template>
						<p v-else class="ns-canvas-panel-hint">选择导图节点后可编辑样式</p>
					</template>
					<template v-else>
						<section v-if="selectedNodes.length" class="ns-canvas-panel-group">
							<p class="ns-canvas-panel-section">节点样式 <span v-if="selectedNodes.length > 1" class="ns-canvas-panel-badge">已选 {{ selectedNodes.length }} 个</span></p>
							<template v-if="onlySticky">
								<p class="ns-canvas-panel-section">便签</p>
								<div class="ns-canvas-swatches is-sticky">
									<button v-for="item in STICKY_PRESETS" :key="'sticky-' + item.id" type="button" class="ns-canvas-swatch is-sticky" :style="{ background: item.fill }" :title="item.label" @click="applyStickyPreset(item)"></button>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">尺寸</span>
									<div class="ns-canvas-panel-field">
										<div class="ns-canvas-segment">
											<button v-for="item in STICKY_SIZE_PRESETS" :key="'sticky-size-' + item.id" type="button" class="ns-canvas-segment-item" :title="item.w + ' × ' + item.h" @click="applyStickySize(item)">{{ item.label }}</button>
										</div>
									</div>
								</div>
							</template>
							<template v-if="singleImageNode">
								<p class="ns-canvas-panel-section">图片</p>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">内容</span>
									<div class="ns-canvas-panel-field">
										<button type="button" class="ns-canvas-panel-action ns-canvas-panel-action-wide" title="替换图片" @click="replaceImage">替换图片</button>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">填充方式</span>
									<div class="ns-canvas-panel-field">
										<select class="ns-canvas-panel-select" :value="imageFitValue" @change="setImageFit">
											<option v-for="item in IMAGE_FITS" :key="item.id" :value="item.id">{{ item.label }}</option>
										</select>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">翻转</span>
									<div class="ns-canvas-panel-field">
										<button type="button" class="ns-canvas-toggle" :class="{ active: Boolean(styleValue('flipH', false)) }" title="水平翻转" v-html="ALIGN_ICONS['flip-h']" @click="toggleStyleFlag('flipH')"></button>
										<button type="button" class="ns-canvas-toggle" :class="{ active: Boolean(styleValue('flipV', false)) }" title="垂直翻转" v-html="ALIGN_ICONS['flip-v']" @click="toggleStyleFlag('flipV')"></button>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">裁剪</span>
									<div class="ns-canvas-panel-field">
										<button type="button" class="ns-canvas-panel-action ns-canvas-panel-action-wide" title="裁剪图片" @click="openCrop">裁剪图片</button>
									</div>
								</div>
							</template>
							<template v-if="!onlySections">
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">填充</span>
									<div class="ns-canvas-panel-field">
										<input type="color" class="ns-canvas-panel-color" :value="colorValue('fill', '#ffffff')" title="填充色" @input="patchStyle('fill', $event.target.value)" />
										<span v-if="styleMixed('fill')" class="ns-canvas-panel-mixed">多个值</span>
									</div>
								</div>
								<div class="ns-canvas-swatches">
									<button v-for="color in FILL_COLORS" :key="'fill-' + color" type="button" class="ns-canvas-swatch" :style="{ background: color }" :title="color" @click="patchStyle('fill', color)"></button>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">描边</span>
									<div class="ns-canvas-panel-field">
										<input type="color" class="ns-canvas-panel-color" :value="colorValue('stroke', '#c9d1cc')" title="描边颜色" @input="patchStyle('stroke', $event.target.value)" />
										<span v-if="styleMixed('stroke')" class="ns-canvas-panel-mixed">多个值</span>
									</div>
								</div>
								<div class="ns-canvas-swatches">
									<button v-for="color in STROKE_COLORS" :key="'stroke-' + color" type="button" class="ns-canvas-swatch" :style="{ background: color }" :title="color" @click="patchStyle('stroke', color)"></button>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">线宽</span>
									<div class="ns-canvas-panel-field">
										<input class="ns-canvas-panel-number" type="number" min="0" max="8" step="0.5" :value="styleMixed('strokeWidth') ? '' : numberValue('strokeWidth', 1.5)" placeholder="多个值" @change="setStyleNumber('strokeWidth', $event, 0, 8)" />
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">线型</span>
									<div class="ns-canvas-panel-field">
										<select class="ns-canvas-panel-select" :value="styleMixed('strokeStyle') ? '__mixed__' : styleValue('strokeStyle', 'solid')" @change="patchStyle('strokeStyle', $event.target.value)">
											<option v-if="styleMixed('strokeStyle')" value="__mixed__" disabled>多个值</option>
											<option v-for="item in STROKE_STYLES" :key="item.id" :value="item.id">{{ item.label }}</option>
										</select>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">圆角</span>
									<div class="ns-canvas-panel-field">
										<input class="ns-canvas-panel-number" type="number" min="0" max="40" :value="styleMixed('radius') ? '' : numberValue('radius', 8)" placeholder="多个值" @change="setStyleNumber('radius', $event, 0, 40)" />
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">透明度</span>
									<div class="ns-canvas-panel-field">
										<input class="ns-canvas-panel-range" type="range" min="0" max="100" step="1" :value="opacityPercent" title="不透明度" @input="setOpacity" />
										<span class="ns-canvas-panel-value">{{ styleMixed("opacity") ? "多个值" : opacityPercent + "%" }}</span>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">阴影</span>
									<div class="ns-canvas-panel-field">
										<el-switch size="small" :model-value="Boolean(styleValue('shadow', false))" @change="patchStyle('shadow', $event)" />
									</div>
								</div>
							</template>
							<template v-if="onlySections">
								<p class="ns-canvas-panel-section">分区</p>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">名称</span>
									<div class="ns-canvas-panel-field">
										<input class="ns-canvas-panel-input" :value="nodeAttrMixed('text') ? '' : nodeAttr('text', '')" :placeholder="nodeAttrMixed('text') ? '多个值' : '分区名称'" @change="setNodeText" />
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">背景色</span>
									<div class="ns-canvas-panel-field">
										<input type="color" class="ns-canvas-panel-color" :value="colorValue('fill', '#eef3ff')" title="背景色" @input="patchStyle('fill', $event.target.value)" />
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">边框色</span>
									<div class="ns-canvas-panel-field">
										<input type="color" class="ns-canvas-panel-color" :value="colorValue('stroke', '#a9bde0')" title="边框色" @input="patchStyle('stroke', $event.target.value)" />
									</div>
								</div>
							</template>
							<p v-if="onlyLanes" class="ns-canvas-panel-section">泳道</p>
							<div v-if="onlyLanes" class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">名称</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-input" :value="nodeAttrMixed('text') ? '' : nodeAttr('text', '')" :placeholder="nodeAttrMixed('text') ? '多个值' : '泳道名称'" @change="setNodeText" />
								</div>
							</div>
							<div v-if="onlyLanes" class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">方向</span>
								<div class="ns-canvas-panel-field">
									<div class="ns-canvas-segment is-pair">
										<button v-for="item in LANE_ORIENTATIONS" :key="item.id" type="button" class="ns-canvas-segment-item" :class="{ active: laneOrientation === item.id }" @click="setLaneOrientation(item.id)">{{ item.label }}</button>
									</div>
								</div>
							</div>
							<template v-if="!onlySections">
								<p class="ns-canvas-panel-section">文字</p>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">文字色</span>
									<div class="ns-canvas-panel-field">
										<input type="color" class="ns-canvas-panel-color" :value="colorValue('color', '#1f2329')" title="文字颜色" @input="patchStyle('color', $event.target.value)" />
										<span v-if="styleMixed('color')" class="ns-canvas-panel-mixed">多个值</span>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">字号</span>
									<div class="ns-canvas-panel-field">
										<input class="ns-canvas-panel-number" type="number" min="10" max="48" :value="styleMixed('fontSize') ? '' : numberValue('fontSize', 14)" placeholder="多个值" @change="setStyleNumber('fontSize', $event, 10, 48)" />
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">行高</span>
									<div class="ns-canvas-panel-field">
										<input class="ns-canvas-panel-number" type="number" min="1" max="3" step="0.1" :value="styleMixed('lineHeight') ? '' : numberValue('lineHeight', 1.4)" placeholder="多个值" @change="setLineHeight" />
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">高亮</span>
									<div class="ns-canvas-panel-field">
										<input type="color" class="ns-canvas-panel-color" :value="colorValue('highlight', '#ffe58f')" title="文字高亮" @input="patchStyle('highlight', $event.target.value)" />
										<button type="button" class="ns-canvas-panel-action" title="清除高亮" @click="patchStyle('highlight', '')">无</button>
										<span v-if="styleMixed('highlight')" class="ns-canvas-panel-mixed">多个值</span>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">字形</span>
									<div class="ns-canvas-panel-field">
										<button type="button" class="ns-canvas-toggle ns-canvas-toggle-text" :class="{ active: numberValue('fontWeight', 400) >= 600 }" title="加粗" @click="patchStyle('fontWeight', numberValue('fontWeight', 400) >= 600 ? 400 : 600)">B</button>
										<button type="button" class="ns-canvas-toggle ns-canvas-toggle-text ns-canvas-italic" :class="{ active: styleValue('fontStyle', 'normal') === 'italic' }" title="斜体" @click="patchStyle('fontStyle', styleValue('fontStyle', 'normal') === 'italic' ? 'normal' : 'italic')">I</button>
										<button type="button" class="ns-canvas-toggle" :class="{ active: Boolean(styleValue('underline', false)) }" title="下划线" v-html="ALIGN_ICONS.underline" @click="toggleStyleFlag('underline')"></button>
										<button type="button" class="ns-canvas-toggle" :class="{ active: Boolean(styleValue('strikethrough', false)) }" title="删除线" v-html="ALIGN_ICONS.strikethrough" @click="toggleStyleFlag('strikethrough')"></button>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">字体</span>
									<div class="ns-canvas-panel-field">
										<select class="ns-canvas-panel-select" :value="styleMixed('fontFamily') ? '__mixed__' : styleValue('fontFamily', '')" @change="setFontFamily">
											<option v-if="styleMixed('fontFamily')" value="__mixed__" disabled>多个值</option>
											<option v-for="item in FONT_FAMILIES" :key="item.id" :value="item.id">{{ item.label }}</option>
										</select>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">水平</span>
									<div class="ns-canvas-panel-field">
										<button v-for="align in ['left', 'center', 'right']" :key="align" type="button" class="ns-canvas-toggle" :class="{ active: styleValue('align', 'center') === align }" :title="align === 'left' ? '左对齐' : align === 'center' ? '居中' : '右对齐'" v-html="ALIGN_ICONS[align]" @click="patchStyle('align', align)"></button>
									</div>
								</div>
								<div class="ns-canvas-panel-row">
									<span class="ns-canvas-panel-label">垂直</span>
									<div class="ns-canvas-panel-field">
										<button v-for="align in ['top', 'middle', 'bottom']" :key="align" type="button" class="ns-canvas-toggle" :class="{ active: styleValue('valign', 'middle') === align }" :title="align === 'top' ? '顶端对齐' : align === 'middle' ? '垂直居中' : '底端对齐'" v-html="ALIGN_ICONS[align]" @click="patchStyle('valign', align)"></button>
									</div>
								</div>
							</template>
							<p class="ns-canvas-panel-section">对象</p>
							<div v-if="!onlySections" class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">形状</span>
								<div class="ns-canvas-panel-field">
									<select class="ns-canvas-panel-select" :value="nodeAttrMixed('shape') ? '__mixed__' : nodeAttr('shape', 'rect')" @change="patchNodeAttrs({ shape: $event.target.value })">
										<option v-if="nodeAttrMixed('shape')" value="__mixed__" disabled>多个值</option>
										<option v-for="item in shapeOptions" :key="item.id" :value="item.id">{{ item.label }}</option>
									</select>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">链接</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-input" :value="nodeAttr('link', '')" :placeholder="nodeAttrMixed('link') ? '多个值' : 'https://'" @change="setLink" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">锁定</span>
								<div class="ns-canvas-panel-field">
									<el-switch size="small" :model-value="Boolean(nodeAttr('locked', false))" @change="patchNodeAttrs({ locked: $event })" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">隐藏</span>
								<div class="ns-canvas-panel-field">
									<el-switch size="small" :model-value="Boolean(nodeAttr('hidden', false))" @change="patchNodeAttrs({ hidden: $event })" />
								</div>
							</div>
						</section>
						<section v-if="selectedEdgeList.length" class="ns-canvas-panel-group">
							<p class="ns-canvas-panel-section">连线样式 <span v-if="selectedEdgeList.length > 1" class="ns-canvas-panel-badge">已选 {{ selectedEdgeList.length }} 条</span></p>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">类型</span>
								<div class="ns-canvas-panel-field">
									<select class="ns-canvas-panel-select" :value="edgeAttr('type') === MIXED ? '__mixed__' : edgeValue('type', 'elbow')" @change="patchEdgeAttrs({ type: $event.target.value })">
										<option v-if="edgeAttr('type') === MIXED" value="__mixed__" disabled>多个值</option>
										<option v-for="item in EDGE_TYPES" :key="item.id" :value="item.id">{{ item.label }}</option>
									</select>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">起点</span>
								<div class="ns-canvas-panel-field">
									<select class="ns-canvas-panel-select" :value="edgeAttr('arrowStart') === MIXED ? '__mixed__' : edgeValue('arrowStart', 'none')" @change="patchEdgeAttrs({ arrowStart: $event.target.value })">
										<option v-if="edgeAttr('arrowStart') === MIXED" value="__mixed__" disabled>多个值</option>
										<option v-for="item in EDGE_ARROWS" :key="item.id" :value="item.id">{{ item.label }}</option>
									</select>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">终点</span>
								<div class="ns-canvas-panel-field">
									<select class="ns-canvas-panel-select" :value="edgeAttr('arrowEnd') === MIXED ? '__mixed__' : edgeValue('arrowEnd', 'arrow')" @change="patchEdgeAttrs({ arrowEnd: $event.target.value })">
										<option v-if="edgeAttr('arrowEnd') === MIXED" value="__mixed__" disabled>多个值</option>
										<option v-for="item in EDGE_ARROWS" :key="item.id" :value="item.id">{{ item.label }}</option>
									</select>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">线色</span>
								<div class="ns-canvas-panel-field">
									<input type="color" class="ns-canvas-panel-color" :value="edgeColorValue('stroke', '#646a73')" title="连线颜色" @input="patchEdgeAttrs({ style: { ...(primaryEdge?.style || {}), stroke: $event.target.value } })" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">线宽</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-number" type="number" min="0" max="8" step="0.5" :value="edgeStyleAttr('strokeWidth') === MIXED ? '' : Number(edgeStyleValue('strokeWidth', 1.5)) || 1.5" placeholder="多个值" @change="setEdgeNumber('strokeWidth', $event, 0, 8)" />
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">线型</span>
								<div class="ns-canvas-panel-field">
									<select class="ns-canvas-panel-select" :value="edgeStyleAttr('strokeStyle') === MIXED ? '__mixed__' : edgeStyleValue('strokeStyle', 'solid')" @change="patchEdgeAttrs({ style: { ...(primaryEdge?.style || {}), strokeStyle: $event.target.value } })">
										<option v-if="edgeStyleAttr('strokeStyle') === MIXED" value="__mixed__" disabled>多个值</option>
										<option v-for="item in STROKE_STYLES" :key="item.id" :value="item.id">{{ item.label }}</option>
									</select>
								</div>
							</div>
							<div class="ns-canvas-panel-row">
								<span class="ns-canvas-panel-label">标签</span>
								<div class="ns-canvas-panel-field">
									<input class="ns-canvas-panel-input" :value="edgeValue('label', '')" placeholder="连线标签" @change="patchEdgeAttrs({ label: $event.target.value })" />
								</div>
							</div>
						</section>
						<p v-if="!selectedNodes.length && !selectedEdgeList.length" class="ns-canvas-panel-hint">选中对象后可编辑样式</p>
					</template>
				</template>
				<template v-else-if="tab === 'layers'">
					<p class="ns-canvas-panel-section">图层（ {{ docNodes.length }} ）</p>
					<CanvasLayerPanel :nodes="docNodes" :selection="selection" @select-nodes="emit('select-nodes', $event)" @patch-node="emit('patch-node', $event)" @delete-nodes="emit('delete-nodes', $event)" @layer-move="emit('layer-move', $event)" />
					<p class="ns-canvas-panel-section">排列</p>
					<div class="ns-canvas-layer-actions">
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'align-left')">左对齐</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'align-hcenter')">水平居中</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'align-right')">右对齐</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'align-top')">顶部对齐</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'align-vmiddle')">垂直居中</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'align-bottom')">底部对齐</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'distribute-horizontal')">水平分布</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'distribute-vertical')">垂直分布</button>
					</div>
					<p class="ns-canvas-panel-section">层级与操作</p>
					<div class="ns-canvas-layer-actions">
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'forward')">上移</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'backward')">下移</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'front')">置顶</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'back')">置底</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'group')">编组</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'ungroup')">解组</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'lock')">锁定</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'unlock')">解锁</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'hide')">隐藏</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'duplicate')">复制</button>
						<button type="button" class="ns-canvas-panel-action danger" @click="emit('action', 'delete')">删除</button>
					</div>
				</template>
				<template v-else-if="tab === 'page'">
					<p class="ns-canvas-panel-section">页面</p>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">标题</span>
						<div class="ns-canvas-panel-field">
							<input class="ns-canvas-panel-input" :value="doc.title" placeholder="未命名画布" @change="patchDocAttrs({ title: $event.target.value })" />
						</div>
					</div>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">网格样式</span>
						<div class="ns-canvas-panel-field">
							<div class="ns-canvas-segment">
								<button v-for="item in GRID_TYPES" :key="item.id" type="button" class="ns-canvas-segment-item" :class="{ active: gridType === item.id }" @click="patchBackground({ grid: item.id })">{{ item.label }}</button>
							</div>
						</div>
					</div>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">网格颜色</span>
						<div class="ns-canvas-panel-field">
							<input type="color" class="ns-canvas-panel-color" :value="backgroundSettings.gridColor || '#d9dedb'" title="网格颜色" @input="patchBackground({ gridColor: $event.target.value })" />
						</div>
					</div>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">背景预设</span>
						<div class="ns-canvas-panel-field ns-canvas-bg-presets">
							<button v-for="color in BACKGROUND_PRESETS" :key="'bg-' + color" type="button" class="ns-canvas-swatch" :style="{ background: color }" :title="color" @click="patchBackground({ color })"></button>
						</div>
					</div>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">背景色</span>
						<div class="ns-canvas-panel-field">
							<input type="color" class="ns-canvas-panel-color" :value="backgroundSettings.color || '#fafbfc'" title="背景色" @input="patchBackground({ color: $event.target.value })" />
							<span class="ns-canvas-panel-value">{{ backgroundSettings.color || '#fafbfc' }}</span>
						</div>
					</div>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">吸附到网格</span>
						<div class="ns-canvas-panel-field">
							<el-switch size="small" :model-value="backgroundSettings.snap !== false" @change="patchBackground({ snap: $event })" />
						</div>
					</div>
					<p class="ns-canvas-panel-section">信息</p>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">缩放</span>
						<div class="ns-canvas-panel-field ns-canvas-panel-text">{{ zoomPercent }}</div>
					</div>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">统计</span>
						<div class="ns-canvas-panel-field ns-canvas-panel-text">{{ pageStats.first }} {{ pageStats.firstValue }} 个 · {{ pageStats.second }} {{ pageStats.secondValue }} 个</div>
					</div>
					<template v-if="kind === 'flowchart'">
						<p class="ns-canvas-panel-section">泳道</p>
						<div class="ns-canvas-layer-actions">
							<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'lane-add-horizontal')">插入水平泳道</button>
							<button type="button" class="ns-canvas-panel-action" @click="emit('action', 'lane-add-vertical')">插入垂直泳道</button>
							<button type="button" class="ns-canvas-panel-action danger" @click="emit('action', 'lane-remove')">删除泳道</button>
						</div>
					</template>
				</template>
				<template v-else-if="tab === 'theme'">
					<p class="ns-canvas-panel-section">主题</p>
					<div class="ns-canvas-theme-grid">
						<button v-for="item in THEME_OPTIONS" :key="item.id" type="button" class="ns-canvas-theme-card" :class="{ active: (doc.theme || 'default') === item.id }" @click="patchDocAttrs({ theme: item.id })"><span class="ns-canvas-theme-preview" :style="themeStyle(item.id)"></span> <span class="ns-canvas-theme-name">{{ item.label }}</span></button>
					</div>
					<p class="ns-canvas-panel-section">布局</p>
					<div class="ns-canvas-segment">
						<button v-for="item in LAYOUT_OPTIONS" :key="item.id" type="button" class="ns-canvas-segment-item" :class="{ active: (doc.layout || 'both') === item.id }" @click="patchDocAttrs({ layout: item.id })">{{ item.label }}</button>
					</div>
					<p class="ns-canvas-panel-section">线条样式</p>
					<div class="ns-canvas-segment">
						<button v-for="item in LINE_STYLES" :key="item.id" type="button" class="ns-canvas-segment-item" :class="{ active: (doc.lineStyle || 'curve') === item.id }" @click="patchDocAttrs({ lineStyle: item.id })">{{ item.label }}</button>
					</div>
					<p class="ns-canvas-panel-section">编号</p>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">显示编号</span>
						<div class="ns-canvas-panel-field">
							<el-switch size="small" :model-value="Boolean(doc.numbering)" @change="patchDocAttrs({ numbering: $event })" />
						</div>
					</div>
					<p class="ns-canvas-panel-section">紧凑度</p>
					<div class="ns-canvas-panel-row">
						<span class="ns-canvas-panel-label">间距</span>
						<div class="ns-canvas-panel-field">
							<input class="ns-canvas-panel-range" type="range" min="0" max="100" step="1" :value="compactValue" title="紧凑度" @change="setCompact" />
							<span class="ns-canvas-panel-value">{{ compactValue }}</span>
						</div>
					</div>
				</template>
				<template v-else-if="tab === 'outline'">
					<div class="ns-canvas-panel-row ns-canvas-outline-search">
						<input class="ns-canvas-panel-input" :value="query" placeholder="搜索主题" @input="onQuery" />
					</div>
					<div class="ns-canvas-outline">
						<div v-for="row in outlineRows" :key="row.id" class="ns-canvas-outline-row" :class="{ active: selectedOutlineId === row.id }" :style="{ paddingLeft: 4 + row.depth * 12 + 'px' }" @click="emit('focus-node', row.id)" @dblclick="startRename(row)">
							<button type="button" class="ns-canvas-outline-caret" :disabled="!row.count" :title="row.collapsed ? '展开' : '折叠'" @click.stop="emit('outline-toggle', row.id)">{{ row.count ? (row.collapsed ? "▸" : "▾") : "" }}</button>
							<input v-if="renamingId === row.id" :ref="setRenameInput" v-model="renameValue" class="ns-canvas-outline-input" @click.stop @keydown.enter.prevent.stop="commitRename" @keydown.esc.stop.prevent="cancelRename" @blur="commitRename" />
							<span v-else class="ns-canvas-outline-text">{{ row.text || "未命名主题" }}</span>
							<span v-if="row.count" class="ns-canvas-outline-count">{{ row.count }}</span>
						</div>
						<p v-if="!outlineRows.length" class="ns-canvas-panel-hint">没有匹配的主题</p>
					</div>
					<div class="ns-canvas-outline-actions">
						<button type="button" class="ns-canvas-panel-action" @click="emit('copy-outline')">复制 Markdown 大纲</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('import-outline')">导入大纲</button>
						<button type="button" class="ns-canvas-panel-action" @click="emit('export', 'markdown')">导出</button>
					</div>
				</template>
			</div>
		</template>
	</aside>
</template>

<style scoped>
.ns-canvas-panel {
  --ns-canvas-accent: #3370ff;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 280px;
  height: 100%;
  border-left: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color-overlay, #fff);
  color: var(--el-text-color-primary);
  font-size: 12px;
}
.ns-canvas-panel.is-collapsed {
  width: 40px;
}
.ns-canvas-panel-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  height: 40px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--el-border-color-light);
}
.ns-canvas-panel.is-collapsed .ns-canvas-panel-head {
  padding: 0;
  justify-content: center;
}
.ns-canvas-panel-title {
  font-size: 13px;
  font-weight: 600;
}
.ns-canvas-panel-collapse {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 15px;
  cursor: pointer;
}
.ns-canvas-panel-collapse:hover {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}
.ns-canvas-panel-tabs {
  display: flex;
  flex: none;
  gap: 2px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.ns-canvas-panel-tab {
  flex: 1;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12px;
  cursor: pointer;
}
.ns-canvas-panel-tab:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-panel-tab.active {
  background: rgba(51, 112, 255, 0.12);
  color: var(--ns-canvas-accent);
  font-weight: 600;
}
.ns-canvas-panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 0 12px 16px;
}
.ns-canvas-panel-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
}
.ns-canvas-panel-badge {
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  font-weight: 400;
}
.ns-canvas-panel-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
}
.ns-canvas-panel-label {
  flex: none;
  width: 52px;
  color: var(--el-text-color-secondary);
  line-height: 20px;
}
.ns-canvas-panel-field {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.ns-canvas-panel-field > .ns-canvas-panel-input,
.ns-canvas-panel-field > .ns-canvas-panel-select,
.ns-canvas-panel-field > .ns-canvas-panel-number {
  flex: 1;
  min-width: 0;
}
.ns-canvas-file-input {
  display: none;
}
.ns-canvas-panel-input,
.ns-canvas-panel-select,
.ns-canvas-panel-number,
.ns-canvas-panel-textarea {
  box-sizing: border-box;
  width: 100%;
  height: 26px;
  padding: 0 6px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  outline: none;
  background: var(--el-fill-color-blank, #fff);
  color: var(--el-text-color-primary);
  font-family: inherit;
  font-size: 12px;
}
.ns-canvas-panel-textarea {
  height: 54px;
  padding: 4px 6px;
  line-height: 1.5;
  resize: vertical;
}
.ns-canvas-panel-input:focus,
.ns-canvas-panel-select:focus,
.ns-canvas-panel-number:focus,
.ns-canvas-panel-textarea:focus {
  border-color: var(--ns-canvas-accent);
}
.ns-canvas-panel-number {
  max-width: 88px;
}
.ns-canvas-panel-color {
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
}
.ns-canvas-panel-color::-webkit-color-swatch-wrapper {
  padding: 2px;
}
.ns-canvas-panel-color::-webkit-color-swatch {
  border: 0;
  border-radius: 2px;
}
.ns-canvas-panel-mixed {
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  white-space: nowrap;
}
.ns-canvas-panel-text {
  color: var(--el-text-color-regular);
}
.ns-canvas-swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 2px 0 4px 60px;
}
.ns-canvas-swatch {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 3px;
  cursor: pointer;
}
.ns-canvas-swatches.is-sticky {
  padding-left: 0;
}
.ns-canvas-swatch.is-sticky {
  width: 22px;
  height: 22px;
  border-radius: 4px;
}
.ns-canvas-bg-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.ns-canvas-toggle {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 24px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12px;
  cursor: pointer;
}
.ns-canvas-toggle:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-toggle.active {
  background: rgba(51, 112, 255, 0.12);
  color: var(--ns-canvas-accent);
}
.ns-canvas-toggle :deep(svg) {
  width: 16px;
  height: 16px;
}
.ns-canvas-toggle-text {
  font-weight: 700;
}
.ns-canvas-italic {
  font-style: italic;
}
.ns-canvas-panel-range {
  flex: 1;
  min-width: 80px;
  accent-color: var(--ns-canvas-accent);
}
.ns-canvas-panel-value {
  flex: none;
  width: 48px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  text-align: right;
}
.ns-canvas-panel-action {
  box-sizing: border-box;
  height: 26px;
  padding: 0 8px;
  overflow: hidden;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-blank, #fff);
  color: var(--el-text-color-regular);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.ns-canvas-panel-action:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-panel-action.danger {
  color: var(--el-color-danger);
}
.ns-canvas-panel-action-wide {
  width: 100%;
}
.ns-canvas-panel-hint {
  margin: 16px 0;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
  line-height: 20px;
  text-align: center;
}
.ns-canvas-panel-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-bottom: 2px;
}
.ns-canvas-panel-item {
  min-height: 26px;
}
.ns-canvas-panel-item .ns-canvas-panel-input {
  flex: 1;
  min-width: 0;
}
.ns-canvas-panel-item-hint {
  margin: 0;
  padding-left: 2px;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  line-height: 16px;
}
.ns-canvas-layer-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ns-canvas-layer-item {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 4px 0 6px;
  border-radius: 4px;
  cursor: pointer;
}
.ns-canvas-layer-item:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-layer-item.selected {
  background: rgba(51, 112, 255, 0.1);
  color: var(--ns-canvas-accent);
}
.ns-canvas-layer-item.hidden {
  opacity: 0.5;
}
.ns-canvas-layer-index {
  flex: none;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
}
.ns-canvas-layer-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ns-canvas-layer-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
}
.ns-canvas-layer-icon:hover {
  background: var(--el-fill-color);
  color: var(--el-text-color-primary);
}
.ns-canvas-layer-icon :deep(svg) {
  width: 14px;
  height: 14px;
}
.ns-canvas-layer-actions {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
  margin-top: 10px;
}
.ns-canvas-theme-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.ns-canvas-theme-card {
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-fill-color-blank, #fff);
  cursor: pointer;
}
.ns-canvas-theme-card.active {
  border-color: var(--ns-canvas-accent);
  box-shadow: 0 0 0 1px var(--ns-canvas-accent) inset;
}
.ns-canvas-theme-preview {
  display: block;
  height: 34px;
}
.ns-canvas-theme-name {
  display: block;
  padding: 4px 0;
  color: var(--el-text-color-regular);
  font-size: 11px;
}
.ns-canvas-segment {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.ns-canvas-segment.is-pair {
  grid-template-columns: repeat(2, 1fr);
}
.ns-canvas-segment-item {
  height: 26px;
  padding: 0 4px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-blank, #fff);
  color: var(--el-text-color-regular);
  font-size: 11px;
  cursor: pointer;
}
.ns-canvas-segment-item.active {
  border-color: var(--ns-canvas-accent);
  background: rgba(51, 112, 255, 0.12);
  color: var(--ns-canvas-accent);
}
.ns-canvas-icon-list {
  flex-wrap: wrap;
  gap: 2px;
}
.ns-canvas-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  font-size: 13px;
  cursor: pointer;
}
.ns-canvas-icon:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-icon.active {
  border-color: var(--ns-canvas-accent);
  background: rgba(51, 112, 255, 0.12);
}
.ns-canvas-outline-search {
  margin-top: 10px;
}
.ns-canvas-outline {
  margin-top: 6px;
}
.ns-canvas-outline-row {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding-right: 4px;
  border-radius: 4px;
  cursor: pointer;
}
.ns-canvas-outline-row:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-outline-row.active {
  background: rgba(51, 112, 255, 0.1);
  color: var(--ns-canvas-accent);
}
.ns-canvas-outline-caret {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 10px;
  cursor: pointer;
}
.ns-canvas-outline-caret:disabled {
  cursor: default;
  opacity: 0;
}
.ns-canvas-outline-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ns-canvas-outline-count {
  flex: none;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
}
.ns-canvas-outline-input {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0 4px;
  border: 1px solid var(--ns-canvas-accent);
  border-radius: 3px;
  outline: none;
  background: var(--el-fill-color-blank, #fff);
  color: var(--el-text-color-primary);
  font-family: inherit;
  font-size: 12px;
}
.ns-canvas-outline-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
}
.ns-canvas-panel.is-dark {
  background: var(--el-bg-color-overlay, #252d33);
}
html.dark .ns-canvas-panel {
  background: var(--el-bg-color-overlay, #252d33);
}
</style>
