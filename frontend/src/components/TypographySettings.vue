<script setup>
import { reactive, ref, watch } from "vue";
import {
  globalTypography,
  readNoteTypography,
  resetTypography,
  saveTypography,
} from "../stores/typography.js";

const props = defineProps({ modelValue: Boolean, notePath: String });
const emit = defineEmits(["update:modelValue", "applied"]);

const scope = ref("global");
const form = reactive({ ...globalTypography });

const fontOptions = [
  { value: "sans", label: "默认" },
  { value: "serif", label: "宋体" },
  { value: "kai", label: "楷体" },
  { value: "mono", label: "等宽" },
];
const widthOptions = [680, 780, 900, 1040];

function loadCurrent() {
  const value = scope.value === "note" && props.notePath
    ? readNoteTypography(props.notePath)
    : globalTypography;
  Object.assign(form, value);
}

function close() {
  emit("update:modelValue", false);
}

function handleSave() {
  saveTypography(scope.value, props.notePath, form);
  emit("applied", { scope: scope.value, path: scope.value === "note" ? props.notePath : "" });
  close();
}

function handleReset() {
  resetTypography(scope.value, props.notePath);
  loadCurrent();
}

watch(() => props.modelValue, (open) => {
  if (!open) return;
  if (scope.value === "note" && !props.notePath) scope.value = "global";
  loadCurrent();
});

watch(scope, () => {
  if (props.modelValue) loadCurrent();
});
</script>

<template>
	<el-dialog title="排版设置" width="520px" :model-value="modelValue" append-to-body @update:model-value="emit('update:modelValue', $event)">
		<div class="typography-form">
			<div class="typography-row">
				<span class="typography-label">作用域</span>
				<el-radio-group v-model="scope">
					<el-radio-button value="global">全局</el-radio-button>
					<el-radio-button value="note" :disabled="!notePath">当前笔记</el-radio-button>
				</el-radio-group>
			</div>
			<div class="typography-row">
				<span class="typography-label">字体</span>
				<el-select v-model="form.fontFamily" class="typography-select">
					<el-option v-for="item in fontOptions" :key="item.value" :label="item.label" :value="item.value" />
				</el-select>
			</div>
			<div class="typography-row">
				<span class="typography-label">字号</span>
				<el-slider v-model="form.fontSize" :min="14" :max="20" :step="1" :show-tooltip="false" />
				<span class="typography-value">{{ form.fontSize }} px</span>
			</div>
			<div class="typography-row">
				<span class="typography-label">行距</span>
				<el-slider v-model="form.lineHeight" :min="1.4" :max="2.4" :step="0.1" :show-tooltip="false" />
				<span class="typography-value">{{ form.lineHeight.toFixed(1) }}</span>
			</div>
			<div class="typography-row">
				<span class="typography-label">段距</span>
				<el-slider v-model="form.paragraphGap" :min="0.4" :max="1.6" :step="0.1" :show-tooltip="false" />
				<span class="typography-value">{{ form.paragraphGap.toFixed(1) }} em</span>
			</div>
			<div class="typography-row">
				<span class="typography-label">页宽</span>
				<el-select v-model="form.pageWidth" class="typography-select">
					<el-option v-for="width in widthOptions" :key="width" :label="`${width} px`" :value="width" />
				</el-select>
			</div>
		</div>
		<template #footer>
			<div class="typography-footer">
				<el-button text @click="handleReset">恢复默认</el-button>
				<div class="typography-footer-actions">
					<el-button @click="close">取消</el-button>
					<el-button type="primary" @click="handleSave">保存</el-button>
				</div>
			</div>
		</template>
	</el-dialog>
</template>

<style scoped>
.typography-form {
	display: flex;
	flex-direction: column;
	gap: 14px;
}
.typography-row {
	display: grid;
	grid-template-columns: 52px minmax(0, 1fr) 64px;
	align-items: center;
	gap: 10px;
	min-height: 32px;
}
.typography-label {
	font-size: 13px;
	color: var(--el-text-color-regular);
}
.typography-select {
	width: 140px;
}
.typography-row .el-slider {
	min-width: 0;
}
.typography-value {
	font-size: 12px;
	color: var(--el-text-color-secondary);
	text-align: right;
	white-space: nowrap;
	font-variant-numeric: tabular-nums;
}
.typography-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
}
.typography-footer-actions {
	display: flex;
	align-items: center;
	gap: 8px;
}
.typography-footer-actions .el-button + .el-button {
	margin-left: 0;
}
</style>
