<script setup>
import { computed } from "vue";

const props = defineProps({
	kind: { type: String, default: "board" },
	tool: { type: String, default: "select" },
	canUndo: { type: Boolean, default: false },
	canRedo: { type: Boolean, default: false },
	zoom: { type: Number, default: 1 },
	selectionCount: { type: Number, default: 0 },
});

const emit = defineEmits(["tool", "action"]);

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';

function svg(paths) {
	return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" ${STROKE}>${paths}</svg>`;
}

const ICONS = {
	templates: svg('<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>'),
	stickers: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.2 2 1.8 3.5 1.8s2.6-.6 3.5-1.8"/><circle cx="9" cy="9.8" r=".9" fill="currentColor" stroke="none"/><circle cx="15" cy="9.8" r=".9" fill="currentColor" stroke="none"/>'),
	select: svg('<path d="M5 3l13 8-5.6 1.2L9.6 18z"/>'),
	pen: svg('<path d="M4 20l1.2-4.4L15 5.8l3.2 3.2L8.4 18.8z"/><path d="M13.6 7.2l3.2 3.2"/>'),
	path: svg('<path d="M4 18c3.2-11 12.8-11 16 0"/><circle cx="4" cy="18" r="1.9"/><circle cx="20" cy="18" r="1.9"/>'),
	text: svg('<path d="M5 5h14M12 5v14M9 19h6"/>'),
	shape: svg('<rect x="3" y="9" width="9.5" height="9.5" rx="1.6"/><circle cx="16" cy="8" r="4.2"/>'),
	edge: svg('<circle cx="5.5" cy="5.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/><path d="M7.6 7.6l8.8 8.8"/>'),
	mindmap: svg('<circle cx="12" cy="12" r="3.2"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="5" r="2"/><circle cx="4" cy="19" r="2"/><path d="M9.4 10.4L5.6 6.4M14.6 10.4l3.8-4M9.4 13.6l-3.8 4"/>'),
	image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 18l5-5 4 4 3-3 4 4"/>'),
	undo: svg('<path d="M9 7L4 12l5 5"/><path d="M4 12h9.5a5 5 0 0 1 5 5v1"/>'),
	redo: svg('<path d="M15 7l5 5-5 5"/><path d="M20 12h-9.5a5 5 0 0 0-5 5v1"/>'),
	shortcuts: svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.1M9.5 10h.1M13 10h.1M16.5 10h.1M8 14h8"/>'),
	shapes: svg('<rect x="3" y="3" width="9" height="9" rx="1.6"/><circle cx="17" cy="17" r="4.2"/><path d="M14 3l3 3-3 3"/>'),
	lane: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M8 9v11"/>'),
	note: svg('<path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5"/>'),
	"mindmap-child": svg('<rect x="3" y="9" width="9" height="6" rx="1.6"/><path d="M14.5 12h6M17.5 9v6"/>'),
	"mindmap-sibling": svg('<rect x="3" y="4" width="9" height="6" rx="1.6"/><rect x="3" y="14" width="9" height="6" rx="1.6"/><path d="M14.5 12h6M17.5 9v6"/>'),
	"mindmap-delete": svg('<path d="M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13"/>'),
	theme: svg('<path d="M12 3a9 9 0 1 0 0 18h1.3a2 2 0 0 0 0-4H12a2 2 0 0 1 0-4h4a5 5 0 0 0 0-10z"/><circle cx="7.6" cy="10.4" r="1" fill="currentColor" stroke="none"/><circle cx="10.8" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="8.2" r="1" fill="currentColor" stroke="none"/>'),
	layout: svg('<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="2.5" y="16" width="6" height="5" rx="1.2"/><rect x="15.5" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M5.5 16v-4h13v4"/>'),
	outline: svg('<path d="M4 6h16M8 12h12M12 18h8"/>'),
	search: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'),
	export: svg('<path d="M12 15V3M8 7l4-4 4 4"/><path d="M4 15v5h16v-5"/>'),
};

