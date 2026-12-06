// 画布场景操作：增删改、选择、分组、层级、对齐分布。

import { DEFAULT_NODE_STYLE, createId } from './constants.js';
import {
	clampNumber,
	getBoundsCenter,
	getNodeBounds,
	getNodesBounds,
	pointInRect,
	rectsIntersect
} from './geometry.js';

const LANE_TITLE_SIZE = 32;

function clone(value) {
	return JSON.parse(JSON.stringify(value));
}

export function findNode(doc, id) {
	if (!doc || !Array.isArray(doc.nodes)) return null;
	return doc.nodes.find(node => node && node.id === id) || null;
}

export function findEdge(doc, id) {
	if (!doc || !Array.isArray(doc.edges)) return null;
	return doc.edges.find(edge => edge && edge.id === id) || null;
}

export function edgesForNode(doc, nodeId) {
	if (!doc || !Array.isArray(doc.edges)) return [];
	return doc.edges.filter(edge => edge?.from?.nodeId === nodeId || edge?.to?.nodeId === nodeId);
}

export function nodesInRect(doc, rect, options = {}) {
	const includeLocked = !!options.includeLocked;
	if (!doc || !Array.isArray(doc.nodes) || !rect) return [];
	return doc.nodes.filter(node => {
		if (!node || node.hidden) return false;
		if (node.locked && !includeLocked) return false;
		return rectsIntersect(getNodeBounds(node), rect);
	});
}

export function nextNodeId(doc, prefix = 'n') {
	const exists = id => !!findNode(doc, id) || !!findEdge(doc, id);
	let id = createId(prefix);
	while (exists(id)) id = createId(prefix);
	return id;
}

function createNode(source = {}) {
	const id = source.id || createId('n');
	return {
		id,
		type: source.type || 'shape',
		shape: source.shape || 'rect',
		x: Number(source.x) || 0,
		y: Number(source.y) || 0,
		w: Number(source.w) || 160,
		h: Number(source.h) || 80,
		rotation: Number(source.rotation) || 0,
		text: source.text || '',
		style: { ...DEFAULT_NODE_STYLE, ...(source.style || {}) },
		link: source.link || '',
		locked: !!source.locked,
		hidden: !!source.hidden,
		z: Number.isFinite(source.z) ? source.z : 0,
		parentId: source.parentId || null
	};
}

function maxZ(doc) {
	return (doc.nodes || []).reduce((max, node) => Math.max(max, Number(node.z) || 0), 0);
}

export function addNode(doc, node) {
	const next = createNode(node);
	next.id = node?.id && !findNode(doc, node.id) ? node.id : nextNodeId(doc, node?.type === 'group' ? 'g' : 'n');
	if (!Number.isFinite(node?.z)) next.z = maxZ(doc) + 1;
	doc.nodes.push(next);
	return next;
}

export function addEdge(doc, edge) {
	const next = {
		id: edge?.id && !findEdge(doc, edge.id) ? edge.id : nextNodeId(doc, 'e'),
		from: { nodeId: edge?.from?.nodeId || '', anchor: edge?.from?.anchor || 'auto' },
		to: { nodeId: edge?.to?.nodeId || '', anchor: edge?.to?.anchor || 'auto' },
		type: edge?.type || 'elbow',
		arrowStart: edge?.arrowStart || 'none',
		arrowEnd: edge?.arrowEnd || 'arrow',
		waypoints: Array.isArray(edge?.waypoints) ? clone(edge.waypoints) : [],
		label: edge?.label || '',
		style: { stroke: '#646a73', strokeWidth: 1.5, strokeStyle: 'solid', ...(edge?.style || {}) }
	};
	doc.edges.push(next);
	return next;
}

function collectDescendants(doc, ids) {
	const set = new Set(ids);
	let changed = true;
	while (changed) {
		changed = false;
		for (const node of doc.nodes) {
			if (node?.parentId && set.has(node.parentId) && !set.has(node.id)) {
				set.add(node.id);
				changed = true;
			}
		}
	}
	return set;
}

