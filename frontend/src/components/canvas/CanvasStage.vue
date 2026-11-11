<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { anchorPoint, getNodeBounds, getNodesBounds, hitTestNode, rotatePoint } from "../../utils/canvas/geometry.js";
import { buildEdgeGeometry } from "../../utils/canvas/route.js";

const ANCHORS = ["n", "e", "s", "w", "ne", "se", "sw", "nw"];
const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const HANDLE_CURSOR = {
	nw: "nwse-resize",
	n: "ns-resize",
	ne: "nesw-resize",
	e: "ew-resize",
	se: "nwse-resize",
	s: "ns-resize",
	sw: "nesw-resize",
	w: "ew-resize",
};
const SCENE_PADDING = 32;

const props = defineProps({
	scene: { type: Object, required: true },
	doc: { type: Object, required: true },
	kind: { type: String, default: "board" },
	viewport: { type: Object, required: true },
	selection: { type: Array, default: () => [] },
	selectedEdges: { type: Array, default: () => [] },
	hover: { type: Object, default: null },
	marquee: { type: Object, default: null },
	guides: { type: Array, default: () => [] },
	connectPreview: { type: Object, default: null },
	drawPreview: { type: Object, default: null },
	editingText: { type: Object, default: null },
	mindmapNodes: { type: Array, default: () => [] },
	dropHint: { type: Object, default: null },
	pathAnchors: { type: Array, default: null },
	dark: { type: Boolean, default: false },
	readOnly: { type: Boolean, default: false },
	showGrid: { type: Boolean, default: true },
	gridSize: { type: Number, default: 8 },
	tool: { type: String, default: "select" },
});

const emit = defineEmits([
	"pointerdown",
	"pointermove",
	"pointerup",
	"dblclick",
	"contextmenu",
	"wheel",
	"text-input",
	"text-commit",
	"text-cancel",
	"mindmap-toggle",
	"mindmap-add",
	"drop",
]);

const stage = ref(null);
const textInput = ref(null);
const editValue = ref("");
const committed = ref(false);
const dragging = ref(false);
let pressOrigin = null;
let movedSincePress = false;

const zoom = computed(() => {
	const value = Number(props.viewport?.zoom);
	return Number.isFinite(value) && value > 0 ? value : 1;
});
const viewportX = computed(() => {
	const value = Number(props.viewport?.x);
	return Number.isFinite(value) ? value : 0;
});
const viewportY = computed(() => {
	const value = Number(props.viewport?.y);
	return Number.isFinite(value) ? value : 0;
});

const originX = computed(() => {
	const explicit = Number(props.scene?.minX);
	if (Number.isFinite(explicit)) return explicit;
	const boundsX = Number(props.scene?.bounds?.x);
	return (Number.isFinite(boundsX) ? boundsX : 0) - SCENE_PADDING;
});
const originY = computed(() => {
	const explicit = Number(props.scene?.minY);
	if (Number.isFinite(explicit)) return explicit;
	const boundsY = Number(props.scene?.bounds?.y);
	return (Number.isFinite(boundsY) ? boundsY : 0) - SCENE_PADDING;
});

const sceneStyle = computed(() => ({
	transform: `translate(${viewportX.value}px, ${viewportY.value}px) scale(${zoom.value})`,
	transformOrigin: "0 0",
}));

const gridStyle = computed(() => {
	const size = Math.max(4, (Number(props.gridSize) || 8) * zoom.value);
	return {
		backgroundSize: `${size}px ${size}px`,
		backgroundPosition: `${viewportX.value % size}px ${viewportY.value % size}px`,
	};
});

const cursor = computed(() => {
	if (props.tool === "pan") return dragging.value ? "grabbing" : "grab";
	if (["pen", "path", "edge"].includes(props.tool)) return "crosshair";
	if (props.tool === "text") return "text";
	return "default";
});

function stageRect() {
	if (!stage.value) return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
	return stage.value.getBoundingClientRect();
}

