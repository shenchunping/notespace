// 思维导图布局：左右分、单侧、组织架构、树形。

import { clampNumber, getNodesBounds } from './geometry.js';
import { measureText, splitTextLines } from './text.js';

const LAYER_GAP = 60;
const SIBLING_GAP = 18;
const ORG_LAYER_GAP = 56;
const ORG_SIBLING_GAP = 24;

function visibleChildren(node) {
	return (node?.children || []).filter(child => child && !child.hidden);
}

export function mindmapNodeSize(node, options = {}) {
	const root = !!options.root;
	const style = node?.style || {};
	const fontSize = clampNumber(Number(style.fontSize) || (root ? 18 : 14), 8, 72);
	const fontWeight = style.bold || root ? 600 : 400;
	const text = String(node?.text ?? '');
	const maxInner = root ? 288 : 228;
	const lines = text ? splitTextLines(text, maxInner, fontSize, fontWeight) : [''];
	let longest = 0;
	for (const line of lines) longest = Math.max(longest, measureText(line, fontSize, fontWeight));
	const width = clampNumber(longest + 32, root ? 120 : 80, root ? 320 : 260);
	const lineHeight = Math.round(fontSize * 1.4);
	const height = lines.length * lineHeight + 20;
	return { w: width, h: height, lines, fontSize, fontWeight, lineHeight };
}

function subtreeHeight(node) {
	if (!node) return 0;
	const size = mindmapNodeSize(node, { root: false });
	const children = node.collapsed ? [] : visibleChildren(node);
	if (!children.length) return size.h;
	let total = 0;
	for (const child of children) total += subtreeHeight(child);
	total += (children.length - 1) * SIBLING_GAP;
	return Math.max(size.h, total);
}

function buildHorizontal(node, level, x, dir, gapX, gapY, side) {
	const size = mindmapNodeSize(node, { root: level === 0 });
	const children = node.collapsed ? [] : visibleChildren(node);
	const childBlocks = [];
	for (const child of children) {
		const childSize = mindmapNodeSize(child, { root: false });
		const childX = dir > 0 ? x + size.w + gapX : x - gapX - childSize.w;
		childBlocks.push(buildHorizontal(child, level + 1, childX, dir, gapX, gapY, side));
	}
	const childrenTotal = childBlocks.reduce((sum, block) => sum + block.height, 0);
	const gapTotal = Math.max(0, childBlocks.length - 1) * gapY;
	const totalChildren = childrenTotal + gapTotal;
	const height = Math.max(size.h, totalChildren);
	const nodeY = (height - size.h) / 2;
	const nodes = [{ id: node.id, x, y: nodeY, w: size.w, h: size.h, level, side, node }];
	const edges = [];
	let cursor = (height - totalChildren) / 2;
	childBlocks.forEach((block, index) => {
		const rootItem = block.nodes[0];
		for (const item of block.nodes) nodes.push({ ...item, y: item.y + cursor });
		for (const edge of block.edges) {
			edges.push({
				...edge,
				from: { ...edge.from, y: edge.from.y + cursor },
				to: { ...edge.to, y: edge.to.y + cursor }
			});
		}
		const childCenterY = cursor + rootItem.y + rootItem.h / 2;
		edges.push({
			parentId: node.id,
			childId: children[index].id,
			from: { x: dir > 0 ? x + size.w : x, y: nodeY + size.h / 2 },
			to: {
				x: dir > 0 ? rootItem.x : rootItem.x + rootItem.w,
				y: childCenterY
			}
		});
		cursor += block.height + gapY;
	});
	return { nodes, edges, height };
}

function buildVertical(node, level, x, y, gapX, gapY, side) {
	const size = mindmapNodeSize(node, { root: level === 0 });
	const children = node.collapsed ? [] : visibleChildren(node);
	const childBlocks = children.map(child => buildVertical(child, level + 1, 0, y + size.h + gapY, gapX, gapY, side));
	const childrenWidth = childBlocks.reduce((sum, block) => sum + block.width, 0);
	const gapTotal = Math.max(0, childBlocks.length - 1) * gapX;
	const totalChildrenWidth = childrenWidth + gapTotal;
	const width = Math.max(size.w, totalChildrenWidth);
	const nodeX = x + (width - size.w) / 2;
	const nodes = [{ id: node.id, x: nodeX, y, w: size.w, h: size.h, level, side, node }];
	const edges = [];
	let cursor = x + (width - totalChildrenWidth) / 2;
	childBlocks.forEach((block, index) => {
		const rootItem = block.nodes[0];
		for (const item of block.nodes) nodes.push({ ...item, x: item.x + cursor });
		for (const edge of block.edges) {
			edges.push({
				...edge,
				from: { ...edge.from, x: edge.from.x + cursor },
				to: { ...edge.to, x: edge.to.x + cursor }
			});
		}
		edges.push({
			parentId: node.id,
			childId: children[index].id,
			from: { x: nodeX + size.w / 2, y: y + size.h },
			to: { x: cursor + rootItem.x + rootItem.w / 2, y: rootItem.y }
		});
		cursor += block.width + gapX;
	});
	const childHeight = childBlocks.length ? Math.max(...childBlocks.map(block => block.height)) : 0;
	const height = size.h + (childBlocks.length ? gapY + childHeight : 0);
	return { nodes, edges, width, height };
}

