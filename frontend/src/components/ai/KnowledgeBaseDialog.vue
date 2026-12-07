<script setup>
import { computed } from "vue";
import KnowledgeBasePanel from "./KnowledgeBasePanel.vue";

const props = defineProps({
	modelValue: Boolean,
	notes: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue", "open-note"]);

const visible = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});
</script>

<template>
	<el-dialog v-model="visible" title="知识库与令牌" width="min(960px, 96vw)" class="kb-dialog" append-to-body :close-on-click-modal="false">
		<KnowledgeBasePanel :notes="notes" @open-note="emit('open-note', $event)" />
	</el-dialog>
</template>

<style>
.kb-dialog .el-dialog__body {
	max-height: 76vh;
	overflow: auto;
	box-sizing: border-box;
}
@media (max-width: 800px) {
	.kb-dialog .el-dialog__body {
		max-height: 80vh;
	}
}
</style>
