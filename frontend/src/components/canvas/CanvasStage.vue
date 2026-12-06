<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { anchorPoint, clampNumber, getNodeBounds, getNodeVisualBounds, hitTestNode, rotatePoint } from "../../utils/canvas/geometry.js";
import { buildEdgeGeometry } from "../../utils/canvas/route.js";
import { edgeControlPoints } from "../../utils/canvas/edge.js";
import { shapeSupportsRadius } from "../../utils/canvas/shapes.js";

const ANCHORS = ["n", "e", "s", "w"];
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
	grid: { type: String, default: "dot" },
	gridColor: { type: String, default: "" },
	background: { type: String, default: "" },
	gridSize: { type: Number, default: 8 },
	tool: { type: String, default: "select" },
	animateVersion: { type: Number, default: 0 },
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
	"quick-create",
	"drop",
]);

const stage = ref(null);
const textInput = ref(null);
const editValue = ref("");
const committed = ref(false);
const dragging = ref(false);
let pressOrigin = null;
let movedSincePress = false;
const fading = ref(false);
let fadeTimer = 0;

// 布局/主题切换时做一次轻微淡入，避免节点位置生硬跳动。
watch(
	() => props.animateVersion,
	(value) => {
		if (!value) return;
		fading.value = true;
		clearTimeout(fadeTimer);
		fadeTimer = setTimeout(() => {
			fading.value = false;
		}, 180);
	}
);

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

const stageStyle = computed(() => {
	const style = {};
	const background = String(props.background || "");
	const gridColor = String(props.gridColor || "");
	// 深色模式沿用主题底色/网格色，避免浅色预设覆盖暗色主题。
	if (background && !(props.dark && ["#fafbfc", "#ffffff", "#f7f8fa"].includes(background.toLowerCase()))) {
		style["--ns-canvas-bg"] = background;
	}
	if (gridColor && !(props.dark && gridColor.toLowerCase() === "#d9dedb")) {
		style["--ns-canvas-grid"] = gridColor;
	}
	return style;
});

function mod(value, size) {
	return ((value % size) + size) % size;
}

const gridStyle = computed(() => {
	const type = props.grid;
	if (type !== "dot" && type !== "line") return null;
	const rawSize = Math.max(0.1, (Number(props.gridSize) || 8) * zoom.value);
	const size = Math.max(4, rawSize);
	const offsetX = mod(viewportX.value - originX.value * zoom.value, size);
	const offsetY = mod(viewportY.value - originY.value * zoom.value, size);
	if (type === "line") {
		return {
			backgroundImage:
				"linear-gradient(to right, var(--ns-canvas-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--ns-canvas-grid) 1px, transparent 1px)",
			backgroundSize: `${size}px ${size}px`,
			backgroundPosition: `${offsetX}px ${offsetY}px`,
		};
	}
	return {
		backgroundImage: "radial-gradient(circle, var(--ns-canvas-grid) 1px, transparent 1px)",
		backgroundSize: `${size}px ${size}px`,
		backgroundPosition: `${offsetX}px ${offsetY}px`,
	};
});

