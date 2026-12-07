<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Clock, Close, Delete, EditPen, Plus, Promotion, Search, Setting, Tools } from "@element-plus/icons-vue";
import { MdPreview } from "md-editor-v3";
import { callAiMcpTool, deleteAiConversation, fetchAiConversation, fetchAiConversations, generateAiConversationTitle, renameAiConversation, streamChat } from "../../api/ai.js";
import { buildCanvasFromProposal, describeProposal } from "../../utils/ai-canvas-proposal.js";
import { sanitizeMarkdown } from "../../utils/sanitize.js";
import { editorTheme } from "../../stores/theme.js";
import CanvasPreview from "../canvas/CanvasPreview.vue";
import MarkdownPreview from "../MarkdownPreview.vue";
import AiInlineComposer from "./AiInlineComposer.vue";
import NoteRangePicker from "./NoteRangePicker.vue";
import { collectCanvasImages } from "../../utils/ai-canvas-image.js";
import { referenceKey, referenceTagLabel } from "../../utils/ai-inline.js";
import { refPreview as vRefPreview } from "../../directives/ref-preview.js";
import { hideReferencePreviewNow } from "../../utils/reference-preview.js";

const props = defineProps({
	notePath: { type: String, default: "" },
	noteTitle: { type: String, default: "" },
	noteContent: { type: String, default: "" },
	selection: { type: String, default: "" },
	notes: { type: Array, default: () => [] },
	providers: { type: Array, default: () => [] },
	settings: { type: Object, default: () => ({}) },
	skills: { type: Array, default: () => [] },
	beforeSend: { type: Function, default: null },
});
const emit = defineEmits(["close", "insert-markdown", "replace-selection", "create-note", "update-note", "create-canvas", "create-reference", "open-note", "open-settings", "refresh-notes"]);

const MAX_REFERENCES = 20;
const MODEL_SEPARATOR = "\u0000";
const SELECTION_TASKS = ["proofread", "punctuation", "polish", "rewrite", "expand", "condense", "translate", "continue"];
const PLAN_STATUS_LABELS = { pending: "待办", running: "进行中", done: "已完成", failed: "失败", awaiting_confirmation: "待确认" };
const PLAN_STATUS_TYPES = { pending: "info", running: "primary", done: "success", failed: "danger", awaiting_confirmation: "warning" };
const SPEC_PHASES = ["clarify", "plan", "executing", "done", "cancelled"];
const SPEC_PHASE_LABELS = { clarify: "待补充", plan: "待确认", executing: "执行中", done: "已完成", cancelled: "已取消" };
const SPEC_PHASE_TYPES = { clarify: "warning", plan: "primary", executing: "primary", done: "success", cancelled: "info" };
const COMMANDS = [{ key: "spec", name: "Spec 自主执行", description: "先分析需求并拆解任务，确认后再执行" }];
const TOOL_LABELS = {
	list_notes: "列出笔记",
	search_notes: "搜索笔记",
	read_note: "读取笔记",
	get_note_outline: "读取大纲",
	read_canvas: "读取画布",
	get_note_references: "读取引用",
	list_knowledge_bases: "列出知识库",
	propose_insert: "插入内容提案",
	propose_replace_selection: "替换选区提案",
	propose_create_note: "创建笔记提案",
	propose_update_note: "更新笔记提案",
	propose_create_canvas: "创建画布提案",
	propose_create_reference: "插入引用提案",
	update_plan: "更新任务计划",
};

let messageSeq = 0;
const nextId = () => `ai-${Date.now()}-${++messageSeq}`;

const messages = ref([]),
	conversationId = ref(""),
	currentTitle = ref(""),
	loading = ref(false),
	busy = ref(false),
	input = ref(""),
	listRef = ref(null),
	modelKey = ref(""),
	selectedSkillIds = ref([]),
	scrollPaused = ref(false),
	references = ref([]),
	specMode = ref(false),
	rangePickerOpen = ref(false),
	rangePickerNote = ref(null),
	composerRef = ref(null),
	mentionListRef = ref(null),
	historyOpen = ref(false),
	historyLoading = ref(false),
	historyKeyword = ref(""),
	conversations = ref([]);
const existingReferenceKeys = computed(() => references.value.map(referenceKey));
const canvasLightbox = ref(null);
const canvasLightboxHeight = computed(() => Math.max(320, Math.round(window.innerHeight * 0.85) - 44));
const mentionState = reactive({ open: false, mode: "notes", query: "", activeIndex: 0, start: -1 });
// AI 标题最多请求一次；手动重命名后旧请求不得再覆盖标题。
const aiTitles = new Map();
const titleAttempted = new Set();
const titleInFlight = new Map();
const manualTitles = new Set();
let titleSeq = 0;
let controller = null;
let loadToken = 0;
let historyTimer = 0;

const enabledProviders = computed(() => props.providers.filter((provider) => provider.enabled !== false));
const hasProvider = computed(() => enabledProviders.value.length > 0);
const modelInfo = computed(() => {
	const raw = modelKey.value || "";
	const index = raw.indexOf(MODEL_SEPARATOR);
	if (index === -1) return { providerId: "", model: "" };
	return { providerId: raw.slice(0, index), model: raw.slice(index + MODEL_SEPARATOR.length) };
});
const activeProvider = computed(() => enabledProviders.value.find((provider) => provider.id === modelInfo.value.providerId) || null);
const activeModel = computed(() => modelInfo.value.model);
const modelGroups = computed(() =>
	enabledProviders.value
		.filter((provider) => (provider.models || []).length)
		.map((provider) => ({
			label: provider.name,
			options: provider.models.map((model) => ({ label: model, value: provider.id + MODEL_SEPARATOR + model })),
		})),
);
const selectionText = computed(() => String(props.selection || ""));
const noteLabel = (note) => note?.title || note?.path?.split("/").at(-1)?.replace(/\.md$/i, "") || "笔记";
const mentionNotes = computed(() => {
	const query = mentionState.query.trim().toLowerCase();
	return (props.notes || [])
		.filter((note) => note?.path)
		.map((note) => ({ ...note, title: noteLabel(note) }))
		.filter((note) => !query || `${note.title} ${note.path}`.toLowerCase().includes(query))
		.sort((a, b) => a.title.localeCompare(b.title, "zh-CN", { numeric: true }))
		.slice(0, 30);
});
const commandOptions = computed(() => {
	const query = mentionState.query.trim().toLowerCase();
	if (!query) return COMMANDS;
	return COMMANDS.filter((command) => `${command.name} ${command.description} spec`.toLowerCase().includes(query));
});
const mentionOptions = computed(() => (mentionState.mode === "notes" ? mentionNotes.value : commandOptions.value));
const canSend = computed(() => hasProvider.value && !!activeModel.value);
// 会话级 Spec 阶段跟随最后一条带 Spec 状态的消息；仅追问/计划阶段需要继续处理。
const latestSpecMessage = computed(() => {
	for (let index = messages.value.length - 1; index >= 0; index -= 1) {
		if (messages.value[index]?.spec) return messages.value[index];
	}
	return null;
});
const pendingSpec = computed(() => {
	const phase = latestSpecMessage.value?.spec?.phase;
	return phase === "clarify" || phase === "plan";
});

function defaultModelKey() {
	const settings = props.settings || {};
	if (!enabledProviders.value.length) return "";
	const target = enabledProviders.value.find((provider) => provider.id === settings.defaultProviderId) || enabledProviders.value[0];
	const configured =
		target.id === settings.defaultProviderId
			? settings.taskModels?.agent || settings.defaultModel
			: "";
	const model = configured || target.models?.[0] || "";
	return model ? target.id + MODEL_SEPARATOR + model : "";
}

watch(
	() => props.providers,
	() => {
		const info = modelInfo.value;
		const valid = enabledProviders.value.some(
			(provider) => provider.id === info.providerId && (provider.models || []).includes(info.model),
		);
		if (!valid) modelKey.value = defaultModelKey();
	},
	{ immediate: true, deep: true },
);

watch(
	() => props.skills,
	(list) => {
		if (!list.length) return;
		if (!selectedSkillIds.value.length)
			selectedSkillIds.value = list.filter((skill) => skill.enabled !== false).map((skill) => skill.id);
	},
	{ immediate: true },
);

watch(
	() => props.notePath,
	() => {
		references.value = [];
		specMode.value = false;
		input.value = "";
		composerRef.value?.reset?.();
		rangePickerOpen.value = false;
		rangePickerNote.value = null;
		historyOpen.value = false;
		historyKeyword.value = "";
		conversations.value = [];
		closeMention();
		void loadConversation();
	},
);

function scrollToBottom() {
	if (scrollPaused.value) return;
	nextTick(() => {
		const el = listRef.value;
		if (el) el.scrollTop = el.scrollHeight;
	});
}

const reasoningBodyRefs = new Map();

function setReasoningBodyRef(key, element) {
	if (element) reasoningBodyRefs.set(key, element);
	else reasoningBodyRefs.delete(key);
}

function scrollReasoningBody(message, index) {
	nextTick(() => {
		const element = reasoningBodyRefs.get(message.id + "-" + index);
		if (element) element.scrollTop = element.scrollHeight;
	});
}

function toggleReasoning(message, part, index) {
	if (!part.open) scrollPaused.value = true;
	part.open = !part.open;
	if (part.open) scrollReasoningBody(message, index);
}

// 思考区展开且仍在输出时，跟随到最新内容。
function followReasoning(message) {
	const index = message.parts.length - 1;
	const part = message.parts[index];
	if (part?.type !== "reasoning" || !part.open) return;
	scrollReasoningBody(message, index);
}

// 连续同类片段合并；工具后的思考因前一片段是 tool 而自动另起一段。
function appendPartText(message, type, text) {
	if (typeof text !== "string" || !text) return;
	const last = message.parts.at(-1);
	if (last && last.type === type) last.text += text;
	else message.parts.push(type === "reasoning" ? { type, text, open: false } : { type, text });
}

function lastPlanPart(message) {
	for (let index = message.parts.length - 1; index >= 0; index -= 1) {
		if (message.parts[index].type === "plan") return message.parts[index];
	}
	return null;
}

function lastPlanIndex(message) {
	for (let index = message.parts.length - 1; index >= 0; index -= 1) {
		if (message.parts[index].type === "plan") return index;
	}
	return -1;
}

function toolLabel(name) {
	const key = String(name || "");
	if (TOOL_LABELS[key]) return TOOL_LABELS[key];
	const mcp = key.match(/^mcp__(.+?)__(.+)$/);
	if (mcp) return `${mcp[1]} · ${mcp[2]}`;
	return key || "工具";
}

function toolStatusLabel(status) {
	return status === "running" ? "运行中" : status === "error" ? "失败" : "完成";
}

