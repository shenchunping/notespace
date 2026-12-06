<script setup>
// 画板演示：复用画布场景 SVG，按分区包围盒切换 viewBox，并提供激光笔与计时器。
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ChevronLeft, ChevronRight, MousePointer2, Pause, Play, RotateCcw, Trash2, X } from "lucide-vue-next";
import { GRID_SIZE } from "../../utils/canvas/constants.js";
import { escapeXml } from "../../utils/canvas/text.js";

const SCENE_PADDING = 32;
const SLIDE_MARGIN = 0.06;
const LIGHT_BACKGROUND_COLORS = ["#fafbfc", "#ffffff", "#f7f8fa"];
const LASER_LIFE = 2200;
const LASER_COLOR = "#f54a45";

const props = defineProps({
	sections: { type: Array, default: () => [] },
	scene: { type: Object, default: () => ({ svg: "", width: 0, height: 0, bounds: { x: 0, y: 0, w: 0, h: 0 } }) },
	bounds: { type: Object, default: () => ({ x: 0, y: 0, w: 0, h: 0 }) },
	dark: { type: Boolean, default: false },
	background: { type: String, default: "" },
	grid: { type: String, default: "dot" },
	gridColor: { type: String, default: "" }
});

const emit = defineEmits(["close"]);

const rootRef = ref(null);
const laserRef = ref(null);
const size = reactive({ w: 0, h: 0 });
const index = ref(0);
const laserOn = ref(false);
const elapsed = ref(0);
const timerRunning = ref(false);
const patternId = `ns-present-grid-${Math.random().toString(36).slice(2, 9)}`;

let timerId = 0;
let rafId = 0;
let idleTimer = 0;
let activeStroke = null;
let strokes = [];
let observer = null;
let previousOverflow = "";
let fullscreenRequested = false;
let disposed = false;

function fmt(value) {
	const num = Number(value);
	if (!Number.isFinite(num)) return "0";
	return String(Math.round(num * 10) / 10);
}

function normalizeRect(item) {
	return {
		id: String(item?.id || ""),
		title: String(item?.title ?? item?.text ?? ""),
		x: Number(item?.x) || 0,
		y: Number(item?.y) || 0,
		w: Math.max(1, Number(item?.w) || 1),
		h: Math.max(1, Number(item?.h) || 1)
	};
}

// 分区按 y 再 x 排序；没有分区时用整块画布作为单页。
const slides = computed(() => {
	const list = (props.sections || [])
		.map(normalizeRect)
		.sort((first, second) => first.y - second.y || first.x - second.x);
	if (list.length) return list;
	const bounds = props.bounds || props.scene?.bounds || {};
	const width = Math.max(1, Number(bounds.w) || 0);
	const height = Math.max(1, Number(bounds.h) || 0);
	return [{
		id: "__all__",
		title: "",
		x: Number(bounds.x) || 0,
		y: Number(bounds.y) || 0,
		w: width > 1 ? width : 1000,
		h: height > 1 ? height : 700
	}];
});

const slideIndex = computed(() => Math.min(index.value, Math.max(0, slides.value.length - 1)));
const currentSlide = computed(() => slides.value[slideIndex.value] || null);
const pageText = computed(() => `${slideIndex.value + 1} / ${slides.value.length}`);

const sceneBounds = computed(() => normalizeRect(props.scene?.bounds || props.bounds));
const offsetX = computed(() => SCENE_PADDING - sceneBounds.value.x);
const offsetY = computed(() => SCENE_PADDING - sceneBounds.value.y);

const sceneInner = computed(() => {
	const svg = String(props.scene?.svg || "");
	const match = /^\s*<svg\b[^>]*>([\s\S]*)<\/svg>\s*$/i.exec(svg);
	return match ? match[1] : "";
});

const viewRect = computed(() => {
	const slide = currentSlide.value || { x: 0, y: 0, w: 100, h: 100 };
	const ratio = Math.max(0.2, 1 - SLIDE_MARGIN * 2);
	let width = slide.w / ratio;
	let height = slide.h / ratio;
	const aspect = size.w > 0 && size.h > 0 ? size.w / size.h : 4 / 3;
	if (width / height > aspect) height = width / aspect;
	else width = height * aspect;
	const centerX = slide.x + slide.w / 2 + offsetX.value;
	const centerY = slide.y + slide.h / 2 + offsetY.value;
	return { x: centerX - width / 2, y: centerY - height / 2, w: width, h: height };
});

