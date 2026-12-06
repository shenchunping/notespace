<script setup>
import { computed, nextTick, ref } from "vue";

const CONTAINER_TYPES = new Set(["group", "lane", "section"]);
// 这些类型的名称由渲染层读取 text 字段，重命名时优先写 text。
const TEXT_OWNING_TYPES = new Set(["text", "sticky", "lane", "section"]);
const NODE_TYPE_LABELS = {
	shape: "形状",
	text: "文本",
	sticky: "便签",
	image: "图片",
	pen: "画笔",
	path: "路径",
	group: "分组",
	lane: "泳道",
	section: "分区",
	mindmap: "导图",
};

const props = defineProps({
	nodes: { type: Array, default: () => [] },
	selection: { type: Array, default: () => [] },
});

const emit = defineEmits(["select-nodes", "patch-node", "delete-nodes", "layer-move"]);

const collapsedIds = ref(new Set());
const renameId = ref("");
const renameValue = ref("");
const draggingIds = ref([]);
const dropTarget = ref({ id: "", position: "" });
let renameInputEl = null;
let anchorId = "";

function setRenameInput(element) {
	renameInputEl = element;
}

const nodeMap = computed(() => {
	const map = new Map();
	for (const node of props.nodes || []) if (node?.id) map.set(node.id, node);
	return map;
});

// parentId 指向不存在的节点或自身时，节点作为根节点展示，兼容旧文档。
function parentKeyOf(node) {
	const parentId = node?.parentId;
	if (!parentId || parentId === node.id) return null;
	return nodeMap.value.has(parentId) ? parentId : null;
}

const tree = computed(() => {
	const roots = [];
	const childrenOf = new Map();
	for (const node of props.nodes || []) {
		if (!node?.id) continue;
		const parentId = parentKeyOf(node);
		if (!parentId) {
			roots.push(node);
			continue;
		}
		if (!childrenOf.has(parentId)) childrenOf.set(parentId, []);
		childrenOf.get(parentId).push(node);
	}
	const byZ = (left, right) => (Number(right.z) || 0) - (Number(left.z) || 0);
	for (const list of childrenOf.values()) list.sort(byZ);
	roots.sort(byZ);
	// parentId 形成环时节点无法从根到达，补充为根节点，避免在树中消失。
	const reachable = new Set();
	const mark = node => {
		if (!node || reachable.has(node.id)) return;
		reachable.add(node.id);
		for (const child of childrenOf.get(node.id) || []) mark(child);
	};
	for (const node of roots) mark(node);
	for (const node of props.nodes || []) {
		if (node?.id && !reachable.has(node.id)) roots.push(node);
	}
	roots.sort(byZ);
	return { roots, childrenOf };
});

const rows = computed(() => {
	const result = [];
	const walk = (node, depth, inheritedHidden, seen) => {
		if (!node || seen.has(node.id)) return;
		seen.add(node.id);
		const children = tree.value.childrenOf.get(node.id) || [];
		const expanded = !collapsedIds.value.has(node.id);
		result.push({
			id: node.id,
			node,
			depth,
			hasChildren: children.length > 0,
			expanded,
			inheritedHidden
		});
		if (!expanded) return;
		for (const child of children) walk(child, depth + 1, inheritedHidden || !!node.hidden, seen);
	};
	const seen = new Set();
	for (const node of tree.value.roots) walk(node, 0, false, seen);
	return result;
});

const selectedNodes = computed(() =>
	(props.selection || []).map(id => nodeMap.value.get(id)).filter(Boolean),
);
const allHidden = computed(() => selectedNodes.value.length > 0 && selectedNodes.value.every(node => node.hidden));
const allLocked = computed(() => selectedNodes.value.length > 0 && selectedNodes.value.every(node => node.locked));

function typeLabel(node) {
	return NODE_TYPE_LABELS[node?.type] || "对象";
}

function displayName(node) {
	const name = String(node?.name || "").trim();
	if (name) return name;
	const text = String(node?.text || "").trim();
	if (text) return text.length > 14 ? `${text.slice(0, 14)}…` : text;
	return typeLabel(node);
}

function isSelected(id) {
	return (props.selection || []).includes(id);
}

function isContainer(node) {
	return CONTAINER_TYPES.has(node?.type);
}