function balanceSplit(children) {
	if (children.length <= 1) return children.length;
	const heights = children.map(subtreeHeight);
	const total = heights.reduce((sum, value) => sum + value, 0);
	if (total <= 0) return Math.ceil(children.length / 2);
	let prefix = 0;
	let best = Infinity;
	let bestIndex = 1;
	for (let index = 0; index <= children.length; index += 1) {
		const diff = Math.abs(prefix - (total - prefix));
		if (diff < best) {
			best = diff;
			bestIndex = index;
		}
		if (index < children.length) prefix += heights[index];
	}
	return clampNumber(bestIndex, 0, children.length);
}

function layoutBoth(root) {
	const children = root.collapsed ? [] : visibleChildren(root);
	const splitIndex = balanceSplit(children);
	const rightRoot = { ...root, children: children.slice(0, splitIndex) };
	const leftRoot = { ...root, children: children.slice(splitIndex) };
	const right = buildHorizontal(rightRoot, 0, 0, 1, LAYER_GAP, SIBLING_GAP, 'right');
	const left = buildHorizontal(leftRoot, 0, 0, -1, LAYER_GAP, SIBLING_GAP, 'left');
	const rightRootItem = right.nodes.find(item => item.level === 0);
	const leftRootItem = left.nodes.find(item => item.level === 0);
	const shift = rightRootItem.y - leftRootItem.y;
	const nodes = right.nodes.map(item => (item.level === 0 ? { ...item, side: 'root' } : item));
	for (const item of left.nodes) {
		if (item.level === 0) continue;
		nodes.push({ ...item, side: 'left', y: item.y + shift });
	}
	const edges = [...right.edges];
	for (const edge of left.edges) {
		edges.push({
			...edge,
			from: { ...edge.from, y: edge.from.y + shift },
			to: { ...edge.to, y: edge.to.y + shift }
		});
	}
	return { nodes, edges };
}

function shiftToOrigin(nodes, edges) {
	if (!nodes.length) return;
	let minX = Infinity;
	let minY = Infinity;
	for (const item of nodes) {
		minX = Math.min(minX, item.x);
		minY = Math.min(minY, item.y);
	}
	const dx = minX === Infinity ? 0 : -minX;
	const dy = minY === Infinity ? 0 : -minY;
	for (const item of nodes) {
		item.x += dx;
		item.y += dy;
	}
	for (const edge of edges) {
		edge.from.x += dx;
		edge.from.y += dy;
		edge.to.x += dx;
		edge.to.y += dy;
	}
}

export function layoutMindmap(doc) {
	const empty = { nodes: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } };
	const root = doc?.root;
	if (!root || root.hidden) return empty;
	const layout = doc.layout;
	let result;
	if (layout === 'org') {
		const block = buildVertical(root, 0, 0, 0, ORG_SIBLING_GAP, ORG_LAYER_GAP, 'bottom');
		result = { nodes: block.nodes, edges: block.edges };
	} else if (layout === 'left') {
		result = buildHorizontal(root, 0, 0, -1, LAYER_GAP, SIBLING_GAP, 'left');
	} else if (layout === 'right' || layout === 'tree') {
		const gapX = layout === 'tree' ? ORG_LAYER_GAP : LAYER_GAP;
		const gapY = layout === 'tree' ? ORG_SIBLING_GAP : SIBLING_GAP;
		result = buildHorizontal(root, 0, 0, 1, gapX, gapY, 'right');
	} else {
		result = layoutBoth(root);
	}
	shiftToOrigin(result.nodes, result.edges);
	return {
		nodes: result.nodes,
		edges: result.edges,
		bounds: getNodesBounds(result.nodes)
	};
}
