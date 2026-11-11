<script setup>
import { computed, onBeforeUnmount, onMounted } from "vue";
import { CANVAS_SHORTCUTS } from "../../utils/canvas/shortcuts.js";

const props = defineProps({
	visible: { type: Boolean, default: false },
});

const emit = defineEmits(["close"]);

const groups = computed(() => {
	const map = new Map();
	for (const item of CANVAS_SHORTCUTS) {
		if (!map.has(item.group)) map.set(item.group, []);
		map.get(item.group).push(item);
	}
	return [...map.entries()].map(([group, items]) => ({ group, items }));
});

function onDocumentKeydown(event) {
	if (event.key !== "Escape" || !props.visible) return;
	event.stopPropagation();
	emit("close");
}

onMounted(() => {
	window.addEventListener("keydown", onDocumentKeydown, true);
});

onBeforeUnmount(() => {
	window.removeEventListener("keydown", onDocumentKeydown, true);
});
</script>

<template>
	<Teleport to="body">
		<div v-if="visible" class="ns-canvas-modal-mask" @click.self="emit('close')">
			<div class="ns-canvas-modal" role="dialog" aria-label="快捷键" @click.stop>
				<div class="ns-canvas-modal-head">
					<span class="ns-canvas-modal-title">快捷键</span>
					<button type="button" class="ns-canvas-modal-close" title="关闭" @click="emit('close')">×</button>
				</div>
				<div class="ns-canvas-modal-body">
					<div class="ns-canvas-shortcut-groups">
						<div v-for="group in groups" :key="group.group" class="ns-canvas-shortcut-group">
							<p class="ns-canvas-shortcut-title">{{ group.group }}</p>
							<div v-for="item in group.items" :key="group.group + item.keys" class="ns-canvas-shortcut-row">
								<kbd class="ns-canvas-kbd">{{ item.keys }}</kbd>
								<span class="ns-canvas-shortcut-label">{{ item.label }}</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.ns-canvas-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 3100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
}
.ns-canvas-modal {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 640px;
  max-width: 100%;
  max-height: 82vh;
  overflow: hidden;
  border-radius: 12px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: var(--el-box-shadow-dark);
  color: var(--el-text-color-primary);
}
.ns-canvas-modal-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 0 16px 0 20px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.ns-canvas-modal-title {
  font-size: 15px;
  font-weight: 600;
}
.ns-canvas-modal-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.ns-canvas-modal-close:hover {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}
.ns-canvas-modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 20px;
}
.ns-canvas-shortcut-groups {
  columns: 2;
  column-gap: 28px;
}
.ns-canvas-shortcut-group {
  margin-bottom: 14px;
  break-inside: avoid;
}
.ns-canvas-shortcut-title {
  margin: 0 0 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
}
.ns-canvas-shortcut-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  font-size: 12px;
}
.ns-canvas-kbd {
  flex: none;
  min-width: 28px;
  padding: 1px 6px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-light);
  box-shadow: 0 1px 0 var(--el-border-color-light);
  color: var(--el-text-color-regular);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
}
.ns-canvas-shortcut-label {
  color: var(--el-text-color-regular);
}
html.dark .ns-canvas-modal {
  background: var(--el-bg-color-overlay, #252d33);
}
</style>
