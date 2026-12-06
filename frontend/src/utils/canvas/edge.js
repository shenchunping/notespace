// 连线控制点：端点重连、折点拖拽与命中测试。

import { buildEdgeGeometry } from "./route.js";

function cleanPoint(raw) {
	const x = Array.isArray(raw) ? Number(raw[0]) : Number(raw?.x);
	const y = Array.isArray(raw) ? Number(raw[1]) : Number(raw?.y);
	return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

export function edgeWaypoints(edge) {
	return (Array.isArray(edge?.waypoints) ? edge.waypoints : []).map(cleanPoint).filter(Boolean);
}

// 选中连线后展示的控制点：起点、终点、用户折点。
export function edgeControlPoints(doc, edge) {
	if (!edge) return [];
	const geometry = buildEdgeGeometry(doc, edge);
	const points = [];
	const from = geometry.anchorPoints?.from;
	const to = geometry.anchorPoints?.to;
	if (from) points.push({ kind: "from", index: -1, x: from.x, y: from.y });
	if (to) points.push({ kind: "to", index: -1, x: to.x, y: to.y });
	edgeWaypoints(edge).forEach((point, index) => {
		points.push({ kind: "waypoint", index, x: point.x, y: point.y });
	});
	return points;
}

function projectOnSegment(point, start, end) {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const lengthSq = dx * dx + dy * dy;
	if (lengthSq <= 0.0001) return { point: { ...start }, ratio: 0, distance: Math.hypot(point.x - start.x, point.y - start.y) };
	const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq));
	const projected = { x: start.x + dx * ratio, y: start.y + dy * ratio };
	return { point: projected, ratio, distance: Math.hypot(point.x - projected.x, point.y - projected.y) };
}

// 找到离指针最近的线段，用于在拖动连线主体时插入折点。
export function nearestEdgeSegment(doc, edge, point) {
	const points = buildEdgeGeometry(doc, edge).points || [];
	if (points.length < 2) return null;
	let best = null;
	for (let index = 0; index < points.length - 1; index += 1) {
		const hit = projectOnSegment(point, points[index], points[index + 1]);
		if (!best || hit.distance < best.distance) {
			best = { index, ratio: hit.ratio, distance: hit.distance, point: hit.point };
		}
	}
	return best;
}

export function insertEdgeWaypoint(edge, segmentIndex, point) {
	if (!edge) return -1;
	const list = edgeWaypoints(edge);
	const index = Math.max(0, Math.min(list.length, Number(segmentIndex) || 0));
	list.splice(index, 0, { x: point.x, y: point.y });
	edge.waypoints = list;
	return index;
}

export function removeEdgeWaypoint(edge, index) {
	if (!edge) return false;
	const list = edgeWaypoints(edge);
	if (index < 0 || index >= list.length) return false;
	list.splice(index, 1);
	if (list.length) edge.waypoints = list;
	else delete edge.waypoints;
	return true;
}