function isAncestor(ancestorId, nodeId) {
	const seen = new Set();
	let cursor = nodeMap.value.get(nodeId);
	while (cursor && cursor.parentId && !seen.has(cursor.parentId)) {
		if (cursor.parentId === ancestorId) return true;
		seen.add(cursor.parentId);
		cursor = nodeMap.value.get(cursor.parentId);
	}
	return false;
}

function toggleCollapse(id) {
	const next = new Set(collapsedIds.value);
	if (next.has(id)) next.delete(id);
	else next.add(id);
	collapsedIds.value = next;
}

function onRowClick(row, event) {
	if (renameId.value === row.id) return;
	const ids = rows.value.map(item => item.id);
	const current = (props.selection || []).filter(id => ids.includes(id));
	if (event.shiftKey && anchorId) {
		const from = ids.indexOf(anchorId);
		const to = ids.indexOf(row.id);
		if (from >= 0 && to >= 0) {
			const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
			const next = event.metaKey || event.ctrlKey ? [...new Set([...current, ...range])] : range;
			emit("select-nodes", next);
			return;
		}
	}
	if (event.metaKey || event.ctrlKey) {
		emit("select-nodes", current.includes(row.id) ? current.filter(id => id !== row.id) : [...current, row.id]);
	} else {
		emit("select-nodes", [row.id]);
	}
	anchorId = row.id;
}

function toggleHidden(node) {
	emit("patch-node", { id: node.id, attrs: { hidden: !node.hidden } });
}

function toggleLocked(node) {
	emit("patch-node", { id: node.id, attrs: { locked: !node.locked } });
}

function batchToggleHidden() {
	if (!selectedNodes.value.length) return;
	const hidden = !allHidden.value;
	emit("patch-node", { ids: selectedNodes.value.map(node => node.id), attrs: { hidden } });
}

function batchToggleLocked() {
	if (!selectedNodes.value.length) return;
	const locked = !allLocked.value;
	emit("patch-node", { ids: selectedNodes.value.map(node => node.id), attrs: { locked } });
}

function batchDelete() {
	if (!selectedNodes.value.length) return;
	emit("delete-nodes", selectedNodes.value.map(node => node.id));
}

function startRename(row) {
	renameId.value = row.id;
	const node = row.node;
	renameValue.value = String(node?.name || node?.text || "");
	nextTick(() => {
		renameInputEl?.focus?.();
		renameInputEl?.select?.();
	});
}

function commitRename() {
	const id = renameId.value;
	if (!id) return;
	renameId.value = "";
	const node = nodeMap.value.get(id);
	if (!node) return;
	const key = TEXT_OWNING_TYPES.has(node.type) ? "text" : "name";
	const value = renameValue.value;
	if (String(node[key] || "") === value) return;
	emit("patch-node", { id, attrs: { [key]: value } });
}

function cancelRename() {
	renameId.value = "";
}

function siblingsOf(parentId) {
	return (props.nodes || [])
		.filter(node => node?.id && parentKeyOf(node) === parentId)
		.sort((left, right) => (Number(right.z) || 0) - (Number(left.z) || 0));
}

function nextSiblingId(row) {
	const list = siblingsOf(parentKeyOf(row.node));
	const index = list.findIndex(node => node.id === row.id);
	return index >= 0 && index + 1 < list.length ? list[index + 1].id : null;
}

function onDragStart(row, event) {
	const current = props.selection || [];
	const ids = current.includes(row.id) && current.length ? current.slice() : [row.id];
	if (!current.includes(row.id)) emit("select-nodes", [row.id]);
	draggingIds.value = ids;
	dropTarget.value = { id: "", position: "" };
	if (!event.dataTransfer) return;
	event.dataTransfer.effectAllowed = "move";
	try {
		event.dataTransfer.setData("application/x-canvas-layer", JSON.stringify(ids));
		event.dataTransfer.setData("text/plain", ids.join(","));
	} catch (err) {
		// 某些浏览器限制自定义类型，忽略即可
	}
}

function onDragEnd() {
	draggingIds.value = [];
	dropTarget.value = { id: "", position: "" };
}

