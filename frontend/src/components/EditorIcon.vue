<script setup>
import { computed } from "vue";
import { EDITOR_ICONS } from "../utils/editor-icons.js";

const props = defineProps({
	name: { type: String, required: true },
	size: { type: [Number, String], default: 16 },
});

const icon = computed(() => EDITOR_ICONS[props.name] || null);
</script>

<template>
	<component :is="icon" v-if="icon" class="ns-editor-icon" :size="size" :stroke-width="1.6" aria-hidden="true" />
</template>