function formatConversationTime(value) {
	if (!value) return "";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function normalizeReference(raw) {
	if (!raw || typeof raw !== "object") return null;
	const kind = raw.kind === "range" ? "range" : raw.kind === "note" ? "note" : raw.kind === "canvas" ? "canvas" : "";
	if (!kind) return null;
	const noteId = String(raw.noteId || "").trim();
	const notePath = String(raw.notePath || raw.path || "").trim();
	if (!noteId && !notePath) return null;
	const title = String(raw.title || noteLabel({ path: notePath }) || "笔记").replace(/\s+/g, " ").trim();
	if (kind === "note") {
		const label = String(raw.label || "").replace(/\s+/g, " ").trim() || "整篇";
		return { kind, noteId, notePath, title, label };
	}
	if (kind === "canvas") {
		const canvasIndex = Number.isInteger(raw.canvasIndex) && raw.canvasIndex >= 0 ? raw.canvasIndex : null;
		const headingPath = Array.isArray(raw.headingPath)
			? raw.headingPath.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12)
			: [];
		const label = String(raw.label || "").replace(/\s+/g, " ").trim() || "画板";
		return { kind, noteId, notePath, title, label, canvasIndex, headingPath };
	}
	const quote = String(raw.quote || "").replace(/\r\n/g, "\n").trim();
	if (!quote) return null;
	const prefix = String(raw.prefix || "").replace(/\s+/g, " ").trim().slice(-160);
	const suffix = String(raw.suffix || "").replace(/\s+/g, " ").trim().slice(0, 160);
	const headingPath = Array.isArray(raw.headingPath)
		? raw.headingPath.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12)
		: [];
	const label = String(raw.label || "").replace(/\s+/g, " ").trim() || quote.replace(/\s+/g, " ").slice(0, 32);
	return { kind, noteId, notePath, title, label, quote, prefix, suffix, headingPath };
}

function referenceTitle(reference) {
	return reference?.title || noteLabel({ path: reference?.notePath || "" });
}

function findNoteForReference(reference) {
	return (
		props.notes.find(
			(note) => (reference.noteId && note.id === reference.noteId) || (reference.notePath && note.path === reference.notePath),
		) || null
	);
}

function addReference(input) {
	const reference = normalizeReference(input);
	if (!reference) {
		ElMessage.warning("引用信息不完整，无法添加");
		return false;
	}
	const note = findNoteForReference(reference);
	if (note?.locked) {
		ElMessage.warning(`《${noteLabel(note)}》已加锁，无法加入引用`);
		return false;
	}
	if (reference.kind === "note" && reference.notePath === props.notePath) {
		ElMessage.info("当前笔记已在上下文中，请选择具体文字引用");
		return false;
	}
	const key = referenceKey(reference);
	if (references.value.some((item) => referenceKey(item) === key)) {
		ElMessage.info("该引用已添加");
		return false;
	}
	if (references.value.length >= MAX_REFERENCES) {
		ElMessage.warning(`最多添加 ${MAX_REFERENCES} 条引用`);
		return false;
	}
	references.value = [...references.value, reference];
	composerRef.value?.insertReference?.(reference);
	return true;
}

function removeReference(reference) {
	const key = referenceKey(reference);
	references.value = references.value.filter((item) => referenceKey(item) !== key);
}

function handleComposerTagRemove(tag) {
	if (!tag) return;
	if (tag.type === "spec") {
		specMode.value = false;
		return;
	}
	if (tag.type === "reference" && tag.reference) removeReference(tag.reference);
}

function validateReferences() {
	const unavailable = references.value.filter((reference) => Boolean(findNoteForReference(reference)?.locked));
	if (!unavailable.length) return true;
	const titles = [...new Set(unavailable.map((reference) => `《${referenceTitle(reference)}》`))].join("、");
	ElMessage.warning(`${titles} 已不可用，请移除对应引用后再发送`);
	return false;
}

function focusComposer() {
	nextTick(() => composerRef.value?.focus?.());
}

function openMention(start, mode) {
	mentionState.open = true;
	mentionState.mode = mode;
	mentionState.query = "";
	mentionState.activeIndex = 0;
	mentionState.start = start;
}

function closeMention() {
	mentionState.open = false;
	mentionState.mode = "notes";
	mentionState.query = "";
	mentionState.activeIndex = 0;
	mentionState.start = -1;
}

function removeMentionText() {
	if (mentionState.start < 0) return;
	const start = mentionState.start;
	const end = start + 1 + mentionState.query.length;
	mentionState.start = -1;
	composerRef.value?.removeTextRange?.(start, end);
}