// 上半区为放到目标上方，下半区为下方；容器中间区域表示放入容器内部顶部。
function resolveDropPosition(row, event) {
	const ids = draggingIds.value;
	if (!ids.length || ids.includes(row.id)) return "";
	if (ids.some(id => isAncestor(id, row.id))) return "";
	const rect = event?.currentTarget?.getBoundingClientRect?.();
	let ratio = 0.5;
	if (rect && rect.height) ratio = (Number(event.clientY) - rect.top) / rect.height;
	if (isContainer(row.node)) {
		if (ratio < 0.25) return "before";
		if (ratio > 0.75) return "after";
		return "inside";
	}
	return ratio < 0.5 ? "before" : "after";
}

function onDragOver(row, event) {
	const position = resolveDropPosition(row, event);
	if (!position) {
		if (dropTarget.value.id === row.id) dropTarget.value = { id: "", position: "" };
		return;
	}
	if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
	dropTarget.value = { id: row.id, position };
}

function onDragLeave(row, event) {
	if (dropTarget.value.id !== row.id) return;
	const related = event?.relatedTarget;
	if (related && event.currentTarget?.contains?.(related)) return;
	dropTarget.value = { id: "", position: "" };
}

function onDrop(row, event) {
	const position = resolveDropPosition(row, event);
	const ids = draggingIds.value.slice();
	draggingIds.value = [];
	dropTarget.value = { id: "", position: "" };
	if (!position || !ids.length) return;
	if (position === "inside") {
		const next = new Set(collapsedIds.value);
		next.delete(row.id);
		collapsedIds.value = next;
		emit("layer-move", { ids, parentId: row.id, beforeId: null, position });
		return;
	}
	emit("layer-move", {
		ids,
		parentId: parentKeyOf(row.node),
		beforeId: position === "before" ? row.id : nextSiblingId(row),
		position
	});
}

const ICONS = {
	eye: '<svg viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 9S4.4 4 9 4s7.5 5 7.5 5S13.6 14 9 14 1.5 9 1.5 9z"/><circle cx="9" cy="9" r="2.1"/></svg>',
	"eye-off": '<svg viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 9S4.4 4 9 4c1.3 0 2.5.4 3.5 1M16.5 9S13.6 14 9 14c-1.3 0-2.5-.4-3.5-1"/><path d="M3 15L15 3"/></svg>',
	lock: '<svg viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="10" height="7" rx="1.4"/><path d="M6 8V6a3 3 0 0 1 6 0v2"/></svg>',
	unlock: '<svg viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="10" height="7" rx="1.4"/><path d="M6 8V6a3 3 0 0 1 5.6-1.4"/></svg>',
};
</script>

<template>
	<div class="ns-canvas-layer-panel">
		<div v-if="selectedNodes.length" class="ns-canvas-layer-batch">
			<span class="ns-canvas-layer-batch-tip">已选 {{ selectedNodes.length }}</span>
			<button type="button" class="ns-canvas-layer-action" :title="allHidden ? '显示所选' : '隐藏所选'" @click.stop="batchToggleHidden">{{ allHidden ? "显示" : "隐藏" }}</button>
			<button type="button" class="ns-canvas-layer-action" :title="allLocked ? '解锁所选' : '锁定所选'" @click.stop="batchToggleLocked">{{ allLocked ? "解锁" : "锁定" }}</button>
			<button type="button" class="ns-canvas-layer-action is-danger" title="删除所选" @click.stop="batchDelete">删除</button>
		</div>
		<div class="ns-canvas-layer-list">
			<div v-for="row in rows" :key="row.id" class="ns-canvas-layer-row" :class="{ 'is-selected': isSelected(row.id), 'is-hidden': row.node.hidden, 'is-inherited': row.inheritedHidden && !row.node.hidden, 'is-drop-inside': dropTarget.id === row.id && dropTarget.position === 'inside', 'is-drop-before': dropTarget.id === row.id && dropTarget.position === 'before', 'is-drop-after': dropTarget.id === row.id && dropTarget.position === 'after' }" :style="{ paddingLeft: 2 + row.depth * 14 + 'px' }" :draggable="renameId !== row.id" @click="onRowClick(row, $event)" @dblclick.stop="startRename(row)" @dragstart.stop="onDragStart(row, $event)" @dragend.stop="onDragEnd" @dragover.prevent.stop="onDragOver(row, $event)" @dragleave.stop="onDragLeave(row, $event)" @drop.prevent.stop="onDrop(row, $event)">
				<button type="button" class="ns-canvas-layer-caret" :class="{ 'is-empty': !row.hasChildren }" :title="row.expanded ? '折叠' : '展开'" @click.stop="toggleCollapse(row.id)">{{ row.hasChildren ? (row.expanded ? "▾" : "▸") : "" }}</button>
				<span class="ns-canvas-layer-type">{{ typeLabel(row.node) }}</span>
				<input v-if="renameId === row.id" :ref="setRenameInput" v-model="renameValue" class="ns-canvas-layer-input" @click.stop @keydown.enter.prevent.stop="commitRename" @keydown.esc.stop.prevent="cancelRename" @blur="commitRename" />
				<span v-else class="ns-canvas-layer-name" :title="displayName(row.node)">{{ displayName(row.node) }}</span>
				<button type="button" class="ns-canvas-layer-icon" :class="{ 'is-off': row.node.hidden }" :title="row.node.hidden ? '显示' : '隐藏'" v-html="row.node.hidden ? ICONS['eye-off'] : ICONS.eye" @click.stop="toggleHidden(row.node)"></button>
				<button type="button" class="ns-canvas-layer-icon" :class="{ 'is-on': row.node.locked }" :title="row.node.locked ? '解锁' : '锁定'" v-html="row.node.locked ? ICONS.lock : ICONS.unlock" @click.stop="toggleLocked(row.node)"></button>
			</div>
			<p v-if="!rows.length" class="ns-canvas-layer-empty">画布中还没有对象</p>
		</div>
	</div>
