<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { BOARD_SHAPES, FLOWCHART_SHAPES, shapeIcon, shapePath } from "../../utils/canvas/shapes.js";

const props = defineProps({
	kind: { type: String, default: "board" },
	x: { type: Number, default: 0 },
	y: { type: Number, default: 0 },
	visible: { type: Boolean, default: false },
});

const emit = defineEmits(["pick", "close"]);

const panel = ref(null);
const activeTab = ref("");
const query = ref("");

const RECENT_KEY = "notespace:canvas:recent-shapes";
const MAX_RECENT = 8;

function readRecent() {
	if (typeof window === "undefined") return [];
	try {
		const raw = window.localStorage.getItem(RECENT_KEY);
		const list = raw ? JSON.parse(raw) : [];
		if (!Array.isArray(list)) return [];
		return [...new Set(list.map((id) => String(id)).filter(Boolean))].slice(0, MAX_RECENT);
	} catch {
		return [];
	}
}

const recentIds = ref(readRecent());

const groups = computed(() => (props.kind === "flowchart" ? FLOWCHART_SHAPES : BOARD_SHAPES));

const itemMap = computed(() => {
	const map = new Map();
	groups.value.forEach((group) => {
		group.items.forEach((item) => map.set(item.id, item));
	});
	return map;
});

const recentItems = computed(() =>
	recentIds.value.map((id) => itemMap.value.get(id)).filter(Boolean).slice(0, MAX_RECENT)
);

const tabs = computed(() => {
	const list = [];
	groups.value.forEach((group) => {
		const tab = group.tab || group.group;
		if (!list.includes(tab)) list.push(tab);
	});
	return list;
});

const currentTab = computed(() => (tabs.value.includes(activeTab.value) ? activeTab.value : tabs.value[0] || ""));

const visibleGroups = computed(() => groups.value.filter((group) => (group.tab || group.group) === currentTab.value));

const normalizedQuery = computed(() => query.value.trim().toLowerCase());
const searching = computed(() => !!normalizedQuery.value);

// 搜索时跨全部分组匹配 label / id / 分组名；浏览时显示最近使用 + 当前分类。
const sections = computed(() => {
	const keyword = normalizedQuery.value;
	if (keyword) {
		return groups.value
			.map((group) => ({
				key: `search-${group.tab || group.group}`,
				title: group.tab || group.group,
				items: group.items.filter((item) =>
					`${item.label || ""} ${item.id || ""} ${group.tab || group.group || ""}`.toLowerCase().includes(keyword)
				),
			}))
			.filter((section) => section.items.length);
	}
	const list = [];
	if (recentItems.value.length) list.push({ key: "recent", title: "最近使用", items: recentItems.value });
	visibleGroups.value.forEach((group) => list.push({ key: group.group, title: "", items: group.items }));
	return list;
});

const position = computed(() => {
	const width = 424;
	const estimatedHeight = 460;
	const viewportWidth = typeof window === "undefined" ? 1280 : window.innerWidth;
	const viewportHeight = typeof window === "undefined" ? 800 : window.innerHeight;
	let left = Number(props.x) || 0;
	let top = Number(props.y) || 0;
	if (left + width > viewportWidth - 8) left = left - width;
	if (top + estimatedHeight > viewportHeight - 8) top = viewportHeight - estimatedHeight - 8;
	left = Math.max(8, Math.min(left, viewportWidth - width - 8));
	top = Math.max(8, Math.min(top, viewportHeight - 160));
	return {
		left: `${left}px`,
		top: `${top}px`,
		maxHeight: `${Math.max(160, viewportHeight - top - 16)}px`,
	};
});

watch(
	() => props.visible,
	(open) => {
		if (!open) return;
		activeTab.value = tabs.value[0] || "";
		query.value = "";
	}
);

function fmt(value) {
	return String(Math.round(Number(value) * 10) / 10);
}

function previewMarkup(item) {
	const icon = shapeIcon(item.id);
	if (icon) {
		const paths = icon
			.map((part) => `<path d="${part.d}" fill="${part.fill || "none"}" stroke="${part.fill ? "none" : "currentColor"}" stroke-width="1.1" stroke-linejoin="round"/>`)
			.join("");
		return `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
	}
	const geometry = shapePath(item.id, 42, 28);
	const dash = geometry.dash ? ' stroke-dasharray="3 2"' : "";
	const body =
		geometry.kind === "ellipse"
			? `<ellipse cx="${fmt(geometry.cx)}" cy="${fmt(geometry.cy)}" rx="${fmt(geometry.rx)}" ry="${fmt(geometry.ry)}" fill="none" stroke="currentColor" stroke-width="1.2"${dash}/>`
			: geometry.d
				? `<path d="${geometry.d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"${dash}/>`
				: "";
	const fills = (geometry.fills || []).map((d) => `<path d="${d}" fill="currentColor" stroke="none"/>`).join("");
	const lines = (geometry.lines || []).map((d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`).join("");
	return `<svg viewBox="0 0 42 28" xmlns="http://www.w3.org/2000/svg">${body}${fills}${lines}</svg>`;
}