function isTriggerBoundary(text) {
	return !text || /[\s，。、；：！？,.!?;:（(【\[]$/.test(text);
}

function composerCaret(text) {
	const position = Number(composerRef.value?.getCaretOffset?.());
	if (!Number.isInteger(position)) return text.length;
	return Math.min(text.length, Math.max(0, position));
}

function handleComposerInput(value) {
	const text = typeof value === "string" ? value : input.value;
	const caret = composerCaret(text);
	if (mentionState.open) {
		const start = mentionState.start;
		const trigger = text[start];
		if (start < 0 || (trigger !== "#" && trigger !== "@")) {
			closeMention();
			return;
		}
		const query = text.slice(start + 1, Math.max(start + 1, caret));
		if (query.includes("\n") || (mentionState.mode === "commands" && /\s/.test(query))) {
			closeMention();
			return;
		}
		mentionState.query = query;
		mentionState.activeIndex = 0;
		return;
	}
	const trigger = text[caret - 1];
	if (trigger !== "#" && trigger !== "@") return;
	if (!isTriggerBoundary(text.slice(0, caret - 1))) return;
	openMention(caret - 1, trigger === "#" ? "notes" : "commands");
}

function moveMention(delta) {
	const list = mentionOptions.value;
	if (!list.length) return;
	mentionState.activeIndex = (mentionState.activeIndex + delta + list.length) % list.length;
	nextTick(() => {
		const el = mentionListRef.value?.querySelector?.(".ai-mention-item.active");
		el?.scrollIntoView?.({ block: "nearest" });
	});
}

function chooseMention() {
	const item = mentionOptions.value[mentionState.activeIndex];
	if (mentionState.mode === "commands") {
		if (item) selectCommand(item);
		else rejectUnknownCommand();
		return;
	}
	if (item) openRangePicker(item);
	else closeMention();
}

function selectCommand(command) {
	removeMentionText();
	closeMention();
	if (command?.key === "spec") {
		specMode.value = true;
		composerRef.value?.insertSpec?.();
		focusComposer();
	}
}

function rejectUnknownCommand() {
	const query = mentionState.query.trim();
	removeMentionText();
	closeMention();
	ElMessage.info(query ? `@${query} 暂未开放` : "请选择可用命令");
	focusComposer();
}

function openRangePicker(note) {
	if (!note?.path) return;
	if (note.locked) {
		ElMessage.warning("该笔记已加锁，无法引用");
		closeMention();
		return;
	}
	removeMentionText();
	closeMention();
	rangePickerNote.value = { id: note.id || "", path: note.path, title: noteLabel(note), locked: false };
	rangePickerOpen.value = true;
}

function handleRangeConfirm(picked) {
	const list = Array.isArray(picked) ? picked : [];
	list.forEach((item) => addReference(item));
	rangePickerOpen.value = false;
	focusComposer();
}

function unsupportedCommand(text) {
	const match = String(text || "").match(/(^|\s)@([^\s@]*)/);
	if (!match) return "";
	const name = match[2] || "";
	if (name && name.toLowerCase() === "spec") return "";
	return name || "@";
}

function mentionsSpec(text) {
	return /@spec\b/i.test(String(text || ""));
}

function toToolPart(item) {
	return {
		type: "tool",
		id: nextId(),
		name: item?.name || "工具",
		args: item?.args && typeof item.args === "object" ? item.args : (item?.args ?? {}),
		status: item?.status === "error" ? "error" : item?.status === "running" ? "running" : "done",
		result: stringify(item?.result),
		error: item?.error ? String(item.error) : "",
		open: false,
	};
}

function toProposalCard(proposal) {
	const type = proposal?.type || "";
	const payload = proposal?.payload && typeof proposal.payload === "object" ? proposal.payload : proposal || {};
	return {
		id: nextId(),
		type,
		payload,
		preview: proposal?.preview || "",
		original: proposal?.original || "",
		applied: false,
		busy: false,
		canvas: type === "create_canvas" ? safeCanvasSummary(payload) : null,
		mcpResult: "",
		mcpError: "",
	};
}

function toPanelPart(part) {
	if (!part || typeof part !== "object") return null;
	if (part.type === "reasoning")
		return { type: "reasoning", text: typeof part.text === "string" ? part.text : "", open: false };
	if (part.type === "text") return { type: "text", text: typeof part.text === "string" ? part.text : "" };
	if (part.type === "error")
		return { type: "error", text: typeof part.text === "string" ? part.text : "" };
	if (part.type === "reference") {
		const reference = normalizeReference(part.reference || part);
		return reference ? { type: "reference", reference } : null;
	}
	if (part.type === "tool") return toToolPart(part);
	if (part.type === "plan")
		return {
			type: "plan",
			tasks: (Array.isArray(part.tasks) ? part.tasks : []).map(normalizePlanTask).filter(Boolean),
			currentTaskId: part.currentTaskId || "",
			open: true,
		};
	if (part.type === "proposal") return { type: "proposal", proposal: toProposalCard(part.proposal || part) };
	if (part.type === "spec") {
		const state = normalizeSpecState(part);
		return state ? { type: "spec", ...state } : null;
	}
	return null;
}

// 旧消息没有 parts 时，按「思考 → 工具 → 正文」降级为片段展示。
function legacyParts(message) {
	const parts = [];
	if (message.reasoning) parts.push({ type: "reasoning", text: message.reasoning, open: false });
	if (Array.isArray(message.toolCalls)) for (const item of message.toolCalls) parts.push(toToolPart(item));
	if (message.content) parts.push({ type: "text", text: message.content });
	return parts;
}

function userParts(message) {
	if (Array.isArray(message?.parts) && message.parts.length) return message.parts;
	return message?.content ? [{ type: "text", text: message.content }] : [];
}

// 历史消息中若已有同名完成工具卡，丢弃残留的「运行中」卡片。
function compactToolParts(parts) {
	const finished = new Set(parts.filter(part => part.type === "tool" && part.status !== "running").map(part => part.name));
	return parts.filter(part => !(part.type === "tool" && part.status === "running" && finished.has(part.name)));
}

function toPanelMessage(message) {
	if (!message || (message.role !== "user" && message.role !== "assistant")) return null;
	const isUser = message.role === "user";
	const stored = Array.isArray(message.parts) ? message.parts.map(toPanelPart).filter(Boolean) : [];
	const specPart = [...stored].reverse().find((part) => part.type === "spec") || null;
	const errorPart = [...stored].reverse().find((part) => part.type === "error") || null;
	let parts;
	if (isUser) {
		parts = stored.length ? stored : message.content ? [{ type: "text", text: message.content }] : [];
		if (message.specMode && !parts.some((part) => part.type === "spec")) parts = [{ type: "spec" }, ...parts];
	} else {
		const visible = compactToolParts(stored.filter((part) => part.type !== "spec" && part.type !== "error"));
		parts = visible.length ? visible : legacyParts(message);
	}
	const plan = lastPlanPart({ parts });
	return {
		id: message.id || nextId(),
		role: message.role,
		content: message.content || "",
		reasoning: message.reasoning || "",
		parts,
		spec: specPart ? normalizeSpecState(specPart) : null,
		references: Array.isArray(message.references) ? message.references : [],
		specMode: Boolean(message.specMode),
		plan: plan ? plan.tasks : [],
		currentTaskId: plan ? plan.currentTaskId : "",
		streaming: false,
		stopped: false,
		error: errorPart?.text || "",
	};
}

// 历史会话优先用消息片段恢复 Spec 卡；片段缺失时用会话 spec_state 补全最后一条助手消息。
function restoreSpecMessages(list, rawSpec) {
	const state = normalizeSpecState(rawSpec);
	if (state) {
		const target = [...list].reverse().find((message) => message.role === "assistant" && message.spec);
		if (target) target.spec = { ...target.spec, ...state };
		else if (["clarify", "plan", "executing"].includes(state.phase)) {
			const lastAssistant = [...list].reverse().find((message) => message.role === "assistant");
			if (lastAssistant) lastAssistant.spec = state;
		}
	}
	for (let index = 0; index < list.length; index += 1) {
		const message = list[index];
		if (message.role === "assistant" && message.spec && list[index - 1]?.role === "user")
			list[index - 1].specMode = true;
	}
	return list;
}

function applyCachedTitles(list) {
	for (const item of list || []) {
		const title = aiTitles.get(item.id);
		if (title) item.title = title;
	}
}

// 新会话首条消息后异步生成 AI 标题；失败静默，不阻塞聊天。
function requestConversationTitle(id, providerId, model) {
	if (!id || titleAttempted.has(id)) return;
	titleAttempted.add(id);
	const token = ++titleSeq;
	titleInFlight.set(id, token);
	generateAiConversationTitle(id, { providerId, model })
		.then((result) => {
			if (titleInFlight.get(id) !== token) return;
			titleInFlight.delete(id);
			if (manualTitles.has(id)) return;
			const title = result?.conversation?.title;
			if (!title) return;
			aiTitles.set(id, title);
			const item = conversations.value.find((conversation) => conversation.id === id);
			if (item) item.title = title;
			if (conversationId.value === id) currentTitle.value = title;
		})
		.catch(() => {
			if (titleInFlight.get(id) === token) titleInFlight.delete(id);
		});
}

async function loadConversation() {
	controller?.abort();
	const token = ++loadToken;
	scrollPaused.value = false;
	messages.value = [];
	conversationId.value = "";
	currentTitle.value = "";
	conversations.value = [];
	if (!props.notePath) return;
	loading.value = true;
	try {
		const result = await fetchAiConversations(props.notePath);
		if (token !== loadToken) return;
		conversations.value = result.conversations || [];
		applyCachedTitles(conversations.value);
		const latest = conversations.value[0];
		if (!latest) return;
		const detail = await fetchAiConversation(latest.id);
		if (token !== loadToken) return;
		conversationId.value = latest.id;
		currentTitle.value = aiTitles.get(latest.id) || detail.conversation?.title || latest.title || "";
		messages.value = restoreSpecMessages(
			(detail.messages || []).map(toPanelMessage).filter(Boolean),
			detail.conversation?.specState,
		);
		scrollToBottom();
	} catch (error) {
		if (token === loadToken) ElMessage.error(error.message || "对话加载失败");
	} finally {
		if (token === loadToken) loading.value = false;
	}
}

async function loadHistory() {
	if (!props.notePath) {
		conversations.value = [];
		return;
	}
	historyLoading.value = true;
	try {
		const result = await fetchAiConversations(props.notePath, historyKeyword.value.trim());
		conversations.value = result.conversations || [];
		applyCachedTitles(conversations.value);
		const current = conversations.value.find((item) => item.id === conversationId.value);
		if (current?.title) currentTitle.value = current.title;
	} catch (error) {
		ElMessage.error(error.message || "会话列表加载失败");
	} finally {
		historyLoading.value = false;
	}
}

function scheduleHistorySearch() {
	clearTimeout(historyTimer);
	historyTimer = setTimeout(() => void loadHistory(), 250);
}

function openHistory() {
	historyOpen.value = true;
	void loadHistory();
}

function newConversation() {
	if (busy.value) return;
	loadToken++;
	messages.value = [];
	conversationId.value = "";
	currentTitle.value = "";
	references.value = [];
	specMode.value = false;
	input.value = "";
	composerRef.value?.reset?.();
	scrollPaused.value = false;
	historyOpen.value = false;
	closeMention();
	focusComposer();
}

async function switchConversation(item) {
	if (!item?.id) return;
	historyOpen.value = false;
	if (item.id === conversationId.value) return;
	hideReferencePreviewNow();
	controller?.abort();
	const token = ++loadToken;
	loading.value = true;
	try {
		const detail = await fetchAiConversation(item.id);
		if (token !== loadToken) return;
		conversationId.value = item.id;
		currentTitle.value = aiTitles.get(item.id) || detail.conversation?.title || item.title || "";
		messages.value = restoreSpecMessages(
			(detail.messages || []).map(toPanelMessage).filter(Boolean),
			detail.conversation?.specState,
		);
		scrollPaused.value = false;
		scrollToBottom();
	} catch (error) {
		if (token === loadToken) ElMessage.error(error.message || "会话加载失败");
	} finally {
		if (token === loadToken) loading.value = false;
	}
}

async function renameConversation(item) {
	if (!item?.id) return;
	let value = "";
	try {
		const result = await ElMessageBox.prompt("输入新的会话标题", "重命名会话", {
			inputValue: item.title || "",
			confirmButtonText: "保存",
			cancelButtonText: "取消",
			inputValidator: (text) => (String(text || "").trim() ? true : "标题不能为空"),
		});
		value = String(result.value || "").trim();
	} catch {
		return;
	}
	try {
		const result = await renameAiConversation(item.id, value);
		item.title = result.conversation?.title || value;
		aiTitles.delete(item.id);
		manualTitles.add(item.id);
		if (item.id === conversationId.value) currentTitle.value = item.title;
		ElMessage.success("会话已重命名");
	} catch (error) {
		ElMessage.error(error.message || "重命名失败");
	}
}

async function removeConversation(item) {
	if (!item?.id) return;
	try {
		await ElMessageBox.confirm(`删除会话「${item.title || "未命名会话"}」？删除后无法恢复。`, "删除会话", {
			confirmButtonText: "删除",
			cancelButtonText: "取消",
			type: "warning",
		});
	} catch {
		return;
	}
	try {
		await deleteAiConversation(item.id);
		conversations.value = conversations.value.filter((conversation) => conversation.id !== item.id);
		if (item.id === conversationId.value) {
			controller?.abort();
			loadToken++;
			messages.value = [];
			conversationId.value = "";
			currentTitle.value = "";
			references.value = [];
			specMode.value = false;
			input.value = "";
			composerRef.value?.reset?.();
			scrollPaused.value = false;
		}
		ElMessage.success("会话已删除");
	} catch (error) {
		ElMessage.error(error.message || "删除失败");
	}
}

function stringify(value) {
	if (value === undefined || value === null || value === "") return "";
	if (typeof value === "string") return value;
	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return String(value);
	}
}

function shortText(value, max = 160) {
	const text = stringify(value).replace(/\s+/g, " ").trim();
	return text.length > max ? text.slice(0, max) + "…" : text;
}

// 折叠态摘要：提案类工具优先展示 preview，兜底文案也不展示原始 JSON。
function proposalPreviewOf(result) {
	try {
		const parsed = typeof result === "string" ? JSON.parse(result) : result;
		const preview = parsed?.proposal?.preview;
		return typeof preview === "string" ? preview.trim() : "";
	} catch {
		return "";
	}
}

const PROPOSAL_TOOL_SUMMARIES = {
	propose_insert: "已生成插入提案",
	propose_replace_selection: "已生成替换提案",
	propose_create_note: "已生成新建笔记提案",
	propose_update_note: "已生成更新笔记提案",
	propose_create_reference: "已生成引用提案",
};

function unwrapToolResult(result) {
	let text = String(result || "").trim();
	// 工具结果可能是被再次 JSON 编码的字符串（外层带引号）
	if (text.startsWith('"') && text.endsWith('"')) {
		try {
			const decoded = JSON.parse(text);
			if (typeof decoded === "string") text = decoded.trim();
		} catch {
			// 保持原文
		}
	}
	if (!text.startsWith("{") && !text.startsWith("[")) return text;
	if (text.includes('"truncated"')) return "结果较长，点击「详情」查看";
	try {
		const parsed = JSON.parse(text);
		if (parsed?.truncated === true) return "结果较长，点击「详情」查看";
		if (typeof parsed?.title === "string" && parsed.title) return `已读取《${parsed.title}》`;
		if (Array.isArray(parsed)) return `共 ${parsed.length} 项`;
		if (typeof parsed?.count === "number") return `共 ${parsed.count} 项`;
		return "已完成，点击「详情」查看";
	} catch {
		// 非 JSON 结果按原文展示
	}
	return text;
}

function toolSummaryText(part) {
	if (part?.error) return shortText(part.error, 120);
	const name = String(part?.name || "");
	if (name.startsWith("propose_")) {
		const preview = proposalPreviewOf(part.result);
		if (preview) return preview;
		const args = part?.args && typeof part.args === "object" ? part.args : {};
		if (name === "propose_create_canvas" && args.kind) {
			const kindLabel = { board: "画板", mindmap: "思维导图", flowchart: "流程图" }[args.kind] || "画布";
			const title = String(args.title || "").trim();
			const count =
				args.kind === "mindmap"
					? "思维导图层级"
					: `节点 ${Array.isArray(args.nodes) ? args.nodes.length : 0} 个、连线 ${Array.isArray(args.edges) ? args.edges.length : 0} 条`;
			return `创建${kindLabel}${title ? `《${title}》` : ""}：${count}`;
		}
		return PROPOSAL_TOOL_SUMMARIES[name] || "已生成提案，点击「详情」查看";
	}
	return shortText(unwrapToolResult(part?.result), 120);
}

function safeCanvasSummary(payload) {
	try {
		const summary = describeProposal(payload);
		let doc = null;
		try {
			doc = buildCanvasFromProposal(payload).doc || null;
		} catch {
			doc = null;
		}
		return { ...summary, doc };
	} catch {
		return null;
	}
}

function pushProposal(message, proposal, original) {
	if (!proposal || !proposal.type) return;
	const card = toProposalCard({ ...proposal, original: original || "" });
	message.parts.push({ type: "proposal", proposal: card });
	scrollToBottom();
}

function handleToolEvent(message, data) {
	if (!data) return;
	if (data.status === "running") {
		message.parts.push({
			type: "tool",
			id: nextId(),
			name: data.name || "工具",
			args: data.args && typeof data.args === "object" ? data.args : {},
			status: "running",
			result: "",
			error: "",
			open: false,
		});
		scrollToBottom();
		return;
	}
	const running = [...message.parts]
		.reverse()
		.find((part) => part.type === "tool" && part.name === (data.name || "工具") && part.status === "running");
	const target =
		running ||
		{
			type: "tool",
			id: nextId(),
			name: data.name || "工具",
			args: data.args && typeof data.args === "object" ? data.args : {},
			status: "done",
			result: "",
			error: "",
			open: false,
		};
	if (!running) message.parts.push(target);
	target.status = data.status === "error" ? "error" : "done";
	target.result = stringify(data.result);
	target.error = data.error || "";
	scrollToBottom();
}

function normalizePlanTask(task) {
	if (!task || typeof task !== "object") return null;
	const id = String(task.id || "").trim();
	if (!id) return null;
	return {
		id,
		title: String(task.title || "").trim() || "任务",
		status: PLAN_STATUS_LABELS[task.status] ? task.status : "pending",
		summary: typeof task.summary === "string" ? task.summary.trim() : "",
	};
}

function normalizeSpecState(raw) {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const questions = Array.isArray(raw.questions)
		? raw.questions.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim())
		: [];
	return {
		phase: SPEC_PHASES.includes(raw.phase) ? raw.phase : "clarify",
		requirements: typeof raw.requirements === "string" ? raw.requirements : "",
		questions,
		tasks: Array.isArray(raw.tasks) ? raw.tasks.map(normalizePlanTask).filter(Boolean) : [],
		planId: typeof raw.planId === "string" ? raw.planId : "",
	};
}