</template>

<style scoped>
.ns-canvas-layer-panel {
  --ns-layer-accent: #3370ff;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ns-canvas-layer-batch {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 2px;
  border-bottom: 1px dashed var(--el-border-color-lighter);
}
.ns-canvas-layer-batch-tip {
  margin-right: auto;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}
.ns-canvas-layer-action {
  height: 22px;
  padding: 0 6px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-blank, #fff);
  color: var(--el-text-color-regular);
  font-size: 11px;
  cursor: pointer;
}
.ns-canvas-layer-action:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-layer-action.is-danger {
  color: var(--el-color-danger);
}
.ns-canvas-layer-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.ns-canvas-layer-row {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding-right: 4px;
  border-radius: 4px;
  cursor: pointer;
  user-select: none;
}
.ns-canvas-layer-row:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-layer-row.is-selected {
  background: rgba(51, 112, 255, 0.1);
  color: var(--ns-layer-accent);
}
.ns-canvas-layer-row.is-hidden {
  opacity: 0.45;
}
.ns-canvas-layer-row.is-inherited {
  opacity: 0.55;
}
.ns-canvas-layer-row.is-drop-before {
  box-shadow: inset 0 2px 0 var(--ns-layer-accent);
}
.ns-canvas-layer-row.is-drop-after {
  box-shadow: inset 0 -2px 0 var(--ns-layer-accent);
}
.ns-canvas-layer-row.is-drop-inside {
  background: rgba(51, 112, 255, 0.14);
  box-shadow: inset 0 0 0 1px var(--ns-layer-accent);
}
.ns-canvas-layer-caret {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 10px;
  cursor: pointer;
}
.ns-canvas-layer-caret.is-empty {
  cursor: default;
  opacity: 0;
}
.ns-canvas-layer-type {
  flex: none;
  min-width: 30px;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  text-align: center;
}
.ns-canvas-layer-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ns-canvas-layer-input {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0 4px;
  border: 1px solid var(--ns-layer-accent);
  border-radius: 3px;
  outline: none;
  background: var(--el-fill-color-blank, #fff);
  color: var(--el-text-color-primary);
  font-family: inherit;
  font-size: 12px;
}
.ns-canvas-layer-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
}
.ns-canvas-layer-icon:hover {
  background: var(--el-fill-color);
  color: var(--el-text-color-primary);
}
.ns-canvas-layer-icon.is-off,
.ns-canvas-layer-icon.is-on {
  color: var(--ns-layer-accent);
}
.ns-canvas-layer-icon :deep(svg) {
  width: 14px;
  height: 14px;
}
.ns-canvas-layer-empty {
  margin: 16px 0;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
  text-align: center;
}
</style>
