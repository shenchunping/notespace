<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { streamChat } from "../../api/ai.js";

const props = defineProps({
	modelValue: { type: Boolean, default: false },
	task: { type: String, default: "" },
	instruction: { type: String, default: "" },
	selection: { type: String, default: "" },
	notePath: { type: String, default: "" },
	noteTitle: { type: String, default: "" },
	providerId: { type: String, default: "" },
	model: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "apply", "open-settings"]);

const isMobile = ref(window.matchMedia("(max-width:800px)").matches);
const mediaQuery = window.matchMedia("(max-width:800px)");
const onMediaChange = (event) => {
	isMobile.value = event.matches;
};

const TASK_OPTIONS = [
	{ value: "proofread", label: "纠错", hint: "检查错别字、漏字和明显语病，保持原文意思不变。" },
	{ value: "punctuation", label: "标点", hint: "修正标点符号用法，保持原意与结构。" },
	{ value: "polish", label: "润色", hint: "在不改变原意的前提下让表达更通顺自然。" },
	{ value: "rewrite", label: "改写", hint: "换一种说法重写，保留核心信息。" },
	{ value: "expand", label: "扩写", hint: "补充细节和衔接，保持原有观点。" },
	{ value: "condense", label: "精简", hint: "压缩冗余表达，保留关键信息。" },
	{ value: "translate", label: "翻译", hint: "在中文与英文之间翻译，保留 Markdown 结构。" },
	{ value: "continue", label: "续写", hint: "延续原文语气与内容继续往下写。" },
];
const NOTE_TASK_LABELS = {
	summary: "摘要",
	outline: "生成大纲",
	todos: "提取待办",
	keypoints: "关键点",
	title: "标题建议",
};

const activeTask = ref(props.task || "");
const result = ref(""),
	error = ref(""),
	busy = ref(false),
	attempted = ref(false),
	stopped = ref(false);
let controller = null;

const taskOption = computed(() => TASK_OPTIONS.find((option) => option.value === activeTask.value) || null);
const taskTitle = computed(() => taskOption.value?.label || NOTE_TASK_LABELS[activeTask.value] || "AI 处理");
const taskHint = computed(() => {
	if (taskOption.value) return taskOption.value.hint;
	if (activeTask.value === "title") return "根据笔记内容给出若干个标题候选，不修改正文。";
	if (activeTask.value) return "基于当前笔记生成结果，可复制或插入到正文。";
	return "选择一种处理方式后开始生成。";
});
const selectionText = computed(() => String(props.selection || "").trim());
const hasResult = computed(() => !!result.value.trim());
const requiresSelection = computed(() => TASK_OPTIONS.some((option) => option.value === activeTask.value));
const defaultMode = computed(() => (requiresSelection.value && selectionText.value && activeTask.value !== "continue" ? "replace" : "insert"));
const canApply = computed(() => hasResult.value && !busy.value);

function stop() {
	if (controller) {
		controller.abort();
		controller = null;
	}
	busy.value = false;
}

async function start() {
	stop();
	result.value = "";
	error.value = "";
	stopped.value = false;
	if (!activeTask.value) return;
	if (!props.providerId || !props.model) {
		error.value = "尚未配置可用的 AI 服务商或模型，请先在设置中添加。";
		return;
	}
	attempted.value = true;
	busy.value = true;
	const activeController = new AbortController();
	controller = activeController;
	try {
		await streamChat(
			{
				mode: "task",
				task: activeTask.value,
				providerId: props.providerId,
				model: props.model,
				notePath: props.notePath,
				selection: requiresSelection.value ? props.selection : "",
				instruction: props.instruction || "",
			},
			{
				signal: activeController.signal,
				onEvent: (event, data) => {
					if (activeController.signal.aborted) return;
					if (event === "delta" && typeof data?.text === "string") result.value += data.text;
					else if (event === "error") error.value = data?.error || "AI 请求失败";
				},
			},
		);
	} catch (err) {
		if (activeController.signal.aborted) stopped.value = true;
		else error.value = err.message || "AI 请求失败";
	} finally {
		busy.value = false;
		if (controller === activeController) controller = null;
	}
}

function close() {
	stop();
	emit("update:modelValue", false);
}

function apply(mode) {
	if (!canApply.value) return;
	emit("apply", { mode, markdown: result.value.trim() });
}

function useSelection() {
	if (!selectionText.value) ElMessage.info("请先在笔记中选中需要处理的文字");
}

function onTaskChange() {
	start();
}

watch(
	() => props.modelValue,
	(open) => {
		if (open) {
			activeTask.value = props.task || "";
			start();
		} else {
			stop();
		}
	},
);

watch(
	() => props.task,
	(value) => {
		if (!props.modelValue) return;
		if ((value || "") === activeTask.value) return;
		activeTask.value = value || "";
		start();
	},
);

mediaQuery.addEventListener("change", onMediaChange);

onBeforeUnmount(() => {
	mediaQuery.removeEventListener("change", onMediaChange);
	stop();
});
</script>