function worldToScreen(x, y) {
	const worldX = Number(x);
	const worldY = Number(y);
	return {
		x: (Number.isFinite(worldX) ? worldX - originX.value : -originX.value) * zoom.value + viewportX.value,
		y: (Number.isFinite(worldY) ? worldY - originY.value : -originY.value) * zoom.value + viewportY.value,
	};
}

function screenToWorld(clientX, clientY) {
	const rect = stageRect();
	return {
		x: (clientX - rect.left - viewportX.value) / zoom.value + originX.value,
		y: (clientY - rect.top - viewportY.value) / zoom.value + originY.value,
	};
}

const layoutNodes = computed(() => {
	if (!props.mindmapNodes?.length) return [];
	return props.mindmapNodes
		.filter(item => item && item.node)
		.map(item => ({
			...item.node,
			id: item.node.id,
			type: "mindmap",
			x: Number(item.x) || 0,
			y: Number(item.y) || 0,
			w: Number(item.w) || 0,
			h: Number(item.h) || 0,
			z: Number(item.node.z) || 0,
		}));
});

const visibleNodes = computed(() => {
	if (props.kind === "mindmap") return layoutNodes.value;
	return (props.doc?.nodes || []).filter(node => node && !node.hidden);
});

const orderedNodes = computed(() => {
	const list = [...visibleNodes.value];
	if (props.kind === "mindmap") return list.reverse();
	return list.sort((left, right) => (Number(right.z) || 0) - (Number(left.z) || 0));
});

const isEmpty = computed(() => {
	if (props.kind === "mindmap") return layoutNodes.value.length === 0;
	return !(props.doc?.nodes || []).some(node => node && !node.hidden);
});

function findNode(id) {
	if (!id) return null;
	return visibleNodes.value.find(node => node.id === id) || null;
}

