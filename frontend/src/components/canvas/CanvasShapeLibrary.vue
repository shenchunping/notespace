<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { BOARD_SHAPES, FLOWCHART_SHAPES, shapePath } from "../../utils/canvas/shapes.js";

const props = defineProps({
	kind: { type: String, default: "board" },
	x: { type: Number, default: 0 },
	y: { type: Number, default: 0 },
	visible: { type: Boolean, default: false },
});

const emit = defineEmits(["pick", "close"]);

const panel = ref(null);

const groups = computed(() => (props.kind === "flowchart" ? FLOWCHART_SHAPES : BOARD_SHAPES));

const position = computed(() => {
	const width = 320;
	const estimatedHeight = 440;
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

function fmt(value) {
	return String(Math.round(Number(value) * 10) / 10);
}

function previewMarkup(item) {
	const geometry = shapePath(item.id, 48, 32);
	if (geometry.kind === "ellipse") {
		return `<svg viewBox="0 0 48 32" xmlns="http://www.w3.org/2000/svg"><ellipse cx="${fmt(geometry.cx)}" cy="${fmt(geometry.cy)}" rx="${fmt(geometry.rx)}" ry="${fmt(geometry.ry)}" fill="rgba(51,112,255,0.08)" stroke="#3370ff" stroke-width="1.2"/></svg>`;
	}
	return `<svg viewBox="0 0 48 32" xmlns="http://www.w3.org/2000/svg"><path d="${geometry.d}" fill="rgba(51,112,255,0.08)" stroke="#3370ff" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
}

function choose(item) {
	emit("pick", item.id, item);
	emit("close");
}

function onDocumentPointerDown(event) {
	if (!props.visible) return;
	if (panel.value?.contains(event.target)) return;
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
			<div v-for="group in groups" :key="group.group" class="ns-canvas-shape-group">
				<p class="ns-canvas-shape-group-title">{{ group.group }}</p>
				<div class="ns-canvas-shape-grid">
					<button v-for="item in group.items" :key="item.id" type="button" class="ns-canvas-shape-item" :title="item.label" @click="choose(item)"><span class="ns-canvas-shape-preview" v-html="previewMarkup(item)"></span> <span class="ns-canvas-shape-label">{{ item.label }}</span></button>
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
  width: 320px;
  padding: 10px 12px 12px;
  overflow-y: auto;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: var(--el-box-shadow-light);
  color: var(--el-text-color-primary);
  font-size: 12px;
}
.ns-canvas-shape-group + .ns-canvas-shape-group {
  margin-top: 10px;
}
.ns-canvas-shape-group-title {
  margin: 0 0 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 18px;
}
.ns-canvas-shape-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}
.ns-canvas-shape-item {
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  height: 40px;
  padding: 4px 6px;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.ns-canvas-shape-item:hover {
  border-color: rgba(51, 112, 255, 0.4);
  background: rgba(51, 112, 255, 0.08);
}
.ns-canvas-shape-preview {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 32px;
}
.ns-canvas-shape-preview :deep(svg) {
  display: block;
  width: 48px;
  height: 32px;
}
.ns-canvas-shape-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
html.dark .ns-canvas-shape-library {
  background: var(--el-bg-color-overlay, #252d33);
}
</style>
