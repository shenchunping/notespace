<script setup>
import { computed, ref, watch } from "vue";
import { Search } from "@element-plus/icons-vue";
import { api } from "../api/client.js";
import { anchorFromBlock, buildReferenceMarkdown, createReferenceHref, extractReferenceTargets } from "../utils/note-reference.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  notes: { type: Array, default: () => [] },
  title: { type: String, default: "插入笔记引用" },
  currentPath: { type: String, default: "" },
  mode: { type: String, default: "insert" },
});
const emit = defineEmits(["update:modelValue", "select"]);

const isContext = computed(() => props.mode === "context");
const lockedMessage = computed(() =>
  isContext.value
    ? "该笔记已加锁，无法加入引用，请先在主界面解锁"
    : "该笔记已加锁，请在主界面解锁后再插入引用",
);

const keyword = ref("");
const selectedNote = ref(null);
const noteTitle = ref("");
const notePath = ref("");
const noteContent = ref("");
const loading = ref(false);
const noteError = ref("");
const noteLocked = ref(false);
let requestSeq = 0;

function basename(path) {
  return String(path || "").split("/").at(-1).replace(/\.md$/i, "");
}

function noteTitleOf(note) {
  return note?.title || basename(note?.path);
}

const noteList = computed(() =>
  (props.notes || [])
    .filter((note) => note && note.path)
    .map((note) => ({ ...note, title: noteTitleOf(note) }))
    .sort((a, b) => a.title.localeCompare(b.title, "zh-CN", { numeric: true })),
);

const filteredNotes = computed(() => {
  const query = keyword.value.trim().toLowerCase();
  if (!query) return noteList.value;
  return noteList.value.filter((note) => `${note.title} ${note.path}`.toLowerCase().includes(query));
});

const blocks = computed(() => extractReferenceTargets(noteContent.value));
const canPickBlock = computed(() => (isContext.value ? Boolean(selectedNote.value?.path) : Boolean(selectedNote.value?.id)));

function preferredNote() {
  const list = noteList.value;
  // 引用模式下默认不选当前笔记，避免与当前上下文重复。
  if (isContext.value) return list.find((note) => note.path !== props.currentPath) || list[0] || null;
  return list.find((note) => note.path === props.currentPath) || list[0] || null;
}

function kindLabel(block) {
  if (block.kind === "heading") return `标题 ${block.level || ""}`.trim();
  if (block.kind === "code") return "代码块";
  if (block.kind === "canvas") return "画布";
  if (block.kind === "list") return "列表";
  if (block.kind === "quote") return "引用";
  if (block.kind === "table") return "表格";
  return "段落";
}