function specPhaseLabel(phase) {
	return SPEC_PHASE_LABELS[phase] || "待补充";
}

function specPhaseType(phase) {
	return SPEC_PHASE_TYPES[phase] || "info";
}

// 确认前不展示任何工具/提案片段；Spec 执行后按现有 parts 顺序展示。
function specOutputVisible(message) {
	if (!message?.spec) return true;
	return message.spec.phase === "executing" || message.spec.phase === "done";
}

function canConfirmSpec(message) {
	if (busy.value) return false;
	return Boolean(
		message?.spec &&
			message.spec.phase === "plan" &&
			latestSpecMessage.value?.id === message.id,
	);
}

function planStatusLabel(status) {
	return PLAN_STATUS_LABELS[status] || "待办";
}

function planStatusType(status) {
	return PLAN_STATUS_TYPES[status] || "info";
}

function planDoneCount(tasks) {
	return (tasks || []).filter((task) => task.status === "done").length;
}

function planRemainingCount(message) {
	return (message.plan || []).filter((task) => task.status !== "done" && task.status !== "failed").length;
}

function handleSpecEvent(message, data) {
	const spec = normalizeSpecState(data);
	if (!spec) return;
	message.spec = { ...(message.spec || {}), ...spec };
	if (spec.tasks.length) message.plan = spec.tasks.map((task) => ({ ...task }));
	scrollToBottom();
}

function handlePlanEvent(message, data) {
	if (!data || !Array.isArray(data.tasks)) return;
	message.plan = data.tasks.map(normalizePlanTask).filter(Boolean);
	message.currentTaskId = data.currentTaskId || "";
	if (message.spec) message.spec = { ...message.spec, tasks: message.plan.map((task) => ({ ...task })) };
	message.parts.push({
		type: "plan",
		tasks: message.plan.map((task) => ({ ...task })),
		currentTaskId: message.currentTaskId,
		open: true,
	});
	scrollToBottom();
}

function handleTaskEvent(message, data) {
	const incoming = normalizePlanTask(data?.task);
	if (!incoming) return;
	const index = message.plan.findIndex((task) => task.id === incoming.id);
	if (index === -1) message.plan.push(incoming);
	else message.plan.splice(index, 1, { ...message.plan[index], ...incoming });
	if (data?.currentTaskId) message.currentTaskId = data.currentTaskId;
	if (message.spec) message.spec = { ...message.spec, tasks: message.plan.map((task) => ({ ...task })) };
	const planPart = lastPlanPart(message);
	if (planPart) {
		const partIndex = planPart.tasks.findIndex((task) => task.id === incoming.id);
		if (partIndex === -1) planPart.tasks.push({ ...incoming });
		else planPart.tasks.splice(partIndex, 1, { ...planPart.tasks[partIndex], ...incoming });
		if (data?.currentTaskId) planPart.currentTaskId = data.currentTaskId;
	}
	scrollToBottom();
}

async function ensurePrivacy(provider) {
	if (!provider) return false;
	const key = `notespace:ai-privacy:${provider.id}`;
	try {
		if (localStorage.getItem(key) === "ack") return true;
	} catch {
		return true;
	}
	try {
		await ElMessageBox.confirm(
			`本次对话会将当前笔记${props.noteTitle ? `《${props.noteTitle}》` : ""}的相关内容与选中文字发送给「${provider.name}」处理。是否继续？`,
			"内容发送提示",
			{ confirmButtonText: "继续发送", cancelButtonText: "取消", type: "warning" },
		);
	} catch {
		return false;
	}
	try {
		localStorage.setItem(key, "ack");
	} catch {
		/* 隐私确认记录只在浏览器存储可用时保存。 */
	}
	return true;
}

function collectUserParts() {
	const segments = composerRef.value?.getSegments?.() || [];
	const parts = [];
	for (const segment of segments) {
		if (segment.type === "text") {
			if (!segment.text.trim()) continue;
			parts.push({ type: "text", text: segment.text });
		} else if (segment.type === "reference" && segment.reference) {
			parts.push({ type: "reference", reference: segment.reference });
		} else if (segment.type === "spec") {
			parts.push({ type: "spec" });
		}
	}
	if (!parts.length && input.value.trim()) parts.push({ type: "text", text: input.value });
	return parts;
}

function orderedReferences(parts) {
	const seen = new Set();
	const list = [];
	for (const part of parts) {
		if (part.type !== "reference") continue;
		const key = referenceKey(part.reference);
		if (seen.has(key)) continue;
		seen.add(key);
		list.push(part.reference);
	}
	return list;
}

async function send() {
	if (busy.value) return;
	const text = input.value.trim();
	if (!text) return;
	const parts = collectUserParts();
	const useSpec = specMode.value || mentionsSpec(text) || pendingSpec.value;
	await runChat({ text, useSpec, parts });
}

async function runChat({ text, useSpec, specAction = "", planId = "", parts = null }) {
	if (busy.value) return;
	const content = String(text || "").trim();
	if (!content) return;
	const messageParts = Array.isArray(parts) && parts.length ? parts : [{ type: "text", text: content }];
	closeMention();
	const unsupported = unsupportedCommand(content);
	if (unsupported) {
		ElMessage.info(unsupported === "@" ? "请先选择 @ 命令" : `@${unsupported} 暂未开放`);
		return;
	}
	if (!validateReferences()) return;
	if (!hasProvider.value) {
		ElMessage.warning("请先在设置中添加并启用 AI 服务商");
		return;
	}
	if (!activeModel.value) {
		ElMessage.warning("请先选择模型");
		return;
	}
	const provider = activeProvider.value;
	const inlineReferences = orderedReferences(messageParts);
	const messageReferences = (inlineReferences.length ? inlineReferences : references.value).map((reference) => ({ ...reference }));
	const prepared = await props.beforeSend?.();
	const effectiveSelection = (prepared?.selection ?? selectionText.value ?? "").trim();
	const confirmed = await ensurePrivacy(provider);
	if (!confirmed) return;
	const userMessage = {
		id: nextId(),
		role: "user",
		content,
		parts: messageParts,
		references: messageReferences,
		specMode: useSpec,
		streaming: false,
		stopped: false,
		error: "",
	};
	scrollPaused.value = false;
	messages.value.push(userMessage);
	input.value = "";
	references.value = [];
	specMode.value = false;
	composerRef.value?.reset?.();
	const history = messages.value
		.filter((message) => message.role === "user" || message.role === "assistant")
		.map((message) => ({ role: message.role, content: message.content }));
	const assistant = reactive({ id: nextId(), role: "assistant", content: "", reasoning: "", parts: [], plan: [], currentTaskId: "", spec: null, streaming: true, stopped: false, error: "" });
	messages.value.push(assistant);
	let canvasImages = [];
	if (provider.vision && props.settings?.attachCanvasImages && props.noteContent) {
		try {
			canvasImages = await collectCanvasImages(props.noteContent, { max: 2 });
		} catch {
			canvasImages = [];
		}
	}
	busy.value = true;
	controller = new AbortController();
	const activeController = controller;
	const isNewConversation = !conversationId.value;
	const titleProviderId = provider.id;
	const titleModel = activeModel.value;
	scrollToBottom();
	const body = {
		mode: useSpec ? "spec" : "agent",
		notePath: props.notePath,
		providerId: provider.id,
		model: activeModel.value,
		messages: history,
		userParts: messageParts,
		context: {
			notePaths: messageReferences.filter((reference) => reference.kind === "note" && reference.notePath).map((reference) => reference.notePath),
			references: messageReferences.map((reference) => ({
				kind: reference.kind,
				noteId: reference.noteId,
				notePath: reference.notePath,
				title: reference.title,
				label: reference.label,
				...(reference.kind === "range"
					? {
							quote: reference.quote,
							prefix: reference.prefix,
							suffix: reference.suffix,
							headingPath: reference.headingPath,
						}
					: {}),
				...(reference.kind === "canvas" ? { canvasIndex: reference.canvasIndex, headingPath: reference.headingPath } : {}),
			})),
			selection: effectiveSelection,
		},
		skillIds: [...selectedSkillIds.value],
		...(canvasImages.length ? { images: canvasImages } : {}),
		...(conversationId.value ? { conversationId: conversationId.value } : {}),
		...(specAction ? { specAction } : {}),
		...(planId ? { planId } : {}),
	};
	try {
		await streamChat(body, {
			signal: activeController.signal,
			onEvent: (event, data) => {
				if (activeController.signal.aborted) return;
				if (event === "meta") {
					if (data?.conversationId) {
						conversationId.value = data.conversationId;
						if (isNewConversation) requestConversationTitle(data.conversationId, titleProviderId, titleModel);
					}
				} else if (event === "delta") {
					if (typeof data?.text === "string") {
						assistant.content += data.text;
						appendPartText(assistant, "text", data.text);
					}
					scrollToBottom();
				} else if (event === "reasoning") {
					if (typeof data?.text === "string") {
						assistant.reasoning += data.text;
						appendPartText(assistant, "reasoning", data.text);
						followReasoning(assistant);
					}
					scrollToBottom();
				} else if (event === "tool") {
					handleToolEvent(assistant, data);
				} else if (event === "plan") {
					handlePlanEvent(assistant, data);
				} else if (event === "task") {
					handleTaskEvent(assistant, data);
				} else if (event === "proposal") {
					pushProposal(assistant, data?.proposal, effectiveSelection);
				} else if (event === "spec") {
					handleSpecEvent(assistant, data);
				} else if (event === "error") {
					assistant.error = data?.error || "AI 请求失败";
				}
			},
		});
	} catch (error) {
		if (activeController.signal.aborted) assistant.stopped = true;
		else assistant.error = error.message || "AI 请求失败";
	} finally {
		assistant.streaming = false;
		busy.value = false;
		if (controller === activeController) controller = null;
		scrollToBottom();
		if (props.notePath) void loadHistory();
	}
}

