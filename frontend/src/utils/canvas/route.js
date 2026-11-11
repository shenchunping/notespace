// 连线端点解析与路径生成（直线 / 正交 / 曲线）。

import { anchorNormal, anchorPoint, autoAnchors, distance } from './geometry.js';

function fmt(value) {
	const num = Number(value);
	if (!Number.isFinite(num)) return '0';
	return String(Math.round(num * 10) / 10);
}

function nodeById(doc, id) {
	return (doc?.nodes || []).find(node => node && node.id === id) || null;
}

function cleanWaypoints(raw) {
	const list = Array.isArray(raw) ? raw : [];
	const points = [];
	for (const item of list) {
		const x = Array.isArray(item) ? Number(item[0]) : Number(item?.x);
		const y = Array.isArray(item) ? Number(item[1]) : Number(item?.y);
		if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
	}
	return points;
}

export function resolveEdgeEndpoints(doc, edge) {
	const fromNode = nodeById(doc, edge?.from?.nodeId);
	const toNode = nodeById(doc, edge?.to?.nodeId);
	if (!fromNode || !toNode) return null;
	const auto = autoAnchors(fromNode, toNode);
	const fromAnchor = !edge?.from?.anchor || edge.from.anchor === 'auto' ? auto.from : edge.from.anchor;
	const toAnchor = !edge?.to?.anchor || edge.to.anchor === 'auto' ? auto.to : edge.to.anchor;
	const fromPoint = anchorPoint(fromNode, fromAnchor);
	const toPoint = anchorPoint(toNode, toAnchor);
	return {
		from: { x: fromPoint.x, y: fromPoint.y, anchor: fromAnchor },
		to: { x: toPoint.x, y: toPoint.y, anchor: toAnchor },
		fromNode,
		toNode
	};
}

function dedupePoints(points) {
	const list = [];
	for (const point of points) {
		const last = list[list.length - 1];
		if (last && Math.abs(last.x - point.x) < 0.01 && Math.abs(last.y - point.y) < 0.01) continue;
		list.push(point);
	}
	return list;
}

function linePath(points) {
	return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${fmt(point.x)} ${fmt(point.y)}`).join(' ');
}

function smoothPath(points) {
	if (points.length < 3) return linePath(points);
	let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
	for (let index = 0; index < points.length - 1; index += 1) {
		const p0 = points[index - 1] || points[index];
		const p1 = points[index];
		const p2 = points[index + 1];
		const p3 = points[index + 2] || p2;
		const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
		const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
		d += ` C ${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(p2.x)} ${fmt(p2.y)}`;
	}
	return d;
}

function elbowPoints(start, startDir, end, endDir, waypoints) {
	const exitSize = 24;
	const exitStart = { x: start.x + startDir.x * exitSize, y: start.y + startDir.y * exitSize };
	const exitEnd = { x: end.x + endDir.x * exitSize, y: end.y + endDir.y * exitSize };
	const horizontalFirst = Math.abs(startDir.x) >= Math.abs(startDir.y);
	const points = [start, exitStart];
	let cursor = exitStart;
	for (const waypoint of waypoints) {
		if (horizontalFirst) {
			if (Math.abs(cursor.y - waypoint.y) > 0.01) points.push({ x: waypoint.x, y: cursor.y });
		} else if (Math.abs(cursor.x - waypoint.x) > 0.01) {
			points.push({ x: cursor.x, y: waypoint.y });
		}
		points.push({ x: waypoint.x, y: waypoint.y });
		cursor = waypoint;
	}
	const endHorizontal = Math.abs(endDir.x) >= Math.abs(endDir.y);
	if (endHorizontal) {
		if (Math.abs(cursor.y - exitEnd.y) > 0.01) points.push({ x: cursor.x, y: exitEnd.y });
	} else if (Math.abs(cursor.x - exitEnd.x) > 0.01) {
		points.push({ x: exitEnd.x, y: cursor.y });
	}
	points.push(exitEnd, end);
	return dedupePoints(points);
}

function polylineMidpoint(points) {
	if (!points.length) return { x: 0, y: 0 };
	if (points.length === 1) return { ...points[0] };
	let total = 0;
	const lengths = [];
	for (let index = 0; index < points.length - 1; index += 1) {
		const length = distance(points[index], points[index + 1]);
		lengths.push(length);
		total += length;
	}
	if (total <= 0.01) return { ...points[0] };
	let remain = total / 2;
	for (let index = 0; index < lengths.length; index += 1) {
		if (remain <= lengths[index]) {
			const ratio = remain / (lengths[index] || 1);
			return {
				x: points[index].x + (points[index + 1].x - points[index].x) * ratio,
				y: points[index].y + (points[index + 1].y - points[index].y) * ratio
			};
		}
		remain -= lengths[index];
	}
	return { ...points[points.length - 1] };
}

export function buildEdgeGeometry(doc, edge) {
	const empty = {
		d: '',
		points: [],
		label: { x: 0, y: 0 },
		anchorPoints: { from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }
	};
	const endpoints = resolveEdgeEndpoints(doc, edge);
	if (!endpoints) return empty;
	const start = endpoints.from;
	const end = endpoints.to;
	const startDir = anchorNormal(endpoints.from.anchor);
	const endDir = anchorNormal(endpoints.to.anchor);
	const waypoints = cleanWaypoints(edge?.waypoints);
	let points;
	let d;
	if (edge?.type === 'straight') {
		points = dedupePoints([start, ...waypoints, end]);
		d = linePath(points);
	} else if (edge?.type === 'curve') {
		points = dedupePoints([start, ...waypoints, end]);
		if (waypoints.length) {
			d = smoothPath(points);
		} else {
			const offset = Math.max(40, distance(start, end) * 0.4);
			const c1 = { x: start.x + startDir.x * offset, y: start.y + startDir.y * offset };
			const c2 = { x: end.x + endDir.x * offset, y: end.y + endDir.y * offset };
			d = `M ${fmt(start.x)} ${fmt(start.y)} C ${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(end.x)} ${fmt(end.y)}`;
		}
	} else {
		points = elbowPoints(start, startDir, end, endDir, waypoints);
		d = linePath(points);
	}
	return {
		d,
		points,
		label: polylineMidpoint(points),
		anchorPoints: {
			from: { x: start.x, y: start.y },
			to: { x: end.x, y: end.y }
		}
	};
}
