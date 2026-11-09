<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { extractHeadings } from "../utils/markdown-headings.js";

const props = defineProps({
  content: { type: String, default: "" },
  mode: { type: String, default: "edit" },
  activeIndex: { type: Number, default: -1 },
});
const emit = defineEmits(["jump"]);

const headings = computed(() => extractHeadings(props.content));
const visibleHeadings = computed(() => headings.value.filter((heading) => heading.text));
const currentIndex = ref(typeof props.activeIndex === "number" ? props.activeIndex : -1);
let scrollTarget = null;
let rafId = 0;

function headingHost() {
  const selector = props.mode === "preview" ? ".editor-panel .md-editor-preview" : ".editor-panel .milkdown .ProseMirror";
  return document.querySelector(selector);
}

function headingNodes() {
  const host = headingHost();
  if (!host) return [];
  const all = [...host.querySelectorAll("h1, h2, h3, h4, h5, h6")];
  // 只取正文顶层标题，避免引用或列表内部的标题造成序号错位；预览若有额外包裹层则回退全部。
  const topLevel = all.filter((heading) => heading.parentElement === host);
  return topLevel.length ? topLevel : all;
}

function scrollHost() {
  return props.mode === "preview" ? document.querySelector(".editor-panel .preview-doc") : document.querySelector(".editor-panel .markdown-area .milkdown .editor");
}

function jumpTo(index) {
  const node = headingNodes()[index];
  if (!node) return;
  node.scrollIntoView({ behavior: "smooth", block: "start" });
  currentIndex.value = index;
  emit("jump", { index });
}

function recomputeActive() {
  const host = scrollHost();
  const nodes = headingNodes();
  if (!host || !nodes.length) return;
  const top = host.getBoundingClientRect().top + 24;
  let active = -1;
  nodes.forEach((node, index) => {
    if (node.getBoundingClientRect().top <= top) active = index;
  });
  currentIndex.value = active;
}

function scheduleUpdate() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    recomputeActive();
  });
}

function unbindScroll() {
  if (scrollTarget) {
    scrollTarget.removeEventListener("scroll", scheduleUpdate);
    scrollTarget = null;
  }
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

async function bindScroll() {
  unbindScroll();
  await nextTick();
  const host = scrollHost();
  if (!host) return;
  host.addEventListener("scroll", scheduleUpdate, { passive: true });
  scrollTarget = host;
  recomputeActive();
}

watch(
  () => props.activeIndex,
  (value) => {
    if (typeof value === "number") currentIndex.value = value;
  },
);
watch([() => props.mode, () => props.content], bindScroll);
onMounted(bindScroll);
onBeforeUnmount(unbindScroll);
</script>

<template>
	<!-- 依赖父容器（.markdown-area）提供 position: relative 定位上下文 -->
	<aside class="editor-outline" aria-label="目录">
		<div class="editor-outline-header">目录</div>
		<div v-if="visibleHeadings.length" class="editor-outline-list">
			<button v-for="heading in visibleHeadings" :key="heading.index" type="button" class="editor-outline-item" :class="{ active: heading.index === currentIndex }" :style="{ paddingLeft: (heading.level - 1) * 10 + 8 + 'px' }" :title="heading.text" @click="jumpTo(heading.index)">{{ heading.text }}</button>
		</div>
		<div v-else class="editor-outline-empty">暂无标题</div>
	</aside>
</template>

<style scoped>
.editor-outline {
	position: absolute;
	top: 64px;
	right: 16px;
	width: 220px;
	max-height: calc(100% - 100px);
	overflow-y: auto;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 10px;
	box-shadow: 0 8px 24px rgba(31, 59, 48, 0.12);
	z-index: 30;
	padding: 10px 8px;
	box-sizing: border-box;
	font-size: 13px;
}

.editor-outline-header {
	padding: 0 8px 8px;
	color: var(--el-text-color-primary, #2f3b36);
	font-size: 13px;
	font-weight: 600;
	letter-spacing: 0.04em;
}

.editor-outline-list {
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.editor-outline-item {
	display: block;
	width: 100%;
	padding: 5px 8px;
	border: 0;
	border-left: 2px solid transparent;
	border-radius: 6px;
	background: transparent;
	color: var(--el-text-color-regular, #5c6b64);
	font: inherit;
	line-height: 1.5;
	text-align: left;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	cursor: pointer;
}

.editor-outline-item:hover {
	background: rgba(55, 125, 100, 0.08);
}

.editor-outline-item.active {
	border-left-color: #377d64;
	background: rgba(55, 125, 100, 0.1);
	color: #377d64;
	font-weight: 600;
}

.editor-outline-empty {
	padding: 18px 0;
	color: var(--el-text-color-placeholder, #a8b3ad);
	font-size: 12px;
	text-align: center;
}

@media (max-width: 1200px) {
	.editor-outline {
		width: 180px;
	}
}
</style>