const cursor = computed(() => {
	if (props.tool === "pan") return dragging.value ? "grabbing" : "grab";
	if (["pen", "path", "edge", "section"].includes(props.tool)) return "crosshair";
	if (props.tool === "text") return "text";
	if (props.tool === "eraser") return "cell";
	if (props.hover?.edgeId) return "pointer";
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
	const bounds = getNodeVisualBounds(node);
	const point = anchorPoint(bounds, anchor);
	const rotation = Number(node.rotation) || 0;
	if (!rotation) return point;
	const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
	return rotatePoint(point, center, rotation);
}

function pointSegmentDistance(px, py, start, end) {
	const nearest = nearestOnSegment(px, py, start, end);
	return nearest.distance;
}

function nearestOnSegment(px, py, start, end) {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const lengthSq = dx * dx + dy * dy;
	if (!lengthSq) return { point: { x: start.x, y: start.y }, distance: Math.hypot(px - start.x, py - start.y) };
	let ratio = ((px - start.x) * dx + (py - start.y) * dy) / lengthSq;
	ratio = Math.max(0, Math.min(1, ratio));
	const point = { x: start.x + ratio * dx, y: start.y + ratio * dy };
	return { point, distance: Math.hypot(px - point.x, py - point.y) };
}

function isPathNode(node) {
	return !!node && (node.type === "pen" || node.type === "path");
}

// 画笔/路径的点为节点局部坐标，叠加 node.x/node.y 后得到世界坐标。
function pathWorldPoints(node) {
	const offsetX = Number(node?.x) || 0;
	const offsetY = Number(node?.y) || 0;
	return (Array.isArray(node?.points) ? node.points : [])
		.map(point => ({ x: Number(point?.[0]) + offsetX, y: Number(point?.[1]) + offsetY }))
		.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
}

// 路径按描边命中，避免包围盒遮挡下方图形。
function hitPathStroke(node, point, threshold) {
	const points = pathWorldPoints(node);
	if (!points.length) return false;
	if (points.length === 1) return Math.hypot(point.x - points[0].x, point.y - points[0].y) <= threshold;
	const closed = !!node.closed;
	const count = closed ? points.length : points.length - 1;
	for (let index = 0; index < count; index += 1) {
		const start = points[index];
		const end = points[(index + 1) % points.length];
		if (pointSegmentDistance(point.x, point.y, start, end) <= threshold) return true;
	}
	return false;
}

function hitNode(point) {
	const threshold = 6 / zoom.value;
	for (const node of orderedNodes.value) {
		if (isPathNode(node)) {
			if (hitPathStroke(node, point, threshold)) return node;
			continue;
		}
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
		if (!node || node.type === "section") continue;
		for (const anchor of ANCHORS) {
			const world = nodeAnchorPoint(node, anchor);
			const point = worldToScreen(world.x, world.y);
			if (Math.hypot(screen.x - point.x, screen.y - point.y) <= 8) return { node, anchor };
		}
	}
	return null;
}

// 选中画笔/路径时展示全部顶点手柄，未选中路径不显示。
const pathVertexDots = computed(() => {
	const node = singleSelected.value;
	if (props.readOnly || !isPathNode(node)) return [];
	const offsetX = Number(node.x) || 0;
	const offsetY = Number(node.y) || 0;
	return (Array.isArray(node.points) ? node.points : [])
		.map((point, index) => {
			const x = Number(point?.[0]);
			const y = Number(point?.[1]);
			if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
			const screen = worldToScreen(x + offsetX, y + offsetY);
			return { key: `${node.id}-${index}`, nodeId: node.id, index, left: screen.x, top: screen.y };
		})
		.filter(Boolean);
});

function hitPathVertex(screen) {
	if (props.readOnly) return null;
	for (const dot of pathVertexDots.value) {
		if (Math.hypot(screen.x - dot.left, screen.y - dot.top) <= 7) {
			return { nodeId: dot.nodeId, index: dot.index };
		}
	}
	return null;
}

// 双击线段新增顶点：返回最近的线段序号与线段上的投影点。
function hitPathSegment(point) {
	const node = singleSelected.value;
	if (props.readOnly || !isPathNode(node)) return null;
	const points = pathWorldPoints(node);
	if (points.length < 2) return null;
	const closed = !!node.closed;
	const count = closed ? points.length : points.length - 1;
	let best = null;
	for (let index = 0; index < count; index += 1) {
		const nearest = nearestOnSegment(point.x, point.y, points[index], points[(index + 1) % points.length]);
		if (!best || nearest.distance < best.distance) best = { index, ...nearest };
	}
	if (!best || best.distance > 6 / zoom.value) return null;
	return { nodeId: node.id, index: best.index, point: { ...best.point } };
}

const selectionBounds = computed(() => {
	if (!selectedNodes.value.length) return null;
	if (selectedNodes.value.length === 1) return getNodeVisualBounds(selectedNodes.value[0]);
	const list = selectedNodes.value.map(getNodeVisualBounds);
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const bounds of list) {
		minX = Math.min(minX, bounds.x);
		minY = Math.min(minY, bounds.y);
		maxX = Math.max(maxX, bounds.x + bounds.w);
		maxY = Math.max(maxY, bounds.y + bounds.h);
	}
	const width = maxX - minX;
	const height = maxY - minY;
	return width > 0 || height > 0 ? { x: minX, y: minY, w: width, h: height } : null;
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
		style: rectStyle(getNodeVisualBounds(node), Number(node.rotation) || 0),
	}));
});