export function removeSelection(doc, nodeIds = [], edgeIds = []) {
	// 删除分区时子节点保留，仅解除归属，不级联删除。
	const sectionIds = new Set((nodeIds || []).filter(id => findNode(doc, id)?.type === 'section'));
	if (sectionIds.size) {
		for (const node of doc.nodes || []) {
			if (node?.parentId && sectionIds.has(node.parentId)) node.parentId = null;
		}
	}
	const nodeSet = collectDescendants(doc, nodeIds);
	const edgeSet = new Set(edgeIds);
	const removedEdges = [];
	doc.edges = (doc.edges || []).filter(edge => {
		const hit =
			edgeSet.has(edge.id) || nodeSet.has(edge?.from?.nodeId) || nodeSet.has(edge?.to?.nodeId);
		if (hit) removedEdges.push(edge.id);
		return !hit;
	});
	doc.nodes = (doc.nodes || []).filter(node => !nodeSet.has(node.id));
	return { nodeIds: [...nodeSet], edgeIds: removedEdges };
}

function movementSet(doc, ids) {
	const set = new Set(ids);
	const queue = [...ids]
		.map(id => findNode(doc, id))
		.filter(node => node && (node.type === 'lane' || node.type === 'group' || node.type === 'section'));
	while (queue.length) {
		const parent = queue.shift();
		for (const node of doc.nodes) {
			if (node?.parentId === parent.id && !set.has(node.id)) {
				set.add(node.id);
				if (node.type === 'lane' || node.type === 'group' || node.type === 'section') queue.push(node);
			}
		}
	}
	return set;
}

export function moveSelection(doc, ids = [], dx = 0, dy = 0) {
	const set = movementSet(doc, ids);
	const moved = [];
	for (const id of set) {
		const node = findNode(doc, id);
		if (!node || node.locked) continue;
		node.x = (Number(node.x) || 0) + (Number(dx) || 0);
		node.y = (Number(node.y) || 0) + (Number(dy) || 0);
		moved.push(node.id);
	}
	return moved;
}

export function duplicateSelection(doc, nodeIds = [], edgeIds = [], offset = 24) {
	const set = collectDescendants(doc, nodeIds);
	const used = new Set();
	const makeId = prefix => {
		let id = createId(prefix);
		while (used.has(id) || findNode(doc, id) || findEdge(doc, id)) id = createId(prefix);
		used.add(id);
		return id;
	};
	const idMap = new Map();
	const createdNodes = [];
	const baseZ = maxZ(doc) + 1;
	let index = 0;
	for (const id of set) {
		const source = findNode(doc, id);
		if (!source) continue;
		const next = clone(source);
		next.id = makeId(source.type === 'group' ? 'g' : source.type === 'lane' ? 'l' : 'n');
		idMap.set(source.id, next.id);
		next.x = (Number(next.x) || 0) + (Number(offset) || 0);
		next.y = (Number(next.y) || 0) + (Number(offset) || 0);
		next.z = baseZ + index;
		index += 1;
		createdNodes.push(next);
	}
	for (const node of createdNodes) {
		if (node.parentId && idMap.has(node.parentId)) {
			node.parentId = idMap.get(node.parentId);
		} else if (node.parentId && !findNode(doc, node.parentId)) {
			node.parentId = null;
		}
		doc.nodes.push(node);
	}
	const candidateEdges = new Map();
	for (const edge of doc.edges || []) {
		const internal = idMap.has(edge?.from?.nodeId) && idMap.has(edge?.to?.nodeId);
		const listed = (edgeIds || []).includes(edge.id);
		if (internal || listed) candidateEdges.set(edge.id, edge);
	}
	const createdEdgeIds = [];
	for (const edge of candidateEdges.values()) {
		if (!idMap.has(edge?.from?.nodeId) || !idMap.has(edge?.to?.nodeId)) continue;
		const next = clone(edge);
		next.id = makeId('e');
		next.from.nodeId = idMap.get(edge.from.nodeId);
		next.to.nodeId = idMap.get(edge.to.nodeId);
		doc.edges.push(next);
		createdEdgeIds.push(next.id);
	}
	return { nodeIds: createdNodes.map(node => node.id), edgeIds: createdEdgeIds };
}