async function selectNote(note) {
  selectedNote.value = note || null;
  noteTitle.value = noteTitleOf(note);
  notePath.value = note?.path || "";
  noteContent.value = "";
  noteError.value = "";
  noteLocked.value = false;
  loading.value = false;
  requestSeq += 1;
  const seq = requestSeq;
  if (!note) return;
  if (note.locked) {
    noteLocked.value = true;
    noteError.value = lockedMessage.value;
    return;
  }
  loading.value = true;
  try {
    const result = await api(`/note?path=${encodeURIComponent(note.path)}`);
    if (seq !== requestSeq) return;
    noteContent.value = result.content || "";
    noteTitle.value = result.title || noteTitleOf(note);
    notePath.value = result.path || note.path;
  } catch (error) {
    if (seq !== requestSeq) return;
    if (error.status === 423 || error.code === "LOCKED") {
      noteLocked.value = true;
      noteError.value = lockedMessage.value;
    } else noteError.value = error.message || "读取笔记失败";
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

function pickWholeNote() {
  const note = selectedNote.value;
  if (!note?.path || noteLocked.value || noteError.value) return;
  const targetTitle = noteTitle.value || noteTitleOf(note);
  emit("select", {
    kind: "note",
    noteId: note.id || "",
    notePath: notePath.value || note.path,
    title: targetTitle,
    anchor: null,
    label: "整篇",
    excerpt: "",
  });
}

function pickBlock(block) {
  const note = selectedNote.value;
  if (!canPickBlock.value) return;
  const targetTitle = noteTitle.value || noteTitleOf(note);
  if (isContext.value) {
    emit("select", {
      kind: "block",
      noteId: note.id || "",
      notePath: notePath.value || note.path,
      title: targetTitle,
      anchor: anchorFromBlock(block),
      label: block.label || block.quote || "内容块",
      excerpt: block.quote || "",
    });
    return;
  }
  const href = createReferenceHref({ noteId: note.id, anchor: anchorFromBlock(block) });
  const markdown = buildReferenceMarkdown({ targetTitle, target: note, block });
  if (!markdown) return;
  emit("select", { note, block, targetTitle, href, markdown });
}

function handleOpened() {
  if (selectedNote.value) return;
  selectNote(preferredNote());
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return;
    keyword.value = "";
    selectNote(preferredNote());
  },
);

watch(
  () => noteList.value,
  (list) => {
    if (!props.modelValue || selectedNote.value) return;
    if (list.length) selectNote(preferredNote());
  },
);
</script>

<template>
	<el-dialog :model-value="modelValue" :title="title" width="min(760px, 94vw)" append-to-body :close-on-click-modal="true" @update:model-value="emit('update:modelValue', $event)" @opened="handleOpened">
		<div class="reference-picker">
			<div class="reference-picker-toolbar">
				<el-input v-model="keyword" :prefix-icon="Search" placeholder="搜索标题或路径" clearable aria-label="搜索笔记" />
			</div>
			<div class="reference-picker-body">
				<div class="reference-note-list">
					<button v-for="note in filteredNotes" :key="note.path" type="button" class="reference-note-item" :class="{ active: selectedNote?.path === note.path }" @click="selectNote(note)"><span class="reference-note-title"><span class="reference-note-name">{{ note.title }}</span> <el-tag v-if="note.locked" size="small" type="warning" effect="plain">已加锁</el-tag></span> <span class="reference-note-path">{{ note.path }}</span></button>
					<el-empty v-if="!filteredNotes.length" :image-size="50" :description="noteList.length ? '没有匹配的笔记' : '暂无可引用的笔记'" />
				</div>
				<div class="reference-block-panel" v-loading="loading">
					<template v-if="selectedNote">
						<div class="reference-block-head">
							<div class="reference-block-title">
								<strong>{{ noteTitle || noteTitleOf(selectedNote) }}</strong>
								<span>{{ notePath || selectedNote.path }}</span>
							</div>
							<el-button v-if="isContext" size="small" type="primary" :disabled="!selectedNote?.path || noteLocked || !!noteError" @click="pickWholeNote">引用整篇</el-button>
						</div>
						<el-alert v-if="noteError" :title="noteError" :type="noteLocked ? 'warning' : 'error'" :closable="false" show-icon />
						<template v-else>
							<div class="reference-block-list">
								<div v-for="block in blocks" :key="block.kind + block.index + block.quote" class="reference-block-row">
									<div class="reference-block-main">
										<el-tag size="small" type="info" effect="plain">{{ kindLabel(block) }}</el-tag>
										<span class="reference-block-label">{{ block.label }}</span>
									</div>
									<el-button size="small" type="primary" plain :disabled="!canPickBlock" @click="pickBlock(block)">{{ isContext ? "引用此段" : "引用" }}</el-button>
								</div>
								<el-empty v-if="!blocks.length" :image-size="60" description="这篇笔记暂无可引用的内容" />
							</div>
						</template>
					</template>
					<el-empty v-else :image-size="70" description="选择左侧笔记查看可引用内容" />
				</div>
			</div>
		</div>
	</el-dialog>
</template>

<style scoped>
.reference-picker {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 360px;
}
.reference-picker-toolbar {
  display: flex;
  align-items: center;
}
.reference-picker-toolbar .el-input {
  max-width: 320px;
}
.reference-picker-body {
  display: grid;
  grid-template-columns: 238px minmax(0, 1fr);
  gap: 14px;
  min-height: 320px;
}
.reference-note-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 420px;
  overflow: auto;
  padding-right: 4px;
}
.reference-note-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: inherit;
}
.reference-note-item:hover {
  background: var(--el-color-primary-light-9);
}
.reference-note-item.active {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}
.reference-note-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
}
.reference-note-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reference-note-path {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reference-block-panel {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 420px;
}
.reference-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.reference-block-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.reference-block-head strong {
  font-size: 14px;
}
.reference-block-head span {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reference-block-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: auto;
  padding-right: 4px;
}
.reference-block-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 9px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}
.reference-block-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.reference-block-label {
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 800px) {
  .reference-picker-body {
    grid-template-columns: 1fr;
    min-height: 0;
  }
  .reference-note-list {
    max-height: 160px;
  }
  .reference-block-panel {
    max-height: 46vh;
  }
  .reference-picker-toolbar .el-input {
    max-width: none;
  }
}
</style>