// 记录最近使用：点击与拖拽两个入口都会写入，按最近排序并去重。
function rememberShape(id) {
	if (!id) return;
	const next = [id, ...recentIds.value.filter((item) => item !== id)].slice(0, MAX_RECENT);
	recentIds.value = next;
	try {
		window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
	} catch {
		// 存储不可用时仅影响最近使用记录，不影响插入
	}
}

function choose(item) {
	rememberShape(item.id);
	emit("pick", item.id, item);
	emit("close");
}

// 支持从形状库直接拖到画布落点插入。
function onDragStart(event, item) {
	if (!event?.dataTransfer) return;
	rememberShape(item.id);
	event.dataTransfer.setData("application/x-ns-shape", JSON.stringify({ id: item.id, w: item.w, h: item.h }));
	event.dataTransfer.setData("text/plain", item.label || item.id);
	event.dataTransfer.effectAllowed = "copy";
}

function onDocumentPointerDown(event) {
	if (!props.visible) return;
	// 只在点击面板外且非画布区域时关闭，避免用户在画布上放置形状时误关
	if (panel.value?.contains(event.target)) return;
	// 如果点击目标是画布 stage 或其子元素，不关闭——用户正在放置形状
	const canvasStage = document.querySelector('.ns-canvas-stage');
	if (canvasStage && canvasStage.contains(event.target)) return;
	emit("close");
}

function onDocumentKeydown(event) {
	if (event.key !== "Escape" || !props.visible) return;
	event.stopPropagation();
	emit("close");
}

function onDocumentScroll(event) {
	if (!props.visible) return;
	if (panel.value?.contains(event.target)) return;
	// 只在非画布区域滚动时关闭，避免画布滚动导致形状库消失
	const canvasStage = document.querySelector('.ns-canvas-stage');
	if (canvasStage && canvasStage.contains(event.target)) return;
	emit("close");
}

onMounted(() => {
	window.addEventListener("pointerdown", onDocumentPointerDown, true);
	window.addEventListener("keydown", onDocumentKeydown, true);
	window.addEventListener("scroll", onDocumentScroll, true);
});

onBeforeUnmount(() => {
	window.removeEventListener("pointerdown", onDocumentPointerDown, true);
	window.removeEventListener("keydown", onDocumentKeydown, true);
	window.removeEventListener("scroll", onDocumentScroll, true);
});
</script>

<template>
	<Teleport to="body">
		<div v-if="visible" ref="panel" class="ns-canvas-shape-library" :style="position" role="dialog" aria-label="形状库" @pointerdown.stop>
			<div class="ns-canvas-shape-search">
				<span class="ns-canvas-shape-search-icon" aria-hidden="true">
					<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
				</span>
				<input v-model="query" class="ns-canvas-shape-search-input" type="search" placeholder="搜索形状" aria-label="搜索形状" />
				<button v-if="query" type="button" class="ns-canvas-shape-search-clear" title="清空搜索" aria-label="清空搜索" @click="query = ''">×</button>
			</div>
			<div v-if="!searching && tabs.length > 1" class="ns-canvas-shape-tabs" role="tablist">
				<button v-for="tab in tabs" :key="tab" type="button" class="ns-canvas-shape-tab" :class="{ active: tab === currentTab }" role="tab" :aria-selected="tab === currentTab" @click="activeTab = tab">
					{{ tab }}
				</button>
			</div>
			<div v-for="section in sections" :key="section.key" class="ns-canvas-shape-group">
				<p v-if="section.title" class="ns-canvas-shape-group-title">{{ section.title }}</p>
				<div class="ns-canvas-shape-grid">
					<button v-for="item in section.items" :key="item.id" type="button" class="ns-canvas-shape-item" :title="item.label + '（可拖到画布）'" :aria-label="item.label" draggable="true" @dragstart="onDragStart($event, item)" @click="choose(item)">
						<span class="ns-canvas-shape-preview" v-html="previewMarkup(item)"></span>
					</button>
				</div>
			</div>
			<div v-if="searching && !sections.length" class="ns-canvas-shape-empty">没有匹配的形状</div>
		</div>
	</Teleport>