export function groupSelection(doc, ids = []) {
	const nodes = (ids || []).map(id => findNode(doc, id)).filter(Boolean);
	if (!nodes.length) return null;
	const bounds = getNodesBounds(nodes);
	const padding = 16;
	const group = addNode(doc, {
		id: nextNodeId(doc, 'g'),
		type: 'group',
		shape: 'group',
		x: bounds.x - padding,
		y: bounds.y - padding - 12,
		w: bounds.w + padding * 2,
		h: bounds.h + padding * 2 + 12,
		text: '分组',
		z: maxZ(doc) + 1,
		style: { ...DEFAULT_NODE_STYLE, fill: 'none', stroke: '#9aa0a6', strokeStyle: 'dashed' }
	});
	for (const node of nodes) {
		if (node.id !== group.id) node.parentId = group.id;
	}
	return group.id;
}

export function ungroup(doc, groupId) {
	const group = findNode(doc, groupId);
	if (!group || group.type !== 'group') return false;
	for (const node of doc.nodes) {
		if (node.parentId === groupId) node.parentId = group.parentId || null;
	}
	doc.nodes = doc.nodes.filter(node => node.id !== groupId);
	return true;
}

function orderedByZ(doc) {
	return [...(doc.nodes || [])].sort((a, b) => (Number(a.z) || 0) - (Number(b.z) || 0));
}

function applyZOrder(doc, ordered) {
	ordered.forEach((node, index) => {
		node.z = index;
	});
}

export function normalizeZ(doc) {
	const ordered = orderedByZ(doc);
	applyZOrder(doc, ordered);
	return ordered;
}

export function bringForward(doc, ids = []) {
	normalizeZ(doc);
	const ordered = orderedByZ(doc);
	const selected = new Set(ids);
	for (let index = ordered.length - 2; index >= 0; index -= 1) {
		if (selected.has(ordered[index].id) && !selected.has(ordered[index + 1].id)) {
			[ordered[index], ordered[index + 1]] = [ordered[index + 1], ordered[index]];
		}
	}
	applyZOrder(doc, ordered);
	return ids;
}

export function sendBackward(doc, ids = []) {
	normalizeZ(doc);
	const ordered = orderedByZ(doc);
	const selected = new Set(ids);
	for (let index = 1; index < ordered.length; index += 1) {
		if (selected.has(ordered[index].id) && !selected.has(ordered[index - 1].id)) {
			[ordered[index], ordered[index - 1]] = [ordered[index - 1], ordered[index]];
		}
	}
	applyZOrder(doc, ordered);
	return ids;
}

export function bringToFront(doc, ids = []) {
	const selected = new Set(ids);
	const ordered = orderedByZ(doc);
	const rest = ordered.filter(node => !selected.has(node.id));
	const picked = ordered.filter(node => selected.has(node.id));
	applyZOrder(doc, [...rest, ...picked]);
	return ids;
}

export function sendToBack(doc, ids = []) {
	const selected = new Set(ids);
	const ordered = orderedByZ(doc);
	const picked = ordered.filter(node => selected.has(node.id));
	const rest = ordered.filter(node => !selected.has(node.id));
	applyZOrder(doc, [...picked, ...rest]);
	return ids;
}

export function setNodesLocked(doc, ids = [], locked = true) {
	let count = 0;
	for (const id of ids) {
		const node = findNode(doc, id);
		if (node) {
			node.locked = !!locked;
			count += 1;
		}
	}
	return count;
}

export function setNodesHidden(doc, ids = [], hidden = true) {
	let count = 0;
	for (const id of ids) {
		const node = findNode(doc, id);
		if (node) {
			node.hidden = !!hidden;
			count += 1;
		}
	}
	return count;
}

export function alignSelection(doc, ids = [], mode = 'left') {
	const nodes = (ids || []).map(id => findNode(doc, id)).filter(node => node && !node.locked);
	if (nodes.length < 2) return 0;
	const bounds = getNodesBounds(nodes);
	for (const node of nodes) {
		const box = getNodeBounds(node);
		if (mode === 'left') node.x = bounds.x;
		else if (mode === 'hcenter') node.x = bounds.x + (bounds.w - box.w) / 2;
		else if (mode === 'right') node.x = bounds.x + bounds.w - box.w;
		else if (mode === 'top') node.y = bounds.y;
		else if (mode === 'vmiddle') node.y = bounds.y + (bounds.h - box.h) / 2;
		else if (mode === 'bottom') node.y = bounds.y + bounds.h - box.h;
	}
	return nodes.length;
}

