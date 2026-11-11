<script setup>
import { computed } from "vue";
import { ChevronDown, ChevronRight } from "lucide-vue-next";

const props = defineProps({
	root: { type: Object, default: null },
	selectedId: { type: String, default: "" },
	search: { type: String, default: "" },
});
const emit = defineEmits(["select", "toggle", "rename"]);

// 搜索命中的节点集合，命中节点及其祖先保持可见。
const keyword = computed(() => String(props.search || "").trim().toLowerCase());
const hitIds = computed(() => {
	const hits = new Set();
	const word = keyword.value;
	if (!word) return hits;
	const walk = node => {
		if (!node) return false;
		const self = String(node.text || "").toLowerCase().includes(word);
		let childHit = false;
		for (const child of node.children || []) {
			if (walk(child)) childHit = true;
		}
		if (self || childHit) hits.add(node.id);
		return self || childHit;
	};
	walk(props.root);
	return hits;
});

// 展平可见行：用缩进表达层级，便于模板渲染与折叠控制。
const rows = computed(() => {
	if (!props.root) return [];
	const list = [];
	const word = keyword.value;
	const walk = (node, depth) => {
		const matched = !word || hitIds.value.has(node.id);
		if (!matched) return;
		const children = node.children || [];
		list.push({
			id: node.id,
			text: String(node.text || "未命名主题"),
			depth,
			childCount: children.length,
			collapsed: !!node.collapsed,
			hasChildren: children.length > 0,
		});
		if (!node.collapsed) children.forEach(child => walk(child, depth + 1));
	};
	walk(props.root, 0);
	return list;
});

const countById = computed(() => {
	const counts = new Map();
	const walk = node => {
		if (!node) return 0;
		let total = (node.children || []).length;
		for (const child of node.children || []) total += walk(child);
		counts.set(node.id, total);
		return total;
	};
	walk(props.root);
	return counts;
});

function highlight(text) {
	const word = keyword.value;
	if (!word) return [{ text, hit: false }];
	const source = String(text);
	const parts = [];
	let cursor = 0;
	let index = source.toLowerCase().indexOf(word, cursor);
	while (index >= 0) {
		if (index > cursor) parts.push({ text: source.slice(cursor, index), hit: false });
		parts.push({ text: source.slice(index, index + word.length), hit: true });
		cursor = index + word.length;
		index = source.toLowerCase().indexOf(word, cursor);
	}
	if (cursor < source.length) parts.push({ text: source.slice(cursor), hit: false });
	return parts.length ? parts : [{ text: source, hit: false }];
}

function toggle(node) {
	emit("toggle", node.id);
}

function select(node) {
	emit("select", node.id);
}

function rename(node) {
	emit("rename", { id: node.id, text: node.text });
}
</script>

<template>
	<div class="ns-mindmap-outline" aria-label="导图大纲">
		<div v-if="rows.length" class="ns-mindmap-outline-list">
			<div v-for="row in rows" :key="row.id" class="ns-mindmap-outline-row" :class="{ active: row.id === selectedId }" :style="{ paddingLeft: 8 + row.depth * 12 + 'px' }">
				<button v-if="row.hasChildren" type="button" class="ns-mindmap-outline-arrow" :title="row.collapsed ? '展开' : '折叠'" @click.stop="toggle(row)"><ChevronRight v-if="row.collapsed" :size="13" :stroke-width="1.6" /> <ChevronDown v-else :size="13" :stroke-width="1.6" /></button>
				<span v-else class="ns-mindmap-outline-arrow placeholder"></span>
				<button type="button" class="ns-mindmap-outline-text" :title="row.text" @click="select(row)" @dblclick="rename(row)"><template v-for="(part, index) in highlight(row.text)" :key="index"><mark v-if="part.hit" class="ns-mindmap-outline-hit">{{ part.text }}</mark> <template v-else>{{ part.text }}</template></template></button>
				<span v-if="countById.get(row.id)" class="ns-mindmap-outline-badge">{{ countById.get(row.id) }}</span>
			</div>
		</div>
		<div v-else class="ns-mindmap-outline-empty">{{ keyword ? "没有匹配的主题" : "暂无主题" }}</div>
	</div>
</template>

<style scoped>
.ns-mindmap-outline {
	display: flex;
	flex-direction: column;
	min-height: 0;
	height: 100%;
	background: var(--el-bg-color, #fff);
	border: 1px solid var(--el-border-color-light, #e5e7eb);
	border-radius: 10px;
	box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
	overflow: hidden;
	font-size: 13px;
}

.ns-mindmap-outline-list {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 6px 6px 10px;
}

.ns-mindmap-outline-row {
	display: flex;
	align-items: center;
	gap: 2px;
	min-height: 26px;
	border-radius: 6px;
	color: var(--el-text-color-regular, #4e5969);
}

.ns-mindmap-outline-row:hover {
	background: var(--el-fill-color-light, #f5f7fa);
}

.ns-mindmap-outline-row.active {
	background: var(--el-color-primary-light-9, #eef3ff);
	color: var(--el-color-primary, #3370ff);
}

.ns-mindmap-outline-arrow {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 16px;
	height: 20px;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--el-text-color-secondary, #8f959e);
	cursor: pointer;
	flex-shrink: 0;
}

.ns-mindmap-outline-arrow.placeholder {
	cursor: default;
}

.ns-mindmap-outline-text {
	flex: 1;
	min-width: 0;
	padding: 3px 4px;
	border: 0;
	background: transparent;
	color: inherit;
	font: inherit;
	text-align: left;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	cursor: pointer;
}

.ns-mindmap-outline-hit {
	padding: 0 1px;
	border-radius: 2px;
	background: #ffe58f;
	color: inherit;
}

.ns-mindmap-outline-badge {
	flex-shrink: 0;
	min-width: 16px;
	padding: 0 4px;
	border-radius: 8px;
	background: var(--el-fill-color, #f0f2f5);
	color: var(--el-text-color-secondary, #8f959e);
	font-size: 11px;
	line-height: 16px;
	text-align: center;
}

.ns-mindmap-outline-empty {
	padding: 24px 12px;
	color: var(--el-text-color-placeholder, #a8abb2);
	font-size: 12px;
	text-align: center;
}
</style>
