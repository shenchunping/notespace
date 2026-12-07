<script setup>
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { decodeCanvasDocument } from "../../utils/canvas/codec.js";
import { renderCanvasSvg } from "../../utils/canvas/render.js";

const props = defineProps({
	kind: { type: String, default: "board" },
	source: { type: String, default: "" },
	title: { type: String, default: "" },
	dark: { type: Boolean, default: false },
	height: { type: Number, default: 360 },
});

const emit = defineEmits(["fullscreen", "error"]);

const viewport = ref(null);
const zoom = ref(1);

const decoded = computed(() => decodeCanvasDocument(props.kind, props.source || ""));
const errorMessage = computed(() => (decoded.value.ok ? "" : decoded.value.error || "画布数据无法解析"));
const doc = computed(() => (decoded.value.ok ? decoded.value.doc : null));
const rendered = computed(() => {
	if (!doc.value) return null;
	try {
		return renderCanvasSvg(props.kind, doc.value, { dark: props.dark, background: true });
	} catch (error) {
		return null;
	}
});

const isEmpty = computed(() => {
	const value = doc.value;
	if (!value) return false;
	if (props.kind === "mindmap") {
		const root = value.root;
		if (!root) return true;
		const children = root.children || [];
		return !children.length && (!root.text || root.text === "中心主题");
	}
	return !(value.nodes || []).length;
});

const zoomPercent = computed(() => `${Math.round(zoom.value * 100)}%`);
// 直接按缩放后的尺寸撑开布局，避免 transform 缩放导致滚动区域不可达。
const stageStyle = computed(() => ({
	width: `${Math.max(1, Math.round((rendered.value?.width || 0) * zoom.value))}px`,
	height: `${Math.max(1, Math.round((rendered.value?.height || 0) * zoom.value))}px`,
}));

const panning = ref(false);
let panStart = null;

function onPointerDown(event) {
	if (event.button !== 0 || !viewport.value) return;
	panStart = {
		x: event.clientX,
		y: event.clientY,
		left: viewport.value.scrollLeft,
		top: viewport.value.scrollTop,
	};
	viewport.value.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event) {
	const element = viewport.value;
	if (!panStart || !element) return;
	const dx = event.clientX - panStart.x;
	const dy = event.clientY - panStart.y;
	if (!panning.value && Math.abs(dx) + Math.abs(dy) < 3) return;
	panning.value = true;
	element.scrollLeft = panStart.left - dx;
	element.scrollTop = panStart.top - dy;
}

function onPointerUp(event) {
	if (!panStart) return;
	panStart = null;
	panning.value = false;
	viewport.value?.releasePointerCapture?.(event.pointerId);
}

function clampZoom(value) {
	if (!Number.isFinite(value)) return 1;
	return Math.min(4, Math.max(0.1, value));
}

function setZoom(value) {
	zoom.value = Math.round(clampZoom(value) * 100) / 100;
}

function fit() {
	const element = viewport.value;
	if (!element || !rendered.value) return;
	const rect = element.getBoundingClientRect();
	const availableWidth = Math.max(1, rect.width - 32);
	const availableHeight = Math.max(1, rect.height - 32);
	const width = Math.max(1, rendered.value.width);
	const height = Math.max(1, rendered.value.height);
	setZoom(Math.min(availableWidth / width, availableHeight / height, 1.5));
}

function zoomBy(direction) {
	setZoom(zoom.value * (direction > 0 ? 1.2 : 1 / 1.2));
}

