<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps({
	x: { type: Number, default: 0 },
	y: { type: Number, default: 0 },
	items: { type: Array, default: () => [] },
});

const emit = defineEmits(["select", "close"]);

const menu = ref(null);
const width = ref(208);
const height = ref(0);

const position = computed(() => ({
	left: `${Math.max(8, Math.min(props.x, window.innerWidth - width.value - 8))}px`,
	top: `${Math.max(8, Math.min(props.y, window.innerHeight - height.value - 8))}px`,
}));

function closeOutside(event) {
	if (!menu.value?.contains(event.target)) emit("close");
}

function close() {
	emit("close");
}

function onKeydown(event) {
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		emit("close");
		return;
	}
	if (event.key === "Tab") {
		emit("close");
		return;
	}
	if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
	event.preventDefault();
	const buttons = [...menu.value.querySelectorAll("button:not(:disabled)")];
	if (!buttons.length) return;
	const current = buttons.indexOf(document.activeElement);
	let index = 0;
	if (event.key === "End") index = buttons.length - 1;
	else if (event.key === "ArrowDown") index = (current + 1 + buttons.length) % buttons.length;
	else if (event.key === "ArrowUp") index = (current - 1 + buttons.length) % buttons.length;
	buttons[index].focus();
}

function select(item) {
	if (item.disabled) return;
	emit("select", item.id);
	emit("close");
}

onMounted(async () => {
	document.addEventListener("pointerdown", closeOutside, true);
	window.addEventListener("resize", close);
	window.addEventListener("blur", close);
	document.addEventListener("scroll", closeOutside, true);
	await nextTick();
	if (!menu.value) return;
	width.value = menu.value.offsetWidth;
	height.value = menu.value.offsetHeight;
	menu.value.querySelector("button:not(:disabled)")?.focus();
});

onBeforeUnmount(() => {
	document.removeEventListener("pointerdown", closeOutside, true);
	window.removeEventListener("resize", close);
	window.removeEventListener("blur", close);
	document.removeEventListener("scroll", closeOutside, true);
});
</script>

<template>
	<Teleport to="body">
		<div ref="menu" class="ns-canvas-context-menu" :style="position" role="menu" aria-label="画布操作" @contextmenu.prevent @keydown="onKeydown">
			<template v-for="item in items" :key="item.id">
				<div v-if="item.divided" class="ns-canvas-context-divider" role="separator"></div>
				<button type="button" class="ns-canvas-context-item" :class="{ danger: item.danger }" :disabled="item.disabled" role="menuitem" @click="select(item)">
					<span class="ns-canvas-context-label">{{ item.label }}</span>
					<span v-if="item.shortcut" class="ns-canvas-context-shortcut">{{ item.shortcut }}</span>
				</button>
			</template>
		</div>
	</Teleport>
</template>

<style scoped>
.ns-canvas-context-menu {
  position: fixed;
  z-index: 4000;
  box-sizing: border-box;
  width: 208px;
  max-width: calc(100vw - 16px);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  padding: 6px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: var(--el-box-shadow-light, 0 8px 28px #0002);
  color: var(--el-text-color-primary);
}
.ns-canvas-context-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.ns-canvas-context-item:hover,
.ns-canvas-context-item:focus-visible {
  background: var(--el-fill-color-light);
}
.ns-canvas-context-item.danger {
  color: var(--el-color-danger);
}
.ns-canvas-context-item:disabled {
  background: transparent;
  color: var(--el-text-color-placeholder);
  cursor: not-allowed;
}
.ns-canvas-context-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ns-canvas-context-shortcut {
  flex: none;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
}
.ns-canvas-context-divider {
  height: 1px;
  margin: 5px 0;
  background: var(--el-border-color-light);
}
html.dark .ns-canvas-context-menu {
  background: var(--el-bg-color-overlay, #252d33);
}
</style>