const viewBox = computed(() => `${fmt(viewRect.value.x)} ${fmt(viewRect.value.y)} ${fmt(viewRect.value.w)} ${fmt(viewRect.value.h)}`);

const colors = computed(() => {
	const dark = props.dark;
	let background = String(props.background || "").trim();
	if (!background || (dark && LIGHT_BACKGROUND_COLORS.includes(background.toLowerCase()))) {
		background = dark ? "#1b1e24" : "#fafbfc";
	}
	let gridColor = String(props.gridColor || "").trim();
	if (!gridColor || (dark && gridColor.toLowerCase() === "#d9dedb")) {
		gridColor = dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.16)";
	}
	return { background, gridColor };
});

const gridType = computed(() => (props.grid === "line" || props.grid === "dot" ? props.grid : "none"));

const gridMarkup = computed(() => {
	const color = escapeXml(colors.value.gridColor);
	const pattern =
		gridType.value === "line"
			? `<path d="M ${GRID_SIZE} 0 H 0 V ${GRID_SIZE}" fill="none" stroke="${color}" stroke-width="1"/>`
			: `<circle cx="1.5" cy="1.5" r="1" fill="${color}"/>`;
	return `<defs><pattern id="${patternId}" width="${GRID_SIZE}" height="${GRID_SIZE}" patternUnits="userSpaceOnUse">${pattern}</pattern></defs>`;
});

// 外层 SVG 的 viewBox 直接对齐当前分区，场景内容保持原有世界坐标。
const stageSvg = computed(() => {
	const inner = sceneInner.value;
	if (!inner) return "";
	const rect = viewRect.value;
	const patternRect =
		gridType.value === "none"
			? ""
			: `<rect x="${fmt(rect.x)}" y="${fmt(rect.y)}" width="${fmt(rect.w)}" height="${fmt(rect.h)}" fill="url(#${patternId})"/>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="${viewBox.value}" preserveAspectRatio="xMidYMid meet"><rect x="${fmt(rect.x)}" y="${fmt(rect.y)}" width="${fmt(rect.w)}" height="${fmt(rect.h)}" fill="${escapeXml(colors.value.background)}"/>${gridMarkup.value}${patternRect}${inner}</svg>`;
});

const timerText = computed(() => {
	const total = Math.max(0, Math.floor(elapsed.value));
	const minutes = String(Math.floor(total / 60)).padStart(2, "0");
	const seconds = String(total % 60).padStart(2, "0");
	return `${minutes}:${seconds}`;
});

watch(
	() => slides.value.length,
	length => {
		if (index.value > length - 1) index.value = Math.max(0, length - 1);
	}
);

// ---------- 翻页 ----------
function go(delta) {
	const next = slideIndex.value + delta;
	if (next < 0 || next >= slides.value.length) return;
	index.value = next;
	clearLaser();
}

function goFirst() {
	if (!slides.value.length) return;
	index.value = 0;
	clearLaser();
}

function goLast() {
	if (!slides.value.length) return;
	index.value = slides.value.length - 1;
	clearLaser();
}

function close() {
	emit("close");
}

function onKeyDown(event) {
	if (event.metaKey || event.ctrlKey || event.altKey) return;
	const key = event.key;
	if (key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		close();
		return;
	}
	if (key === "ArrowRight" || key === "ArrowDown" || key === "PageDown" || key === " ") {
		event.preventDefault();
		event.stopPropagation();
		go(1);
		return;
	}
	if (key === "ArrowLeft" || key === "ArrowUp" || key === "PageUp") {
		event.preventDefault();
		event.stopPropagation();
		go(-1);
		return;
	}
	if (key === "Home") {
		event.preventDefault();
		event.stopPropagation();
		goFirst();
		return;
	}
	if (key === "End") {
		event.preventDefault();
		event.stopPropagation();
		goLast();
	}
}

