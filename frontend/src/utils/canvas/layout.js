// 思维导图布局：左右分、单侧、组织架构、树形。

import { clampNumber, getNodesBounds } from './geometry.js';
import { lineHeightPx, measureText, splitTextLines } from './text.js';

const LAYER_GAP = 60;
const SIBLING_GAP = 18;
const ORG_LAYER_GAP = 56;
const ORG_SIBLING_GAP = 24;
const SUMMARY_GAP = 24;
const SUMMARY_BRACKET_GAP = 12;
const SUMMARY_HEIGHT = 36;
const SUMMARY_MIN_WIDTH = 120;
const SUMMARY_MAX_WIDTH = 240;
const SUMMARY_FONT_SIZE = 13;

function visibleChildren(node) {
	return (node?.children || []).filter(child => child && !child.hidden);
}

export function mindmapNodeSize(node, options = {}) {
	const root = !!options.root;
	const prefix = options.prefix ? String(options.prefix) : '';
	const style = node?.style || {};
	const fontSize = clampNumber(Number(style.fontSize) || (root ? 18 : 14), 8, 72);
	const fontWeight = style.bold || root ? 600 : 400;
	const fontFamily = String(style.fontFamily || '');
	const rawText = String(node?.text ?? '');
	const text = prefix ? `${prefix} ${rawText}`.trim() : rawText;
	const maxInner = root ? 288 : 228;
	const lines = text ? splitTextLines(text, maxInner, fontSize, fontWeight, fontFamily) : [''];
	let longest = 0;
	for (const line of lines) longest = Math.max(longest, measureText(line, fontSize, fontWeight, fontFamily));
	const width = clampNumber(longest + 32, root ? 120 : 80, root ? 320 : 260);
	const lineHeight = lineHeightPx(fontSize, style.lineHeight);
	const height = lines.length * lineHeight + 20;
	return { w: width, h: height, lines, fontSize, fontWeight, lineHeight };
}

function subtreeHeight(node, labels) {
	if (!node) return 0;
	const size = mindmapNodeSize(node, { root: false, prefix: labels?.get(node.id) || '' });
	const children = node.collapsed ? [] : visibleChildren(node);
	if (!children.length) return size.h;
	let total = 0;
	for (const child of children) total += subtreeHeight(child, labels);
	total += (children.length - 1) * SIBLING_GAP;
	return Math.max(size.h, total);
}