function nodeAnchorPoint(node, anchor) {
	const point = anchorPoint(node, anchor);
	const rotation = Number(node.rotation) || 0;
	if (!rotation) return point;
	const bounds = getNodeBounds(node);
	return rotatePoint(point, { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, rotation);
}

function pointSegmentDistance(px, py, start, end) {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const lengthSq = dx * dx + dy * dy;
	if (!lengthSq) return Math.hypot(px - start.x, py - start.y);
	let ratio = ((px - start.x) * dx + (py - start.y) * dy) / lengthSq;
	ratio = Math.max(0, Math.min(1, ratio));
	return Math.hypot(px - (start.x + ratio * dx), py - (start.y + ratio * dy));
}

function hitNode(point) {
	for (const node of orderedNodes.value) {
		if (hitTestNode(node, point)) return node;
	}
	return null;
}

function hitEdge(point) {
	const threshold = 6 / zoom.value;
	for (const edge of props.doc?.edges || []) {
		if (!edge) continue;
		const geometry = buildEdgeGeometry(props.doc, edge);
		if (geometry.points.length < 2) continue;
		for (let index = 0; index < geometry.points.length - 1; index += 1) {
			const distance = pointSegmentDistance(point.x, point.y, geometry.points[index], geometry.points[index + 1]);
			if (distance <= threshold) return edge;
		}
	}
	return null;
}

const selectedNodes = computed(() =>
	(props.selection || []).map(id => findNode(id)).filter(Boolean),
);
const singleSelected = computed(() => (selectedNodes.value.length === 1 ? selectedNodes.value[0] : null));

const candidateNodeIds = computed(() => {
	const ids = new Set(props.selection || []);
	if (props.hover?.nodeId) ids.add(props.hover.nodeId);
	return ids;
});

function hitAnchor(screen) {
	if (props.readOnly) return null;
	for (const id of candidateNodeIds.value) {
		const node = findNode(id);
		if (!node) continue;
		for (const anchor of ANCHORS) {
			const world = nodeAnchorPoint(node, anchor);
			const point = worldToScreen(world.x, world.y);
			if (Math.hypot(screen.x - point.x, screen.y - point.y) <= 8) return { node, anchor };
		}
	}
	return null;
}

const selectionBounds = computed(() => {
	if (!selectedNodes.value.length) return null;
	if (selectedNodes.value.length === 1) return getNodeBounds(selectedNodes.value[0]);
	const bounds = getNodesBounds(selectedNodes.value);
	return bounds.w > 0 || bounds.h > 0 ? bounds : null;
});

function rectStyle(bounds, rotation = 0) {
	const point = worldToScreen(bounds.x, bounds.y);
	return {
		left: `${point.x}px`,
		top: `${point.y}px`,
		width: `${Math.max(0, bounds.w) * zoom.value}px`,
		height: `${Math.max(0, bounds.h) * zoom.value}px`,
		transform: rotation ? `rotate(${rotation}deg)` : undefined,
		transformOrigin: "50% 50%",
	};
}

const selectionStyle = computed(() => {
	const bounds = selectionBounds.value;
	if (!bounds) return null;
	const rotation = selectedNodes.value.length === 1 ? Number(selectedNodes.value[0].rotation) || 0 : 0;
	return rectStyle(bounds, rotation);
});

const selectionRects = computed(() => {
	if (selectedNodes.value.length < 2) return [];
	return selectedNodes.value.map(node => ({
		id: node.id,
		style: rectStyle(getNodeBounds(node), Number(node.rotation) || 0),
	}));
});

const handleDots = computed(() => {
	const node = singleSelected.value;
	if (props.readOnly || !node) return [];
	const bounds = getNodeBounds(node);
	const midX = bounds.x + bounds.w / 2;
	const midY = bounds.y + bounds.h / 2;
	const rotation = Number(node.rotation) || 0;
	const center = { x: midX, y: midY };
	const map = {
		nw: [bounds.x, bounds.y],
		n: [midX, bounds.y],
		ne: [bounds.x + bounds.w, bounds.y],
		e: [bounds.x + bounds.w, midY],
		se: [bounds.x + bounds.w, bounds.y + bounds.h],
		s: [midX, bounds.y + bounds.h],
		sw: [bounds.x, bounds.y + bounds.h],
		w: [bounds.x, midY],
	};
	return HANDLES.map(name => {
		let world = { x: map[name][0], y: map[name][1] };
		if (rotation) world = rotatePoint(world, center, rotation);
		const point = worldToScreen(world.x, world.y);
		return { name, left: point.x, top: point.y, cursor: HANDLE_CURSOR[name] };
	});
});

const rotateHandle = computed(() => {
	const node = singleSelected.value;
	if (props.readOnly || !node) return null;
	const bounds = getNodeBounds(node);
	const point = worldToScreen(bounds.x + bounds.w / 2, bounds.y);
	return { left: point.x, top: point.y - 24, lineHeight: 24 };
});

function hitHandle(screen) {
	if (props.readOnly || !singleSelected.value) return null;
	for (const dot of handleDots.value) {
		if (Math.hypot(screen.x - dot.left, screen.y - dot.top) <= 7) return dot.name;
	}
	const rotate = rotateHandle.value;
	if (rotate && Math.hypot(screen.x - rotate.left, screen.y - rotate.top) <= 9) return "rotate";
	return null;
}

const anchorDots = computed(() => {
	if (props.readOnly) return [];
	const dots = [];
	for (const id of candidateNodeIds.value) {
		const node = findNode(id);
		if (!node) continue;
		for (const anchor of ANCHORS) {
			const world = nodeAnchorPoint(node, anchor);
			const point = worldToScreen(world.x, world.y);
			dots.push({
				key: `${id}-${anchor}`,
				anchor,
				active: props.hover?.nodeId === id && props.hover?.anchor === anchor,
				left: point.x,
				top: point.y,
			});
		}
	}
	return dots;
});

const edgeOverlays = computed(() =>
	(props.selectedEdges || [])
		.map(id => {
			const edge = (props.doc?.edges || []).find(item => item && item.id === id);
			if (!edge) return null;
			const geometry = buildEdgeGeometry(props.doc, edge);
			if (geometry.points.length < 2) return null;
			const points = geometry.points.map(point => worldToScreen(point.x, point.y));
			const xs = points.map(point => point.x);
			const ys = points.map(point => point.y);
			const minX = Math.min(...xs);
			const minY = Math.min(...ys);
			const maxX = Math.max(...xs);
			const maxY = Math.max(...ys);
			return {
				id,
				box: {
					left: `${minX}px`,
					top: `${minY}px`,
					width: `${Math.max(1, maxX - minX)}px`,
					height: `${Math.max(1, maxY - minY)}px`,
				},
				start: points[0],
				end: points[points.length - 1],
			};
		})
		.filter(Boolean),
);

const hoverStyle = computed(() => {
	const node = findNode(props.hover?.nodeId);
	if (!node) return null;
	return rectStyle(getNodeBounds(node), Number(node.rotation) || 0);
});

const guideLines = computed(() =>
	(props.guides || []).map(guide => {
		if (guide.axis === "v") {
			const start = worldToScreen(0, guide.start ?? 0).y;
			const end = worldToScreen(0, guide.end ?? 0).y;
			const left = worldToScreen(guide.position, 0).x;
			return {
				key: `v-${guide.position}`,
				axis: "v",
				line: {
					left: `${left}px`,
					top: `${start}px`,
					height: `${Math.max(1, end - start)}px`,
				},
				label: {
					left: `${left}px`,
					top: `${Math.min(start, end) - 20}px`,
				},
				text: `${Math.round(Number(guide.position) || 0)}`,
			};
		}
		const start = worldToScreen(guide.start ?? 0, 0).x;
		const end = worldToScreen(guide.end ?? 0, 0).x;
		const top = worldToScreen(0, guide.position).y;
		return {
			key: `h-${guide.position}`,
			axis: "h",
			line: {
				left: `${start}px`,
				top: `${top}px`,
				width: `${Math.max(1, end - start)}px`,
			},
			label: {
				left: `${Math.min(start, end)}px`,
				top: `${top - 20}px`,
			},
			text: `${Math.round(Number(guide.position) || 0)}`,
		};
	}),
);

const marqueeStyle = computed(() => {
	if (!props.marquee) return null;
	return rectStyle(props.marquee);
});

const connectLine = computed(() => {
	if (!props.connectPreview?.from || !props.connectPreview?.to) return null;
	const from = worldToScreen(props.connectPreview.from.x, props.connectPreview.from.y);
	const to = worldToScreen(props.connectPreview.to.x, props.connectPreview.to.y);
	return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
});

const connectTargetStyle = computed(() => {
	if (!props.connectPreview?.to) return null;
	const node = hitNode(props.connectPreview.to);
	if (!node) return null;
	return rectStyle(getNodeBounds(node), Number(node.rotation) || 0);
});

const drawPoints = computed(() => {
	const points = props.drawPreview?.points;
	if (!Array.isArray(points) || points.length < 2) return "";
	return points
		.map(point => {
			const screen = worldToScreen(point[0], point[1]);
			return `${screen.x},${screen.y}`;
		})
		.join(" ");
});

const drawStyle = computed(() => ({
	stroke: props.drawPreview?.color || "#1f2329",
	strokeWidth: Math.max(1, Number(props.drawPreview?.width || 2) * zoom.value),
}));

const dropOverlay = computed(() => {
	const hint = props.dropHint;
	if (!hint?.nodeId) return null;
	const node = findNode(hint.nodeId);
	if (!node) return null;
	const bounds = getNodeBounds(node);
	const point = worldToScreen(bounds.x, bounds.y);
	const width = Math.max(1, bounds.w * zoom.value);
	const height = Math.max(1, bounds.h * zoom.value);
	if (hint.position === "child" || hint.position === "inside") {
		return {
			mode: "child",
			style: { left: `${point.x}px`, top: `${point.y}px`, width: `${width}px`, height: `${height}px` },
		};
	}
	const top = hint.position === "before" ? point.y - 2 : point.y + height - 2;
	return {
		mode: "line",
		style: { left: `${point.x}px`, top: `${top}px`, width: `${width}px` },
	};
});

const pathAnchorDots = computed(() =>
	(props.pathAnchors || [])
		.filter(anchor => Number.isFinite(Number(anchor?.x)) && Number.isFinite(Number(anchor?.y)))
		.map((anchor, index) => {
			const point = worldToScreen(anchor.x, anchor.y);
			return { key: `${anchor.index ?? index}`, left: point.x, top: point.y, index: anchor.index ?? index };
		}),
);

const mindmapBadges = computed(() => {
	if (props.kind !== "mindmap" || props.readOnly) return [];
	const badges = [];
	for (const item of props.mindmapNodes || []) {
		const children = item?.node?.children || [];
		if (!item || !children.length) continue;
		const point = worldToScreen(item.x + item.w, item.y + item.h / 2);
		badges.push({
			id: item.id,
			left: point.x,
			top: point.y,
			collapsed: !!item.node.collapsed,
			count: children.length,
		});
	}
	return badges;
});

const mindmapAddButton = computed(() => {
	if (props.kind !== "mindmap" || props.readOnly) return null;
	const node = singleSelected.value;
	if (!node) return null;
	const bounds = getNodeBounds(node);
	const point = worldToScreen(bounds.x + bounds.w, bounds.y);
	return { id: node.id, left: point.x, top: point.y };
});

const editingNode = computed(() => {
	const edit = props.editingText;
	if (!edit) return null;
	return findNode(edit.id || edit.nodeId);
});

const editingValue = computed(() => {
	const edit = props.editingText;
	if (!edit) return "";
	return String(edit.value ?? edit.text ?? "");
});

const textEditorStyle = computed(() => {
	const edit = props.editingText;
	if (!edit) return null;
	const node = editingNode.value;
	const bounds = node ? getNodeBounds(node) : null;
	const x = Number.isFinite(Number(edit.x)) ? Number(edit.x) : bounds?.x;
	const y = Number.isFinite(Number(edit.y)) ? Number(edit.y) : bounds?.y;
	const point = worldToScreen(x || 0, y || 0);
	return {
		left: `${point.x}px`,
		top: `${point.y}px`,
		width: `${Math.max(24, (Number(edit.w) || bounds?.w || 120) * zoom.value)}px`,
		height: `${Math.max(20, (Number(edit.h) || bounds?.h || 40) * zoom.value)}px`,
		fontSize: `${Math.max(8, (Number(edit.fontSize) || Number(node?.style?.fontSize) || 14) * zoom.value)}px`,
		color: edit.color || node?.style?.color || "#1f2329",
		textAlign: edit.align || node?.style?.align || "center",
	};
});

function resolvePointer(event) {
	const rect = stageRect();
	const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
	const point = screenToWorld(event.clientX, event.clientY);
	let node = null;
	let edge = null;
	let anchor = null;
	let handle = null;
	if (!props.readOnly) {
		handle = hitHandle(screen);
		if (handle) {
			node = singleSelected.value;
		} else {
			const anchorHit = hitAnchor(screen);
			if (anchorHit) {
				node = anchorHit.node;
				anchor = anchorHit.anchor;
			}
		}
	}
	if (!handle && !anchor) {
		node = hitNode(point);
		if (!node) edge = hitEdge(point);
	}
	return { event, point, screen, node, edge, anchor, handle };
}

function onPointerDown(event) {
	if (event.button > 2) return;
	dragging.value = true;
	pressOrigin = { x: event.clientX, y: event.clientY };
	movedSincePress = false;
	emit("pointerdown", resolvePointer(event));
}

function onPointerMove(event) {
	if (pressOrigin) {
		const distance = Math.hypot(event.clientX - pressOrigin.x, event.clientY - pressOrigin.y);
		if (distance > 3) movedSincePress = true;
	}
	emit("pointermove", resolvePointer(event));
}

function onPointerUp(event) {
	const detail = resolvePointer(event);
	detail.moved = movedSincePress;
	emit("pointerup", detail);
	dragging.value = false;
	pressOrigin = null;
	movedSincePress = false;
}

function onDblClick(event) {
	emit("dblclick", resolvePointer(event));
}

function onContextMenu(event) {
	event.preventDefault();
	emit("contextmenu", resolvePointer(event));
}

function onWheel(event) {
	event.preventDefault();
	emit("wheel", resolvePointer(event));
}

function onDrop(event) {
	event.preventDefault();
	emit("drop", event);
}

function onTextInput() {
	emit("text-input", editValue.value);
}

function commitText() {
	if (!props.editingText || committed.value) return;
	committed.value = true;
	emit("text-commit", editValue.value);
}

function cancelText() {
	if (!props.editingText || committed.value) return;
	committed.value = true;
	emit("text-cancel");
}

function onTextKeydown(event) {
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		cancelText();
		return;
	}
	if (event.key !== "Enter") return;
	if (props.editingText?.multiline) {
		if (!(event.metaKey || event.ctrlKey)) return;
	}
	event.preventDefault();
	event.stopPropagation();
	commitText();
}

