<script setup>
import { computed, onBeforeUnmount, onMounted } from "vue";
import { renderCanvasSvg, svgToDataUrl } from "../../utils/canvas/render.js";
import { canvasTemplates } from "../../utils/canvas/templates.js";

const props = defineProps({
	kind: { type: String, default: "board" },
	visible: { type: Boolean, default: false },
});

const emit = defineEmits(["pick", "close"]);

const cards = computed(() => {
	if (!props.visible) return [];
	return canvasTemplates(props.kind).map(template => {
		let thumb = "";
		try {
			thumb = svgToDataUrl(renderCanvasSvg(props.kind, template.create(), { background: true, padding: 20, width: 300, height: 160 }));
		} catch (error) {
			thumb = "";
		}
		return { id: template.id, label: template.label, description: template.description, thumb };
	});
});

function choose(card) {
	emit("pick", card.id);
	emit("close");
}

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
			<div class="ns-canvas-modal" role="dialog" aria-label="选择模板" @click.stop>
				<div class="ns-canvas-modal-head">
					<span class="ns-canvas-modal-title">选择模板</span>
					<button type="button" class="ns-canvas-modal-close" title="关闭" @click="emit('close')">×</button>
				</div>
				<div class="ns-canvas-modal-body">
					<div class="ns-canvas-template-grid">
						<button v-for="card in cards" :key="card.id" type="button" class="ns-canvas-template-card" @click="choose(card)"><span class="ns-canvas-template-thumb"><img v-if="card.thumb" :src="card.thumb" :alt="card.label" /></span> <span class="ns-canvas-template-info"><span class="ns-canvas-template-label">{{ card.label }}</span> <span class="ns-canvas-template-desc">{{ card.description }}</span></span></button>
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
  width: 720px;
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
.ns-canvas-template-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.ns-canvas-template-card {
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color, #fff);
  color: var(--el-text-color-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.ns-canvas-template-card:hover {
  border-color: rgba(51, 112, 255, 0.6);
  box-shadow: 0 4px 14px rgba(31, 35, 41, 0.1);
}
.ns-canvas-template-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 132px;
  padding: 6px;
  overflow: hidden;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: #f7f8fa;
}
.ns-canvas-template-thumb img {
  display: block;
  max-width: 100%;
  max-height: 120px;
  object-fit: contain;
}
.ns-canvas-template-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px 10px;
}
.ns-canvas-template-label {
  font-size: 13px;
  font-weight: 600;
}
.ns-canvas-template-desc {
  overflow: hidden;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
html.dark .ns-canvas-modal {
  background: var(--el-bg-color-overlay, #252d33);
}
html.dark .ns-canvas-template-thumb {
  background: #1b1e24;
}
</style>