// ---------- 激光笔 ----------
function resizeLaserCanvas() {
	const canvas = laserRef.value;
	if (!canvas) return;
	const dpr = window.devicePixelRatio || 1;
	canvas.width = Math.max(1, Math.round(size.w * dpr));
	canvas.height = Math.max(1, Math.round(size.h * dpr));
	const ctx = canvas.getContext("2d");
	if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	drawLaser();
}

function drawLaser() {
	const canvas = laserRef.value;
	const ctx = canvas?.getContext("2d");
	if (!canvas || !ctx) return;
	const now = Date.now();
	ctx.clearRect(0, 0, size.w, size.h);
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.strokeStyle = LASER_COLOR;
	ctx.fillStyle = LASER_COLOR;
	ctx.lineWidth = 4;
	for (const stroke of strokes) {
		stroke.points = stroke.points.filter(point => now - point.t <= LASER_LIFE);
		const points = stroke.points;
		for (let position = 1; position < points.length; position += 1) {
			const from = points[position - 1];
			const to = points[position];
			const alpha = Math.max(0, 1 - (now - to.t) / LASER_LIFE) * 0.55;
			if (alpha <= 0.01) continue;
			ctx.globalAlpha = alpha;
			ctx.beginPath();
			ctx.moveTo(from.x, from.y);
			ctx.lineTo(to.x, to.y);
			ctx.stroke();
		}
		if (points.length === 1) {
			const only = points[0];
			ctx.globalAlpha = Math.max(0, 1 - (now - only.t) / LASER_LIFE) * 0.55;
			ctx.beginPath();
			ctx.arc(only.x, only.y, 2.4, 0, Math.PI * 2);
			ctx.fill();
		}
	}
	ctx.globalAlpha = 1;
	strokes = strokes.filter(stroke => stroke.points.length);
	if (activeStroke && !activeStroke.points.length) activeStroke = null;
}

function startLaserLoop() {
	if (rafId) return;
	const tick = () => {
		rafId = 0;
		drawLaser();
		if (strokes.length) rafId = window.requestAnimationFrame(tick);
	};
	rafId = window.requestAnimationFrame(tick);
}

function onLaserMove(event) {
	if (!laserOn.value || !rootRef.value) return;
	const rect = rootRef.value.getBoundingClientRect();
	const point = { x: event.clientX - rect.left, y: event.clientY - rect.top, t: Date.now() };
	if (!activeStroke) {
		activeStroke = { points: [point] };
		strokes.push(activeStroke);
	} else {
		activeStroke.points.push(point);
	}
	window.clearTimeout(idleTimer);
	idleTimer = window.setTimeout(() => {
		activeStroke = null;
	}, 160);
	startLaserLoop();
}

function clearLaser() {
	strokes = [];
	activeStroke = null;
	window.clearTimeout(idleTimer);
	drawLaser();
}

function toggleLaser() {
	laserOn.value = !laserOn.value;
	if (!laserOn.value) clearLaser();
}

// ---------- 计时器 ----------
function stopTimer() {
	timerRunning.value = false;
	window.clearInterval(timerId);
	timerId = 0;
}

function toggleTimer() {
	if (timerRunning.value) {
		stopTimer();
		return;
	}
	timerRunning.value = true;
	timerId = window.setInterval(() => {
		elapsed.value += 1;
	}, 1000);
}

function resetTimer() {
	stopTimer();
	elapsed.value = 0;
}

// ---------- 全屏与生命周期 ----------
function measure() {
	if (!rootRef.value) return;
	const rect = rootRef.value.getBoundingClientRect();
	size.w = Math.max(1, Math.round(rect.width));
	size.h = Math.max(1, Math.round(rect.height));
	resizeLaserCanvas();
}

function requestFullscreen() {
	const target = rootRef.value;
	if (!target?.requestFullscreen) return;
	Promise.resolve(target.requestFullscreen())
		.then(() => {
			if (disposed) {
				Promise.resolve(document.exitFullscreen?.()).catch(() => {});
				return;
			}
			fullscreenRequested = true;
		})
		.catch(() => {
			// 全屏失败时保留固定覆盖层演示。
		});
}