const editingId = computed(() => {
	const edit = props.editingText;
	return edit ? String(edit.id || edit.nodeId || "") : "";
});

watch(editingId, async id => {
	committed.value = false;
	editValue.value = id ? editingValue.value : "";
	if (!id) return;
	await nextTick();
	textInput.value?.focus?.();
	textInput.value?.select?.();
});

watch(editingValue, value => {
	if (!props.editingText) return;
	if (typeof document !== "undefined" && document.activeElement === textInput.value) return;
	editValue.value = String(value ?? "");
});

function onMindmapToggle(id) {
	emit("mindmap-toggle", id);
}

function onMindmapAdd(id) {
	emit("mindmap-add", id, "child");
}

defineExpose({ screenToWorld, worldToScreen, stageRect });
</script>

<template>
	<div ref="stage" class="ns-canvas-stage" :class="{ 'is-dark': dark }" :style="{ cursor }" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointercancel="onPointerUp" @dblclick="onDblClick" @contextmenu="onContextMenu" @wheel="onWheel" @dragover.prevent @drop="onDrop">
		<div v-if="showGrid" class="ns-canvas-grid" :style="gridStyle">
		</div>
		<div class="ns-canvas-scene" :style="sceneStyle">
			<div class="ns-canvas-svg" v-html="scene.svg">
			</div>
		</div>
		<div class="ns-canvas-overlay">
			<div v-for="guide in guideLines" :key="guide.key">
				<div class="ns-canvas-guide" :class="guide.axis" :style="guide.line">
				</div>
				<div class="ns-canvas-guide-label" :style="guide.label">{{ guide.text }}</div>
			</div>
			<div v-if="marqueeStyle" class="ns-canvas-marquee" :style="marqueeStyle">
			</div>
			<div v-if="hoverStyle" class="ns-canvas-hover" :style="hoverStyle">
			</div>
			<div v-for="rect in selectionRects" :key="rect.id" class="ns-canvas-selection soft" :style="rect.style">
			</div>
			<div v-if="selectionStyle" class="ns-canvas-selection" :style="selectionStyle">
			</div>
			<div v-for="overlay in edgeOverlays" :key="overlay.id" class="ns-canvas-edge-box" :style="overlay.box">
			</div>
			<div v-for="overlay in edgeOverlays" :key="'dot-' + overlay.id" class="ns-canvas-edge-dot" :style="{ left: overlay.start.x + 'px', top: overlay.start.y + 'px' }">
			</div>
			<div v-for="overlay in edgeOverlays" :key="'end-' + overlay.id" class="ns-canvas-edge-dot" :style="{ left: overlay.end.x + 'px', top: overlay.end.y + 'px' }">
			</div>
			<div v-if="connectTargetStyle" class="ns-canvas-drop" :style="connectTargetStyle">
			</div>
			<div v-if="dropOverlay && dropOverlay.mode === 'child'" class="ns-canvas-drop" :style="dropOverlay.style">
			</div>
			<div v-if="dropOverlay && dropOverlay.mode === 'line'" class="ns-canvas-drop-line" :style="dropOverlay.style">
			</div>
			<svg v-if="connectLine || drawPoints" class="ns-canvas-lines">
				<line v-if="connectLine" :x1="connectLine.x1" :y1="connectLine.y1" :x2="connectLine.x2" :y2="connectLine.y2" />
				<polyline v-if="drawPoints" :points="drawPoints" :style="drawStyle" fill="none" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
			<div v-if="rotateHandle" class="ns-canvas-rotate-line" :style="{ left: rotateHandle.left + 'px', top: rotateHandle.top + 'px', height: rotateHandle.lineHeight + 'px' }">
			</div>
			<div v-if="rotateHandle" class="ns-canvas-rotate-handle" :style="{ left: rotateHandle.left + 'px', top: rotateHandle.top + 'px' }">
			</div>
			<div v-for="dot in handleDots" :key="dot.name" class="ns-canvas-handle" :style="{ left: dot.left + 'px', top: dot.top + 'px', cursor: dot.cursor }">
			</div>
			<div v-for="dot in anchorDots" :key="dot.key" class="ns-canvas-anchor" :class="{ active: dot.active }" :style="{ left: dot.left + 'px', top: dot.top + 'px' }">
			</div>
			<div v-for="dot in pathAnchorDots" :key="dot.key" class="ns-canvas-path-anchor" :style="{ left: dot.left + 'px', top: dot.top + 'px' }">{{ dot.index }}</div>
			<button v-for="badge in mindmapBadges" :key="'badge-' + badge.id" type="button" class="ns-canvas-badge" :title="badge.collapsed ? '展开子主题' : '折叠子主题'" @pointerdown.stop @click.stop="onMindmapToggle(badge.id)">{{ badge.collapsed ? badge.count : '−' }}</button>
			<button v-if="mindmapAddButton" type="button" class="ns-canvas-add" title="添加子主题" @pointerdown.stop @click.stop="onMindmapAdd(mindmapAddButton.id)">+</button>
		</div>
		<div v-if="editingText" class="ns-canvas-text-editor" :style="textEditorStyle" @pointerdown.stop @pointermove.stop @pointerup.stop @dblclick.stop @wheel.stop>
			<textarea v-if="editingText.multiline" ref="textInput" v-model="editValue" class="ns-canvas-textarea" @input="onTextInput" @keydown="onTextKeydown" @blur="commitText">
			</textarea>
			<input v-else ref="textInput" v-model="editValue" class="ns-canvas-textinput" @input="onTextInput" @keydown="onTextKeydown" @blur="commitText" />
		</div>
		<div v-if="isEmpty" class="ns-canvas-empty">
			<p>从左侧选择工具开始绘制，或使用模板快速开始</p>
		</div>
	</div>