function onWheel(event) {
	if (!(event.ctrlKey || event.metaKey)) return;
	event.preventDefault();
	setZoom(zoom.value * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
}

function exportSvg() {
	if (!doc.value) return "";
	return renderCanvasSvg(props.kind, doc.value, { dark: props.dark, background: true, exportMode: true }).svg;
}

function getDoc() {
	return doc.value;
}

watch(
	errorMessage,
	message => {
		if (message) emit("error", message);
	},
	{ immediate: true },
);

watch(
	() => [props.kind, props.source, props.height],
	async () => {
		await nextTick();
		fit();
	},
);

onMounted(() => {
	fit();
});

defineExpose({ exportSvg, getDoc, fit });
</script>

<template>
	<div class="ns-canvas-preview" :class="{ 'is-dark': dark }" :style="{ height: height + 'px' }">
		<div ref="viewport" class="ns-canvas-preview-viewport" :class="{ 'is-panning': panning }" @wheel="onWheel" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointercancel="onPointerUp">
			<div v-if="rendered" class="ns-canvas-preview-stage" :style="stageStyle">
				<div class="ns-canvas-preview-svg" v-html="rendered.svg">
				</div>
			</div>
		</div>
		<p v-if="title" class="ns-canvas-preview-title">{{ title }}</p>
		<div class="ns-canvas-preview-tools">
			<button type="button" class="ns-canvas-preview-tool" title="缩小" aria-label="缩小" @click="zoomBy(-1)">−</button>
			<span class="ns-canvas-preview-zoom">{{ zoomPercent }}</span>
			<button type="button" class="ns-canvas-preview-tool" title="放大" aria-label="放大" @click="zoomBy(1)">+</button>
			<button type="button" class="ns-canvas-preview-tool" title="适应画布" @click="fit">适应</button>
			<button type="button" class="ns-canvas-preview-tool" title="全屏查看" @click="emit('fullscreen')">全屏</button>
		</div>
		<div v-if="errorMessage" class="ns-canvas-preview-state">
			<p class="ns-canvas-preview-state-title">画布加载失败</p>
			<p class="ns-canvas-preview-state-text">{{ errorMessage }}</p>
		</div>
		<div v-else-if="!doc || isEmpty" class="ns-canvas-preview-state">
			<p class="ns-canvas-preview-state-text">暂无画布内容</p>
		</div>
	</div>
</template>

<style scoped>
.ns-canvas-preview {
  position: relative;
  display: flex;
  overflow: hidden;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: #f7f8fa;
  color: var(--el-text-color-primary);
}
.ns-canvas-preview.is-dark {
  border-color: #30363d;
  background: #1b1e24;
}
.ns-canvas-preview-viewport {
  display: flex;
  flex: 1;
  align-items: safe center;
  justify-content: safe center;
  overflow: auto;
  padding: 16px;
  cursor: grab;
  user-select: none;
}
.ns-canvas-preview-viewport.is-panning {
  cursor: grabbing;
}
.ns-canvas-preview-stage {
  flex: none;
}
.ns-canvas-preview-svg {
  width: 100%;
  height: 100%;
  line-height: 0;
}
.ns-canvas-preview-svg :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.ns-canvas-preview-title {
  position: absolute;
  top: 10px;
  left: 12px;
  max-width: calc(100% - 230px);
  margin: 0;
  padding: 2px 8px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--el-bg-color-overlay, #fff);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
  box-shadow: var(--el-box-shadow-lighter);
}
.ns-canvas-preview-tools {
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: var(--el-box-shadow-lighter);
}
.ns-canvas-preview-tool {
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.ns-canvas-preview-tool:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-preview-zoom {
  min-width: 38px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  text-align: center;
}
.ns-canvas-preview-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 24px;
  background: rgba(247, 248, 250, 0.92);
  color: var(--el-text-color-secondary);
  text-align: center;
}
.ns-canvas-preview-state-title {
  margin: 0;
  color: var(--el-color-danger);
  font-size: 13px;
  font-weight: 600;
}
.ns-canvas-preview-state-text {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
}
.ns-canvas-preview.is-dark .ns-canvas-preview-state {
  background: rgba(27, 30, 36, 0.92);
}
.ns-canvas-preview.is-dark .ns-canvas-preview-tools,
.ns-canvas-preview.is-dark .ns-canvas-preview-title {
  background: #252d33;
  border-color: #30363d;
}
html.dark .ns-canvas-preview {
  border-color: #30363d;
  background: #1b1e24;
}
html.dark .ns-canvas-preview-state {
  background: rgba(27, 30, 36, 0.92);
}
html.dark .ns-canvas-preview-tools,
html.dark .ns-canvas-preview-title {
  background: #252d33;
  border-color: #30363d;
}
</style>
