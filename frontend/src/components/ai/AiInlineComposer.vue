<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { referenceTagLabel } from "../../utils/ai-inline.js";
import { hideReferencePreview, hideReferencePreviewNow, showReferencePreview } from "../../utils/reference-preview.js";

const props = defineProps({
	modelValue: { type: String, default: "" },
	disabled: { type: Boolean, default: false },
	placeholder: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "input", "keydown", "focus", "blur", "remove-tag"]);

const editorRef = ref(null);
const placeholderVisible = ref(true);
let segments = [];
let tagSeq = 0;
let caret = 0;
let composing = false;

function appendText(list, value) {
	if (!value) return;
	const last = list.at(-1);
	if (last?.type === "text") last.text += value;
	else list.push({ type: "text", text: value });
}

function mergeTextSegments(list) {
	const next = [];
	for (const segment of list) {
		if (segment.type === "text") {
			if (!segment.text) continue;
			const last = next.at(-1);
			if (last?.type === "text") last.text += segment.text;
			else next.push(segment);
		} else {
			next.push(segment);
		}
	}
	return next;
}

function readDom() {
	const list = [];
	const walk = (node) => {
		for (const child of node.childNodes) {
			if (child.nodeType === 3) {
				appendText(list, child.nodeValue || "");
				continue;
			}
			if (child.nodeType !== 1) continue;
			if (child.classList?.contains("ai-inline-tag")) {
				const found = segments.find((segment) => segment.id === child.dataset.tagId);
				if (found) list.push(found);
				continue;
			}
			if (child.tagName === "BR") {
				appendText(list, "\n");
				continue;
			}
			if (child.tagName === "DIV" || child.tagName === "P") {
				const last = list.at(-1);
				if (last && (last.type !== "text" || !last.text.endsWith("\n"))) appendText(list, "\n");
				walk(child);
				continue;
			}
			walk(child);
		}
	};
	const root = editorRef.value;
	if (root) walk(root);
	return mergeTextSegments(list);
}

function syncSegments() {
	const previous = segments;
	const next = readDom();
	segments = next;
	const remaining = new Set(next.filter((segment) => segment.type !== "text").map((segment) => segment.id));
	for (const segment of previous) {
		if (segment.type === "text" || remaining.has(segment.id)) continue;
		emit("remove-tag", segment);
	}
	return segments;
}

function getText() {
	return segments
		.filter((segment) => segment.type === "text")
		.map((segment) => segment.text)
		.join("");
}

function updateEmptyState() {
	const hasTag = segments.some((segment) => segment.type !== "text");
	const hasText = segments.some((segment) => segment.type === "text" && segment.text.trim());
	placeholderVisible.value = !hasTag && !hasText;
}

function emitText() {
	const text = getText();
	emit("update:modelValue", text);
	return text;
}

function appendTextNode(parent, text) {
	const lines = String(text).split("\n");
	lines.forEach((line, index) => {
		if (index > 0) parent.appendChild(document.createElement("br"));
		if (line) parent.appendChild(document.createTextNode(line));
	});
}

function createTag(segment) {
	const tag = document.createElement("span");
	tag.className = segment.type === "spec" ? "ai-inline-tag ai-inline-spec-tag" : "ai-inline-tag";
	tag.contentEditable = "false";
	tag.dataset.tagId = segment.id;
	tag.dataset.tagType = segment.type;
	const label = document.createElement("span");
	label.className = "ai-inline-tag-label";
	label.textContent = segment.type === "spec" ? "Spec 自主执行" : referenceTagLabel(segment.reference);
	tag.appendChild(label);
	const remove = document.createElement("button");
	remove.type = "button";
	remove.className = "ai-inline-tag-remove";
	remove.contentEditable = "false";
	remove.setAttribute("aria-label", segment.type === "spec" ? "移除 Spec 标签" : "移除引用标签");
	remove.textContent = "×";
	remove.addEventListener("mousedown", (event) => {
		event.preventDefault();
		event.stopPropagation();
	});
	remove.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		removeTag(segment.id);
	});
	tag.appendChild(remove);
	if (segment.type === "reference") {
		tag.addEventListener("mouseenter", () => showReferencePreview(segment.reference, tag));
		tag.addEventListener("mouseleave", () => hideReferencePreview());
	}
	return tag;
}