const TOOLBARS = {
	board: [
		{ id: "templates", label: "素材模板", icon: "templates", type: "action" },
		{ id: "stickers", label: "图标素材", icon: "stickers", type: "action" },
		{ id: "select", label: "选择", icon: "select", type: "tool", shortcut: "V", divided: true },
		{ id: "pen", label: "自由画笔", icon: "pen", type: "tool", shortcut: "P" },
		{ id: "path", label: "矢量笔", icon: "path", type: "tool", shortcut: "E" },
		{ id: "text", label: "文本", icon: "text", type: "tool", shortcut: "T" },
		{ id: "shape", label: "形状", icon: "shape", type: "tool", shortcut: "S" },
		{ id: "edge", label: "连线", icon: "edge", type: "tool", shortcut: "Cmd/Ctrl+L" },
		{ id: "mindmap", label: "思维导图", icon: "mindmap", type: "tool", shortcut: "M" },
		{ id: "sticky", label: "便签", icon: "note", type: "tool", shortcut: "N" },
		{ id: "image", label: "上传图片", icon: "image", type: "action" },
		{ id: "undo", label: "撤销", icon: "undo", type: "action", divided: true, shortcut: "Cmd/Ctrl+Z" },
		{ id: "redo", label: "重做", icon: "redo", type: "action", shortcut: "Shift+Cmd/Ctrl+Z" },
		{ id: "shortcuts", label: "快捷键", icon: "shortcuts", type: "action", divided: true },
	],
	flowchart: [
		{ id: "shapes", label: "形状库", icon: "shapes", type: "action" },
		{ id: "select", label: "选择", icon: "select", type: "tool", shortcut: "V", divided: true },
		{ id: "text", label: "文本", icon: "text", type: "tool", shortcut: "T" },
		{ id: "shape", label: "形状", icon: "shape", type: "tool", shortcut: "S" },
		{ id: "edge", label: "连线", icon: "edge", type: "tool", shortcut: "Cmd/Ctrl+L" },
		{ id: "lane", label: "泳道", icon: "lane", type: "tool", shortcut: "L" },
		{ id: "note", label: "便签", icon: "note", type: "tool", shortcut: "N" },
		{ id: "image", label: "图片", icon: "image", type: "action" },
		{ id: "undo", label: "撤销", icon: "undo", type: "action", divided: true, shortcut: "Cmd/Ctrl+Z" },
		{ id: "redo", label: "重做", icon: "redo", type: "action", shortcut: "Shift+Cmd/Ctrl+Z" },
		{ id: "shortcuts", label: "快捷键", icon: "shortcuts", type: "action", divided: true },
	],
	mindmap: [
		{ id: "select", label: "选择", icon: "select", type: "tool", shortcut: "V" },
		{ id: "mind-add", label: "添加子节点", icon: "mindmap-child", type: "action", shortcut: "Tab" },
		{ id: "mindmap-sibling", label: "添加同级", icon: "mindmap-sibling", type: "action", shortcut: "Enter" },
		{ id: "mindmap-delete", label: "删除节点", icon: "mindmap-delete", type: "action", shortcut: "Delete" },
		{ id: "theme", label: "主题", icon: "theme", type: "action", divided: true },
		{ id: "layout", label: "布局", icon: "layout", type: "action" },
		{ id: "outline", label: "大纲", icon: "outline", type: "action" },
		{ id: "search", label: "搜索", icon: "search", type: "action" },
		{ id: "export", label: "导出", icon: "export", type: "action" },
		{ id: "shortcuts", label: "快捷键", icon: "shortcuts", type: "action", divided: true },
	],
};

const definitions = computed(() => TOOLBARS[props.kind] || TOOLBARS.board);

const items = computed(() =>
	definitions.value.map(item => {
		let disabled = false;
		if (item.id === "undo") disabled = !props.canUndo;
		if (item.id === "redo") disabled = !props.canRedo;
		if (item.id === "mindmap-delete") disabled = props.selectionCount === 0;
		return {
			...item,
			markup: ICONS[item.icon] || ICONS.shape,
			title: item.shortcut ? `${item.label}（${item.shortcut}）` : item.label,
			disabled,
		};
	}),
);

const zoomLabel = computed(() => {
	const value = Number(props.zoom);
	if (!Number.isFinite(value) || value <= 0) return "100%";
	const percent = value > 10 ? value : value * 100;
	return `${Math.round(percent)}%`;
});

function onClick(item) {
	if (item.disabled) return;
	emit(item.type === "tool" ? "tool" : "action", item.id);
}
</script>

<template>
	<div class="ns-canvas-toolbar" role="toolbar" :aria-label="'画布工具栏，已选 ' + selectionCount + ' 个对象'">
		<template v-for="item in items" :key="item.id">
			<div v-if="item.divided" class="ns-canvas-toolbar-divider">
			</div>
			<button type="button" class="ns-canvas-tool" :class="{ active: item.type === 'tool' && tool === item.id }" :title="item.title" :aria-label="item.title" :aria-pressed="item.type === 'tool' && tool === item.id" :disabled="item.disabled" v-html="item.markup" @click="onClick(item)"></button>
		</template>
		<div class="ns-canvas-toolbar-foot">{{ zoomLabel }}</div>
	</div>
</template>

<style scoped>
.ns-canvas-toolbar {
  display: flex;
  flex-direction: column;
  align-items: center;
  box-sizing: border-box;
  width: 44px;
  height: 100%;
  padding: 6px 0;
  overflow-y: auto;
  border-right: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color-overlay, #fff);
  scrollbar-width: none;
}
.ns-canvas-toolbar::-webkit-scrollbar {
  display: none;
}
.ns-canvas-tool {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin: 2px 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.ns-canvas-tool:hover {
  background: var(--el-fill-color-light);
}
.ns-canvas-tool.active {
  background: rgba(51, 112, 255, 0.12);
  color: #3370ff;
}
.ns-canvas-tool:disabled {
  opacity: 0.35;
  cursor: not-allowed;
  background: transparent;
}
.ns-canvas-tool :deep(svg) {
  display: block;
  width: 18px;
  height: 18px;
}
.ns-canvas-toolbar-divider {
  flex: none;
  width: 20px;
  height: 1px;
  margin: 6px 0;
  background: var(--el-border-color-light);
}
.ns-canvas-toolbar-foot {
  margin-top: auto;
  padding: 6px 0 2px;
  color: var(--el-text-color-secondary);
  font-size: 10px;
  line-height: 1;
}
html.dark .ns-canvas-toolbar {
  background: var(--el-bg-color-overlay, #252d33);
}
</style>