export function distributeSelection(doc, ids = [], axis = 'horizontal') {
	const nodes = (ids || []).map(id => findNode(doc, id)).filter(node => node && !node.locked);
	if (nodes.length < 3) return 0;
	const horizontal = axis !== 'vertical';
	nodes.sort((a, b) => (horizontal ? a.x - b.x : a.y - b.y));
	const first = nodes[0];
	const last = nodes[nodes.length - 1];
	const span = horizontal
		? last.x + (Number(last.w) || 0) - first.x
		: last.y + (Number(last.h) || 0) - first.y;
	const total = nodes.reduce((sum, node) => sum + (horizontal ? Number(node.w) || 0 : Number(node.h) || 0), 0);
	const gap = (span - total) / (nodes.length - 1);
	let cursor = horizontal ? first.x : first.y;
	for (const node of nodes) {
		if (horizontal) {
			node.x = cursor;
			cursor += (Number(node.w) || 0) + gap;
		} else {
			node.y = cursor;
			cursor += (Number(node.h) || 0) + gap;
		}
	}
	return nodes.length;
}

export function matchSelectionSize(doc, ids = [], options = {}) {
	const key = options.key === 'w' || options.key === 'h' ? options.key : 'both';
	const nodes = (ids || []).map(id => findNode(doc, id)).filter(node => node && !node.locked && !node.hidden);
	if (nodes.length < 2) return 0;
	const maxW = Math.max(...nodes.map(node => Number(node.w) || 0));
	const maxH = Math.max(...nodes.map(node => Number(node.h) || 0));
	let count = 0;
	for (const node of nodes) {
		if (key === 'w' || key === 'both') node.w = maxW;
		if (key === 'h' || key === 'both') node.h = maxH;
		count += 1;
	}
	return count;
}

function laneContentRect(lane) {
	const box = getNodeBounds(lane);
	if (lane.orientation === 'vertical') {
		return { x: box.x + LANE_TITLE_SIZE, y: box.y, w: Math.max(0, box.w - LANE_TITLE_SIZE), h: box.h };
	}
	return { x: box.x, y: box.y + LANE_TITLE_SIZE, w: box.w, h: Math.max(0, box.h - LANE_TITLE_SIZE) };
}

export function assignLaneMembership(doc) {
	if (!doc || !Array.isArray(doc.nodes)) return 0;
	const lanes = doc.nodes.filter(node => node?.type === 'lane' && !node.hidden);
	if (!lanes.length) return 0;
	const laneIds = new Set(lanes.map(lane => lane.id));
	let changed = 0;
	for (const node of doc.nodes) {
		if (!node || node.type === 'lane' || node.type === 'group' || node.hidden) continue;
		if (node.parentId && !laneIds.has(node.parentId)) continue;
		const center = getBoundsCenter(getNodeBounds(node));
		let target = null;
		let targetArea = Infinity;
		for (const lane of lanes) {
			const rect = laneContentRect(lane);
			if (!pointInRect(center, rect)) continue;
			const area = rect.w * rect.h;
			if (area < targetArea) {
				targetArea = area;
				target = lane;
			}
		}
		const nextParent = target ? target.id : null;
		if (node.parentId !== nextParent) {
			node.parentId = nextParent;
			changed += 1;
		}
	}
	return changed;
}

// 新分区创建后，把完全落在其范围内的普通节点归入分区（不含泳道/分组/分区容器）。
export function assignSectionMembership(doc, sectionId) {
	const section = findNode(doc, sectionId);
	if (!section || section.type !== 'section') return 0;
	const rect = getNodeBounds(section);
	let changed = 0;
	for (const node of doc.nodes || []) {
		if (!node || node.id === sectionId) continue;
		if (node.type === 'lane' || node.type === 'group' || node.type === 'section') continue;
		const box = getNodeBounds(node);
		const inside =
			box.x >= rect.x &&
			box.y >= rect.y &&
			box.x + box.w <= rect.x + rect.w &&
			box.y + box.h <= rect.y + rect.h;
		if (!inside) continue;
		if (node.parentId !== sectionId) {
			node.parentId = sectionId;
			changed += 1;
		}
	}
	return changed;
}

export function cloneDoc(doc) {
	return clone(doc);
}

export function laneInnerRect(lane) {
	return laneContentRect(lane);
}

export function clampNodeSize(node) {
	node.w = clampNumber(node.w, 8, 1e6);
	node.h = clampNumber(node.h, 8, 1e6);
	return node;
}