function render(offset) {
	hideReferencePreviewNow();
	const root = editorRef.value;
	if (!root) return;
	root.innerHTML = "";
	for (const segment of segments) {
		if (segment.type === "text") appendTextNode(root, segment.text);
		else root.appendChild(createTag(segment));
	}
	updateEmptyState();
	if (typeof offset === "number") setCaretByOffset(offset);
}

function fragmentLength(node) {
	let total = 0;
	for (const child of node.childNodes) {
		if (child.nodeType === 3) {
			total += child.nodeValue.length;
		} else if (child.nodeType === 1) {
			if (child.classList?.contains("ai-inline-tag")) continue;
			if (child.tagName === "BR") total += 1;
			else total += fragmentLength(child);
		}
	}
	return total;
}

function selectionOffsets() {
	const root = editorRef.value;
	const active = typeof window !== "undefined" ? window.getSelection() : null;
	if (!root || !active?.rangeCount || !root.contains(active.anchorNode) || !root.contains(active.focusNode)) return null;
	const range = document.createRange();
	range.selectNodeContents(root);
	range.setEnd(active.anchorNode, active.anchorOffset);
	const first = fragmentLength(range.cloneContents());
	range.setEnd(active.focusNode, active.focusOffset);
	const second = fragmentLength(range.cloneContents());
	return { start: Math.min(first, second), end: Math.max(first, second) };
}

function getCaretOffset() {
	const offsets = selectionOffsets();
	if (offsets) caret = offsets.end;
	return caret;
}

function setCaretByOffset(offset) {
	const root = editorRef.value;
	if (!root) return;
	let remaining = Math.max(0, offset);
	let placed = false;
	const range = document.createRange();
	const walk = (node) => {
		for (const child of node.childNodes) {
			if (placed) return;
			if (child.nodeType === 3) {
				const length = child.nodeValue.length;
				if (remaining <= length) {
					range.setStart(child, remaining);
					placed = true;
					return;
				}
				remaining -= length;
				continue;
			}
			if (child.nodeType !== 1) continue;
			if (child.classList?.contains("ai-inline-tag")) continue;
			if (child.tagName === "BR") {
				if (remaining <= 0) {
					range.setStart(child, 0);
					placed = true;
					return;
				}
				remaining -= 1;
				continue;
			}
			walk(child);
		}
	};
	walk(root);
	if (!placed) {
		range.selectNodeContents(root);
		range.collapse(false);
	}
	range.collapse(true);
	const active = typeof window !== "undefined" ? window.getSelection() : null;
	active?.removeAllRanges();
	active?.addRange(range);
	caret = Math.max(0, offset);
}

function setCaretAfterTag(id) {
	const root = editorRef.value;
	if (!root) return;
	const tag = [...root.querySelectorAll(".ai-inline-tag")].find((item) => item.dataset.tagId === id);
	if (!tag) return;
	const range = document.createRange();
	range.setStartAfter(tag);
	range.collapse(true);
	const active = typeof window !== "undefined" ? window.getSelection() : null;
	active?.removeAllRanges();
	active?.addRange(range);
	root.focus({ preventScroll: true });
}

function insertSegmentAt(list, offset, segment) {
	let remaining = Math.max(0, offset);
	const next = [];
	let inserted = false;
	for (const item of list) {
		if (item.type === "text") {
			if (inserted) {
				next.push(item);
				continue;
			}
			if (remaining > item.text.length) {
				next.push(item);
				remaining -= item.text.length;
				continue;
			}
			const before = item.text.slice(0, remaining);
			const after = item.text.slice(remaining);
			if (before) next.push({ type: "text", text: before });
			next.push(segment);
			if (after) next.push({ type: "text", text: after });
			inserted = true;
			remaining = 0;
		} else {
			if (!inserted && remaining === 0) {
				next.push(segment);
				inserted = true;
			}
			next.push(item);
		}
	}
	if (!inserted) next.push(segment);
	return mergeTextSegments(next);
}

function removeRange(list, start, end) {
	let position = 0;
	const next = [];
	for (const item of list) {
		if (item.type !== "text") {
			next.push(item);
			continue;
		}
		const from = position;
		const to = position + item.text.length;
		position = to;
		const cutStart = Math.max(start, from);
		const cutEnd = Math.min(end, to);
		if (cutStart >= cutEnd) {
			next.push(item);
			continue;
		}
		const before = item.text.slice(0, cutStart - from);
		const after = item.text.slice(cutEnd - from);
		if (before) next.push({ type: "text", text: before });
		if (after) next.push({ type: "text", text: after });
	}
	return mergeTextSegments(next);
}