function onFullscreenChange() {
	if (disposed) return;
	if (!document.fullscreenElement && fullscreenRequested) {
		fullscreenRequested = false;
		close();
	}
}

onMounted(() => {
	measure();
	previousOverflow = document.body.style.overflow;
	document.body.style.overflow = "hidden";
	window.addEventListener("keydown", onKeyDown, true);
	window.addEventListener("resize", measure);
	document.addEventListener("fullscreenchange", onFullscreenChange);
	if (typeof ResizeObserver !== "undefined" && rootRef.value) {
		observer = new ResizeObserver(measure);
		observer.observe(rootRef.value);
	}
	nextTick(() => {
		measure();
		requestFullscreen();
	});
});

onBeforeUnmount(() => {
	disposed = true;
	window.removeEventListener("keydown", onKeyDown, true);
	window.removeEventListener("resize", measure);
	document.removeEventListener("fullscreenchange", onFullscreenChange);
	window.clearInterval(timerId);
	window.clearTimeout(idleTimer);
	if (rafId) window.cancelAnimationFrame(rafId);
	if (observer) {
		observer.disconnect();
		observer = null;
	}
	document.body.style.overflow = previousOverflow;
	if (document.fullscreenElement) {
		Promise.resolve(document.exitFullscreen?.()).catch(() => {});
	}
});
</script>

<template>
	<div ref="rootRef" class="ns-present" :class="{ 'is-dark': dark }" @pointermove="onLaserMove">
		<div class="ns-present-stage" v-html="stageSvg">
		</div>
		<canvas ref="laserRef" class="ns-present-laser" :class="{ 'is-active': laserOn }">
		</canvas>
		<button type="button" class="ns-present-zone is-prev" :disabled="slideIndex === 0" aria-label="上一页" @click="go(-1)">
		</button>
		<button type="button" class="ns-present-zone is-next" :disabled="slideIndex >= slides.length - 1" aria-label="下一页" @click="go(1)">
		</button>
		<div v-if="currentSlide?.title" class="ns-present-title">{{ currentSlide.title }}</div>
		<div class="ns-present-toolbar">
			<button type="button" class="ns-present-btn" :class="{ active: laserOn }" :title="laserOn ? '关闭激光笔' : '开启激光笔'" :aria-pressed="laserOn" @click="toggleLaser"><MousePointer2 :size="15" :stroke-width="1.8" /> <span>激光笔</span></button>
			<button v-if="laserOn" type="button" class="ns-present-btn" title="清除轨迹" @click="clearLaser"><Trash2 :size="14" :stroke-width="1.8" /> <span>清除</span></button>
			<span class="ns-present-divider"></span>
			<span class="ns-present-timer">{{ timerText }}</span>
			<button type="button" class="ns-present-icon-btn" :title="timerRunning ? '暂停计时' : '开始计时'" @click="toggleTimer"><Pause v-if="timerRunning" :size="14" :stroke-width="1.8" /><Play v-else :size="14" :stroke-width="1.8" /></button>
			<button type="button" class="ns-present-icon-btn" title="重置计时" @click="resetTimer"><RotateCcw :size="14" :stroke-width="1.8" /></button>
			<span class="ns-present-divider"></span>
			<button type="button" class="ns-present-icon-btn" title="上一页" :disabled="slideIndex === 0" @click="go(-1)"><ChevronLeft :size="16" :stroke-width="1.8" /></button>
			<span class="ns-present-page">{{ pageText }}</span>
			<button type="button" class="ns-present-icon-btn" title="下一页" :disabled="slideIndex >= slides.length - 1" @click="go(1)"><ChevronRight :size="16" :stroke-width="1.8" /></button>
			<span class="ns-present-divider"></span>
			<button type="button" class="ns-present-btn is-quiet" title="退出演示（Esc）" @click="close"><X :size="15" :stroke-width="1.8" /> <span>退出</span></button>
		</div>
	</div>
</template>