</template>

<style scoped>
.ns-canvas-stage {
  --ns-canvas-bg: #fafbfc;
  --ns-canvas-grid: rgba(0, 0, 0, 0.16);
  --ns-canvas-accent: #3370ff;
  --ns-canvas-accent-soft: rgba(51, 112, 255, 0.12);
  --ns-canvas-guide: #f54a45;
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 240px;
  overflow: hidden;
  touch-action: none;
  user-select: none;
  background: var(--ns-canvas-bg);
  color: var(--el-text-color-primary);
}
.ns-canvas-stage.is-dark {
  --ns-canvas-bg: #1b1e24;
  --ns-canvas-grid: rgba(255, 255, 255, 0.16);
}
html.dark .ns-canvas-stage {
  --ns-canvas-bg: #1b1e24;
  --ns-canvas-grid: rgba(255, 255, 255, 0.16);
}
.ns-canvas-grid {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-image: radial-gradient(circle, var(--ns-canvas-grid) 1px, transparent 1px);
}
.ns-canvas-scene {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 1;
  will-change: transform;
}
.ns-canvas-svg {
  line-height: 0;
}
.ns-canvas-svg :deep(svg) {
  display: block;
  pointer-events: none;
}
.ns-canvas-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}
.ns-canvas-selection {
  position: absolute;
  box-sizing: border-box;
  border: 1.5px solid var(--ns-canvas-accent);
  border-radius: 2px;
}
.ns-canvas-selection.soft {
  border-width: 1px;
  border-color: rgba(51, 112, 255, 0.55);
}
.ns-canvas-hover {
  position: absolute;
  box-sizing: border-box;
  border: 1.5px solid rgba(51, 112, 255, 0.45);
  border-radius: 2px;
}
.ns-canvas-handle {
  position: absolute;
  box-sizing: border-box;
  width: 8px;
  height: 8px;
  margin: -4px 0 0 -4px;
  border: 1px solid var(--ns-canvas-accent);
  border-radius: 1px;
  background: #fff;
  pointer-events: none;
}
.ns-canvas-rotate-line {
  position: absolute;
  width: 1px;
  margin-left: -0.5px;
  background: var(--ns-canvas-accent);
}
.ns-canvas-rotate-handle {
  position: absolute;
  box-sizing: border-box;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border: 1.5px solid var(--ns-canvas-accent);
  border-radius: 50%;
  background: #fff;
}
.ns-canvas-anchor {
  position: absolute;
  box-sizing: border-box;
  width: 8px;
  height: 8px;
  margin: -4px 0 0 -4px;
  border: 1.5px solid var(--ns-canvas-accent);
  border-radius: 50%;
  background: #fff;
}
.ns-canvas-anchor.active {
  background: var(--ns-canvas-accent);
}
.ns-canvas-edge-box {
  position: absolute;
  box-sizing: border-box;
  border: 1px dashed rgba(51, 112, 255, 0.7);
  border-radius: 4px;
}
.ns-canvas-edge-dot {
  position: absolute;
  width: 8px;
  height: 8px;
  margin: -4px 0 0 -4px;
  border: 1.5px solid var(--ns-canvas-accent);
  border-radius: 50%;
  background: #fff;
}
.ns-canvas-guide {
  position: absolute;
  background: var(--ns-canvas-guide);
  opacity: 0.9;
}
.ns-canvas-guide.v {
  width: 1px;
}
.ns-canvas-guide.h {
  height: 1px;
}
.ns-canvas-guide-label {
  position: absolute;
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--ns-canvas-guide);
  color: #fff;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  transform: translateX(-50%);
}
.ns-canvas-marquee {
  position: absolute;
  box-sizing: border-box;
  border: 1px solid rgba(51, 112, 255, 0.8);
  background: rgba(51, 112, 255, 0.08);
}
.ns-canvas-drop {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid var(--ns-canvas-accent);
  border-radius: 3px;
  background: var(--ns-canvas-accent-soft);
}
.ns-canvas-drop-line {
  position: absolute;
  height: 4px;
  border-radius: 2px;
  background: var(--ns-canvas-accent);
}
.ns-canvas-lines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.ns-canvas-lines line {
  stroke: var(--ns-canvas-accent);
  stroke-width: 2;
  stroke-dasharray: 6 4;
}
.ns-canvas-path-anchor {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  margin: -6px 0 0 -6px;
  border: 1.5px solid var(--ns-canvas-accent);
  border-radius: 50%;
  background: #fff;
  color: var(--ns-canvas-accent);
  font-size: 9px;
  line-height: 1;
}
.ns-canvas-badge {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  margin: -9px 0 0 -9px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--ns-canvas-accent);
  color: #fff;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}
.ns-canvas-add {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin: -10px 0 0 -10px;
  padding: 0;
  border: 1px solid var(--ns-canvas-accent);
  border-radius: 50%;
  background: #fff;
  color: var(--ns-canvas-accent);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  pointer-events: auto;
}
.ns-canvas-text-editor {
  position: absolute;
  z-index: 4;
  box-sizing: border-box;
  border: 1.5px solid var(--ns-canvas-accent);
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 0 0 3px rgba(51, 112, 255, 0.14);
}
.ns-canvas-stage.is-dark .ns-canvas-text-editor,
html.dark .ns-canvas-text-editor {
  background: rgba(30, 34, 40, 0.94);
}
.ns-canvas-textarea,
.ns-canvas-textinput {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 2px 4px;
  border: 0;
  outline: none;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  line-height: 1.4;
  text-align: inherit;
  resize: none;
}
.ns-canvas-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  text-align: center;
  pointer-events: none;
}
</style>