</template>

<style scoped>
.ns-canvas-shape-library {
  position: fixed;
  z-index: 3100;
  box-sizing: border-box;
  width: 424px;
  padding: 12px 14px 14px;
  overflow-y: auto;
  border: 1px solid #e5e6eb;
  border-radius: 10px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: 0 6px 24px rgba(31, 35, 41, 0.12);
  color: var(--el-text-color-primary);
  font-size: 13px;
}
.ns-canvas-shape-search {
  display: flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  height: 32px;
  margin: 0 0 10px;
  padding: 0 8px;
  border: 1px solid #e5e6eb;
  border-radius: 6px;
  background: #f7f8fa;
  color: #8f959e;
}
.ns-canvas-shape-search:focus-within {
  border-color: #3370ff;
  background: #fff;
}
.ns-canvas-shape-search-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.ns-canvas-shape-search-icon svg {
  display: block;
  width: 15px;
  height: 15px;
}
.ns-canvas-shape-search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: #1f2329;
  font-size: 13px;
}
.ns-canvas-shape-search-input::placeholder {
  color: #8f959e;
}
.ns-canvas-shape-search-input::-webkit-search-cancel-button {
  display: none;
}
.ns-canvas-shape-search-clear {
  flex: none;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #e5e6eb;
  color: #646a73;
  font-size: 13px;
  line-height: 18px;
  cursor: pointer;
}
.ns-canvas-shape-search-clear:hover {
  background: #d9dce1;
  color: #1f2329;
}
.ns-canvas-shape-tabs {
  display: flex;
  flex-wrap: wrap;
  column-gap: 22px;
  margin: 0 0 12px;
  padding: 0 2px;
  border-bottom: 1px solid #eff0f1;
}
.ns-canvas-shape-tab {
  margin-bottom: -1px;
  padding: 6px 0 9px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: #646a73;
  font-size: 14px;
  line-height: 20px;
  cursor: pointer;
  transition: color 0.15s ease;
}
.ns-canvas-shape-tab:hover {
  color: #1f2329;
}
.ns-canvas-shape-tab.active {
  border-bottom-color: #1f2329;
  color: #1f2329;
  font-weight: 600;
}
.ns-canvas-shape-group + .ns-canvas-shape-group {
  margin-top: 12px;
}
.ns-canvas-shape-group-title {
  margin: 0 0 6px;
  padding: 0 2px;
  color: #8f959e;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
}
.ns-canvas-shape-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 2px;
}
.ns-canvas-shape-item {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #646a73;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.ns-canvas-shape-item:hover {
  background: #f2f3f5;
  color: #1f2329;
}
.ns-canvas-shape-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
}
.ns-canvas-shape-preview :deep(svg) {
  display: block;
  width: 28px;
  height: 28px;
}
.ns-canvas-shape-empty {
  padding: 28px 0;
  color: #8f959e;
  font-size: 13px;
  text-align: center;
}
html.dark .ns-canvas-shape-library {
  border-color: var(--el-border-color-light);
  background: var(--el-bg-color-overlay, #252d33);
}
html.dark .ns-canvas-shape-search {
  border-color: rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #a9aeb8;
}
html.dark .ns-canvas-shape-search:focus-within {
  border-color: #4c8dff;
  background: rgba(255, 255, 255, 0.1);
}
html.dark .ns-canvas-shape-search-input {
  color: #e5e6eb;
}
html.dark .ns-canvas-shape-search-clear {
  background: rgba(255, 255, 255, 0.16);
  color: #c9cdd4;
}
html.dark .ns-canvas-shape-search-clear:hover {
  background: rgba(255, 255, 255, 0.24);
  color: #fff;
}
html.dark .ns-canvas-shape-group-title {
  color: #a9aeb8;
}
html.dark .ns-canvas-shape-tabs {
  border-bottom-color: rgba(255, 255, 255, 0.12);
}
html.dark .ns-canvas-shape-tab {
  color: #a9aeb8;
}
html.dark .ns-canvas-shape-tab:hover,
html.dark .ns-canvas-shape-tab.active {
  color: #fff;
}
html.dark .ns-canvas-shape-tab.active {
  border-bottom-color: #fff;
}
html.dark .ns-canvas-shape-item {
  color: #c9cdd4;
}
html.dark .ns-canvas-shape-item:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}
</style>
