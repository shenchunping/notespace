<script setup>
import { computed } from "vue";
import { MdPreview } from "md-editor-v3";
import { sanitizeMarkdown } from "../utils/sanitize.js";
import { refreshPlantUml } from "../utils/plantuml.js";
import { normalizePreviewMarkdown } from "../utils/preview-markdown.js";

const props = defineProps({
	modelValue: { type: String, default: "" },
	theme: { type: String, default: "light" },
	editorId: { type: String, default: "markdown-preview" },
});

const normalized = computed(() => normalizePreviewMarkdown(props.modelValue));
</script>

<template>
	<MdPreview :theme="theme" :editor-id="editorId" :model-value="normalized" :sanitize="sanitizeMarkdown" @on-html-changed="refreshPlantUml" code-theme="github" preview-theme="github" no-mermaid no-katex no-echarts />
</template>
