// 剪贴板：内部剪贴板与系统剪贴板 JSON。

import { createId } from './constants.js';

let internalPayload = null;

function clone(value) {
	return JSON.parse(JSON.stringify(value));
}

function collectSelection(doc, nodeIds, edgeIds) {
	const set = new Set(nodeIds || []);
	const queue = [...set]
		.map(id => (doc.nodes || []).find(node => node.id === id))
		.filter(node => node && (node.type === 'group' || node.type === 'lane' || node.type === 'section'));
	while (queue.length) {
		const parent = queue.shift();
		for (const node of doc.nodes || []) {
			if (node.parentId === parent.id && !set.has(node.id)) {
				set.add(node.id);
				if (node.type === 'group' || node.type === 'lane' || node.type === 'section') queue.push(node);
			}
		}
	}
	const nodes = (doc.nodes || []).filter(node => set.has(node.id));
	const edgeSet = new Set(edgeIds || []);
	const edges = (doc.edges || []).filter(
		edge => edgeSet.has(edge.id) && set.has(edge?.from?.nodeId) && set.has(edge?.to?.nodeId)
	);
	return { nodes, edges };
}

export function copyCanvasSelection(doc, nodeIds = [], edgeIds = []) {
	if (!doc) return null;
	const selection = collectSelection(doc, nodeIds, edgeIds);
	if (!selection.nodes.length) {
		internalPayload = null;
		return null;
	}
	internalPayload = {
		kind: doc.kind,
		nodes: clone(selection.nodes),
		edges: clone(selection.edges)
	};
	return clone(internalPayload);
}

export function readCanvasClipboard() {
	return internalPayload ? clone(internalPayload) : null;
}

export function pasteCanvasClipboard(doc, offset = 24) {
	if (!doc || !internalPayload) return { nodeIds: [], edgeIds: [] };
	const used = new Set();
	const makeId = (prefix = 'n') => {
		let id = createId(prefix);
		while (
			used.has(id) ||
			(doc.nodes || []).some(node => node.id === id) ||
			(doc.edges || []).some(edge => edge.id === id)
		) {
			id = createId(prefix);
		}
		used.add(id);
		return id;
	};
	const idMap = new Map();
	const nodeIds = [];
	const addedNodes = [];
	for (const node of internalPayload.nodes || []) {
		const copy = clone(node);
		copy.id = makeId(copy.type === 'group' ? 'g' : copy.type === 'lane' ? 'l' : 'n');
		idMap.set(node.id, copy.id);
		copy.x = (Number(copy.x) || 0) + (Number(offset) || 0);
		copy.y = (Number(copy.y) || 0) + (Number(offset) || 0);
		addedNodes.push(copy);
		nodeIds.push(copy.id);
	}
	const maxZ = (doc.nodes || []).reduce((max, node) => Math.max(max, Number(node.z) || 0), 0);
	addedNodes.forEach((node, index) => {
		node.z = maxZ + 1 + index;
		node.parentId = node.parentId && idMap.has(node.parentId) ? idMap.get(node.parentId) : null;
		doc.nodes.push(node);
	});
	const edgeIds = [];
	for (const edge of internalPayload.edges || []) {
		if (!idMap.has(edge?.from?.nodeId) || !idMap.has(edge?.to?.nodeId)) continue;
		const copy = clone(edge);
		copy.id = makeId('e');
		copy.from.nodeId = idMap.get(edge.from.nodeId);
		copy.to.nodeId = idMap.get(edge.to.nodeId);
		doc.edges.push(copy);
		edgeIds.push(copy.id);
	}
	return { nodeIds, edgeIds };
}

export async function writeSystemClipboardJson(payload) {
	try {
		if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
		await navigator.clipboard.writeText(JSON.stringify(payload ?? null));
		return true;
	} catch (error) {
		return false;
	}
}

export async function readSystemClipboardJson() {
	try {
		if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) return null;
		const text = await navigator.clipboard.readText();
		if (!text) return null;
		const parsed = JSON.parse(text);
		return parsed && typeof parsed === 'object' ? parsed : null;
	} catch (error) {
		return null;
	}
}
