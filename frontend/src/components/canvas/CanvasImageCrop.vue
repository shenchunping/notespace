<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";

const props = defineProps({
	src: { type: String, default: "" },
	crop: { type: Object, default: null },
	aspect: { type: Number, default: 1 },
});

const emit = defineEmits(["confirm", "cancel"]);

const MIN_SIZE = 0.06;
const FULL_CROP = { x: 0, y: 0, w: 1, h: 1 };

const frame = ref(null);
const value = reactive({ ...FULL_CROP });
let drag = null;

function clamp(value, min, max) {
	return Math.min(max, Math.max(min, value));
}

function normalizeCrop(raw) {
	const source = raw && typeof raw === "object" ? raw : {};
	const toNumber = (input, fallback) => {
		const parsed = Number(input);
		return Number.isFinite(parsed) ? parsed : fallback;
	};
	const x = clamp(toNumber(source.x, 0), 0, 1 - MIN_SIZE);
	const y = clamp(toNumber(source.y, 0), 0, 1 - MIN_SIZE);
	const w = clamp(toNumber(source.w, 1), MIN_SIZE, 1 - x);
	const h = clamp(toNumber(source.h, 1), MIN_SIZE, 1 - y);
	return { x, y, w, h };
}

watch(
	() => props.crop,
	raw => {
		Object.assign(value, normalizeCrop(raw));
	},
	{ immediate: true },
);

const ratio = computed(() => {
	const parsed = Number(props.aspect);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
});

const frameStyle = computed(() => {
	const maxWidth = 360;
	const maxHeight = 340;
	let width = maxWidth;
	let height = width / ratio.value;
	if (height > maxHeight) {
		height = maxHeight;
		width = height * ratio.value;
	}
	return { width: `${Math.round(width)}px`, height: `${Math.round(height)}px` };
});

const boxStyle = computed(() => ({
	left: `${value.x * 100}%`,
	top: `${value.y * 100}%`,
	width: `${value.w * 100}%`,
	height: `${value.h * 100}%`,
}));

function startDrag(mode, event) {
	if (!frame.value || event.button > 0) return;
	event.preventDefault();
	event.stopPropagation();
	const rect = frame.value.getBoundingClientRect();
	drag = {
		mode,
		startX: event.clientX,
		startY: event.clientY,
		start: { ...value },
		width: Math.max(1, rect.width),
		height: Math.max(1, rect.height),
	};
	window.addEventListener("pointermove", onDragMove);
	window.addEventListener("pointerup", stopDrag);
}

function onDragMove(event) {
	if (!drag) return;
	const dx = (event.clientX - drag.startX) / drag.width;
	const dy = (event.clientY - drag.startY) / drag.height;
	const start = drag.start;
	if (drag.mode === "move") {
		value.x = clamp(start.x + dx, 0, 1 - start.w);
		value.y = clamp(start.y + dy, 0, 1 - start.h);
		return;
	}
	let left = start.x;
	let top = start.y;
	let right = start.x + start.w;
	let bottom = start.y + start.h;
	if (drag.mode.includes("w")) left = clamp(start.x + dx, 0, right - MIN_SIZE);
	if (drag.mode.includes("e")) right = clamp(right + dx, left + MIN_SIZE, 1);
	if (drag.mode.includes("n")) top = clamp(start.y + dy, 0, bottom - MIN_SIZE);
	if (drag.mode.includes("s")) bottom = clamp(bottom + dy, top + MIN_SIZE, 1);
	value.x = left;
	value.y = top;
	value.w = right - left;
	value.h = bottom - top;
}

function stopDrag() {
	drag = null;
	window.removeEventListener("pointermove", onDragMove);
	window.removeEventListener("pointerup", stopDrag);
}

function resetCrop() {
	Object.assign(value, FULL_CROP);
}

function confirmCrop() {
	emit("confirm", { ...value });
}

function onDocumentKeydown(event) {
	if (event.key !== "Escape") return;
	event.stopPropagation();
	emit("cancel");
}

onMounted(() => {
	window.addEventListener("keydown", onDocumentKeydown, true);
});

onBeforeUnmount(() => {
	stopDrag();
	window.removeEventListener("keydown", onDocumentKeydown, true);
});
</script>