function confirmSpec(message) {
	if (busy.value || !message?.spec) return;
	void runChat({ text: "确认并执行", useSpec: true, specAction: "confirm", planId: message.spec.planId });
}

function cancelSpec(message) {
	if (busy.value || !message?.spec) return;
	void runChat({ text: "取消 Spec 流程", useSpec: true, specAction: "cancel", planId: message.spec.planId });
}

function modifySpec() {
	specMode.value = true;
	composerRef.value?.insertSpec?.();
	focusComposer();
}

function stop() {
	const last = [...messages.value].reverse().find((message) => message.streaming);
	if (last) last.stopped = true;
	controller?.abort();
}

function acceptProposal(message, card) {
	if (!card || card.applied) return;
	if (card.type === "insert") emit("insert-markdown", card.payload.markdown || "");
	else if (card.type === "replace_selection") emit("replace-selection", card.payload.markdown || "");
	else if (card.type === "create_note") emit("create-note", card.payload);
	else if (card.type === "update_note") emit("update-note", card.payload);
	else if (card.type === "create_canvas") emit("create-canvas", card.payload);
	else if (card.type === "create_reference") emit("create-reference", card.payload);
	else return;
	card.applied = true;
}

function rejectProposal(message, card) {
	message.parts = message.parts.filter((part) => part.type !== "proposal" || part.proposal.id !== card.id);
}

async function runMcpCall(message, card) {
	if (card.busy || card.applied) return;
	card.busy = true;
	card.mcpError = "";
	try {
		const result = await callAiMcpTool({
			serverId: card.payload.serverId,
			tool: card.payload.tool,
			args: card.payload.args && typeof card.payload.args === "object" ? card.payload.args : {},
		});
		if (result?.ok) {
			card.mcpResult = stringify(result.result);
			card.applied = true;
			message.parts.push({
				type: "tool",
				id: nextId(),
				name: card.payload.tool || "MCP 工具",
				args: card.payload.args || {},
				status: "done",
				result: card.mcpResult,
				error: "",
				open: false,
			});
			ElMessage.success("MCP 工具调用完成");
		} else {
			card.mcpError = result?.error || "MCP 工具调用失败";
			message.parts.push({
				type: "tool",
				id: nextId(),
				name: card.payload.tool || "MCP 工具",
				args: card.payload.args || {},
				status: "error",
				result: "",
				error: card.mcpError,
				open: false,
			});
			ElMessage.error(card.mcpError);
		}
	} catch (error) {
		card.mcpError = error.message || "MCP 工具调用失败";
		ElMessage.error(card.mcpError);
	} finally {
		card.busy = false;
		scrollToBottom();
	}
}

function onInputKeydown(event) {
	if (mentionState.open) {
		if (event.key === "Escape") {
			event.preventDefault();
			closeMention();
			return;
		}
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			moveMention(event.key === "ArrowDown" ? 1 : -1);
			return;
		}
		if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			chooseMention();
			return;
		}
	}
	if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
	event.preventDefault();
	if (!busy.value) void send();
}

function proposalTitle(card) {
	return {
		insert: "插入内容",
		replace_selection: "替换选区",
		create_note: "创建笔记",
		update_note: "更新笔记",
		create_canvas: "创建画布",
		create_reference: "插入引用",
		mcp_call: "调用 MCP 工具",
	}[card.type] || "提案";
}

function proposalButton(card) {
	return {
		insert: "插入",
		replace_selection: "替换选区",
		create_note: "创建",
		update_note: "更新",
		create_canvas: "插入画布",
		create_reference: "插入引用",
		mcp_call: "允许调用",
	}[card.type] || "应用";
}

function openCanvasLightbox(card) {
	const canvas = card?.canvas;
	if (!canvas?.doc) return;
	canvasLightbox.value = {
		kind: canvas.kind,
		source: JSON.stringify(canvas.doc),
		title: canvas.title || canvas.label || "画布",
	};
}

function closeCanvasLightbox() {
	canvasLightbox.value = null;
}

function handleCanvasLightboxKeydown(event) {
	if (event.key === "Escape" && canvasLightbox.value) closeCanvasLightbox();
}

onMounted(() => {
	loadConversation();
	window.addEventListener("keydown", handleCanvasLightboxKeydown);
});

onBeforeUnmount(() => {
	loadToken++;
	clearTimeout(historyTimer);
	hideReferencePreviewNow();
	window.removeEventListener("keydown", handleCanvasLightboxKeydown);
});
</script>

