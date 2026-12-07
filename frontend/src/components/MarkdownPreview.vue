<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { MdPreview } from "md-editor-v3";
import { sanitizeMarkdown } from "../utils/sanitize.js";
import { refreshDiagrams } from "../utils/diagrams.js";
import { canvasReadingLabel, decodeBase64, refreshCanvasBlocks } from "../utils/canvas/integration.js";
import { normalizePreviewMarkdown } from "../utils/preview-markdown.js";
import { highlightAnchor, parseReferenceHref, resolveAnchorElement } from "../utils/note-reference.js";
import CanvasPreview from "./canvas/CanvasPreview.vue";

const props = defineProps({
	modelValue: { type: String, default: "" },
	theme: { type: String, default: "light" },
	editorId: { type: String, default: "markdown-preview" },
});
const emit = defineEmits(["open-reference"]);

const normalized = computed(() => normalizePreviewMarkdown(props.modelValue));
const isDark = computed(() => props.theme === "dark");
const rootEl = ref(null);
const lightbox = ref("");
const canvasLightbox = ref(null);

const canvasLightboxHeight = computed(() => Math.max(320, Math.round(window.innerHeight * 0.85) - 44));

function openCanvasLightbox(block) {
	let source = "";
	try {
		source = decodeBase64(block.dataset.canvasSource || "");
	} catch {
		return;
	}
	if (!source) return;
	const kind = block.dataset.canvasKind || "";
	canvasLightbox.value = {
		kind,
		source,
		title: block.dataset.canvasTitle || canvasReadingLabel(kind),
	};
}

function closeCanvasLightbox() {
	canvasLightbox.value = null;
}

async function handleHtmlChanged() {
	await refreshDiagrams();
	refreshCanvasBlocks(document, isDark.value);
}

function handlePreviewClick(event) {
	const target = event.target;
	if (!(target instanceof Element)) return;
	const canvasBlock = target.closest(".ns-canvas");
	if (canvasBlock) {
		const actionButton = target.closest("[data-canvas-action]");
		const action = actionButton?.dataset.canvasAction || "";
		if (action === "fit") {
			refreshCanvasBlocks(document, isDark.value);
			return;
		}
		openCanvasLightbox(canvasBlock);
		return;
	}
	const referenceLink = target.closest("a[href]");
	const reference = referenceLink && parseReferenceHref(referenceLink.getAttribute("href"));
	if (reference) {
		event.preventDefault();
		emit("open-reference", reference);
		return;
	}
	const image = target.closest("img");
	if (!image || image.closest(".katex")) return;
	if (image.closest("a")) return;
	event.preventDefault();
	const src = image.currentSrc || image.getAttribute("src") || "";
	if (src) lightbox.value = src;
}

function closeLightbox() {
	lightbox.value = "";
}

function jumpToAnchor(anchor) {
	const root = rootEl.value;
	if (!root) return { found: false, exact: false };
	const result = resolveAnchorElement(root, anchor);
	if (!result) return { found: false, exact: false };
	result.element.scrollIntoView({ block: "center" });
	highlightAnchor(result.element);
	return { found: true, exact: result.exact };
}

defineExpose({ jumpToAnchor });

function handleWindowKeydown(event) {
	if (event.key !== "Escape") return;
	if (canvasLightbox.value) {
		closeCanvasLightbox();
		return;
	}
	if (lightbox.value) closeLightbox();
}

watch(
	() => props.theme,
	async () => {
		await nextTick();
		refreshCanvasBlocks(document, isDark.value);
	},
);

onMounted(() => window.addEventListener("keydown", handleWindowKeydown));

onBeforeUnmount(() => window.removeEventListener("keydown", handleWindowKeydown));
</script>

<template>
	<div ref="rootEl" class="markdown-preview-host" @click="handlePreviewClick">
		<MdPreview :theme="theme" :editor-id="editorId" :model-value="normalized" :sanitize="sanitizeMarkdown" @on-html-changed="handleHtmlChanged" code-theme="github" preview-theme="github" no-mermaid no-echarts no-img-zoom-in />
	</div>
	<div v-if="lightbox" class="ns-image-lightbox" @click="closeLightbox">
		<img :src="lightbox" alt="" @click.stop />
		<button type="button" class="ns-image-lightbox-close" @click.stop="closeLightbox">×</button>
	</div>
	<div v-if="canvasLightbox" class="ns-canvas-lightbox" @click="closeCanvasLightbox">
		<div class="ns-canvas-lightbox-panel" @click.stop>
			<div class="ns-canvas-lightbox-bar">
				<span>{{ canvasLightbox.title }}</span>
				<button type="button" class="ns-canvas-lightbox-close" title="关闭" aria-label="关闭" @click.stop="closeCanvasLightbox">×</button>
			</div>
			<CanvasPreview :kind="canvasLightbox.kind" :source="canvasLightbox.source" :dark="isDark" :height="canvasLightboxHeight" />
		</div>
	</div>
</template>

<style scoped>
.markdown-preview-host {
	display: block;
}
</style>
