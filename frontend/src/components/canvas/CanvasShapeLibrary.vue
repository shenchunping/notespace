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

const groups = computed(() => (props.kind === "flowchart" ? FLOWCHART_SHAPES : BOARD_SHAPES));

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
		if (open) activeTab.value = tabs.value[0] || "";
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
	const lines = (geometry.lines || []).map((d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`).join("");
	return `<svg viewBox="0 0 42 28" xmlns="http://www.w3.org/2000/svg">${body}${lines}</svg>`;
}

function choose(item) {
	emit("pick", item.id, item);
	emit("close");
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
			<div v-if="tabs.length > 1" class="ns-canvas-shape-tabs" role="tablist">
				<button v-for="tab in tabs" :key="tab" type="button" class="ns-canvas-shape-tab" :class="{ active: tab === currentTab }" role="tab" :aria-selected="tab === currentTab" @click="activeTab = tab">
					{{ tab }}
				</button>
			</div>
			<div v-for="group in visibleGroups" :key="group.group" class="ns-canvas-shape-group">
				<div class="ns-canvas-shape-grid">
					<button v-for="item in group.items" :key="item.id" type="button" class="ns-canvas-shape-item" :title="item.label" :aria-label="item.label" @click="choose(item)">
						<span class="ns-canvas-shape-preview" v-html="previewMarkup(item)"></span>
					</button>
				</div>
			</div>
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
.ns-canvas-shape-tabs {
  display: flex;
  gap: 22px;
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
html.dark .ns-canvas-shape-library {
  border-color: var(--el-border-color-light);
  background: var(--el-bg-color-overlay, #252d33);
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
