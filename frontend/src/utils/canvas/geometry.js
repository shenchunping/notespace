// 几何计算：包围盒、命中测试、锚点、缩放、吸附对齐。

import { GRID_SIZE, NODE_ANCHORS } from './constants.js';

export function clampNumber(value, min, max) {
	const num = Number(value);
	if (!Number.isFinite(num)) return min;
	if (num < min) return min;
	if (num > max) return max;
	return num;
}

export function getNodeBounds(node) {
	if (!node) return { x: 0, y: 0, w: 0, h: 0 };
	return {
		x: Number(node.x) || 0,
		y: Number(node.y) || 0,
		w: Math.max(0, Number(node.w) || 0),
		h: Math.max(0, Number(node.h) || 0)
	};
}

export function getNodesBounds(nodes) {
	const list = (Array.isArray(nodes) ? nodes : []).filter(node => node && !node.hidden);
	if (!list.length) return { x: 0, y: 0, w: 0, h: 0 };
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const node of list) {
		const bounds = getNodeBounds(node);
		minX = Math.min(minX, bounds.x);
		minY = Math.min(minY, bounds.y);
		maxX = Math.max(maxX, bounds.x + bounds.w);
		maxY = Math.max(maxY, bounds.y + bounds.h);
	}
	return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function getBoundsCenter(bounds) {
	if (!bounds) return { x: 0, y: 0 };
	return { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
}

export function pointInRect(point, rect) {
	if (!point || !rect) return false;
	return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}

export function hitTestNode(node, point, tolerance = 0) {
	if (!node || !point) return false;
	const bounds = getNodeBounds(node);
	const pad = Number(tolerance) || 0;
	return (
		point.x >= bounds.x - pad &&
		point.x <= bounds.x + bounds.w + pad &&
		point.y >= bounds.y - pad &&
		point.y <= bounds.y + bounds.h + pad
	);
}

export function hitTestRect(nodesOrDoc, rect) {
	const list = Array.isArray(nodesOrDoc) ? nodesOrDoc : nodesOrDoc?.nodes || [];
	if (!rect) return [];
	return list.filter(node => node && !node.hidden && rectsIntersect(getNodeBounds(node), rect));
}

const CORNER_ANCHORS = { ne: { x: 1, y: -1 }, se: { x: 1, y: 1 }, sw: { x: -1, y: 1 }, nw: { x: -1, y: -1 } };

export function anchorNormal(anchor) {
	switch (anchor) {
		case 'n':
			return { x: 0, y: -1 };
		case 's':
			return { x: 0, y: 1 };
		case 'e':
			return { x: 1, y: 0 };
		case 'w':
			return { x: -1, y: 0 };
		default: {
			const corner = CORNER_ANCHORS[anchor];
			if (!corner) return { x: 0, y: 0 };
			const len = Math.hypot(corner.x, corner.y) || 1;
			return { x: corner.x / len, y: corner.y / len };
		}
	}
}

export function anchorPoint(node, anchor) {
	const bounds = getNodeBounds(node);
	const cx = bounds.x + bounds.w / 2;
	const cy = bounds.y + bounds.h / 2;
	switch (anchor) {
		case 'n':
			return { x: cx, y: bounds.y };
		case 's':
			return { x: cx, y: bounds.y + bounds.h };
		case 'e':
			return { x: bounds.x + bounds.w, y: cy };
		case 'w':
			return { x: bounds.x, y: cy };
		case 'ne':
			return { x: bounds.x + bounds.w, y: bounds.y };
		case 'se':
			return { x: bounds.x + bounds.w, y: bounds.y + bounds.h };
		case 'sw':
			return { x: bounds.x, y: bounds.y + bounds.h };
		case 'nw':
			return { x: bounds.x, y: bounds.y };
		default:
			return { x: cx, y: cy };
	}
}

export function autoAnchors(fromNode, toNode) {
	const fromCenter = getBoundsCenter(getNodeBounds(fromNode));
	const toCenter = getBoundsCenter(getNodeBounds(toNode));
	const dx = toCenter.x - fromCenter.x;
	const dy = toCenter.y - fromCenter.y;
	if (Math.abs(dx) >= Math.abs(dy)) {
		return dx >= 0 ? { from: 'e', to: 'w' } : { from: 'w', to: 'e' };
	}
	return dy >= 0 ? { from: 's', to: 'n' } : { from: 'n', to: 's' };
}

export function rotatePoint(point, center, degrees) {
	const rad = ((Number(degrees) || 0) * Math.PI) / 180;
	const cos = Math.cos(rad);
	const sin = Math.sin(rad);
	const dx = point.x - center.x;
	const dy = point.y - center.y;
	return {
		x: center.x + dx * cos - dy * sin,
		y: center.y + dx * sin + dy * cos
	};
}

export function normalizeRect(a, b) {
	const x1 = Math.min(a.x, b.x);
	const y1 = Math.min(a.y, b.y);
	const x2 = Math.max(a.x, b.x);
	const y2 = Math.max(a.y, b.y);
	return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function rectsIntersect(a, b) {
	if (!a || !b) return false;
	return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function distance(a, b) {
	if (!a || !b) return 0;
	return Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0));
}

export function resizeRect(startRect, handle, point, keepRatio = false) {
	const rect = getNodeBounds(startRect);
	const handleName = String(handle || '');
	let left = rect.x;
	let top = rect.y;
	let right = rect.x + rect.w;
	let bottom = rect.y + rect.h;
	const px = Number(point?.x) || 0;
	const py = Number(point?.y) || 0;
	if (handleName.includes('w')) left = px;
	if (handleName.includes('e')) right = px;
	if (handleName.includes('n')) top = py;
	if (handleName.includes('s')) bottom = py;
	let next = normalizeRect({ x: left, y: top }, { x: right, y: bottom });
	if (next.w < 8) next.w = 8;
	if (next.h < 8) next.h = 8;
	if (keepRatio && rect.w > 0 && rect.h > 0 && !['n', 's', 'e', 'w'].includes(handleName)) {
		const ratio = rect.w / rect.h;
		const targetW = Math.max(next.w, next.h * ratio);
		const targetH = targetW / ratio;
		const anchorX = handleName.includes('w') ? rect.x + rect.w : rect.x;
		const anchorY = handleName.includes('n') ? rect.y + rect.h : rect.y;
		next = {
			x: handleName.includes('w') ? anchorX - targetW : anchorX,
			y: handleName.includes('n') ? anchorY - targetH : anchorY,
			w: targetW,
			h: targetH
		};
	}
	return next;
}

export function boundsOfPoints(points) {
	const list = (Array.isArray(points) ? points : []).filter(point => Array.isArray(point) && point.length >= 2);
	if (!list.length) return { x: 0, y: 0, w: 0, h: 0 };
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const [px, py] of list) {
		minX = Math.min(minX, px);
		minY = Math.min(minY, py);
		maxX = Math.max(maxX, px);
		maxY = Math.max(maxY, py);
	}
	return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// 画笔/路径节点的点使用节点局部坐标，展示包围盒需要叠加 node.x/node.y。
export function getNodeVisualBounds(node) {
	if (!node) return { x: 0, y: 0, w: 0, h: 0 };
	if (node.type !== 'pen' && node.type !== 'path') return getNodeBounds(node);
	const points = Array.isArray(node.points) ? node.points : [];
	if (!points.length) return getNodeBounds(node);
	const box = boundsOfPoints(points);
	const offsetX = Number(node.x) || 0;
	const offsetY = Number(node.y) || 0;
	return { x: box.x + offsetX, y: box.y + offsetY, w: box.w, h: box.h };
}

// 单个坐标吸附到网格倍数，供拖动/缩放与新建节点复用。
export function snapToGrid(value, gridSize = GRID_SIZE) {
	const size = Number(gridSize) || GRID_SIZE;
	return Math.round((Number(value) || 0) / size) * size;
}

export function computeSnap(rect, otherRects, options = {}) {
	const bounds = getNodeBounds(rect);
	const others = (Array.isArray(otherRects) ? otherRects : []).map(getNodeBounds);
	const threshold = Number.isFinite(options.threshold) ? Number(options.threshold) : 6;
	const grid = !!options.grid;
	const gridSize = Number(options.gridSize) || GRID_SIZE;
	const movingX = [bounds.x, bounds.x + bounds.w / 2, bounds.x + bounds.w];
	const movingY = [bounds.y, bounds.y + bounds.h / 2, bounds.y + bounds.h];
	let bestDx = null;
	let bestDy = null;
	let bestDistX = threshold + 1e-6;
	let bestDistY = threshold + 1e-6;
	for (const other of others) {
		const otherX = [other.x, other.x + other.w / 2, other.x + other.w];
		const otherY = [other.y, other.y + other.h / 2, other.y + other.h];
		for (const mx of movingX) {
			for (const ox of otherX) {
				const delta = ox - mx;
				if (Math.abs(delta) < bestDistX) {
					bestDistX = Math.abs(delta);
					bestDx = delta;
				}
			}
		}
		for (const my of movingY) {
			for (const oy of otherY) {
				const delta = oy - my;
				if (Math.abs(delta) < bestDistY) {
					bestDistY = Math.abs(delta);
					bestDy = delta;
				}
			}
		}
	}
	const guides = [];
	if (bestDx !== null) {
		const guidePositions = new Set();
		for (const other of others) {
			const otherX = [other.x, other.x + other.w / 2, other.x + other.w];
			for (const mx of movingX) {
				for (const ox of otherX) {
					if (Math.abs(ox - (mx + bestDx)) < 0.01 && !guidePositions.has(ox)) {
						guidePositions.add(ox);
						guides.push({
							axis: 'v',
							position: ox,
							start: Math.min(bounds.y, other.y),
							end: Math.max(bounds.y + bounds.h, other.y + other.h)
						});
					}
				}
			}
		}
	}
	if (bestDy !== null) {
		const guidePositions = new Set();
		for (const other of others) {
			const otherY = [other.y, other.y + other.h / 2, other.y + other.h];
			for (const my of movingY) {
				for (const oy of otherY) {
					if (Math.abs(oy - (my + bestDy)) < 0.01 && !guidePositions.has(oy)) {
						guidePositions.add(oy);
						guides.push({
							axis: 'h',
							position: oy,
							start: Math.min(bounds.x, other.x),
							end: Math.max(bounds.x + bounds.w, other.x + other.w)
						});
					}
				}
			}
		}
	}
	let dx = bestDx ?? 0;
	let dy = bestDy ?? 0;
	if (bestDx === null && grid) dx = Math.round(bounds.x / gridSize) * gridSize - bounds.x;
	if (bestDy === null && grid) dy = Math.round(bounds.y / gridSize) * gridSize - bounds.y;
	return { dx, dy, guides };
}

export function isNodeAnchor(anchor) {
	return NODE_ANCHORS.includes(anchor);
}