<template>
	<Teleport to="body">
		<div class="ns-canvas-modal-mask" @click.self="emit('cancel')">
			<div class="ns-canvas-modal ns-canvas-crop-modal" role="dialog" aria-label="裁剪图片" @click.stop>
				<div class="ns-canvas-modal-head">
					<span class="ns-canvas-modal-title">裁剪图片</span>
					<button type="button" class="ns-canvas-modal-close" title="关闭" @click="emit('cancel')">×</button>
				</div>
				<div class="ns-canvas-modal-body">
					<div ref="frame" class="ns-canvas-crop-frame" :style="frameStyle">
						<img class="ns-canvas-crop-image" :src="src" alt="" draggable="false" />
						<div class="ns-canvas-crop-box" :style="boxStyle" @pointerdown="startDrag('move', $event)">
							<span class="ns-canvas-crop-handle is-nw" @pointerdown="startDrag('nw', $event)"></span>
							<span class="ns-canvas-crop-handle is-ne" @pointerdown="startDrag('ne', $event)"></span>
							<span class="ns-canvas-crop-handle is-sw" @pointerdown="startDrag('sw', $event)"></span>
							<span class="ns-canvas-crop-handle is-se" @pointerdown="startDrag('se', $event)"></span>
						</div>
					</div>
					<p class="ns-canvas-crop-tip">拖动四角调整裁剪范围，拖动选区可整体移动。</p>
				</div>
				<div class="ns-canvas-crop-foot">
					<button type="button" class="ns-canvas-crop-btn" @click="resetCrop">重置</button>
					<span class="ns-canvas-crop-spacer"></span>
					<button type="button" class="ns-canvas-crop-btn" @click="emit('cancel')">取消</button>
					<button type="button" class="ns-canvas-crop-btn is-primary" @click="confirmCrop">确定</button>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.ns-canvas-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 3100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
}
.ns-canvas-modal {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  max-width: 100%;
  overflow: hidden;
  border-radius: 12px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: var(--el-box-shadow-dark);
  color: var(--el-text-color-primary);
}
.ns-canvas-crop-modal {
  width: 420px;
}
.ns-canvas-modal-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 0 16px 0 20px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.ns-canvas-modal-title {
  font-size: 15px;
  font-weight: 600;
}
.ns-canvas-modal-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.ns-canvas-modal-close:hover {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}
.ns-canvas-modal-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  overflow-y: auto;
  padding: 16px 20px 12px;
}
.ns-canvas-crop-frame {
  position: relative;
  max-width: 100%;
  overflow: hidden;
  border-radius: 8px;
  background: #111418;
  touch-action: none;
  user-select: none;
}
.ns-canvas-crop-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: fill;
  pointer-events: none;
}
.ns-canvas-crop-box {
  position: absolute;
  box-sizing: border-box;
  border: 1px solid #ffffff;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.55);
  cursor: move;
  touch-action: none;
}
.ns-canvas-crop-handle {
  position: absolute;
  box-sizing: border-box;
  width: 10px;
  height: 10px;
  border: 1px solid #3370ff;
  border-radius: 2px;
  background: #ffffff;
}
.ns-canvas-crop-handle.is-nw {
  top: -5px;
  left: -5px;
  cursor: nwse-resize;
}
.ns-canvas-crop-handle.is-ne {
  top: -5px;
  right: -5px;
  cursor: nesw-resize;
}
.ns-canvas-crop-handle.is-sw {
  bottom: -5px;
  left: -5px;
  cursor: nesw-resize;
}
.ns-canvas-crop-handle.is-se {
  right: -5px;
  bottom: -5px;
  cursor: nwse-resize;
}
.ns-canvas-crop-tip {
  margin: 10px 0 0;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
}
.ns-canvas-crop-foot {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 12px 20px 16px;
}
.ns-canvas-crop-spacer {
  flex: 1;
}
.ns-canvas-crop-btn {
  height: 30px;
  padding: 0 14px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-fill-color-blank, #fff);
  color: var(--el-text-color-regular);
  font-size: 13px;
  cursor: pointer;
}
.ns-canvas-crop-btn:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-crop-btn.is-primary {
  border-color: #3370ff;
  background: #3370ff;
  color: #ffffff;
}
.ns-canvas-crop-btn.is-primary:hover {
  background: #2b62e0;
}
html.dark .ns-canvas-modal {
  background: var(--el-bg-color-overlay, #252d33);
}
</style>
