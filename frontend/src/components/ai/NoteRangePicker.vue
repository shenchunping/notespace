<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { api } from "../../api/client.js";
import MarkdownPreview from "../MarkdownPreview.vue";
import { editorTheme } from "../../stores/theme.js";
import { canvasReadingLabel } from "../../utils/canvas/integration.js";
import { referenceKey, referenceTagLabel } from "../../utils/ai-inline.js";

const MAX_PICKED = 20;

const props = defineProps({
	modelValue: { type: Boolean, default: false },
	note: { type: Object, default: null },
	currentPath: { type: String, default: "" },
	existingKeys: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue", "confirm", "cancel"]);

const contentRef = ref(null);
const noteContent = ref("");
const noteTitle = ref("");
const notePath = ref("");
const loading = ref(false);
const error = ref("");
const locked = ref(false);
const canvasNotice = ref("");
const selection = ref({ text: "", prefix: "", suffix: "", headingPath: [] });
const picked = ref([]);
const emitted = ref(false);
let requestSeq = 0;
let canvasObserver = null;
let injectFrame = 0;

const displayTitle = computed(() => noteTitle.value || props.note?.title || basename(props.note?.path) || "笔记");
const resolvedPath = computed(() => notePath.value || props.note?.path || "");
const isCurrent = computed(() => Boolean(resolvedPath.value) && resolvedPath.value === props.currentPath);
const previewReady = computed(() => !loading.value && !locked.value && !error.value);
const canConfirm = computed(() => previewReady.value && Boolean(selection.value.text));
const canPickWhole = computed(() => previewReady.value && !isCurrent.value);
const selectedPreview = computed(() => selection.value.text.replace(/\s+/g, " ").trim().slice(0, 200));
const pickedKeys = computed(() => new Set([...(props.existingKeys || []), ...picked.value.map(referenceKey)]));
const wholePicked = computed(() =>
	isPicked({ kind: "note", noteId: String(props.note?.id || ""), notePath: resolvedPath.value }),
);

function basename(path) {
	return String(path || "").split("/").at(-1).replace(/\.md$/i, "");
}

function clearSelection() {
	selection.value = { text: "", prefix: "", suffix: "", headingPath: [] };
}

function headingPathBefore(range) {
	const root = contentRef.value;
	if (!root) return [];
	const stack = [];
	for (const heading of root.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
		if (range.comparePoint(heading, 0) >= 0) break;
		const level = Number(heading.tagName.slice(1));
		while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
		const text = String(heading.textContent || "").replace(/\s+/g, " ").trim();
		if (text) stack.push({ level, text });
	}
	return stack.map((item) => item.text).slice(-12);
}

function headingPathBeforeElement(element) {
	const root = contentRef.value;
	if (!root || !element) return [];
	try {
		const range = document.createRange();
		range.selectNodeContents(root);
		range.setEndBefore(element);
		return headingPathBefore(range);
	} catch {
		return [];
	}
}

function insideCanvas(node) {
	const element = node?.nodeType === 1 ? node : node?.parentElement;
	return Boolean(element?.closest?.(".ns-canvas"));
}

function updateSelection() {
	const root = contentRef.value;
	const active = typeof window !== "undefined" ? window.getSelection() : null;
	if (!root || !active || !active.rangeCount) return clearSelection();
	const range = active.getRangeAt(0);
	if (
		active.isCollapsed ||
		!root.contains(range.startContainer) ||
		!root.contains(range.endContainer) ||
		!root.contains(range.commonAncestorContainer)
	)
		return clearSelection();
	if (insideCanvas(range.commonAncestorContainer) || insideCanvas(range.startContainer) || insideCanvas(range.endContainer)) {
		clearSelection();
		canvasNotice.value = "画板请点击「引用此画板」整体引用，不支持拖选画板内部文字。";
		return;
	}
	canvasNotice.value = "";
	const text = active.toString();
	if (!text.trim()) return clearSelection();
	let prefix = "";
	let suffix = "";
	try {
		const before = document.createRange();
		before.selectNodeContents(root);
		before.setEnd(range.startContainer, range.startOffset);
		prefix = before.toString().replace(/\s+/g, " ").trim().slice(-160);
		const after = document.createRange();
		after.selectNodeContents(root);
		after.setStart(range.endContainer, range.endOffset);
		suffix = after.toString().replace(/\s+/g, " ").trim().slice(0, 160);
	} catch {
		prefix = "";
		suffix = "";
	}
	selection.value = { text: text.trim(), prefix, suffix, headingPath: headingPathBefore(range) };
}

async function load() {
	requestSeq += 1;
	const seq = requestSeq;
	clearSelection();
	canvasNotice.value = "";
	noteContent.value = "";
	noteTitle.value = "";
	notePath.value = "";
	error.value = "";
	locked.value = false;
	const note = props.note;
	if (!note?.path) {
		error.value = "没有可引用的笔记";
		return;
	}
	noteTitle.value = note.title || basename(note.path);
	if (note.locked) {
		locked.value = true;
		error.value = "该笔记已加锁，无法引用，请先在主界面解锁";
		return;
	}
	loading.value = true;
	try {
		const result = await api(`/note?path=${encodeURIComponent(note.path)}`);
		if (seq !== requestSeq) return;
		noteContent.value = result?.content || "";
		noteTitle.value = result?.title || note.title || basename(note.path);
		notePath.value = result?.path || note.path;
		await nextTick();
	} catch (caught) {
		if (seq !== requestSeq) return;
		if (caught?.status === 423 || caught?.code === "LOCKED") {
			locked.value = true;
			error.value = "该笔记已加锁，无法引用，请先在主界面解锁";
		} else if (caught?.status === 404 || caught?.code === "ENOENT") {
			error.value = "笔记不存在或已在回收站，无法引用";
		} else if (caught?.status === 403) {
			error.value = "没有访问权限，无法引用";
		} else {
			error.value = caught?.message || "读取笔记失败";
		}
	} finally {
		if (seq === requestSeq) loading.value = false;
	}
}

function close() {
	emit("update:modelValue", false);
}

function referenceBase() {
	return {
		noteId: String(props.note?.id || ""),
		notePath: resolvedPath.value,
		title: displayTitle.value,
	};
}

function pushPick(reference) {
	if (!reference) return false;
	const key = referenceKey(reference);
	if (pickedKeys.value.has(key)) {
		ElMessage.info("该引用已添加");
		return false;
	}
	if (picked.value.length >= MAX_PICKED) {
		ElMessage.warning(`最多添加 ${MAX_PICKED} 条引用`);
		return false;
	}
	picked.value = [...picked.value, reference];
	return true;
}

function removePicked(key) {
	picked.value = picked.value.filter((item) => referenceKey(item) !== key);
}

function isPicked(reference) {
	return pickedKeys.value.has(referenceKey(reference));
}

function canvasIndexOf(block) {
	const root = contentRef.value;
	if (!root || !block) return -1;
	return [...root.querySelectorAll(".ns-canvas")].indexOf(block);
}

function addWhole() {
	if (!canPickWhole.value) return;
	pushPick({ kind: "note", ...referenceBase(), label: "整篇" });
}

function addRange() {
	if (!canConfirm.value) return;
	const quote = selection.value.text;
	const added = pushPick({
		kind: "range",
		...referenceBase(),
		quote,
		prefix: selection.value.prefix,
		suffix: selection.value.suffix,
		headingPath: selection.value.headingPath,
		label: `${displayTitle.value} · ${quote.replace(/\s+/g, " ").trim().slice(0, 32)}`,
	});
	if (added) clearSelection();
}

function canvasTitleOf(block) {
	const datasetTitle = String(block?.dataset?.canvasTitle || "").trim();
	if (datasetTitle) return datasetTitle;
	const barTitle = String(block?.querySelector(".ns-canvas-kind")?.textContent || "").trim();
	if (barTitle) return barTitle;
	return canvasReadingLabel(block?.dataset?.canvasKind || "") || "画板";
}

function addCanvas(block) {
	const canvasIndex = canvasIndexOf(block);
	if (canvasIndex < 0) return;
	pushPick({
		kind: "canvas",
		...referenceBase(),
		canvasIndex,
		headingPath: headingPathBeforeElement(block),
		label: canvasTitleOf(block),
	});
}

function updateCanvasButtonStates() {
	const root = contentRef.value;
	if (!root) return;
	root.querySelectorAll(".ns-canvas").forEach((block) => {
		const button = block.querySelector(".note-range-canvas-ref");
		if (!button) return;
		const canvasIndex = canvasIndexOf(block);
		const already =
			canvasIndex >= 0 &&
			isPicked({
				kind: "canvas",
				noteId: String(props.note?.id || ""),
				notePath: resolvedPath.value,
				canvasIndex,
			});
		if (already) {
			button.textContent = "已添加";
			button.disabled = true;
			button.classList.add("is-added");
		} else {
			button.textContent = "引用此画板";
			button.disabled = false;
			button.classList.remove("is-added");
		}
	});
}

function finishPicking() {
	if (!picked.value.length) return;
	emitted.value = true;
	emit(
		"confirm",
		picked.value.map((item) => ({ ...item })),
	);
	close();
}

function cancelPicking() {
	emitted.value = true;
	emit("cancel");
	close();
}

function injectCanvasButtons() {
	const root = contentRef.value;
	if (!root) return;
	root.querySelectorAll(".ns-canvas").forEach((block) => {
		if (block.querySelector(".note-range-canvas-ref")) return;
		const button = document.createElement("button");
		button.type = "button";
		button.className = "note-range-canvas-ref";
		button.textContent = "引用此画板";
		button.setAttribute("title", "引用整个画板");
		button.setAttribute("aria-label", "引用此画板");
		const actions = block.querySelector(".ns-canvas-actions");
		if (actions) actions.insertBefore(button, actions.firstChild);
		else block.appendChild(button);
	});
	updateCanvasButtonStates();
}

function scheduleInjectCanvas() {
	if (injectFrame) return;
	injectFrame = requestAnimationFrame(() => {
		injectFrame = 0;
		injectCanvasButtons();
	});
}

function disconnectCanvasObserver() {
	canvasObserver?.disconnect();
	canvasObserver = null;
	if (injectFrame) cancelAnimationFrame(injectFrame);
	injectFrame = 0;
}

function observeCanvas() {
	const root = contentRef.value;
	disconnectCanvasObserver();
	if (!root) return;
	if (typeof MutationObserver !== "undefined") {
		canvasObserver = new MutationObserver(scheduleInjectCanvas);
		canvasObserver.observe(root, { childList: true, subtree: true });
	}
	injectCanvasButtons();
}

function handleContentClick(event) {
	const target = event.target instanceof Element ? event.target : null;
	const block = target?.closest?.(".ns-canvas");
	if (!block) return;
	event.preventDefault();
	event.stopPropagation();
	if (target.closest(".note-range-canvas-ref")) addCanvas(block);
}

function reset() {
	requestSeq += 1;
	clearSelection();
	canvasNotice.value = "";
	disconnectCanvasObserver();
	noteContent.value = "";
	noteTitle.value = "";
	notePath.value = "";
	loading.value = false;
	error.value = "";
	locked.value = false;
	picked.value = [];
	emitted.value = false;
}

function handleSelectionChange() {
	const active = typeof window !== "undefined" ? window.getSelection() : null;
	if (!active || !active.rangeCount || active.isCollapsed || !contentRef.value) return;
	const range = active.getRangeAt(0);
	if (!contentRef.value.contains(range.commonAncestorContainer)) return;
	updateSelection();
}

let wasOpen = false;
watch(
	() => props.modelValue,
	(open) => {
		if (open) {
			wasOpen = true;
			picked.value = [];
			emitted.value = false;
			document.addEventListener("selectionchange", handleSelectionChange);
			void load();
		} else {
			document.removeEventListener("selectionchange", handleSelectionChange);
			if (wasOpen && !emitted.value) emit("cancel");
			wasOpen = false;
			reset();
		}
	},
	{ immediate: true },
);

watch(noteContent, async () => {
	await nextTick();
	if (props.modelValue) observeCanvas();
});

watch(picked, () => {
	void nextTick(updateCanvasButtonStates);
});

onBeforeUnmount(() => {
	document.removeEventListener("selectionchange", handleSelectionChange);
	disconnectCanvasObserver();
});
</script>

<template>
	<el-dialog :model-value="modelValue" title="引用笔记内容" width="min(860px, 94vw)" append-to-body destroy-on-close @update:model-value="emit('update:modelValue', $event)" @closed="reset">
		<div class="note-range-picker">
			<div class="note-range-head">
				<div class="note-range-title">
					<strong>{{ displayTitle }}</strong>
					<span>{{ resolvedPath }}</span>
				</div>
				<el-button size="small" type="primary" plain :disabled="!canPickWhole || wholePicked" @click="addWhole">{{ wholePicked ? "已添加整篇" : isCurrent ? "当前笔记" : "引用整篇" }}</el-button>
			</div>
			<p v-if="isCurrent" class="note-range-hint">当前笔记已在上下文中，可拖选正文引用具体文字。</p>
			<el-alert v-if="error" :title="error" :type="locked ? 'warning' : 'error'" :closable="false" show-icon />
			<div v-else v-loading="loading" class="note-range-scroll">
				<div ref="contentRef" class="note-range-content" tabindex="0" @click.capture="handleContentClick" @mouseup="updateSelection" @keyup="updateSelection" @touchend="updateSelection">
					<MarkdownPreview :theme="editorTheme" editor-id="ai-range-preview" :model-value="noteContent" />
				</div>
			</div>
			<p v-if="canvasNotice" class="note-range-canvas-notice">{{ canvasNotice }}</p>
			<div class="note-range-footer">
				<div class="note-range-preview">
					<template v-if="selection.text"><span class="note-range-preview-label">已选 {{ selection.text.length }} 字</span> <p class="note-range-preview-text">{{ selectedPreview }}</p></template>
					<p v-else class="note-range-preview-empty">用鼠标或光标拖选正文中的任意文字，支持半段与跨段落；画板请点击「引用此画板」整体引用。</p>
				</div>
				<div class="note-range-actions">
					<el-button type="primary" :disabled="!canConfirm" @click="addRange">引用选中文字</el-button>
				</div>
			</div>
			<div class="note-range-picked">
				<div class="note-range-picked-head">已添加 {{ picked.length }} 条</div>
				<div v-if="picked.length" class="note-range-picked-list">
					<span v-for="item in picked" :key="referenceKey(item)" class="note-range-picked-chip">
						{{ referenceTagLabel(item) }}
						<button type="button" class="note-range-picked-remove" aria-label="移除" @click="removePicked(referenceKey(item))">×</button>
					</span>
				</div>
				<p v-else class="note-range-picked-empty">还没有添加引用，可连续选择文字片段、画板或整篇后点「完成」。</p>
				<div class="note-range-picked-actions">
					<el-button @click="cancelPicking">取消</el-button>
					<el-button type="primary" :disabled="!picked.length" @click="finishPicking">完成（{{ picked.length }}）</el-button>
				</div>
			</div>
		</div>
	</el-dialog>
</template>

<style scoped>
.note-range-picker {
	display: flex;
	flex-direction: column;
	gap: 10px;
	min-height: 320px;
}
.note-range-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding-bottom: 8px;
	border-bottom: 1px solid var(--el-border-color-lighter);
}
.note-range-title {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}
.note-range-title strong {
	font-size: 14px;
}
.note-range-title span {
	font-size: 11px;
	color: var(--el-text-color-secondary);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.note-range-hint {
	margin: 0;
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.note-range-scroll {
	max-height: 52vh;
	overflow: auto;
	padding: 4px 10px;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	background: var(--el-bg-color);
}
.note-range-content {
	min-height: 240px;
	user-select: text;
}
.note-range-content:focus {
	outline: none;
}
.note-range-content :deep(.md-editor-preview-wrapper),
.note-range-content :deep(.md-editor-preview) {
	padding: 0;
	background: transparent;
}
.note-range-content :deep(.md-editor-preview) {
	font-size: 13px;
	line-height: 1.8;
}
.note-range-content :deep(.note-range-canvas-ref) {
	height: 24px;
	padding: 2px 6px;
	border: 1px solid var(--el-color-primary-light-5);
	border-radius: 6px;
	background: var(--el-color-primary-light-9);
	color: var(--el-color-primary);
	font-size: 11px;
	line-height: 1;
	white-space: nowrap;
	cursor: pointer;
}
.note-range-content :deep(.note-range-canvas-ref:hover) {
	background: var(--el-color-primary-light-8);
}
.note-range-content :deep(.note-range-canvas-ref.is-added) {
	background: var(--el-fill-color);
	color: var(--el-text-color-secondary);
	border-color: var(--el-border-color);
	cursor: default;
}
.note-range-canvas-notice {
	margin: 0;
	font-size: 11px;
	color: var(--el-color-warning);
}
.note-range-footer {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 16px;
	padding-top: 4px;
}
.note-range-preview {
	flex: 1;
	min-width: 0;
}
.note-range-preview-label {
	font-size: 11px;
	color: var(--el-color-primary);
}
.note-range-preview-text,
.note-range-preview-empty {
	margin: 2px 0 0;
	font-size: 12px;
	line-height: 1.6;
	color: var(--el-text-color-regular);
	overflow-wrap: anywhere;
}
.note-range-preview-text {
	max-height: 96px;
	overflow: auto;
	white-space: pre-wrap;
}
.note-range-preview-empty {
	color: var(--el-text-color-secondary);
}
.note-range-actions {
	display: flex;
	gap: 8px;
	flex-shrink: 0;
}
.note-range-picked {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding-top: 10px;
	border-top: 1px solid var(--el-border-color-lighter);
}
.note-range-picked-head {
	font-size: 12px;
	font-weight: 600;
	color: var(--el-text-color-regular);
}
.note-range-picked-list {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}
.note-range-picked-chip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	max-width: 100%;
	padding: 2px 6px 2px 8px;
	border-radius: 6px;
	background: var(--el-color-primary-light-9);
	color: var(--el-color-primary-dark-2);
	font-size: 11px;
	line-height: 1.6;
}
.note-range-picked-remove {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 16px;
	height: 16px;
	border: none;
	border-radius: 50%;
	background: transparent;
	color: var(--el-color-primary-dark-2);
	font-size: 14px;
	line-height: 1;
	cursor: pointer;
}
.note-range-picked-remove:hover {
	background: var(--el-color-primary-light-7);
}
.note-range-picked-empty {
	margin: 0;
	font-size: 12px;
	color: var(--el-text-color-secondary);
}
.note-range-picked-actions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
}
@media (max-width: 800px) {
	.note-range-scroll {
		max-height: 46vh;
	}
	.note-range-footer {
		flex-direction: column;
		align-items: stretch;
	}
	.note-range-actions {
		justify-content: flex-end;
	}
}
</style>