const handleDots = computed(() => {
	const node = singleSelected.value;
	if (props.readOnly || !node) return [];
	// 思维导图节点尺寸由布局计算，不提供缩放手柄。
	if (props.kind === "mindmap") return [];
	// 画笔/路径用顶点手柄编辑，不提供缩放手柄。
	if (isPathNode(node)) return [];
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
	if (props.readOnly || !node || isPathNode(node)) return null;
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

// 圆角手柄：仅矩形类形状，位置随半径在左上角内侧移动。
const radiusHandle = computed(() => {
	const node = singleSelected.value;
	if (props.readOnly || !node) return null;
	if (!["board", "flowchart"].includes(props.kind)) return null;
	if (node.type !== "shape" || node.locked || !shapeSupportsRadius(node.shape)) return null;
	const bounds = getNodeBounds(node);
	const max = Math.min(bounds.w, bounds.h) / 2;
	if (max <= 0) return null;
	const radius = clampNumber(Number(node.style?.radius) || 0, 0, max);
	const inset = Math.min(max, Math.max(radius, 12 / zoom.value));
	let world = { x: bounds.x + inset, y: bounds.y + inset };
	const rotation = Number(node.rotation) || 0;
	if (rotation) {
		const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
		world = rotatePoint(world, center, rotation);
	}
	const point = worldToScreen(world.x, world.y);
	return { nodeId: node.id, left: point.x, top: point.y };
});

function hitRadiusControl(screen) {
	const handle = radiusHandle.value;
	if (!handle) return null;
	return Math.hypot(screen.x - handle.left, screen.y - handle.top) <= 8 ? handle : null;
}

// 悬停/选中普通图形时，在右侧外侧显示快速创建按钮。
function quickButtonPosition(node) {
	const bounds = getNodeBounds(node);
	const point = worldToScreen(bounds.x + bounds.w, bounds.y + bounds.h / 2);
	return { left: point.x + 18, top: point.y };
}

const quickHoverId = ref("");

watch(
	() => props.tool,
	() => {
		quickHoverId.value = "";
	}
);

function updateQuickHover(detail) {
	if (!detail) return;
	const plain = detail.node && !detail.handle && !detail.anchor && !detail.edgeControl && !detail.radiusControl
		? detail.node
		: null;
	if (plain && plain.type === "shape" && !plain.locked) {
		quickHoverId.value = plain.id;
		return;
	}
	const node = findNode(quickHoverId.value);
	if (!node) {
		quickHoverId.value = "";
		return;
	}
	// 指针移向「+」按钮时仍保留按钮，离开节点附近后再隐藏。
	const button = quickButtonPosition(node);
	const nearButton = Math.hypot(detail.screen.x - button.left, detail.screen.y - button.top) <= 48;
	const nearNode = hitTestNode(node, detail.point, 28 / zoom.value);
	if (!nearButton && !nearNode) quickHoverId.value = "";
}

const quickCreateButton = computed(() => {
	if (props.readOnly || props.kind === "mindmap" || props.tool !== "select") return null;
	const node = findNode(quickHoverId.value)
		|| findNode(props.hover?.nodeId)
		|| ((props.selection || []).length === 1 ? findNode(props.selection[0]) : null);
	if (!node || node.type !== "shape" || node.locked) return null;
	const position = quickButtonPosition(node);
	return { nodeId: node.id, left: position.left, top: position.top };
});

const anchorDots = computed(() => {
	if (props.readOnly || props.kind === "mindmap") return [];
	const dots = [];
	for (const id of candidateNodeIds.value) {
		const node = findNode(id);
		if (!node || node.type === "section") continue;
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

// 选中连线的端点与折点控制点。
const edgeHandles = computed(() => {
	if (props.readOnly || !props.selectedEdges?.length) return [];
	const dots = [];
	for (const id of props.selectedEdges) {
		const edge = (props.doc?.edges || []).find(item => item && item.id === id);
		if (!edge) continue;
		for (const control of edgeControlPoints(props.doc, edge)) {
			const point = worldToScreen(control.x, control.y);
			dots.push({
				key: `${id}-${control.kind}-${control.index}`,
				edgeId: id,
				kind: control.kind,
				index: control.index,
				left: point.x,
				top: point.y,
				cursor: control.kind === "waypoint" ? "move" : "crosshair",
			});
		}
	}
	return dots;
});

// 悬停连线时的高亮路径。
const hoverEdgePoints = computed(() => {
	const id = props.hover?.edgeId;
	if (!id) return "";
	const edge = (props.doc?.edges || []).find(item => item && item.id === id);
	if (!edge) return "";
	const geometry = buildEdgeGeometry(props.doc, edge);
	if (geometry.points.length < 2) return "";
	return geometry.points
		.map(point => {
			const screen = worldToScreen(point.x, point.y);
			return `${screen.x},${screen.y}`;
		})
		.join(" ");
});

const hoverStyle = computed(() => {
	const node = findNode(props.hover?.nodeId);
	if (!node) return null;
	return rectStyle(getNodeVisualBounds(node), Number(node.rotation) || 0);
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
	return rectStyle(getNodeVisualBounds(node), Number(node.rotation) || 0);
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
		lineHeight: String(Number(edit.lineHeight) || Number(node?.style?.lineHeight) || 1.4),
		fontWeight: edit.fontWeight || node?.style?.fontWeight || 400,
		color: edit.color || node?.style?.color || "#1f2329",
		textAlign: edit.align || node?.style?.align || "center",
	};
});

function hitEdgeHandle(screen) {
	for (const dot of edgeHandles.value) {
		if (Math.hypot(screen.x - dot.left, screen.y - dot.top) <= 9) return dot;
	}
	return null;
}

function resolvePointer(event) {
	const rect = stageRect();
	const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
	const point = screenToWorld(event.clientX, event.clientY);
	let node = null;
	let edge = null;
	let anchor = null;
	let handle = null;
	let edgeControl = null;
	let radiusControl = null;
	let pathVertex = null;
	let pathSegment = null;
	if (!props.readOnly) {
		handle = hitHandle(screen);
		if (handle) {
			node = singleSelected.value;
		} else {
			// 圆角手柄排在缩放手柄之后、连接锚点之前。
			radiusControl = hitRadiusControl(screen);
			if (radiusControl) {
				node = findNode(radiusControl.nodeId);
			} else {
				// 路径顶点排在圆角手柄之后、连接锚点之前。
				pathVertex = hitPathVertex(screen);
				if (pathVertex) {
					node = findNode(pathVertex.nodeId);
				} else {
					// 选中连线的端点/折点优先于节点锚点，便于拖拽重连。
					edgeControl = hitEdgeHandle(screen);
					if (!edgeControl) {
						const anchorHit = hitAnchor(screen);
						if (anchorHit) {
							node = anchorHit.node;
							anchor = anchorHit.anchor;
						}
					} else {
						edge = (props.doc?.edges || []).find(item => item && item.id === edgeControl.edgeId) || null;
					}
				}
			}
		}
	}
	if (!handle && !radiusControl && !pathVertex && !anchor && !edgeControl) {
		node = hitNode(point);
		if (!node) edge = hitEdge(point);
		if (node) pathSegment = hitPathSegment(point);
	}
	return { event, point, screen, node, edge, anchor, handle, edgeControl, radiusControl, pathVertex, pathSegment };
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
	const detail = resolvePointer(event);
	updateQuickHover(detail);
	emit("pointermove", detail);
}

function onPointerLeave() {
	quickHoverId.value = "";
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
		// 形状：Enter 提交、Shift+Enter 换行；文本/便签：Enter 换行、Cmd/Ctrl+Enter 提交。
		if (props.editingText.enterCommits) {
			if (event.shiftKey) return;
		} else if (!(event.metaKey || event.ctrlKey)) {
			return;
		}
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

function onQuickCreate(id) {
	emit("quick-create", id);
}

defineExpose({ screenToWorld, worldToScreen, stageRect });
</script>

<template>
	<div ref="stage" class="ns-canvas-stage" :class="{ 'is-dark': dark, 'is-fading': fading }" :style="[stageStyle, { cursor }]" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointercancel="onPointerUp" @pointerleave="onPointerLeave" @dblclick="onDblClick" @contextmenu="onContextMenu" @wheel="onWheel" @dragover.prevent @drop="onDrop">
		<div v-if="gridStyle" class="ns-canvas-grid" :style="gridStyle">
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
			<svg v-if="hoverEdgePoints" class="ns-canvas-edge-hover">
				<polyline :points="hoverEdgePoints" />
			</svg>
			<div v-for="dot in edgeHandles" :key="dot.key" class="ns-canvas-edge-handle" :style="{ left: dot.left + 'px', top: dot.top + 'px', cursor: dot.cursor }">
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
			<div v-if="radiusHandle" class="ns-canvas-radius-handle" :style="{ left: radiusHandle.left + 'px', top: radiusHandle.top + 'px' }" title="拖动调整圆角">
			</div>
			<div v-for="dot in anchorDots" :key="dot.key" class="ns-canvas-anchor" :class="{ active: dot.active }" :style="{ left: dot.left + 'px', top: dot.top + 'px' }">
			</div>
			<div v-for="dot in pathAnchorDots" :key="dot.key" class="ns-canvas-path-anchor" :style="{ left: dot.left + 'px', top: dot.top + 'px' }">{{ dot.index }}</div>
			<div v-for="dot in pathVertexDots" :key="dot.key" class="ns-canvas-path-vertex" :style="{ left: dot.left + 'px', top: dot.top + 'px' }">
			</div>
			<button v-for="badge in mindmapBadges" :key="'badge-' + badge.id" type="button" class="ns-canvas-badge" :title="badge.collapsed ? '展开子主题' : '折叠子主题'" @pointerdown.stop @click.stop="onMindmapToggle(badge.id)">{{ badge.collapsed ? badge.count : '−' }}</button>
			<button v-if="mindmapAddButton" type="button" class="ns-canvas-add" title="添加子主题" @pointerdown.stop @click.stop="onMindmapAdd(mindmapAddButton.id)">+</button>
			<button v-if="quickCreateButton" type="button" class="ns-canvas-add ns-canvas-quick-add" title="快速创建并连线" @pointerdown.stop @click.stop="onQuickCreate(quickCreateButton.nodeId)">+</button>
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
  transition: opacity 0.16s ease;
}
.ns-canvas-stage.is-fading .ns-canvas-svg {
  opacity: 0.25;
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
.ns-canvas-radius-handle {
  position: absolute;
  z-index: 7;
  box-sizing: border-box;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border: 1.5px solid var(--ns-canvas-accent);
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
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
.ns-canvas-edge-handle {
  position: absolute;
  z-index: 6;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border: 2px solid var(--ns-canvas-accent);
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.2);
  pointer-events: none;
}
.ns-canvas-edge-hover {
  position: absolute;
  inset: 0;
  z-index: 4;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.ns-canvas-edge-hover polyline {
  fill: none;
  stroke: var(--ns-canvas-accent);
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.75;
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
  height: 3px;
  border-radius: 2px;
  background: var(--ns-canvas-accent);
  box-shadow: 0 0 0 2px rgba(51, 112, 255, 0.18);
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
.ns-canvas-path-vertex {
  position: absolute;
  z-index: 7;
  box-sizing: border-box;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--ns-canvas-accent);
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.28);
  pointer-events: none;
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
.ns-canvas-quick-add {
  z-index: 8;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.18);
}
.ns-canvas-quick-add:hover {
  background: var(--ns-canvas-accent);
  color: #fff;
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
  line-height: inherit;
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