function insertReference(reference) {
	if (!reference || props.disabled) return false;
	const offset = getCaretOffset();
	syncSegments();
	const segment = { type: "reference", id: `tag-${++tagSeq}`, reference };
	segments = insertSegmentAt(segments, offset, segment);
	render(offset);
	setCaretAfterTag(segment.id);
	emitText();
	return true;
}

function insertSpec() {
	if (props.disabled) return false;
	const offset = getCaretOffset();
	syncSegments();
	if (segments.some((segment) => segment.type === "spec")) {
		focus();
		return false;
	}
	const segment = { type: "spec", id: `tag-${++tagSeq}` };
	segments = insertSegmentAt(segments, offset, segment);
	render(offset);
	setCaretAfterTag(segment.id);
	emitText();
	return true;
}

function removeTag(id) {
	syncSegments();
	let offset = 0;
	let index = -1;
	for (let cursor = 0; cursor < segments.length; cursor += 1) {
		const segment = segments[cursor];
		if (segment.id === id) {
			index = cursor;
			break;
		}
		if (segment.type === "text") offset += segment.text.length;
	}
	if (index === -1) return;
	const [removed] = segments.splice(index, 1);
	render(offset);
	emit("remove-tag", removed);
	emitText();
}

function removeTextRange(start, end) {
	const from = Math.max(0, Number(start) || 0);
	const to = Math.max(from, Number(end) || 0);
	syncSegments();
	segments = removeRange(segments, from, to);
	render(from);
	emitText();
}

function insertPlainText(text) {
	const value = String(text || "");
	if (!value || props.disabled) return;
	const offsets = selectionOffsets() || { start: caret, end: caret };
	syncSegments();
	let next = offsets.end > offsets.start ? removeRange(segments, offsets.start, offsets.end) : segments;
	next = insertSegmentAt(next, offsets.start, { type: "text", text: value });
	segments = next;
	render(offsets.start + value.length);
	emitText();
}

function reset() {
	hideReferencePreviewNow();
	segments = [];
	caret = 0;
	if (editorRef.value) editorRef.value.innerHTML = "";
	updateEmptyState();
	emit("update:modelValue", "");
}

function focus() {
	const root = editorRef.value;
	if (!root) return;
	const active = typeof window !== "undefined" ? window.getSelection() : null;
	if (active?.rangeCount && root.contains(active.anchorNode)) {
		root.focus({ preventScroll: true });
		return;
	}
	root.focus({ preventScroll: true });
	if (!getText() && !segments.some((segment) => segment.type !== "text")) return;
	setCaretByOffset(caret);
}

function adjacentTag(key) {
	const root = editorRef.value;
	const active = typeof window !== "undefined" ? window.getSelection() : null;
	if (!root || !active?.rangeCount || !active.isCollapsed) return null;
	let node = active.anchorNode;
	let offset = active.anchorOffset;
	if (!root.contains(node)) return null;
	const previousTag = (start) => {
		let sibling = start;
		while (sibling && sibling.nodeType === 3 && !sibling.nodeValue) sibling = sibling.previousSibling;
		return sibling?.nodeType === 1 && sibling.classList?.contains("ai-inline-tag") ? sibling : null;
	};
	const nextTag = (start) => {
		let sibling = start;
		while (sibling && sibling.nodeType === 3 && !sibling.nodeValue) sibling = sibling.nextSibling;
		return sibling?.nodeType === 1 && sibling.classList?.contains("ai-inline-tag") ? sibling : null;
	};
	if (key === "Backspace") {
		if (node.nodeType === 3) {
			if (offset > 0) return null;
			while (node && node.parentNode !== root) {
				const hit = previousTag(node.previousSibling);
				if (hit) return hit;
				if (node.previousSibling) return null;
				node = node.parentNode;
			}
			return previousTag(node?.previousSibling);
		}
		return previousTag(node.childNodes[offset - 1]);
	}
	if (node.nodeType === 3) {
		if (offset < node.nodeValue.length) return null;
		while (node && node.parentNode !== root) {
			const hit = nextTag(node.nextSibling);
			if (hit) return hit;
			if (node.nextSibling) return null;
			node = node.parentNode;
		}
		return nextTag(node?.nextSibling);
	}
	return nextTag(node.childNodes[offset]);
}