<template>
	<div class="ai-assistant-panel">
		<header class="ai-panel-header">
			<div class="ai-panel-heading">
				<strong>AI 助手</strong>
				<div class="ai-panel-actions">
					<el-button text :icon="Clock" aria-label="会话历史" @click="openHistory">历史</el-button>
					<el-button text :icon="Plus" :disabled="busy" aria-label="新建会话" @click="newConversation">新建</el-button>
					<el-button text :icon="Setting" aria-label="打开 AI 设置" @click="emit('open-settings')"></el-button>
					<el-button text :icon="Close" aria-label="关闭 AI 助手" @click="emit('close')"></el-button>
				</div>
			</div>
			<div v-if="noteTitle || notePath || currentTitle" class="ai-panel-subtitle">
				<span v-if="noteTitle || notePath" class="ai-panel-note" :title="noteTitle || notePath">{{ noteTitle || notePath }}</span>
				<span v-if="currentTitle" class="ai-panel-conversation" :title="currentTitle">{{ currentTitle }}</span>
			</div>
		</header>
		<div class="ai-panel-config">
			<el-select v-model="modelKey" size="small" class="ai-model-select" placeholder="选择模型" :disabled="!modelGroups.length">
				<el-option-group v-for="group in modelGroups" :key="group.label" :label="group.label">
					<el-option v-for="option in group.options" :key="option.value" :label="option.label" :value="option.value" />
				</el-option-group>
			</el-select>
			<el-tooltip v-if="activeProvider && !activeProvider.tools" content="当前 AI 服务未启用工具调用，无法读取笔记；请到设置中勾选「支持工具调用」">
				<el-tag size="small" type="warning" effect="plain" class="ai-tools-off-tag">工具未启用</el-tag>
			</el-tooltip>
		</div>
		<div ref="listRef" v-loading="loading" class="ai-message-list">
			<div v-if="!messages.length && !loading" class="ai-empty">
				<el-icon class="ai-empty-icon"><Tools /></el-icon>
				<p>输入问题开始对话；输入 # 引用笔记内容，输入 @ 使用命令。</p>
				<p class="ai-empty-hint">所有写入都会以提案形式出现，只有点击按钮后才应用到笔记。</p>
			</div>
			<div v-for="message in messages" :key="message.id" class="ai-message" :class="'ai-message-' + message.role">
				<div class="ai-message-role">{{ message.role === "user" ? "你" : "AI" }}</div>
				<div class="ai-message-body">
					<template v-if="message.role === 'user'">
						<div class="ai-message-text">
							<template v-for="(part, index) in userParts(message)" :key="index"><span v-if="part.type === 'text'" class="ai-message-text-run">{{ part.text }}</span> <span v-else-if="part.type === 'reference'" class="ai-message-inline-tag" v-ref-preview="part.reference">{{ referenceTagLabel(part.reference) }}</span> <span v-else-if="part.type === 'spec'" class="ai-message-inline-tag ai-message-inline-spec">Spec 自主执行</span></template>
						</div>
					</template>
					<template v-else>
						<template v-for="(part, index) in message.parts" :key="index">
							<div v-if="part.type === 'reasoning'" class="ai-message-reasoning">
								<button type="button" class="ai-message-reasoning-head" @click="toggleReasoning(message, part, index)"><span>思考过程</span> <span v-if="message.streaming && index === message.parts.length - 1" class="ai-message-reasoning-live"><span class="ai-message-reasoning-spinner" aria-hidden="true"></span>思考中</span> <span class="ai-message-reasoning-toggle">{{ part.open ? "收起" : "展开" }}</span></button>
								<div v-if="part.open" :ref="(el) => setReasoningBodyRef(message.id + '-' + index, el)" class="ai-message-reasoning-body">{{ part.text }}</div>
							</div>
							<div v-else-if="part.type === 'tool' && specOutputVisible(message)" class="ai-tool" :class="'ai-tool-' + part.status">
								<button type="button" class="ai-tool-head" @click="part.open = !part.open"><span class="ai-tool-title">工具调用 · {{ toolLabel(part.name) }}</span> <el-tag size="small" :type="part.status === 'error' ? 'danger' : part.status === 'running' ? 'warning' : 'success'" effect="plain">{{ toolStatusLabel(part.status) }}</el-tag> <span class="ai-tool-toggle">{{ part.open ? "收起" : "详情" }}</span></button>
								<p v-if="!part.open && (part.result || part.error)" class="ai-tool-summary">{{ toolSummaryText(part) }}</p>
								<div v-if="part.open" class="ai-tool-detail">
									<p class="ai-tool-label">参数</p>
									<pre class="ai-tool-pre">{{ stringify(part.args) || "（无参数）" }}</pre>
									<template v-if="part.error"><p class="ai-tool-label">错误</p> <pre class="ai-tool-pre ai-tool-pre-error">{{ part.error }}</pre></template>
									<template v-else-if="part.result"><p class="ai-tool-label">结果</p> <pre class="ai-tool-pre">{{ part.result }}</pre></template>
								</div>
							</div>
							<MdPreview v-else-if="part.type === 'text'" class="ai-message-markdown" :theme="editorTheme" :editor-id="'ai-message-' + message.id + '-' + index" :model-value="part.text" :sanitize="sanitizeMarkdown" code-theme="github" preview-theme="github" no-mermaid no-echarts no-img-zoom-in />
							<div v-else-if="part.type === 'plan' && !message.spec && index === lastPlanIndex(message)" class="ai-plan">
								<button type="button" class="ai-plan-head" @click="part.open = !part.open"><span>任务清单</span> <span class="ai-plan-progress">已完成 {{ planDoneCount(part.tasks) }} / {{ part.tasks.length }}</span> <span class="ai-plan-toggle">{{ part.open ? "收起" : "展开" }}</span></button>
								<ul v-if="part.open" class="ai-plan-list">
									<li v-for="task in part.tasks" :key="task.id" class="ai-plan-item" :class="'ai-plan-item-' + task.status">
										<div class="ai-plan-item-head">
											<span class="ai-plan-item-title">{{ task.title }}</span>
											<el-tag size="small" :type="planStatusType(task.status)" effect="plain">{{ planStatusLabel(task.status) }}</el-tag>
										</div>
										<p v-if="task.summary" class="ai-plan-item-summary">{{ task.summary }}</p>
									</li>
								</ul>
							</div>
							<div v-else-if="part.type === 'proposal' && specOutputVisible(message)" class="ai-proposals">
								<div class="ai-proposal" :class="'ai-proposal-' + part.proposal.type">
									<div class="ai-proposal-head">
										<strong>{{ proposalTitle(part.proposal) }}</strong>
										<el-tag v-if="part.proposal.applied" size="small" type="success" effect="plain">已应用</el-tag>
									</div>
									<p v-if="part.proposal.preview" class="ai-proposal-preview-text">{{ part.proposal.preview }}</p>
									<template v-if="part.proposal.type === 'insert'">
										<div class="ai-proposal-markdown">
											<MarkdownPreview :model-value="part.proposal.payload.markdown" :theme="editorTheme" :editor-id="'ai-proposal-' + part.proposal.id" />
										</div>
										<details class="ai-proposal-source">
											<summary>查看源码</summary>
											<pre class="ai-proposal-pre">{{ part.proposal.payload.markdown }}</pre>
										</details>
									</template>
									<template v-else-if="part.proposal.type === 'replace_selection'">
										<p class="ai-proposal-label">原文</p>
										<pre class="ai-proposal-pre ai-proposal-pre-muted">{{ shortText(part.proposal.original, 240) || "（未记录原文）" }}</pre>
										<p class="ai-proposal-label">建议</p>
										<div class="ai-proposal-markdown">
											<MarkdownPreview :model-value="part.proposal.payload.markdown" :theme="editorTheme" :editor-id="'ai-proposal-' + part.proposal.id" />
										</div>
										<details class="ai-proposal-source">
											<summary>查看源码</summary>
											<pre class="ai-proposal-pre">{{ part.proposal.payload.markdown }}</pre>
										</details>
									</template>
									<template v-else-if="part.proposal.type === 'create_note'"><p class="ai-proposal-meta">标题： {{ part.proposal.payload.title }}</p> <p v-if="part.proposal.payload.folder" class="ai-proposal-meta">目录： {{ part.proposal.payload.folder }}</p> <pre class="ai-proposal-pre">{{ shortText(part.proposal.payload.content, 320) || "（空内容）" }}</pre></template>
									<template v-else-if="part.proposal.type === 'update_note'"><p class="ai-proposal-meta">目标： {{ part.proposal.payload.path || part.proposal.payload.noteId }}</p> <p v-if="part.proposal.payload.summary" class="ai-proposal-meta">摘要： {{ part.proposal.payload.summary }}</p> <pre class="ai-proposal-pre">{{ shortText(part.proposal.payload.content, 320) }}</pre></template>
									<template v-else-if="part.proposal.type === 'create_canvas'">
										<template v-if="part.proposal.canvas">
											<p class="ai-proposal-meta">{{ part.proposal.canvas.label }} · 节点 {{ part.proposal.canvas.nodeCount }} · 连线 {{ part.proposal.canvas.edgeCount }}</p>
											<ul v-if="part.proposal.canvas.nodes.length" class="ai-proposal-nodes">
												<li v-for="(node, nodeIndex) in part.proposal.canvas.nodes" :key="nodeIndex">{{ node }}</li>
											</ul>
											<CanvasPreview v-if="part.proposal.canvas.doc" class="ai-proposal-canvas" :kind="part.proposal.canvas.kind" :source="JSON.stringify(part.proposal.canvas.doc)" :height="180" @fullscreen="openCanvasLightbox(part.proposal)" />
										</template>
										<p v-else class="ai-proposal-error">画布结构无法解析，不能插入。</p>
									</template>
									<template v-else-if="part.proposal.type === 'create_reference'"><p class="ai-proposal-meta">目标： {{ part.proposal.payload.label }}</p> <pre class="ai-proposal-pre">{{ part.proposal.payload.markdown }}</pre></template>
									<template v-else-if="part.proposal.type === 'mcp_call'"><p class="ai-proposal-meta">服务： {{ part.proposal.payload.serverId }}</p> <p class="ai-proposal-meta">工具： {{ part.proposal.payload.tool }}</p> <pre class="ai-proposal-pre">{{ stringify(part.proposal.payload.args) || "（无参数）" }}</pre> <pre v-if="part.proposal.mcpResult" class="ai-proposal-pre ai-proposal-pre-result">{{ part.proposal.mcpResult }}</pre> <p v-if="part.proposal.mcpError" class="ai-proposal-error">{{ part.proposal.mcpError }}</p></template>
									<div class="ai-proposal-actions">
										<el-button v-if="part.proposal.type === 'mcp_call'" size="small" type="primary" :loading="part.proposal.busy" :disabled="part.proposal.applied" @click="runMcpCall(message, part.proposal)">{{ proposalButton(part.proposal) }}</el-button>
										<el-button v-else size="small" type="primary" :disabled="part.proposal.applied || (part.proposal.type === 'create_canvas' && !part.proposal.canvas)" @click="acceptProposal(message, part.proposal)">{{ proposalButton(part.proposal) }}</el-button>
										<el-button size="small" :disabled="part.proposal.busy" @click="rejectProposal(message, part.proposal)">拒绝</el-button>
									</div>
								</div>
							</div>
						</template>
						<div v-if="message.spec" class="ai-spec-card" :class="'ai-spec-' + message.spec.phase">
							<div class="ai-spec-head">
								<span class="ai-spec-title">Spec 自主执行</span>
								<el-tag size="small" :type="specPhaseType(message.spec.phase)" effect="plain">{{ specPhaseLabel(message.spec.phase) }}</el-tag>
							</div>
							<template v-if="message.spec.requirements && (message.spec.phase === 'clarify' || message.spec.phase === 'plan')"><p class="ai-spec-label">需求摘要</p> <p class="ai-spec-requirements">{{ message.spec.requirements }}</p></template>
							<template v-if="message.spec.questions && message.spec.questions.length">
								<p class="ai-spec-label">待确认问题</p>
								<ul class="ai-spec-questions">
									<li v-for="(question, questionIndex) in message.spec.questions" :key="questionIndex">{{ question }}</li>
								</ul>
								<p v-if="message.spec.phase === 'clarify'" class="ai-spec-hint">请在下方输入回答并发送，我会根据回答重新分析需求。</p>
							</template>
							<template v-if="message.spec.tasks && message.spec.tasks.length">
								<p class="ai-spec-label">任务计划 · 已完成 {{ planDoneCount(message.spec.tasks) }} / {{ message.spec.tasks.length }}</p>
								<ul class="ai-spec-tasks">
									<li v-for="task in message.spec.tasks" :key="task.id" class="ai-spec-task" :class="'ai-spec-task-' + task.status">
										<div class="ai-spec-task-head">
											<span class="ai-spec-task-title">{{ task.title }}</span>
											<el-tag size="small" :type="planStatusType(task.status)" effect="plain">{{ planStatusLabel(task.status) }}</el-tag>
										</div>
										<p v-if="task.summary" class="ai-spec-task-summary">{{ task.summary }}</p>
									</li>
								</ul>
							</template>
							<div v-if="canConfirmSpec(message)" class="ai-spec-actions">
								<el-button type="primary" size="small" @click="confirmSpec(message)">确认并执行</el-button>
								<el-button size="small" @click="modifySpec(message)">修改需求</el-button>
								<el-button size="small" @click="cancelSpec(message)">取消</el-button>
							</div>
							<p v-else-if="message.spec.phase === 'cancelled'" class="ai-spec-hint">Spec 流程已取消。</p>
						</div>
						<div v-if="message.streaming && !message.parts.length" class="ai-message-thinking">正在思考…</div>
					</template>
					<p v-if="message.error" class="ai-message-error">{{ message.error }}</p>
					<p v-else-if="message.stopped" class="ai-message-stopped">已停止生成，可继续发送消息。</p>
					<p v-if="(message.stopped || message.error) && planRemainingCount(message)" class="ai-message-stopped">还有 {{ planRemainingCount(message) }} 个任务未完成，可发送「继续」执行剩余任务。</p>
				</div>
			</div>
		</div>
		<footer class="ai-composer">
			<el-alert v-if="!hasProvider" class="ai-composer-alert" type="warning" :closable="false" show-icon title="尚未配置 AI 服务商">
				<template #default>
					<el-button link type="primary" :icon="Setting" @click="emit('open-settings')">去设置</el-button>
				</template>
			</el-alert>
			<div v-if="mentionState.open" ref="mentionListRef" class="ai-mention">
				<template v-if="mentionState.mode === 'notes'">
					<div class="ai-mention-head">
						<span>引用笔记</span>
						<span class="ai-mention-hint">搜索标题或路径，选择后拖选正文</span>
					</div>
					<div class="ai-mention-list">
						<button v-for="(note, index) in mentionNotes" :key="note.path" type="button" class="ai-mention-item" :class="{ active: index === mentionState.activeIndex }" @mousedown.prevent @click="openRangePicker(note)"><span class="ai-mention-main"><span class="ai-mention-title">{{ noteLabel(note) }}</span> <span class="ai-mention-path">{{ note.path }}</span></span> <el-tag v-if="note.locked" size="small" type="warning" effect="plain">已加锁</el-tag> <span v-else class="ai-mention-action">选择内容</span></button>
						<p v-if="!mentionNotes.length" class="ai-mention-empty">没有匹配的笔记</p>
					</div>
				</template>
				<template v-else>
					<div class="ai-mention-head">
						<span>命令</span>
						<span class="ai-mention-hint">首期仅支持 Spec 自主执行</span>
					</div>
					<div class="ai-mention-list">
						<button v-for="(command, index) in commandOptions" :key="command.key" type="button" class="ai-mention-item" :class="{ active: index === mentionState.activeIndex }" @mousedown.prevent @click="selectCommand(command)"><span class="ai-mention-main"><span class="ai-mention-title">@ {{ command.name }}</span> <span class="ai-mention-path">{{ command.description }}</span></span> <span class="ai-mention-action">选择</span></button>
						<p v-if="!commandOptions.length" class="ai-mention-empty">该命令暂未开放</p>
					</div>
				</template>
				<div class="ai-mention-footer">↑↓ 选择 · Enter 确认 · Esc 关闭</div>
			</div>
			<AiInlineComposer ref="composerRef" v-model="input" :disabled="!hasProvider" placeholder="输入问题，Enter 发送，Shift+Enter 换行；# 引用笔记，@ 使用命令" @input="handleComposerInput" @keydown="onInputKeydown" @remove-tag="handleComposerTagRemove" />
			<div class="ai-composer-actions">
				<span class="ai-composer-hint">{{ busy ? "正在生成，可随时停止" : "AI 可能会出错，请核对生成内容" }}</span>
				<el-button v-if="busy" size="small" @click="stop">停止</el-button>
				<el-button v-else size="small" type="primary" :icon="Promotion" :disabled="!canSend || !input.trim()" @click="send">发送</el-button>
			</div>
		</footer>
		<div v-if="historyOpen" class="ai-history-overlay" @click.self="historyOpen = false">
			<div class="ai-history-panel">
				<div class="ai-history-head">
					<strong>会话历史</strong>
					<el-button text :icon="Close" aria-label="关闭会话历史" @click="historyOpen = false"></el-button>
				</div>
				<el-input v-model="historyKeyword" size="small" clearable :prefix-icon="Search" placeholder="搜索标题或消息内容" @input="scheduleHistorySearch" />
				<div v-loading="historyLoading" class="ai-history-list">
					<div v-for="item in conversations" :key="item.id" class="ai-history-item" :class="{ active: item.id === conversationId }" @click="switchConversation(item)">
						<div class="ai-history-main">
							<span class="ai-history-title">{{ item.title || "未命名会话" }}</span>
							<span class="ai-history-time">{{ formatConversationTime(item.updated) }}</span>
						</div>
						<div class="ai-history-actions">
							<el-button text size="small" :icon="EditPen" aria-label="重命名会话" @click.stop="renameConversation(item)"></el-button>
							<el-button text size="small" :icon="Delete" aria-label="删除会话" @click.stop="removeConversation(item)"></el-button>
						</div>
					</div>
					<p v-if="!historyLoading && !conversations.length" class="ai-history-empty">{{ historyKeyword.trim() ? "没有匹配的会话" : "还没有历史会话，发送消息后会自动保存" }}</p>
				</div>
			</div>
		</div>
		<NoteRangePicker v-model="rangePickerOpen" :note="rangePickerNote" :current-path="notePath" :existing-keys="existingReferenceKeys" @confirm="handleRangeConfirm" />
		<Teleport to="body">
			<div v-if="canvasLightbox" class="ns-canvas-lightbox ai-canvas-lightbox" @click="closeCanvasLightbox">
				<div class="ns-canvas-lightbox-panel ai-canvas-lightbox-panel" @click.stop>
					<div class="ns-canvas-lightbox-bar">
						<span>{{ canvasLightbox.title }}</span>
						<button type="button" class="ns-canvas-lightbox-close" title="关闭" aria-label="关闭" @click.stop="closeCanvasLightbox">×</button>
					</div>
					<CanvasPreview :kind="canvasLightbox.kind" :source="canvasLightbox.source" :height="canvasLightboxHeight" />
				</div>
			</div>
		</Teleport>
	</div>
