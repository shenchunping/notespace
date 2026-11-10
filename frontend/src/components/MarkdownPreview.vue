<script setup>
import { onBeforeUnmount, onMounted, ref, computed } from "vue";
import { MdPreview } from "md-editor-v3";
import { sanitizeMarkdown } from "../utils/sanitize.js";
import { refreshDiagrams } from "../utils/diagrams.js";
import { normalizePreviewMarkdown } from "../utils/preview-markdown.js";

const props = defineProps({
	modelValue: { type: String, default: "" },
	theme: { type: String, default: "light" },
	editorId: { type: String, default: "markdown-preview" },
});

const normalized = computed(() => normalizePreviewMarkdown(props.modelValue));
const lightbox = ref("");

function handlePreviewClick(event) {
	const target = event.target;
	if (!(target instanceof Element)) return;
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

function handleWindowKeydown(event) {
	if (event.key === "Escape" && lightbox.value) closeLightbox();
}

onMounted(() => window.addEventListener("keydown", handleWindowKeydown));

onBeforeUnmount(() => window.removeEventListener("keydown", handleWindowKeydown));
</script>

<template>
	<div class="markdown-preview-host" @click="handlePreviewClick">
		<MdPreview :theme="theme" :editor-id="editorId" :model-value="normalized" :sanitize="sanitizeMarkdown" @on-html-changed="refreshDiagrams" code-theme="github" preview-theme="github" no-mermaid no-echarts no-img-zoom-in />
	</div>
	<div v-if="lightbox" class="ns-image-lightbox" @click="closeLightbox">
		<img :src="lightbox" alt="" @click.stop />
		<button type="button" class="ns-image-lightbox-close" @click.stop="closeLightbox">×</button>
	</div>
</template>

<style scoped>
.markdown-preview-host {
	display: block;
}
</style>