<template>
	<el-dialog :model-value="modelValue" :title="taskTitle" :width="isMobile ? '94%' : '560px'" align-center append-to-body class="ai-action-dialog" :close-on-click-modal="false" @update:model-value="emit('update:modelValue', $event)" @closed="stop">
		<div class="ai-action-body">
			<div v-if="!task" class="ai-action-task">
				<span class="ai-action-task-label">处理方式</span>
				<el-select v-model="activeTask" placeholder="选择处理方式" class="ai-action-task-select" @change="onTaskChange">
					<el-option v-for="option in TASK_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
				</el-select>
			</div>
			<p class="ai-action-hint">{{ taskHint }}</p>
			<div class="ai-action-meta">
				<el-tag v-if="model" size="small" effect="plain">{{ model }}</el-tag>
				<el-tag v-if="noteTitle" size="small" type="info" effect="plain">{{ noteTitle }}</el-tag>
			</div>
			<el-alert v-if="!providerId" class="ai-action-alert" type="warning" :closable="false" show-icon title="尚未配置 AI 服务商">
				<template #default>
					<el-button link type="primary" @click="emit('open-settings')">去设置</el-button>
				</template>
			</el-alert>
			<div class="ai-action-columns">
				<section class="ai-action-pane">
					<header>原文</header>
					<pre v-if="selectionText" class="ai-action-text">{{ selectionText }}</pre>
					<p v-else class="ai-action-placeholder" @click="useSelection">{{ noteTitle ? "未选中文字，将基于当前笔记处理。" : "未选中文字。" }}</p>
				</section>
				<section class="ai-action-pane">
					<header>
						建议
						<span v-if="busy" class="ai-action-blink">生成中…</span>
					</header>
					<pre v-if="result" class="ai-action-text ai-action-text-result">{{ result }}</pre>
					<p v-else-if="busy" class="ai-action-placeholder">正在生成，请稍候…</p>
					<p v-else-if="error" class="ai-action-placeholder ai-action-placeholder-error">{{ error }}</p>
					<p v-else class="ai-action-placeholder">{{ activeTask ? "没有生成内容，可点击重新生成。" : "请选择处理方式。" }}</p>
				</section>
			</div>
			<p v-if="error && hasResult" class="ai-action-error">{{ error }}</p>
			<p v-if="stopped" class="ai-action-stopped">已停止生成。</p>
		</div>
		<template #footer>
			<div class="ai-action-footer">
				<el-button v-if="!busy && attempted" text @click="start">重新生成</el-button>
				<el-button v-if="busy" @click="stop">停止</el-button>
				<div class="ai-action-footer-main">
					<el-button @click="close">放弃</el-button>
					<el-button :disabled="!canApply" @click="apply('copy')">复制</el-button>
					<el-button :type="defaultMode === 'insert' ? 'primary' : undefined" :disabled="!canApply" @click="apply('insert')">插入光标处</el-button>
					<el-button v-if="requiresSelection && selectionText" :type="defaultMode === 'replace' ? 'primary' : undefined" :disabled="!canApply" @click="apply('replace')">替换选区</el-button>
				</div>
			</div>
		</template>
	</el-dialog>
</template>

<style scoped>
.ai-action-body {
	display: flex;
	flex-direction: column;
	gap: 8px;
}
.ai-action-task {
	display: flex;
	align-items: center;
	gap: 10px;
}
.ai-action-task-label {
	font-size: 12px;
	color: var(--el-text-color-secondary);
	flex-shrink: 0;
}
.ai-action-task-select {
	width: 180px;
}
.ai-action-hint {
	margin: 0;
	font-size: 12px;
	color: var(--el-text-color-secondary);
	line-height: 1.6;
}
.ai-action-meta {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
}
.ai-action-alert {
	margin: 2px 0;
}
.ai-action-columns {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	gap: 10px;
	min-height: 160px;
}
.ai-action-pane {
	display: flex;
	flex-direction: column;
	min-width: 0;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	overflow: hidden;
	background: var(--el-bg-color);
}
.ai-action-pane > header {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 10px;
	font-size: 12px;
	font-weight: 600;
	color: var(--el-text-color-regular);
	background: var(--el-fill-color-light);
	border-bottom: 1px solid var(--el-border-color-lighter);
}
.ai-action-blink {
	font-weight: 400;
	font-size: 11px;
	color: var(--el-color-primary);
}
.ai-action-text {
	flex: 1;
	margin: 0;
	padding: 8px 10px;
	min-height: 130px;
	max-height: 46vh;
	overflow: auto;
	font-size: 12px;
	line-height: 1.75;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	color: var(--el-text-color-regular);
	font-family: inherit;
}
.ai-action-text-result {
	color: var(--el-text-color-primary);
}
.ai-action-placeholder {
	margin: 0;
	padding: 10px;
	font-size: 12px;
	line-height: 1.7;
	color: var(--el-text-color-secondary);
}
.ai-action-placeholder-error {
	color: var(--el-color-danger);
}
.ai-action-error {
	margin: 0;
	font-size: 12px;
	color: var(--el-color-danger);
}
.ai-action-stopped {
	margin: 0;
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-action-footer {
	display: flex;
	align-items: center;
	gap: 8px;
	justify-content: space-between;
	flex-wrap: wrap;
}
.ai-action-footer-main {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-left: auto;
	flex-wrap: wrap;
}
@media (max-width: 800px) {
	.ai-action-columns {
		grid-template-columns: minmax(0, 1fr);
	}
	.ai-action-text {
		max-height: 30vh;
	}
	.ai-action-footer-main {
		width: 100%;
		justify-content: flex-end;
	}
}
</style>
