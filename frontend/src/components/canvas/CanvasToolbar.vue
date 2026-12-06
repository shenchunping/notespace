// 画布主工具条：支持顶部横向与左侧竖向两种形态，按画布类型渲染动作。
<script setup>
import { computed } from "vue";
import { toolbarIcon, toolbarLayout } from "../../utils/canvas/toolbar.js";

const props = defineProps({
	kind: { type: String, default: "board" },
	variant: { type: String, default: "horizontal" },
	tool: { type: String, default: "select" },
	canUndo: { type: Boolean, default: false },
	canRedo: { type: Boolean, default: false },
	selectionCount: { type: Number, default: 0 },
});

const emit = defineEmits(["tool", "action"]);

const items = computed(() => {
	const layout = toolbarLayout(props.kind);
	const source = props.variant === "vertical"
		? [
			...layout.top.filter(item => item.id !== "undo" && item.id !== "redo"),
			{ id: "__rail-divider__", dividerOnly: true },
			...layout.rail,
		]
		: layout.top;
	return source.map((item) => {
		if (item.dividerOnly) return item;
		let disabled = false;
		if (item.id === "undo") disabled = !props.canUndo;
		if (item.id === "redo") disabled = !props.canRedo;
		if (item.id === "mindmap-delete") disabled = props.selectionCount === 0;
		return {
			...item,
			markup: toolbarIcon(item.icon),
			title: item.shortcut ? `${item.label}（${item.shortcut}）` : item.label,
			disabled,
		};
	});
});

function onClick(item) {
	if (item.disabled) return;
	emit(item.type === "tool" ? "tool" : "action", item.id);
}
</script>

<template>
	<div class="ns-canvas-toolbar" :class="'is-' + variant" role="toolbar" :aria-label="'画布工具栏，已选 ' + selectionCount + ' 个对象'">
		<template v-for="item in items" :key="item.id">
			<div v-if="item.dividerOnly" class="ns-canvas-toolbar-divider">
			</div>
			<template v-else>
				<div v-if="item.divided" class="ns-canvas-toolbar-divider">
				</div>
				<button type="button" class="ns-canvas-tool" :class="{ active: item.type === 'tool' && tool === item.id }" :title="item.title" :aria-label="item.title" :aria-pressed="item.type === 'tool' && tool === item.id" :disabled="item.disabled" v-html="item.markup" @click="onClick(item)"></button>
			</template>
		</template>
	</div>
</template>

<style scoped>
.ns-canvas-toolbar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 100%;
  height: 44px;
  padding: 0 10px;
  overflow-x: auto;
  overflow-y: hidden;
  border-bottom: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color-overlay, #fff);
  scrollbar-width: none;
}
.ns-canvas-toolbar::-webkit-scrollbar {
  display: none;
}
.ns-canvas-tool {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin: 0 2px;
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
  width: 1px;
  height: 20px;
  margin: 0 6px;
  background: var(--el-border-color-light);
}
.ns-canvas-toolbar.is-vertical {
  flex-direction: column;
  width: auto;
  height: auto;
  padding: 3px;
  overflow: visible;
  border: 0;
  background: transparent;
}
.ns-canvas-toolbar.is-vertical .ns-canvas-tool {
  margin: 1px 0;
}
.ns-canvas-toolbar.is-vertical .ns-canvas-toolbar-divider {
  width: 20px;
  height: 1px;
  margin: 5px 0;
}
html.dark .ns-canvas-toolbar {
  background: var(--el-bg-color-overlay, #252d33);
}
html.dark .ns-canvas-toolbar.is-vertical {
  background: transparent;
}
</style>