</template>

<style scoped>
.ai-assistant-panel {
	position: relative;
	display: flex;
	flex-direction: column;
	height: 100%;
	min-height: 0;
	background: var(--el-bg-color-overlay);
}
.ai-panel-header {
	display: flex;
	flex-direction: column;
	gap: 5px;
	padding: 12px 16px 10px;
	border-bottom: 1px solid var(--el-border-color-lighter);
}
.ai-panel-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	min-width: 0;
}
.ai-panel-heading strong {
	flex-shrink: 0;
	font-size: 15px;
	white-space: nowrap;
}
.ai-panel-subtitle {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}
.ai-panel-note {
	min-width: 0;
	font-size: 12px;
	color: var(--el-text-color-secondary);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ai-panel-conversation {
	flex: 1;
	min-width: 0;
	font-size: 12px;
	color: var(--el-text-color-placeholder);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ai-panel-actions {
	display: flex;
	align-items: center;
	gap: 2px;
	flex-shrink: 0;
}
.ai-panel-config {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 16px;
	border-bottom: 1px solid var(--el-border-color-lighter);
}
.ai-model-select {
	flex: 1;
	min-width: 0;
}
.ai-tools-off-tag {
	flex-shrink: 0;
}
.ai-message-list {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	padding: 12px 16px 4px;
	display: flex;
	flex-direction: column;
	gap: 14px;
}
.ai-empty {
	margin: auto;
	max-width: 280px;
	text-align: center;
	color: var(--el-text-color-secondary);
}
.ai-empty-icon {
	font-size: 26px;
	color: var(--el-color-primary);
}
.ai-empty p {
	margin: 8px 0 0;
	font-size: 12px;
	line-height: 1.7;
}
.ai-empty-hint {
	color: var(--el-text-color-placeholder);
}
.ai-message {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}
.ai-message-role {
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-message-body {
	display: flex;
	flex-direction: column;
	gap: 8px;
	min-width: 0;
}
.ai-message-text {
	padding: 8px 12px;
	border-radius: 10px;
	background: var(--el-fill-color-light);
	font-size: 12px;
	line-height: 1.75;
	overflow-wrap: anywhere;
}
.ai-message-text-run {
	white-space: pre-wrap;
}
.ai-message-inline-tag {
	display: inline-flex;
	align-items: center;
	max-width: 100%;
	margin: 0 2px;
	padding: 1px 7px;
	border-radius: 6px;
	background: var(--el-color-primary-light-8);
	color: var(--el-color-primary-dark-2);
	font-size: 11px;
	line-height: 1.6;
	vertical-align: middle;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ai-message-inline-spec {
	background: var(--el-color-primary);
	color: var(--el-color-white);
}
.ai-message-user {
	align-items: flex-end;
}
.ai-message-user .ai-message-role {
	display: none;
}
.ai-message-user .ai-message-text {
	background: var(--el-color-primary-light-9);
	color: var(--el-text-color-primary);
	max-width: 92%;
}
.ai-message-reasoning {
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	background: var(--el-fill-color-lighter);
	overflow: hidden;
}
.ai-message-reasoning-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	width: 100%;
	padding: 6px 10px;
	border: none;
	background: transparent;
	color: var(--el-text-color-secondary);
	font-size: 12px;
	cursor: pointer;
	text-align: left;
}
.ai-message-reasoning-toggle {
	font-size: 11px;
	color: var(--el-text-color-placeholder);
}
.ai-message-reasoning-live {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin-left: auto;
	color: var(--el-color-primary);
	font-size: 11px;
}
.ai-message-reasoning-spinner {
	width: 10px;
	height: 10px;
	border: 1.5px solid currentColor;
	border-right-color: transparent;
	border-radius: 50%;
	animation: ai-reasoning-spin 0.8s linear infinite;
}
@keyframes ai-reasoning-spin {
	to {
		transform: rotate(360deg);
	}
}
.ai-message-reasoning-live + .ai-message-reasoning-toggle {
	margin-left: 0;
}
.ai-message-reasoning-body {
	max-height: 220px;
	overflow-y: auto;
	padding: 0 10px 8px;
	color: var(--el-text-color-secondary);
	font-size: 12px;
	line-height: 1.65;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
.ai-message-markdown {
	min-width: 0;
	max-width: 100%;
	padding: 7px 10px;
	border-radius: 10px;
	background: var(--el-fill-color-light);
	/* 局部覆盖全局文档排版 token，避免 16px !important 撑大 AI 正文 */
	--doc-font-size: 12px;
	--doc-line-height: 1.65;
	--doc-paragraph-gap: 0.5em;
	--doc-h1: 16px;
	--doc-h2: 15px;
	--doc-h3: 14px;
	--doc-h4: 13px;
	font-size: 12px;
	line-height: 1.65;
	overflow-wrap: anywhere;
}
.ai-message-markdown :deep(.md-editor-preview-wrapper),
.ai-message-markdown :deep(.md-editor-preview) {
	padding: 0;
	background: transparent;
}
.ai-message-markdown :deep(.md-editor-preview) {
	font-size: 12px;
	line-height: 1.65;
	overflow-wrap: anywhere;
}
.ai-message-markdown :deep(.md-editor-preview > :first-child) {
	margin-top: 0;
}
.ai-message-markdown :deep(.md-editor-preview > :last-child) {
	margin-bottom: 0;
}
.ai-message-markdown :deep(.md-editor-preview h1),
.ai-message-markdown :deep(.md-editor-preview h2),
.ai-message-markdown :deep(.md-editor-preview h3),
.ai-message-markdown :deep(.md-editor-preview h4),
.ai-message-markdown :deep(.md-editor-preview h5),
.ai-message-markdown :deep(.md-editor-preview h6) {
	margin: 8px 0 4px !important;
	font-weight: 600;
	line-height: 1.4;
}
.ai-message-markdown :deep(.md-editor-preview h1) {
	font-size: 16px !important;
}
.ai-message-markdown :deep(.md-editor-preview h2) {
	font-size: 15px !important;
}
.ai-message-markdown :deep(.md-editor-preview h3) {
	font-size: 14px !important;
}
.ai-message-markdown :deep(.md-editor-preview h4),
.ai-message-markdown :deep(.md-editor-preview h5),
.ai-message-markdown :deep(.md-editor-preview h6) {
	font-size: 13px !important;
}
.ai-message-markdown :deep(.md-editor-preview p) {
	margin: 4px 0;
}
.ai-message-markdown :deep(.md-editor-preview ul),
.ai-message-markdown :deep(.md-editor-preview ol) {
	margin: 4px 0;
	padding-left: 18px;
}
.ai-message-markdown :deep(.md-editor-preview li) {
	margin: 1px 0;
}
.ai-message-markdown :deep(.md-editor-preview blockquote) {
	margin: 4px 0;
	padding: 2px 8px;
	border-left: 3px solid var(--el-border-color);
	color: var(--el-text-color-secondary);
}
.ai-message-markdown :deep(.md-editor-preview hr) {
	margin: 8px 0;
}
.ai-message-markdown :deep(.md-editor-preview a) {
	overflow-wrap: anywhere;
}
.ai-message-markdown :deep(.md-editor-preview img) {
	max-width: 100%;
	height: auto;
}
.ai-message-markdown :deep(.md-editor-preview table) {
	display: block;
	width: max-content;
	max-width: 100%;
	margin: 6px 0;
	overflow-x: auto;
	font-size: 11px;
}
.ai-message-markdown :deep(.md-editor-preview th),
.ai-message-markdown :deep(.md-editor-preview td) {
	padding: 3px 6px;
}
.ai-message-markdown :deep(.md-editor-preview pre) {
	max-width: 100%;
	margin: 4px 0;
	padding: 6px 8px;
	overflow-x: auto;
	font-size: 11px;
	line-height: 1.55;
}
.ai-message-markdown :deep(.md-editor-preview code) {
	font-size: 11px;
	overflow-wrap: normal;
}
.ai-message-markdown :deep(.md-editor-preview :not(pre) > code) {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
.ai-message-thinking {
	font-size: 12px;
	color: var(--el-text-color-secondary);
}
.ai-message-error {
	margin: 0;
	padding: 6px 10px;
	border-radius: 8px;
	font-size: 12px;
	line-height: 1.6;
	color: var(--el-color-danger);
	background: var(--el-color-danger-light-9);
}
.ai-message-stopped {
	margin: 0;
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-plan {
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	background: var(--el-fill-color-lighter);
	overflow: hidden;
}
.ai-plan-head {
	display: flex;
	align-items: center;
	gap: 8px;
	width: 100%;
	padding: 6px 10px;
	border: none;
	background: transparent;
	color: var(--el-text-color-regular);
	font-size: 12px;
	cursor: pointer;
	text-align: left;
}
.ai-plan-progress {
	margin-left: auto;
	color: var(--el-text-color-secondary);
	font-size: 11px;
}
.ai-plan-toggle {
	color: var(--el-color-primary);
	font-size: 11px;
}
.ai-plan-list {
	display: flex;
	flex-direction: column;
	gap: 6px;
	margin: 0;
	padding: 0 10px 8px;
	list-style: none;
}
.ai-plan-item {
	padding: 6px 8px;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 6px;
	background: var(--el-bg-color);
}
.ai-plan-item-running {
	border-color: var(--el-color-primary-light-5);
}
.ai-plan-item-failed {
	border-color: var(--el-color-danger-light-5);
}
.ai-plan-item-awaiting_confirmation {
	border-color: var(--el-color-warning-light-5);
}
.ai-plan-item-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 12px;
}
.ai-plan-item-title {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}
.ai-plan-item-summary {
	margin: 4px 0 0;
	font-size: 11px;
	line-height: 1.6;
	color: var(--el-text-color-secondary);
	overflow-wrap: anywhere;
}
.ai-spec-card {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 10px 12px;
	border: 1px solid var(--el-color-primary-light-7);
	border-radius: 10px;
	background: var(--el-color-primary-light-9);
}
.ai-spec-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}
.ai-spec-title {
	font-size: 13px;
	font-weight: 600;
}
.ai-spec-label {
	margin: 4px 0 0;
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-spec-requirements {
	margin: 0;
	font-size: 12px;
	line-height: 1.65;
	color: var(--el-text-color-regular);
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
.ai-spec-questions {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin: 0;
	padding-left: 18px;
	font-size: 12px;
	line-height: 1.6;
	overflow-wrap: anywhere;
}
.ai-spec-tasks {
	display: flex;
	flex-direction: column;
	gap: 6px;
	margin: 0;
	padding: 0;
	list-style: none;
}
.ai-spec-task {
	padding: 6px 8px;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 6px;
	background: var(--el-bg-color);
}
.ai-spec-task-running {
	border-color: var(--el-color-primary-light-5);
}
.ai-spec-task-failed {
	border-color: var(--el-color-danger-light-5);
}
.ai-spec-task-awaiting_confirmation {
	border-color: var(--el-color-warning-light-5);
}
.ai-spec-task-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 12px;
}
.ai-spec-task-title {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}
.ai-spec-task-summary {
	margin: 4px 0 0;
	font-size: 11px;
	line-height: 1.6;
	color: var(--el-text-color-secondary);
	overflow-wrap: anywhere;
}
.ai-spec-hint {
	margin: 0;
	font-size: 11px;
	line-height: 1.6;
	color: var(--el-text-color-secondary);
}
.ai-spec-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 4px;
}
.ai-proposals {
	display: flex;
	flex-direction: column;
	gap: 8px;
}
.ai-tool {
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	padding: 6px 10px;
	background: var(--el-bg-color);
}
.ai-tool-running {
	border-color: var(--el-color-warning-light-5);
}
.ai-tool-error {
	border-color: var(--el-color-danger-light-5);
}
.ai-tool-head {
	display: flex;
	align-items: center;
	gap: 8px;
	width: 100%;
	border: none;
	background: transparent;
	padding: 0;
	cursor: pointer;
	font-size: 12px;
	color: var(--el-text-color-regular);
	text-align: left;
}
.ai-tool-title {
	font-weight: 600;
	overflow-wrap: anywhere;
}
.ai-tool-toggle {
	margin-left: auto;
	color: var(--el-color-primary);
	font-size: 11px;
}
.ai-tool-summary {
	margin: 6px 0 0;
	font-size: 11px;
	color: var(--el-text-color-secondary);
	overflow-wrap: anywhere;
}
.ai-tool-detail {
	margin-top: 6px;
}
.ai-tool-label {
	margin: 6px 0 2px;
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-tool-pre {
	margin: 0;
	padding: 6px 8px;
	border-radius: 6px;
	background: var(--el-fill-color-light);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 11px;
	line-height: 1.6;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	max-height: 200px;
	overflow: auto;
}
.ai-tool-pre-error {
	color: var(--el-color-danger);
}
.ai-proposal {
	border: 1px solid var(--el-color-primary-light-7);
	border-radius: 10px;
	padding: 10px 12px;
	background: var(--el-color-primary-light-9);
}
.ai-proposal-head {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: 6px;
	font-size: 13px;
}
.ai-proposal-preview-text {
	margin: 0 0 6px;
	font-size: 12px;
	color: var(--el-text-color-regular);
	line-height: 1.6;
}
.ai-proposal-label {
	margin: 6px 0 2px;
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-proposal-meta {
	margin: 0 0 4px;
	font-size: 12px;
	color: var(--el-text-color-regular);
	overflow-wrap: anywhere;
}
.ai-proposal-pre {
	margin: 0;
	padding: 8px 10px;
	border-radius: 8px;
	background: var(--el-bg-color-overlay);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 11px;
	line-height: 1.6;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	max-height: 220px;
	overflow: auto;
}
.ai-proposal-markdown {
	max-height: 320px;
	overflow: auto;
	padding: 6px 10px;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	background: var(--el-bg-color-overlay);
	font-size: 12px;
}
.ai-proposal-markdown :deep(.md-editor-preview-wrapper) {
	padding: 0;
}
.ai-proposal-source {
	margin-top: 6px;
	font-size: 12px;
}
.ai-proposal-source > summary {
	cursor: pointer;
	color: var(--el-color-primary);
	user-select: none;
}
.ai-proposal-source > .ai-proposal-pre {
	margin-top: 6px;
}
.ai-proposal-pre-muted {
	color: var(--el-text-color-secondary);
}
.ai-proposal-pre-result {
	margin-top: 6px;
}
.ai-proposal-nodes {
	margin: 4px 0 0;
	padding-left: 18px;
	font-size: 12px;
	color: var(--el-text-color-regular);
	line-height: 1.7;
}
.ai-proposal-error {
	margin: 4px 0 0;
	font-size: 12px;
	color: var(--el-color-danger);
}
.ai-proposal-actions {
	display: flex;
	gap: 8px;
	margin-top: 10px;
}
.ai-composer {
	position: relative;
	flex-shrink: 0;
	padding: 10px 16px 14px;
	border-top: 1px solid var(--el-border-color-lighter);
	background: var(--el-bg-color-overlay);
}
.ai-mention {
	position: absolute;
	left: 16px;
	right: 16px;
	bottom: calc(100% - 4px);
	z-index: 20;
	display: flex;
	flex-direction: column;
	gap: 6px;
	max-height: 320px;
	padding: 8px;
	border: 1px solid var(--el-border-color-light);
	border-radius: 10px;
	background: var(--el-bg-color-overlay);
	box-shadow: var(--el-box-shadow-light);
}
.ai-mention-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 12px;
	color: var(--el-text-color-regular);
}
.ai-mention-hint {
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-mention-list {
	display: flex;
	flex-direction: column;
	gap: 2px;
	max-height: 220px;
	overflow: auto;
}
.ai-mention-item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	width: 100%;
	padding: 6px 8px;
	border: 1px solid transparent;
	border-radius: 6px;
	background: transparent;
	color: inherit;
	text-align: left;
	cursor: pointer;
}
.ai-mention-item:hover,
.ai-mention-item.active {
	background: var(--el-color-primary-light-9);
}
.ai-mention-main {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	flex: 1;
}
.ai-mention-title {
	font-size: 12px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ai-mention-path {
	font-size: 11px;
	color: var(--el-text-color-secondary);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ai-mention-action {
	flex-shrink: 0;
	font-size: 11px;
	color: var(--el-color-primary);
}
.ai-mention-empty,
.ai-mention-error {
	margin: 0;
	padding: 8px;
	font-size: 12px;
	color: var(--el-text-color-secondary);
	text-align: center;
}
.ai-mention-error {
	color: var(--el-color-warning);
}
.ai-mention-footer {
	font-size: 11px;
	color: var(--el-text-color-placeholder);
	text-align: right;
}
.ai-composer-alert {
	margin-bottom: 8px;
}
.ai-composer-actions {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-top: 8px;
}
.ai-composer-hint {
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-history-overlay {
	position: absolute;
	inset: 0;
	z-index: 30;
	display: flex;
	justify-content: flex-end;
	background: rgba(0, 0, 0, 0.28);
}
.ai-history-panel {
	display: flex;
	flex-direction: column;
	gap: 8px;
	width: min(340px, 100%);
	height: 100%;
	padding: 12px;
	background: var(--el-bg-color-overlay);
	box-shadow: var(--el-box-shadow);
}
.ai-history-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}
.ai-history-list {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: 4px;
}
.ai-history-item {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px;
	border: 1px solid transparent;
	border-radius: 8px;
	cursor: pointer;
}
.ai-history-item:hover,
.ai-history-item.active {
	background: var(--el-color-primary-light-9);
	border-color: var(--el-color-primary-light-7);
}
.ai-history-main {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	flex: 1;
}
.ai-history-title {
	font-size: 12px;
	color: var(--el-text-color-primary);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ai-history-time {
	font-size: 11px;
	color: var(--el-text-color-secondary);
}
.ai-history-actions {
	display: flex;
	align-items: center;
	flex-shrink: 0;
}
.ai-history-empty {
	margin: 0;
	padding: 16px 8px;
	font-size: 12px;
	color: var(--el-text-color-secondary);
	text-align: center;
}
.ai-canvas-lightbox-panel :deep(.ns-canvas-preview-tool[title="全屏查看"]) {
	display: none;
}
@media (max-width: 800px) {
	.ai-message-list {
		padding: 10px 12px 4px;
	}
	.ai-composer {
		padding: 8px 12px calc(10px + env(safe-area-inset-bottom));
	}
	.ai-mention {
		left: 12px;
		right: 12px;
	}
}
</style>