<style scoped>
.ns-present {
	position: fixed;
	inset: 0;
	z-index: 4000;
	overflow: hidden;
	background: #fafbfc;
	color: #1f2329;
	user-select: none;
}
.ns-present.is-dark {
	background: #1b1e24;
	color: #e6e8eb;
}
.ns-present-stage {
	position: absolute;
	inset: 0;
	z-index: 1;
	line-height: 0;
	pointer-events: none;
}
.ns-present-stage :deep(svg) {
	display: block;
	width: 100%;
	height: 100%;
}
.ns-present-laser {
	position: absolute;
	inset: 0;
	z-index: 2;
	width: 100%;
	height: 100%;
	pointer-events: none;
}
.ns-present-zone {
	position: absolute;
	top: 0;
	bottom: 76px;
	z-index: 3;
	width: 14%;
	padding: 0;
	border: 0;
	background: transparent;
	cursor: pointer;
}
.ns-present-zone.is-prev {
	left: 0;
}
.ns-present-zone.is-next {
	right: 0;
}
.ns-present-zone:disabled {
	cursor: default;
}
.ns-present-zone:not(:disabled):hover {
	background: rgba(51, 112, 255, 0.06);
}
.ns-present-title {
	position: absolute;
	top: 18px;
	left: 22px;
	z-index: 4;
	max-width: min(70vw, 640px);
	overflow: hidden;
	color: rgba(31, 35, 41, 0.72);
	font-size: 14px;
	font-weight: 600;
	white-space: nowrap;
	text-overflow: ellipsis;
	pointer-events: none;
}
.ns-present.is-dark .ns-present-title {
	color: rgba(230, 232, 235, 0.72);
}
.ns-present-toolbar {
	position: absolute;
	bottom: 16px;
	left: 50%;
	z-index: 5;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 4px;
	box-sizing: border-box;
	max-width: calc(100vw - 24px);
	padding: 6px 10px;
	border: 1px solid rgba(15, 23, 42, 0.1);
	border-radius: 12px;
	background: rgba(255, 255, 255, 0.94);
	box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
	transform: translateX(-50%);
	backdrop-filter: blur(8px);
}
.ns-present.is-dark .ns-present-toolbar {
	border-color: rgba(255, 255, 255, 0.12);
	background: rgba(37, 45, 51, 0.94);
}
.ns-present-btn,
.ns-present-icon-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 4px;
	height: 30px;
	padding: 0 8px;
	border: 0;
	border-radius: 7px;
	background: transparent;
	color: inherit;
	font-size: 12px;
	line-height: 1;
	white-space: nowrap;
	cursor: pointer;
	transition: background 0.15s ease, color 0.15s ease;
}
.ns-present-icon-btn {
	width: 30px;
	padding: 0;
}
.ns-present-btn:hover,
.ns-present-icon-btn:hover {
	background: rgba(51, 112, 255, 0.12);
	color: #3370ff;
}
.ns-present-btn.active {
	background: rgba(51, 112, 255, 0.14);
	color: #3370ff;
}
.ns-present-btn.is-quiet {
	color: #646a73;
}
.ns-present.is-dark .ns-present-btn.is-quiet {
	color: #aab2bd;
}
.ns-present-icon-btn:disabled {
	opacity: 0.35;
	cursor: not-allowed;
	background: transparent;
	color: inherit;
}
.ns-present-divider {
	flex: none;
	width: 1px;
	height: 18px;
	margin: 0 4px;
	background: rgba(15, 23, 42, 0.12);
}
.ns-present.is-dark .ns-present-divider {
	background: rgba(255, 255, 255, 0.16);
}
.ns-present-timer {
	min-width: 46px;
	color: #1f2329;
	font-size: 13px;
	font-variant-numeric: tabular-nums;
	font-weight: 600;
	text-align: center;
}
.ns-present.is-dark .ns-present-timer {
	color: #e6e8eb;
}
.ns-present-page {
	min-width: 52px;
	color: #646a73;
	font-size: 12px;
	font-variant-numeric: tabular-nums;
	text-align: center;
}
.ns-present.is-dark .ns-present-page {
	color: #aab2bd;
}
@media (max-width: 720px) {
	.ns-present-btn span {
		display: none;
	}
	.ns-present-btn {
		width: 30px;
		padding: 0;
	}
	.ns-present-zone {
		width: 18%;
	}
	.ns-present-toolbar {
		gap: 2px;
		padding: 5px 6px;
	}
}
</style>