function buildHorizontal(node, level, x, dir, gapX, gapY, side, labels) {
	const label = labels?.get(node.id) || '';
	const size = mindmapNodeSize(node, { root: level === 0, prefix: label });
	const children = node.collapsed ? [] : visibleChildren(node);
	const childBlocks = [];
	for (const child of children) {
		const childSize = mindmapNodeSize(child, { root: false, prefix: labels?.get(child.id) || '' });
		const childX = dir > 0 ? x + size.w + gapX : x - gapX - childSize.w;
		childBlocks.push(buildHorizontal(child, level + 1, childX, dir, gapX, gapY, side, labels));
	}
	const childrenTotal = childBlocks.reduce((sum, block) => sum + block.height, 0);
	const gapTotal = Math.max(0, childBlocks.length - 1) * gapY;
	const totalChildren = childrenTotal + gapTotal;
	const height = Math.max(size.h, totalChildren);
	const nodeY = (height - size.h) / 2;
	const nodes = [{ id: node.id, x, y: nodeY, w: size.w, h: size.h, level, side, label, node }];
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

function buildVertical(node, level, x, y, gapX, gapY, side, labels) {
	const label = labels?.get(node.id) || '';
	const size = mindmapNodeSize(node, { root: level === 0, prefix: label });
	const children = node.collapsed ? [] : visibleChildren(node);
	const childBlocks = children.map(child => buildVertical(child, level + 1, 0, y + size.h + gapY, gapX, gapY, side, labels));
	const childrenWidth = childBlocks.reduce((sum, block) => sum + block.width, 0);
	const gapTotal = Math.max(0, childBlocks.length - 1) * gapX;
	const totalChildrenWidth = childrenWidth + gapTotal;
	const width = Math.max(size.w, totalChildrenWidth);
	const nodeX = x + (width - size.w) / 2;
	const nodes = [{ id: node.id, x: nodeX, y, w: size.w, h: size.h, level, side, label, node }];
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

function balanceSplit(children, labels) {
	if (children.length <= 1) return children.length;
	const heights = children.map(child => subtreeHeight(child, labels));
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

function layoutBoth(root, labels) {
	const children = root.collapsed ? [] : visibleChildren(root);
	const splitIndex = balanceSplit(children, labels);
	const rightRoot = { ...root, children: children.slice(0, splitIndex) };
	const leftRoot = { ...root, children: children.slice(splitIndex) };
	const right = buildHorizontal(rightRoot, 0, 0, 1, LAYER_GAP, SIBLING_GAP, 'right', labels);
	const left = buildHorizontal(leftRoot, 0, 0, -1, LAYER_GAP, SIBLING_GAP, 'left', labels);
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

function buildNumbering(root) {
	const map = new Map();
	const walk = (node, prefix) => {
		(node?.children || []).forEach((child, index) => {
			const label = prefix ? `${prefix}.${index + 1}` : String(index + 1);
			map.set(child.id, label);
			walk(child, label);
		});
	};
	if (root) walk(root, '');
	return map;
}

function buildBoundaries(root, nodes) {
	const byId = new Map(nodes.map(item => [item.id, item]));
	const boundaries = [];
	const walk = node => {
		const item = byId.get(node.id);
		if (!item) return null;
		let left = item.x;
		let top = item.y;
		let right = item.x + item.w;
		let bottom = item.y + item.h;
		const children = node.collapsed ? [] : visibleChildren(node);
		for (const child of children) {
			const box = walk(child);
			if (!box) continue;
			left = Math.min(left, box.x);
			top = Math.min(top, box.y);
			right = Math.max(right, box.x + box.w);
			bottom = Math.max(bottom, box.y + box.h);
		}
		const box = { x: left, y: top, w: right - left, h: bottom - top };
		if (node.boundary) boundaries.push({ id: node.id, ...box, node });
		return box;
	};
	if (root) walk(root);
	return boundaries;
}

function summaryBoxSize(text) {
	const width = clampNumber(measureText(String(text || ''), SUMMARY_FONT_SIZE, 400) + 28, SUMMARY_MIN_WIDTH, SUMMARY_MAX_WIDTH);
	return { w: Math.round(width), h: SUMMARY_HEIGHT };
}

// 概要用括号 + 概要节点表示：按引用主题的并集包围盒定位到子树外侧。
function buildSummaries(doc, nodes, rootItem) {
	const list = Array.isArray(doc?.summaries) ? doc.summaries : [];
	if (!list.length) return [];
	const byId = new Map(nodes.map(item => [item.id, item]));
	const summaries = [];
	for (const summary of list) {
		const nodeIds = Array.isArray(summary?.nodeIds) ? summary.nodeIds : [];
		const items = nodeIds.map(id => byId.get(id)).filter(Boolean);
		// 引用节点被折叠隐藏或已删除时不渲染概要。
		if (!items.length || items.length !== nodeIds.length) continue;
		let left = Infinity;
		let top = Infinity;
		let right = -Infinity;
		let bottom = -Infinity;
		for (const item of items) {
			left = Math.min(left, item.x);
			top = Math.min(top, item.y);
			right = Math.max(right, item.x + item.w);
			bottom = Math.max(bottom, item.y + item.h);
		}
		const box = { x: left, y: top, w: right - left, h: bottom - top };
		const sideCounts = new Map();
		for (const item of items) {
			if (item.side === 'left' || item.side === 'right' || item.side === 'bottom') {
				sideCounts.set(item.side, (sideCounts.get(item.side) || 0) + 1);
			}
		}
		let side = items[0].side;
		if (sideCounts.size) {
			side = [...sideCounts.entries()].sort((first, second) => second[1] - first[1])[0][0];
		}
		if (!side || side === 'root') {
			const rootCenterX = rootItem ? rootItem.x + rootItem.w / 2 : 0;
			side = box.x + box.w / 2 < rootCenterX ? 'left' : 'right';
		}
		const size = summaryBoxSize(summary?.text);
		let x = 0;
		let y = 0;
		if (side === 'left') {
			x = box.x - SUMMARY_GAP - size.w;
			y = box.y + box.h / 2 - size.h / 2;
		} else if (side === 'bottom') {
			x = box.x + box.w / 2 - size.w / 2;
			y = box.y + box.h + SUMMARY_GAP;
		} else {
			x = box.x + box.w + SUMMARY_GAP;
			y = box.y + box.h / 2 - size.h / 2;
		}
		summaries.push({
			id: summary.id,
			x,
			y,
			w: size.w,
			h: size.h,
			text: String(summary.text || ''),
			nodeIds: nodeIds.slice(),
			side,
			box
		});
	}
	return summaries;
}

export function layoutMindmap(doc) {
	const empty = { nodes: [], edges: [], boundaries: [], summaries: [], bounds: { x: 0, y: 0, w: 0, h: 0 } };
	const root = doc?.root;
	if (!root || root.hidden) return empty;
	const layout = doc.layout;
	const labels = doc?.numbering ? buildNumbering(root) : null;
	let result;
	if (layout === 'org') {
		const block = buildVertical(root, 0, 0, 0, ORG_SIBLING_GAP, ORG_LAYER_GAP, 'bottom', labels);
		result = { nodes: block.nodes, edges: block.edges };
	} else if (layout === 'left') {
		result = buildHorizontal(root, 0, 0, -1, LAYER_GAP, SIBLING_GAP, 'left', labels);
	} else if (layout === 'right' || layout === 'tree') {
		const gapX = layout === 'tree' ? ORG_LAYER_GAP : LAYER_GAP;
		const gapY = layout === 'tree' ? ORG_SIBLING_GAP : SIBLING_GAP;
		result = buildHorizontal(root, 0, 0, 1, gapX, gapY, 'right', labels);
	} else {
		result = layoutBoth(root, labels);
	}
	shiftToOrigin(result.nodes, result.edges);
	// 自由主题不参与树布局，按自身坐标叠加到画布。
	for (const item of Array.isArray(doc?.floating) ? doc.floating : []) {
		const x = Number(item?.x);
		const y = Number(item?.y);
		if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
		const w = Number.isFinite(Number(item.w)) ? Number(item.w) : 180;
		const h = Number.isFinite(Number(item.h)) ? Number(item.h) : 48;
		result.nodes.push({
			id: item.id,
			level: 0,
			floating: true,
			x,
			y,
			w,
			h,
			node: {
				id: item.id,
				text: String(item.text || ''),
				style: item.style || {},
				note: '',
				link: '',
				icons: [],
				image: null,
				collapsed: false,
				children: []
			}
		});
	}
	const boundaries = buildBoundaries(root, result.nodes);
	const rootItem = result.nodes.find(item => item.level === 0 && !item.floating) || null;
	const summaries = buildSummaries(doc, result.nodes, rootItem);
	const base = getNodesBounds(result.nodes);
	let minX = base.x;
	let minY = base.y;
	let maxX = base.x + base.w;
	let maxY = base.y + base.h;
	for (const boundary of boundaries) {
		minX = Math.min(minX, boundary.x - 12);
		minY = Math.min(minY, boundary.y - 12);
		maxX = Math.max(maxX, boundary.x + boundary.w + 12);
		maxY = Math.max(maxY, boundary.y + boundary.h + 12);
	}
	for (const summary of summaries) {
		minX = Math.min(minX, summary.x - 8);
		minY = Math.min(minY, summary.y - 8);
		maxX = Math.max(maxX, summary.x + summary.w + 8);
		maxY = Math.max(maxY, summary.y + summary.h + 8);
	}
	return {
		nodes: result.nodes,
		edges: result.edges,
		boundaries,
		summaries,
		bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
	};
}