function handleKeydown(event) {
	if (props.disabled) return;
	if ((event.key === "Backspace" || event.key === "Delete") && !event.isComposing) {
		const tag = adjacentTag(event.key);
		if (tag) {
			event.preventDefault();
			removeTag(tag.dataset.tagId);
			return;
		}
	}
	emit("keydown", event);
}

function handleInput() {
	if (composing) return;
	syncSegments();
	updateEmptyState();
	caret = getCaretOffset();
	const text = emitText();
	emit("input", text);
}

function handlePaste(event) {
	if (props.disabled) return;
	event.preventDefault();
	const text = event.clipboardData?.getData("text/plain") ?? "";
	insertPlainText(text);
}

function handleCompositionStart() {
	composing = true;
}

function handleCompositionEnd() {
	composing = false;
	handleInput();
}

function handleSelection() {
	getCaretOffset();
}

function getSegments() {
	return syncSegments().map((segment) => ({ ...segment }));
}

function getPlainText() {
	syncSegments();
	return getText();
}

onMounted(() => {
	if (props.modelValue) {
		segments = [{ type: "text", text: props.modelValue }];
		render();
	}
	updateEmptyState();
});

onBeforeUnmount(() => {
	hideReferencePreviewNow();
	segments = [];
});

defineExpose({ focus, reset, insertReference, insertSpec, removeTextRange, getSegments, getPlainText, getCaretOffset });
</script>

<template>
	<div class="ai-inline-composer">
		<div ref="editorRef" class="ai-inline-editor" :class="{ 'is-disabled': disabled }" :contenteditable="disabled ? 'false' : 'true'" role="textbox" aria-multiline="true" spellcheck="false" @input="handleInput" @keydown="handleKeydown" @keyup="handleSelection" @mouseup="handleSelection" @paste="handlePaste" @compositionstart="handleCompositionStart" @compositionend="handleCompositionEnd" @focus="emit('focus')" @blur="emit('blur')">
		</div>
		<span v-if="placeholderVisible && placeholder" class="ai-inline-placeholder">{{ placeholder }}</span>
	</div>
</template>

<style scoped>
.ai-inline-composer {
	position: relative;
}
.ai-inline-editor {
	min-height: 52px;
	max-height: 148px;
	overflow-y: auto;
	padding: 7px 10px;
	border: 1px solid var(--el-border-color);
	border-radius: var(--el-border-radius-base);
	background: var(--el-fill-color-blank);
	color: var(--el-text-color-primary);
	font-size: 13px;
	line-height: 1.65;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	outline: none;
	cursor: text;
}
.ai-inline-editor:focus {
	border-color: var(--el-color-primary);
}
.ai-inline-editor.is-disabled {
	background: var(--el-fill-color-light);
	color: var(--el-text-color-disabled);
	cursor: not-allowed;
}
.ai-inline-placeholder {
	position: absolute;
	top: 8px;
	left: 11px;
	right: 11px;
	font-size: 13px;
	line-height: 1.65;
	color: var(--el-text-color-placeholder);
	pointer-events: none;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ai-inline-editor :deep(.ai-inline-tag) {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	max-width: 220px;
	margin: 0 2px;
	padding: 1px 3px 1px 6px;
	border-radius: 6px;
	background: var(--el-color-primary-light-8);
	color: var(--el-color-primary-dark-2);
	font-size: 11px;
	line-height: 1.5;
	vertical-align: baseline;
	white-space: nowrap;
	user-select: none;
}
.ai-inline-editor :deep(.ai-inline-spec-tag) {
	background: var(--el-color-primary);
	color: var(--el-color-white);
}
.ai-inline-editor :deep(.ai-inline-tag-label) {
	overflow: hidden;
	text-overflow: ellipsis;
}
.ai-inline-editor :deep(.ai-inline-tag-remove) {
	flex-shrink: 0;
	padding: 0 2px;
	border: none;
	background: transparent;
	color: inherit;
	font-size: 12px;
	line-height: 1;
	cursor: pointer;
	opacity: 0.72;
}
.ai-inline-editor :deep(.ai-inline-tag-remove:hover) {
	opacity: 1;
}
</style>
