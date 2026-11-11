// 思维导图树操作与大纲互转。

import { createId } from './constants.js';
import { createMindmapDoc } from './schema.js';

export function createMindNode(text = '', extra = {}) {
	const style = { fill: '', color: '', fontSize: 14, bold: false, italic: false, shape: 'roundRect', ...(extra.style || {}) };
	return {
		id: extra.id || createId('m'),
		text: String(text ?? ''),
		note: extra.note || '',
		link: extra.link || '',
		icons: Array.isArray(extra.icons) ? [...extra.icons] : [],
		image: extra.image || null,
		collapsed: !!extra.collapsed,
		style,
		children: []
	};
}

export function findMindNode(root, id) {
	if (!root) return null;
	if (root.id === id) return root;
	for (const child of root.children || []) {
		const found = findMindNode(child, id);
		if (found) return found;
	}
	return null;
}

export function findMindParent(root, id) {
	if (!root || root.id === id) return null;
	for (const child of root.children || []) {
		if (child.id === id) return root;
		const found = findMindParent(child, id);
		if (found) return found;
	}
	return null;
}

export function addMindChild(root, parentId, text = '') {
	const parent = parentId === root?.id ? root : findMindNode(root, parentId);
	if (!parent) return null;
	const node = createMindNode(text || '新主题');
	parent.children = parent.children || [];
	parent.children.push(node);
	parent.collapsed = false;
	return node;
}

export function addMindSibling(root, id, text = '') {
	if (!root || id === root.id) return null;
	const parent = findMindParent(root, id);
	if (!parent) return null;
	const index = parent.children.findIndex(child => child.id === id);
	const node = createMindNode(text || '新主题');
	parent.children.splice(index + 1, 0, node);
	return node;
}

export function removeMindNode(root, id) {
	if (!root || id === root.id) return false;
	const parent = findMindParent(root, id);
	if (!parent) return false;
	const index = parent.children.findIndex(child => child.id === id);
	if (index < 0) return false;
	parent.children.splice(index, 1);
	return true;
}

function containsNode(node, id) {
	if (!node) return false;
	if (node.id === id) return true;
	for (const child of node.children || []) {
		if (containsNode(child, id)) return true;
	}
	return false;
}

export function moveMindNode(root, sourceId, targetId, position = 'child') {
	if (!root || sourceId === targetId || sourceId === root.id) return false;
	const source = findMindNode(root, sourceId);
	const target = findMindNode(root, targetId);
	if (!source || !target) return false;
	if (containsNode(source, targetId)) return false;
	const sourceParent = findMindParent(root, sourceId);
	if (!sourceParent) return false;
	const sourceIndex = sourceParent.children.findIndex(child => child.id === sourceId);
	if (sourceIndex >= 0) sourceParent.children.splice(sourceIndex, 1);
	if (position === 'child') {
		target.children = target.children || [];
		target.children.push(source);
		target.collapsed = false;
		return true;
	}
	const targetParent = targetId === root.id ? root : findMindParent(root, targetId);
	if (!targetParent) return false;
	const targetIndex = targetParent.children.findIndex(child => child.id === targetId);
	if (targetIndex < 0) return false;
	const insertAt = position === 'before' ? targetIndex : targetIndex + 1;
	targetParent.children.splice(insertAt, 0, source);
	return true;
}

export function setMindCollapsed(root, id, collapsed = true) {
	const node = findMindNode(root, id);
	if (!node) return false;
	node.collapsed = !!collapsed;
	return true;
}

export function toggleMindCollapsed(root, id) {
	const node = findMindNode(root, id);
	if (!node) return null;
	node.collapsed = !node.collapsed;
	return node.collapsed;
}

export function countDescendants(node) {
	if (!node) return 0;
	let count = 0;
	for (const child of node.children || []) {
		count += 1 + countDescendants(child);
	}
	return count;
}

export function flattenMindmap(root) {
	const result = [];
	const walk = (node, depth, parentId) => {
		if (!node) return;
		result.push({ id: node.id, text: node.text, depth, parentId, node });
		for (const child of node.children || []) walk(child, depth + 1, node.id);
	};
	walk(root, 0, null);
	return result;
}

export function mindmapToOutline(root) {
	if (!root) return '';
	const lines = [];
	lines.push(`# ${root.text || '中心主题'}`);
	lines.push('');
	const walk = (node, depth) => {
		for (const child of node.children || []) {
			lines.push(`${'  '.repeat(depth)}- ${child.text}`);
			walk(child, depth + 1);
		}
	};
	walk(root, 0);
	return lines.join('\n');
}

export function outlineToMindmap(text, options = {}) {
	const rootTitle = options.title || '';
	const lines = String(text ?? '').split(/\r?\n/);
	let heading = '';
	const items = [];
	for (const line of lines) {
		const headingMatch = line.match(/^\s*#{1,6}\s+(.*)$/);
		if (headingMatch) {
			if (!heading) heading = headingMatch[1].trim();
			continue;
		}
		const itemMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
		if (itemMatch) {
			items.push({ indent: itemMatch[1].replace(/\t/g, '  ').length, text: itemMatch[2].trim() });
		}
	}
	const title = rootTitle || heading || '中心主题';
	const root = createMindNode(title);
	const stack = [root];
	for (const item of items) {
		const depth = Math.floor(item.indent / 2) + 1;
		const parent = stack[Math.min(depth - 1, stack.length - 1)] || root;
		const node = createMindNode(item.text);
		parent.children.push(node);
		stack[depth] = node;
		stack.length = depth + 1;
	}
	return createMindmapDoc({ title, root });
}

export function cloneMindSubtree(node) {
	if (!node) return null;
	const copy = createMindNode(node.text, node);
	copy.id = createId('m');
	copy.collapsed = !!node.collapsed;
	copy.children = (node.children || []).map(child => cloneMindSubtree(child));
	return copy;
}

export function findMindNodeByText(root, text) {
	const target = String(text ?? '').trim();
	if (!root || !target) return null;
	const list = [];
	const walk = node => {
		list.push(node);
		for (const child of node.children || []) walk(child);
	};
	walk(root);
	return list.find(node => node.text.trim() === target) || list.find(node => node.text.includes(target)) || null;
}
