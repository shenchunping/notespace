// 选中对象上方的浮动操作条：多选对齐/分布/统一尺寸/编组，导图节点快捷操作。
<script setup>
import { computed } from "vue";
import { ArrowLeftRight, ArrowUpDown, Maximize } from "lucide-vue-next";

const props = defineProps({
	left: { type: Number, default: 0 },
	top: { type: Number, default: 0 },
	kind: { type: String, default: "board" },
	count: { type: Number, default: 0 },
});

const emit = defineEmits(["action"]);

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';

function icon(paths) {
	return `<svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" ${STROKE}>${paths}</svg>`;
}

const ALIGN_ITEMS = [
	{ id: "align-left", label: "左对齐", markup: icon('<path d="M3 3v14"/><rect x="6" y="5" width="9" height="3.4" rx=".8"/><rect x="6" y="11.6" width="6" height="3.4" rx=".8"/>') },
	{ id: "align-hcenter", label: "水平居中", markup: icon('<path d="M10 3v14"/><rect x="5" y="5" width="10" height="3.4" rx=".8"/><rect x="7" y="11.6" width="6" height="3.4" rx=".8"/>') },
	{ id: "align-right", label: "右对齐", markup: icon('<path d="M17 3v14"/><rect x="5" y="5" width="9" height="3.4" rx=".8"/><rect x="8" y="11.6" width="6" height="3.4" rx=".8"/>') },
	{ id: "align-top", label: "顶部对齐", markup: icon('<path d="M3 3h14"/><rect x="5" y="6" width="3.4" height="9" rx=".8"/><rect x="11.6" y="6" width="3.4" height="6" rx=".8"/>') },
	{ id: "align-vmiddle", label: "垂直居中", markup: icon('<path d="M3 10h14"/><rect x="5" y="5" width="3.4" height="10" rx=".8"/><rect x="11.6" y="7" width="3.4" height="6" rx=".8"/>') },
	{ id: "align-bottom", label: "底部对齐", markup: icon('<path d="M3 17h14"/><rect x="5" y="5" width="3.4" height="9" rx=".8"/><rect x="11.6" y="8" width="3.4" height="6" rx=".8"/>') },
	{ id: "distribute-horizontal", label: "水平分布", markup: icon('<path d="M3 4v12M17 4v12"/><rect x="8" y="5" width="4" height="10" rx=".8"/>'), divided: true },
	{ id: "distribute-vertical", label: "垂直分布", markup: icon('<path d="M4 3h12M4 17h12"/><rect x="5" y="8" width="10" height="4" rx=".8"/>') },
	{ id: "match-width", label: "统一宽度", icon: ArrowLeftRight, divided: true },
	{ id: "match-height", label: "统一高度", icon: ArrowUpDown },
	{ id: "match-size", label: "统一宽高", icon: Maximize },
	{ id: "group", label: "编组", markup: icon('<path d="M4 7V4h3M13 4h3v3M16 13v3h-3M7 16H4v-3" stroke-dasharray="2 1.6"/><rect x="7.5" y="7.5" width="5" height="5" rx="1"/>'), divided: true },
];

const MIND_ITEMS = [
	{ id: "mind-add", label: "添加子主题（Tab）", markup: icon('<rect x="2.5" y="8" width="7" height="4" rx="1"/><path d="M12 10h5M14.5 7.5v5"/>') },
	{ id: "mindmap-sibling", label: "添加同级（Enter）", markup: icon('<rect x="2.5" y="3" width="7" height="4" rx="1"/><rect x="2.5" y="13" width="7" height="4" rx="1"/><path d="M12 10h5M14.5 7.5v5"/>') },
	{ id: "mindmap-delete", label: "删除主题（Delete）", markup: icon('<path d="M4 6h12M8 6V4h4v2M6 6l.8 10h6.4L14 6"/>'), divided: true },
	{ id: "mind-summary", label: "概要", markup: icon('<path d="M5 4H3v12h2M15 4h2v12h-2"/><rect x="7" y="7" width="6" height="6" rx="1"/>'), divided: true },
	{ id: "mind-relationship", label: "关系线（选择两个主题）", markup: icon('<path d="M3 15c4-9 10-9 14 0" stroke-dasharray="2 1.6"/><path d="M14.6 12.4l2.9 1.2-1 2.6"/>') },
];

const items = computed(() => {
	if (props.kind !== "mindmap") return props.count >= 2 ? ALIGN_ITEMS : [];
	return MIND_ITEMS.map(item =>
		item.id === "mind-relationship" ? { ...item, disabled: props.count !== 2 } : item,
	);
});

function onClick(item) {
	if (item.disabled) return;
	emit("action", item.id);
}
</script>

<template>
	<div v-if="items.length" class="ns-canvas-selection-toolbar" :style="{ left: left + 'px', top: top + 'px' }" role="toolbar" aria-label="选中对象操作" @pointerdown.stop @click.stop>
		<template v-for="item in items" :key="item.id">
			<span v-if="item.divided" class="ns-canvas-selection-divider">
			</span>
			<button type="button" class="ns-canvas-selection-btn" :disabled="item.disabled" :title="item.label" :aria-label="item.label" @click="onClick(item)">
				<component v-if="item.icon" :is="item.icon" :size="17" :stroke-width="1.8" />
				<span v-else class="ns-canvas-selection-markup" v-html="item.markup"></span>
			</button>
		</template>
	</div>
</template>

<style scoped>
.ns-canvas-selection-toolbar {
  position: absolute;
  z-index: 8;
  display: flex;
  box-sizing: border-box;
  align-items: center;
  gap: 1px;
  max-width: calc(100% - 16px);
  height: 32px;
  padding: 0 4px;
  overflow-x: auto;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.14);
  scrollbar-width: none;
  transform: translateX(-50%);
}
.ns-canvas-selection-toolbar::-webkit-scrollbar {
  display: none;
}
.ns-canvas-selection-btn {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--el-text-color-regular);
  cursor: pointer;
}
.ns-canvas-selection-markup {
  display: flex;
  align-items: center;
  justify-content: center;
}
.ns-canvas-selection-btn:hover {
  background: var(--el-fill-color-light);
  color: var(--el-color-primary, #3370ff);
}
.ns-canvas-selection-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.ns-canvas-selection-btn:disabled:hover {
  background: transparent;
  color: var(--el-text-color-regular);
}
.ns-canvas-selection-btn :deep(svg) {
  display: block;
  width: 17px;
  height: 17px;
}
.ns-canvas-selection-divider {
  width: 1px;
  height: 16px;
  margin: 0 3px;
  background: var(--el-border-color-light);
}
html.dark .ns-canvas-selection-toolbar {
  background: var(--el-bg-color-overlay, #252d33);
}
</style>
