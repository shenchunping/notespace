<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
	Document,
	Folder,
	FolderOpened,
	Plus,
	Search,
	Star,
	StarFilled,
	Delete,
	Setting,
	UploadFilled,
	Paperclip,
	MoreFilled,
	Share,
	Check,
	Collection,
	Refresh,
	Download,
	Lock,
	ArrowRight,
	SwitchButton,
	EditPen,
	CopyDocument,
	Menu,
	ArrowLeft,
	Clock,
	FullScreen,
	Aim,
	Operation,
	ArrowUp,
	ArrowDown,
	Fold,
	Expand,
	View,
	Moon,
	Sunny,
	Printer,
	DocumentCopy,
	Loading,
	Connection,
	ChatDotRound,
	MagicStick,
} from "@element-plus/icons-vue";
import { api, uploadFile } from "../api/client.js";
import { consolidateAiMemories, fetchAiProviders, fetchAiSettings, fetchAiSkills } from "../api/ai.js";
import { createSaveQueue } from "../utils/save-queue.js";
import { extractAttachments, parseAttachmentUrl, withFileSize } from "../utils/attachments.js";
import { createUploadId } from "../utils/browser-compat.js";
import MarkdownEditor from "../components/MarkdownEditor.vue";
import MarkdownPreview from "../components/MarkdownPreview.vue";
import NoteReferencePicker from "../components/NoteReferencePicker.vue";
import ShareManagement from "../components/ShareManagement.vue";
import ContextMenu from "../components/ContextMenu.vue";
import EditorOutline from "../components/EditorOutline.vue";
import TypographySettings from "../components/TypographySettings.vue";
import AiSettingsDialog from "../components/ai/AiSettingsDialog.vue";
import AiAssistantPanel from "../components/ai/AiAssistantPanel.vue";
import KnowledgeBaseDialog from "../components/ai/KnowledgeBaseDialog.vue";
import AiActionPopover from "../components/ai/AiActionPopover.vue";
import { submitFormOnEnter } from "../utils/form-submit.js";
import { exportPreviewToPdf } from "../utils/export-pdf.js";
import { exportPreviewToWord } from "../utils/export-word.js";
import { countTaskItems, countNoteChars } from "../utils/markdown-headings.js";
import { buildReferenceMarkdown, createReferenceHref } from "../utils/note-reference.js";
import { buildCanvasFromProposal } from "../utils/ai-canvas-proposal.js";
import { noteExcerpt, formatRelativeTime, groupNotesByDate } from "../utils/note-list.js";
import { themePreference, isDark, editorTheme, toggleTheme } from "../stores/theme.js";
import { readNoteTypography, typographyVars, globalTypography } from "../stores/typography.js";
import logoUrl from "../assets/logo.js";
const ready = ref(false),
	booting = ref(true),
	initialized = ref(true),
	password = ref(""),
	loginBusy = ref(false),
	error = ref("");
const confirmPassword = ref(""),
	passwordForm = ref({ current: "", next: "", confirm: "" }),
	passwordBusy = ref(false),
	passwordDialog = ref(false),
	passwordError = ref("");
const removeLoginDialog = ref(false),
	removeLoginForm = ref(""),
	removeLoginBusy = ref(false),
	removeLoginError = ref("");
const isMobile = ref(window.matchMedia("(max-width:800px)").matches),
	mobilePane = ref("list"),
	navOpen = ref(false),
	viewportHeight = ref(window.visualViewport?.height || window.innerHeight),
	offline = ref(!navigator.onLine);
const deviceQuery = window.matchMedia("(max-width:800px)");
const sidebarCollapsed = ref(localStorage.getItem("notespace:sidebar-collapsed") === "true");
watch(sidebarCollapsed, (collapsed) => {
	localStorage.setItem("notespace:sidebar-collapsed", String(collapsed));
});
function deviceChange() {
	isMobile.value = deviceQuery.matches;
	viewportHeight.value = window.visualViewport?.height || window.innerHeight;
	document.documentElement.style.setProperty("--app-height", viewportHeight.value + "px");
}
watch(isMobile, () => {
	navOpen.value = false;
});
let previousNavFocus;
watch(navOpen, async (open) => {
	if (!isMobile.value) return;
	if (open) {
		previousNavFocus = document.activeElement;
		await nextTick();
		document.querySelector(".mobile-nav-close")?.focus();
	} else {
		await nextTick();
		if (previousNavFocus?.isConnected && !document.activeElement?.closest(".el-dialog")) previousNavFocus.focus();
	}
});
function readListPreferences() {
	try {
		return JSON.parse(localStorage.getItem("notespace:list-options") || "{}");
	} catch {
		return {};
	}
}
const listPreferences = readListPreferences() || {};
const sortOptions = [
	{ key: "created", label: "创建时间" },
	{ key: "updated", label: "修改时间" },
	{ key: "name", label: "文件名称" },
	{ key: "size", label: "文件大小" },
];
const storedSortValid = sortOptions.some((option) => option.key === listPreferences.sort);
const defaultSort = storedSortValid ? listPreferences.sort : "name";
const sortDirection = ref(
	listPreferences.direction === "asc" || listPreferences.direction === "desc"
		? listPreferences.direction
		: defaultSort === "name"
			? "asc"
			: "desc",
);
const listView = ref(listPreferences.view === "compact" ? "compact" : "comfortable");
const showListDates = ref(listPreferences.showDates !== false);
const groupDates = ref(listPreferences.groupDates === true);
const includeChildren = ref(listPreferences.includeChildren !== false);
const onlyFavorites = ref(listPreferences.onlyFavorites === true);
const listOptionsOpen = ref(false),
	searchInput = ref(null);
const state = ref({
		entries: [],
		favorites: [],
		trash: [],
		shares: [],
		attachments: [],
	}),
	section = ref("all"),
	folder = ref(""),
	query = ref(""),
	sort = ref(defaultSort),
	selected = ref(null),
	title = ref(""),
	content = ref(""),
	editorRef = ref(null),
	previewRef = ref(null),
	referencePicker = ref(false),
	pendingReferenceSelection = ref(null),
	referenceFlash = ref(""),
	editorSession = ref(0),
	saveStatus = ref("已保存"),
	mode = ref("edit"),
	focusMode = ref(false),
	docWide = ref(false);
const outlineOpen = ref(localStorage.getItem("notespace:outline-open") !== "false");
watch(outlineOpen, (open) => {
	localStorage.setItem("notespace:outline-open", String(open));
});
const typographyDialog = ref(false),
	typographyRevision = ref(0),
	isFullscreen = ref(false);
const typographyStyle = computed(() => {
	typographyRevision.value;
	void globalTypography.fontSize;
	const vars = typographyVars(readNoteTypography(selected.value?.path));
	return { ...vars, "--doc-page-width": vars["--doc-width"] };
});
const todoStats = computed(() => countTaskItems(content.value));
const noteChars = computed(() => countNoteChars(content.value));
watch([sort, sortDirection, listView, showListDates, groupDates, includeChildren, onlyFavorites], () => {
	try {
		localStorage.setItem("notespace:list-options", JSON.stringify({ sort: sort.value, direction: sortDirection.value, view: listView.value, showDates: showListDates.value, groupDates: groupDates.value, includeChildren: includeChildren.value, onlyFavorites: onlyFavorites.value }));
	} catch {
		/* List preferences are optional when browser storage is unavailable. */
	}
});
const sortLabel = computed(() => sortOptions.find((option) => option.key === sort.value)?.label || "修改时间");
const docUpdatedAt = computed(() =>
	selected.value ? new Date(selected.value.modified).toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "",
);
function selectListOption(command) {
	if (command.startsWith("view:")) listView.value = command.slice(5);
	else if (command.startsWith("sort:")) {
		const key = command.slice(5);
		if (key === sort.value) sortDirection.value = sortDirection.value === "asc" ? "desc" : "asc";
		else {
			sort.value = key;
			sortDirection.value = key === "name" ? "asc" : "desc";
		}
	} else if (command === "dates") showListDates.value = !showListDates.value;
	else if (command === "group") groupDates.value = !groupDates.value;
	else if (command === "favorites") onlyFavorites.value = !onlyFavorites.value;
	else if (command === "children") includeChildren.value = !includeChildren.value;
	listOptionsOpen.value = false;
}
function clearFilters() {
	onlyFavorites.value = false;
	includeChildren.value = true;
	query.value = "";
	searchInput.value?.blur?.();
}
watch(mode, async (value, previous) => {
	if (previous === "edit" && value === "preview" && selected.value) await act(flush);
});
async function togglePreview() {
	if (mode.value === "edit") {
		mode.value = "preview";
		return;
	}
	mode.value = "edit";
	await nextTick();
	editorRef.value?.focus();
}
function toggleFullscreen() {
	if (document.fullscreenElement) {
		document.exitFullscreen();
		return;
	}
	document.documentElement.requestFullscreen().catch(() => ElMessage.error("当前浏览器不支持全屏"));
}
function syncFullscreen() {
	isFullscreen.value = Boolean(document.fullscreenElement);
}
const settings = ref(false),
	aiSettings = ref(false),
	knowledgeDialog = ref(false),
	shareManagementOpen = ref(false),
	attachmentDialog = ref(false),
	shareDialog = ref(false),
	sharePassword = ref(""),
	shareHours = ref(24),
	shareLink = ref(""),
	shareBusy = ref(false),
	jobs = ref([]),
	backupBusy = ref(false);
const aiPanel = ref(false),
	aiAction = ref({ open: false, task: "", instruction: "", selection: "", providerId: "", model: "" }),
	aiProviders = ref([]),
	aiSkills = ref([]),
	aiSelectionText = ref(""),
	aiConfigLoading = ref(false);
const aiSettingsData = ref({
	defaultProviderId: "",
	defaultModel: "",
	taskModels: { writing: "", agent: "", canvas: "" },
	contextBudget: 24000,
	attachCanvasImages: false,
});
const shareExpiryOptions = [
	{ label: "长期", hours: 0 },
	{ label: "3 天", hours: 72 },
	{ label: "7 天", hours: 168 },
	{ label: "1 个月", hours: 720 },
];
const itemDialog = ref(false),
	itemBusy = ref(false),
	itemForm = ref({ kind: "note", name: "", parent: "", from: "", mode: "create" });
const markdownInput = ref(null),
	importBusy = ref(false);
const lockView = ref(null),
	lockPath = ref(""),
	unlockPath = ref(""),
	lockPassword = ref(""),
	unlockBusy = ref(false),
	unlockError = ref("");
const lockDialog = ref(false),
	lockTarget = ref(""),
	lockForm = ref({ current: "", login: "", password: "", confirm: "" }),
	readingReset = ref(false),
	readingError = ref(""),
	lockBusy = ref(false);
const historyDialog = ref(false),
	history = ref([]),
	historyPreview = ref(null),
	historyBusy = ref(false),
	historyTab = ref("all");
const exportDialog = ref(false),
	exportBusy = ref(false),
	exportTarget = ref("");
const activeNotePath = ref("");
const historyTabs = [
	{ label: "全部记录", value: "all" },
	{ label: "版本", value: "versions" },
	{ label: "本地缓存", value: "local" },
];
const isLocalVersion = (version) => /离线|缓存/.test(version?.reason || "");
const versionAuthor = (version) => version?.author || version?.operator || "我";
const historyFiltered = computed(() => {
	if (historyTab.value === "local") return [];
	if (historyTab.value === "versions") return history.value.filter((version) => !isLocalVersion(version));
	return history.value;
});
function selectHistoryVersion(id) {
	const version = history.value.find((item) => item.id === id);
	if (version) act(() => previewVersion(version));
}
watch(historyTab, (tab) => {
	if (!historyDialog.value) return;
	if (tab === "local") {
		historyPreview.value = null;
		return;
	}
	if (!historyFiltered.value.some((version) => version.id === historyPreview.value?.id) && historyFiltered.value.length) {
		act(() => previewVersion(historyFiltered.value[0]));
	}
});
const loadingNavigation = ref(0);
const selectedTrash = ref(null);
const checkedTrashIds = ref([]), trashBatchBusy = ref(false), trashBatchError = ref("");
const allTrashChecked = computed(() => state.value.trash.length > 0 && state.value.trash.every((item) => checkedTrashIds.value.includes(item.id)));
const someTrashChecked = computed(() => checkedTrashIds.value.length > 0 && !allTrashChecked.value);
watch(() => state.value.trash, (items) => {
	const ids = new Set(items.map((item) => item.id));
	checkedTrashIds.value = checkedTrashIds.value.filter((id) => ids.has(id));
});
watch(section, () => { checkedTrashIds.value = []; trashBatchError.value = ""; });
function selectAllTrash(checked) {
	checkedTrashIds.value = checked ? state.value.trash.map((item) => item.id) : [];
}
function selectTrash(id, checked) {
	checkedTrashIds.value = checked ? [...new Set([...checkedTrashIds.value, id])] : checkedTrashIds.value.filter((value) => value !== id);
}
let pendingUnlock,
	navigationVersion = 0;
const folderUnlock = computed(() => lockView.value?.type === "folder");
function requestUnlock(path, target) {
	if (pendingUnlock) return pendingUnlock.promise;
	lockPath.value = path;
	const selectedScope = selected.value && inScope(selected.value.path, path);
	unlockPath.value = target?.path || (selectedScope ? selected.value.path : path);
	lockPassword.value = "";
	unlockError.value = "";
	navOpen.value = false;
	lockView.value = target || {
		path: selectedScope ? selected.value.path : path,
		type: selectedScope ? "note" : "resource",
	};
	historyDialog.value = false;
	attachmentDialog.value = false;
	shareDialog.value = false;
	settings.value = false;
	itemDialog.value = false;
	if (isMobile.value) mobilePane.value = folderUnlock.value ? "list" : "editor";
	let resolve, reject;
	const promise = new Promise((yes, no) => {
		resolve = yes;
		reject = no;
	});
	pendingUnlock = { promise, resolve, reject };
	return promise;
}
function cancelUnlock() {
	pendingUnlock?.reject("cancel");
	pendingUnlock = null;
	lockView.value = null;
}
async function submitUnlock() {
	const pending = pendingUnlock;
	if (!pending || unlockBusy.value) return;
	unlockBusy.value = true;
	try {
		await api("/locks/unlock", "POST", {
			path: unlockPath.value,
			password: lockPassword.value,
		});
		if (pendingUnlock !== pending) return;
		const done = pendingUnlock;
		pendingUnlock = null;
		lockPassword.value = "";
		lockView.value = null;
		done?.resolve();
	} catch (e) {
		if (pendingUnlock === pending) unlockError.value = e.message;
	} finally {
		unlockBusy.value = false;
	}
}
async function withAccess(fn, target) {
	for (let attempts = 0; attempts < 32; attempts++) {
		try {
			if (target?.navigation !== undefined && target.navigation !== navigationVersion) throw "cancel";
			return await fn();
		} catch (e) {
			if (target?.navigation !== undefined && target.navigation !== navigationVersion) throw "cancel";
			if (e.code !== "LOCKED") throw e;
			await requestUnlock(e.lockPath, target);
			await load();
		}
	}
	throw Error("访问密码验证次数过多，请重新操作");
}
const guardedApi = (...args) => withAccess(() => api(...args));
const inScope = (resource, scope) => resource === scope || resource?.startsWith(scope + "/");
function clearNote() {
	clearTimeout(timer);
	selected.value = null;
	selectedTrash.value = null;
	content.value = "";
	title.value = "";
	dirty = false;
	revision++;
	historyDialog.value = false;
	historyPreview.value = null;
	history.value = [];
	attachmentDialog.value = false;
	shareDialog.value = false;
	jobs.value = [];
}
async function openFolder(path) {
	if (uploading.value) throw Error("请等待附件上传完成");
	const navigation = ++navigationVersion;
	loadingNavigation.value = navigation;
	try {
		cancelUnlock();
		await flush();
		if (navigation !== navigationVersion) return;
		clearNote();
		section.value = "all";
		folder.value = path;
		query.value = "";
		navOpen.value = false;
		if (isMobile.value) mobilePane.value = "list";
		rememberNavigation({ type: "folder", path });
		await withAccess(() => api("/access?path=" + encodeURIComponent(path)), {
			path,
			type: "folder",
			navigation,
		});
		if (navigation !== navigationVersion) return;
		await load();
		if (navigation !== navigationVersion) return;
		if (notes.value.length) await openNote(notes.value[0]);
	} finally {
		if (loadingNavigation.value === navigation) loadingNavigation.value = 0;
	}
}
function configureReadingPassword(reset = false, target = "") {
	lockTarget.value = target;
	readingReset.value = reset;
	readingError.value = "";
	lockForm.value = { current: "", login: "", password: "", confirm: "" };
	lockDialog.value = true;
	navOpen.value = false;
}
async function editLock(path) {
	if (!state.value.user?.accessPasswordConfigured) {
		configureReadingPassword(false, path);
		return;
	}
	await applyLock(path);
}
async function applyLock(path) {
	if (uploading.value) throw Error("请等待附件上传完成");
	await flush();
	await guardedApi("/locks/set", "POST", { path });
	if (inScope(selected.value?.path, path)) clearNote();
	await load();
	ElMessage.success("已使用账号阅读密码加锁，已有分享已撤销");
	const entry = state.value.entries.find((e) => e.path === path);
	if (entry?.type === "note") await openNote(entry);
	else if (entry?.type === "folder") await openFolder(path);
}
async function submitLock() {
	if (lockBusy.value) return;
	lockBusy.value = true;
	readingError.value = "";
	try {
		if (uploading.value) throw Error("请等待附件上传完成");
		if (lockForm.value.password.length < 6 || lockForm.value.password.length > 20) throw Error("阅读密码需为 6 至 20 位");
		if (lockForm.value.password !== lockForm.value.confirm) throw Error("两次输入的密码不一致");
		if (!pendingUnlock) await flush();
		await api("/account/access-password", "POST", {
			newPassword: lockForm.value.password,
			currentPassword: lockForm.value.current,
			loginPassword: lockForm.value.login,
			reset: readingReset.value,
		});
		await load();
		lockDialog.value = false;
		const target = lockTarget.value;
		lockForm.value = { current: "", login: "", password: "", confirm: "" };
		if (selected.value?.protected && !dirty) clearNote();
		ElMessage.success("账号阅读密码已保存，所有加锁内容使用此密码");
		lockBusy.value = false;
		if (target) await applyLock(target);
	} catch (e) {
		readingError.value = e.message || "操作失败";
	} finally {
		lockBusy.value = false;
	}
}
async function cancelReadingLock() {
	const pending = pendingUnlock,
		scope = lockPath.value;
	if (!pending || unlockBusy.value) return;
	unlockBusy.value = true;
	unlockError.value = "";
	try {
		await api("/locks/unlock", "POST", {
			path: lockPath.value,
			password: lockPassword.value,
		});
		if (pendingUnlock !== pending) return;
		if (scope.startsWith("@trash/")) throw Error("请先恢复回收站内容再取消加锁");
		await ElMessageBox.confirm(`将取消「${scope}」的加锁标记，文件夹中的内容会失去这一层保护。账号阅读密码保持不变。`, "取消阅读密码", { confirmButtonText: "取消加锁", cancelButtonText: "保留" });
		if (pendingUnlock !== pending) return;
		await api("/locks/remove", "POST", { path: scope });
		await load();
		if (pendingUnlock !== pending) return;
		const done = pendingUnlock;
		pendingUnlock = null;
		lockView.value = null;
		lockPassword.value = "";
		done?.resolve();
	} catch (e) {
		if (e !== "cancel" && e !== "close") unlockError.value = e.message;
	} finally {
		unlockBusy.value = false;
	}
}
async function removeLock(path) {
	await flush();
	await guardedApi("/locks/remove", "POST", { path });
	await load();
	if (selected.value)
		Object.assign(
			selected.value,
			state.value.entries.find((e) => e.path === selected.value.path),
		);
	ElMessage.success("已取消访问密码");
}
async function relock(path) {
	if (uploading.value) throw Error("请等待附件上传完成");
	await flush();
	const result = await api("/locks/relock", "POST", { path });
	if (result.scopes.some((scope) => inScope(selected.value?.path, scope))) clearNote();
	await load();
	ElMessage.success("已重新锁定");
}
const contextMenu = ref(null);
let contextMenuId = 0;
const contextResource = computed(() => {
	const target = contextMenu.value;
	if (!target?.path) return null;
	return state.value.entries.find((entry) => entry.path === target.path) || (selected.value?.path === target.path ? selected.value : null);
});
function folderMenuItems(resource) {
	return [
		{ command: "new", label: "新建笔记", icon: Plus },
		{ command: "new-folder", label: "添加文件夹", icon: FolderOpened },
		{ command: "rename", label: "重命名", icon: EditPen },
		{ command: "move", label: "移动到", icon: FolderOpened },
		{ command: resource?.ownLock ? "unlock-remove" : "lock", label: resource?.ownLock ? "取消锁定" : "锁定", icon: Lock },
		{ command: "delete", label: "移入回收站", icon: Delete, divided: true, danger: true },
	].map((item) => ({ ...item, disabled: uploading.value || !resource }));
}
async function folderCommand(command, path) {
	if (command === "new") await newItem("note", path);
	else if (command === "new-folder") newItem("folder", path);
	else await resourceCommand(command, path);
}
function activeNoteShare(path) {
	return state.value.shares.find((share) => share.path === path && (share.expires === 0 || share.expires > Date.now()));
}
function noteMenuItems(resource) {
	const favorited = state.value.favorites.includes(resource?.path);
	const shared = !!activeNoteShare(resource?.path);
	const lockCommand = resource?.ownLock ? "unlock-remove" : resource?.protected && resource?.locked ? "unlock-note" : "lock";
	return [
		{ command: "new", label: "新建笔记", icon: Plus },
		{ command: "rename", label: "重命名", icon: EditPen },
		{ command: "move", label: "移动到", icon: FolderOpened },
		{ command: "duplicate", label: "创建副本", icon: CopyDocument },
		{ command: "favorite", label: favorited ? "取消收藏" : "收藏", icon: favorited ? StarFilled : Star, favorited },
		{ command: shared ? "revoke-share" : "share", label: shared ? "取消分享" : "分享笔记", icon: Share, disabled: !shared && !!resource?.protected },
		{ command: "export", label: "导出", icon: Download },
		{ command: "history", label: "历史版本", icon: Clock },
		{ command: lockCommand, label: lockCommand === "lock" ? "加锁" : "解锁", icon: Lock },
		{ command: "focus", label: focusMode.value ? "退出专注模式" : "专注编辑", icon: focusMode.value ? Aim : FullScreen, disabled: isMobile.value },
		{ command: "wide", label: docWide.value ? "退出宽屏" : "宽屏显示", icon: docWide.value ? Fold : Expand },
		{ command: "delete", label: "移入回收站", icon: Delete, divided: true, danger: true },
	].map((item) => ({ ...item, disabled: item.disabled || uploading.value || !resource }));
}
const editorMenuItems = computed(() => {
	const fileItems = noteMenuItems(selected.value).filter((item) => item.command !== "favorite").map((item, index) => ({ ...item, divided: index === 0 || item.divided }));
	return [
		{ command: "save", label: "保存笔记", icon: Check, disabled: saveStatus.value === "已保存" },
		{ command: "insert-reference", label: "插入引用", icon: Connection },
		{ command: "ai-panel", label: "AI 助手", icon: ChatDotRound },
		{ command: "attachment", label: "附件（" + attachments.value.length + "）", icon: Paperclip },
		{ command: "upload", label: "上传文件", icon: UploadFilled, disabled: uploading.value },
		...fileItems,
		{ command: "typography", label: "排版设置", icon: Setting, divided: true },
		{ command: "fullscreen", label: isFullscreen.value ? "退出全屏" : "全屏显示", icon: FullScreen },
		{ command: "code-fullscreen", label: "代码块全屏", icon: FullScreen },
	];
});
const contextItems = computed(() => {
	const target = contextMenu.value;
	if (!target) return [];
	if (target.type === "empty") return [{ command: "new", label: "新建笔记", icon: Plus, disabled: uploading.value }];
	if (target.type === "folder") return folderMenuItems(contextResource.value);
	return noteMenuItems(contextResource.value);
});
function openContextMenu(event, type = "empty", path = "") {
	event.preventDefault();
	event.stopPropagation();
	contextMenu.value = { id: ++contextMenuId, x: event.clientX, y: event.clientY, type, path };
	listOptionsOpen.value = false;
}
function openListContext(event) {
	if (event.target.closest("input, textarea, button, .reading-lock-panel, .trash-card")) return;
	openContextMenu(event);
}
function openEditorContext(event) {
	if (selectedTrash.value || lockView.value?.type === "trash") return;
	const path = selected.value?.path || (lockView.value?.type === "note" ? lockView.value.path : "");
	openContextMenu(event, path ? "note" : "empty", path);
}
const NOTE_OPEN_COMMANDS = ["favorite", "share", "duplicate", "export", "history", "focus"];
async function openNoteForCommand(path, command) {
	if (!NOTE_OPEN_COMMANDS.includes(command)) return true;
	const resource = state.value.entries.find((entry) => entry.path === path) || (selected.value?.path === path ? selected.value : null);
	if (!resource) throw Error("内容已移动或删除，请刷新列表");
	if (selected.value?.path !== path || lockView.value) await openNote(resource);
	return selected.value?.path === path && !lockView.value;
}
async function contextCommand(command) {
	const target = contextMenu.value;
	contextMenu.value = null;
	if (!target) return;
	await act(async () => {
		if (target.type === "folder" && ["new", "new-folder"].includes(command)) {
			await folderCommand(command, target.path);
			return;
		}
		if (command === "new") {
			const parent = target.type === "folder" ? target.path : target.type === "note" ? target.path.split("/").slice(0, -1).join("/") : folder.value;
			await newItem("note", parent);
			return;
		}
		const resource = state.value.entries.find((entry) => entry.path === target.path) || (selected.value?.path === target.path ? selected.value : null);
		if (!resource) throw Error("内容已移动或删除，请刷新列表");
		if (target.type === "note" && NOTE_OPEN_COMMANDS.includes(command)) {
			if (!(await openNoteForCommand(target.path, command))) return;
		}
		await resourceCommand(command, target.path);
	});
}
async function noteCardCommand(note, command) {
	await act(async () => {
		if (!(await openNoteForCommand(note.path, command))) return;
		await resourceCommand(command, note.path);
	});
}
watch([section, folder, ready, () => selected.value?.path], () => { contextMenu.value = null; });
async function resourceCommand(command, path) {
	await act(async () => {
		if (path === selected.value?.path) {
			await flush();
			path = selected.value.path;
		}
		if (command === "save") await manualSave();
		else if (command === "insert-reference") openReferencePicker();
		else if (command === "ai-panel") await openAiPanel();
		else if (command === "attachment") attachmentDialog.value = true;
		else if (command === "upload") pickAttachmentFiles();
		else if (command === "new") await newItem("note", path.split("/").slice(0, -1).join("/"));
		else if (command === "favorite") await favorite();
		else if (command === "share") openShare();
		else if (command === "revoke-share") await revokeNoteShare(path);
		else if (command === "unlock-note") await openNote({ path });
		else if (command === "lock") await editLock(path);
		else if (command === "unlock-remove") await removeLock(path);
		else if (command === "relock") await relock(path);
		else if (command === "history") await openHistory();
		else if (command === "rename") renameItem(path);
		else if (command === "move") moveItem(path);
		else if (command === "duplicate") await duplicate();
		else if (command === "export") exportDialog.value = true;
		else if (command === "focus") focusMode.value = !focusMode.value;
		else if (command === "wide") docWide.value = !docWide.value;
		else if (command === "typography") typographyDialog.value = true;
		else if (command === "fullscreen") toggleFullscreen();
		else if (command === "code-fullscreen") {
			if (!editorRef.value?.toggleCodeFullscreen?.()) ElMessage.info("请将光标放到代码块内再使用全屏");
		}
		else await removeItem(path);
	});
}
async function openHistory() {
	await flush();
	historyTab.value = "all";
	historyPreview.value = null;
	history.value = (await guardedApi("/versions?path=" + encodeURIComponent(selected.value.path))).versions;
	historyDialog.value = true;
	if (history.value.length) await previewVersion(history.value[0]);
}
async function previewVersion(version) {
	historyBusy.value = true;
	try {
		historyPreview.value = await guardedApi(`/versions/${version.id}?path=` + encodeURIComponent(selected.value.path));
	} finally {
		historyBusy.value = false;
	}
}
async function snapshotVersion() {
	await flush();
	await guardedApi("/versions/snapshot", "POST", {
		path: selected.value.path,
		modified: selected.value.modified,
	});
	await openHistory();
	ElMessage.success("当前正文已记录");
}
async function restoreVersion() {
	await ElMessageBox.confirm("将恢复选中的正文，当前正文会先保存为一个版本。标题和位置保持当前设置。", "恢复正文", { confirmButtonText: "恢复", cancelButtonText: "取消" });
	await flush();
	await guardedApi("/versions/restore", "POST", {
		path: selected.value.path,
		id: historyPreview.value.id,
		modified: selected.value.modified,
	});
	const path = selected.value.path;
	await load();
	await openNote({ path });
	historyDialog.value = false;
	ElMessage.success("正文已恢复");
}
const appBase = import.meta.env.BASE_URL.replace(/\/$/, "");
let timer,
	revision = 0,
	dirty = false;
const activeUploads = ref(0),
	saveBusy = ref(false);
const noteName = (path) => path.split("/").at(-1).replace(/\.md$/i, "");
const noteCount = computed(() => state.value.entries.filter((e) => e.type === "note").length);
const folders = computed(() => state.value.entries.filter((e) => e.type === "folder").sort((a, b) => a.path.localeCompare(b.path)));
const destinations = computed(() => folders.value.filter((f) => !itemForm.value.from || (f.path !== itemForm.value.from && !f.path.startsWith(itemForm.value.from + "/"))));
const parentPath = (path) => (typeof path === "string" && path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const folderLabel = (entry) => entry.label || entry.path.split("/").at(-1);
const FOLDER_ORDER_KEY = "notespace:folder-order",
	TREE_EXPANDED_KEY = "notespace:tree-expanded";
function readFolderOrder() {
	try {
		const stored = JSON.parse(localStorage.getItem(FOLDER_ORDER_KEY) || "{}");
		return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
	} catch {
		return {};
	}
}
const folderOrder = ref(readFolderOrder());
function persistFolderOrder() {
	try {
		localStorage.setItem(FOLDER_ORDER_KEY, JSON.stringify(folderOrder.value));
	} catch {
		/* 目录顺序只在浏览器可用时保存。 */
	}
}
function compareFolders(a, b, parent) {
	const order = folderOrder.value[parent];
	const ai = Array.isArray(order) ? order.indexOf(a.path) : -1,
		bi = Array.isArray(order) ? order.indexOf(b.path) : -1;
	if (ai !== -1 || bi !== -1) {
		if (ai === -1) return 1;
		if (bi === -1) return -1;
		if (ai !== bi) return ai - bi;
	}
	return folderLabel(a).localeCompare(folderLabel(b), "zh-CN", { numeric: true }) || a.path.localeCompare(b.path);
}
const folderTreeRef = ref(null),
	treeKey = ref(0),
	folderQuery = ref("");
function readExpandedKeys() {
	try {
		const stored = JSON.parse(localStorage.getItem(TREE_EXPANDED_KEY) || "null");
		if (Array.isArray(stored)) return stored.filter((path) => typeof path === "string");
	} catch {
		/* 折叠偏好损坏时按首次进入处理。 */
	}
	return null;
}
const storedExpandedKeys = readExpandedKeys(),
	expandedKeys = ref(storedExpandedKeys || []);
let expandedSeeded = storedExpandedKeys !== null;
function persistExpandedKeys() {
	try {
		localStorage.setItem(TREE_EXPANDED_KEY, JSON.stringify(expandedKeys.value));
	} catch {
		/* 折叠偏好只在浏览器可用时保存。 */
	}
}
const tree = computed(() => {
	const map = new Map(),
		roots = [],
		notesByParent = new Map();
	for (const entry of folders.value)
		map.set(entry.path, {
			...entry,
			label: entry.path.split("/").at(-1),
			noteCount: 0,
			children: [],
		});
	for (const entry of state.value.entries) {
		if (entry.type !== "note") continue;
		const parent = parentPath(entry.path);
		if (!notesByParent.has(parent)) notesByParent.set(parent, []);
		notesByParent.get(parent).push(entry);
	}
	for (const node of map.values()) {
		const parent = map.get(parentPath(node.path));
		if (parent) parent.children.push(node);
		else roots.push(node);
	}
	for (const node of map.values()) {
		const directNotes = notesByParent.get(node.path) || [];
		node.noteCount = directNotes.length;
		node.children.sort((a, b) => compareFolders(a, b, node.path));
		node.children.push(
			...directNotes
				.map((entry) => ({ type: "note", path: entry.path, label: noteName(entry.path), note: entry }))
				.sort((a, b) => a.label.localeCompare(b.label, "zh-CN", { numeric: true }) || a.path.localeCompare(b.path)),
		);
	}
	roots.sort((a, b) => compareFolders(a, b, ""));
	return roots;
});
function cleanFolderOrder() {
	const paths = new Set(folders.value.map((entry) => entry.path));
	let changed = false;
	const next = {};
	for (const [parent, list] of Object.entries(folderOrder.value)) {
		if (parent && !paths.has(parent)) {
			changed = true;
			continue;
		}
		const filtered = Array.isArray(list) ? list.filter((path) => paths.has(path) && parentPath(path) === parent) : [];
		if (!filtered.length) {
			if (list?.length) changed = true;
			continue;
		}
		if (!Array.isArray(list) || filtered.length !== list.length) changed = true;
		next[parent] = filtered;
	}
	if (changed) {
		folderOrder.value = next;
		persistFolderOrder();
	}
}
watch(
	folders,
	(list) => {
		if (!list.length) return;
		cleanFolderOrder();
		if (!expandedSeeded) {
			expandedSeeded = true;
			expandedKeys.value = tree.value.map((node) => node.path);
			return;
		}
		const paths = new Set(list.map((entry) => entry.path));
		const next = expandedKeys.value.filter((path) => paths.has(path));
		if (next.length !== expandedKeys.value.length) {
			expandedKeys.value = next;
			persistExpandedKeys();
		}
	},
	{ immediate: true },
);
const treeFilterMethod = (value, data) => {
	const keyword = String(value || "").trim().toLowerCase();
	if (!keyword) return true;
	return String(data.label || "").toLowerCase().includes(keyword) || String(data.path || "").toLowerCase().includes(keyword);
};
const folderSearchEmpty = computed(() => {
	const keyword = folderQuery.value.trim().toLowerCase();
	if (!keyword) return false;
	const matched = folders.value.some((entry) => entry.path.toLowerCase().includes(keyword)) || state.value.entries.some((entry) => entry.type === "note" && parentPath(entry.path) && (entry.path.toLowerCase().includes(keyword) || noteName(entry.path).toLowerCase().includes(keyword)));
	return !matched;
});
async function remountFolderTree() {
	treeKey.value++;
	await nextTick();
	if (folderQuery.value) folderTreeRef.value?.filter(folderQuery.value);
}
watch(folderQuery, async (value) => {
	if (!value) {
		await remountFolderTree();
		return;
	}
	folderTreeRef.value?.filter(value);
});
function clearFolderSearch() {
	folderQuery.value = "";
}
function handleNodeExpand(data) {
	if (folderQuery.value || data?.type !== "folder" || expandedKeys.value.includes(data.path)) return;
	expandedKeys.value = [...expandedKeys.value, data.path];
	persistExpandedKeys();
}
function handleNodeCollapse(data) {
	if (folderQuery.value || data?.type !== "folder" || !expandedKeys.value.includes(data.path)) return;
	expandedKeys.value = expandedKeys.value.filter((path) => path !== data.path);
	persistExpandedKeys();
}
async function expandAllFolders() {
	expandedKeys.value = folders.value.map((entry) => entry.path);
	persistExpandedKeys();
	await remountFolderTree();
}
async function collapseAllFolders() {
	expandedKeys.value = [];
	persistExpandedKeys();
	await remountFolderTree();
}
const activeNoteTreePath = computed(() => lockView.value?.path || selected.value?.path || "");
function isNoteAncestor(path) {
	const active = activeNoteTreePath.value;
	return Boolean(active) && active.startsWith(path + "/");
}
let folderDragNotifiedAt = 0;
function allowFolderDrag(data) {
	if (data?.type !== "folder" || isMobile.value || folderQuery.value) return false;
	if (uploading.value) {
		const now = Date.now();
		if (now - folderDragNotifiedAt > 1500) {
			folderDragNotifiedAt = now;
			ElMessage.warning("请等待附件上传完成");
		}
		return false;
	}
	return true;
}
function allowFolderDrop(draggingNode, dropNode, type) {
	const dragging = draggingNode?.data,
		target = dropNode?.data;
	if (dragging?.type !== "folder" || target?.type !== "folder") return false;
	const from = dragging.path,
		to = target.path;
	if (!from || !to || to === from || to.startsWith(from + "/")) return false;
	return type === "inner" || type === "prev" || type === "next";
}
function reorderFolder(from, targetPath, side, parent) {
	const siblings = [...folders.value]
		.filter((entry) => parentPath(entry.path) === parent)
		.sort((a, b) => compareFolders(a, b, parent))
		.map((entry) => entry.path);
	const list = siblings.filter((path) => path !== from);
	const index = list.indexOf(targetPath);
	if (index === -1) return;
	list.splice(side === "next" ? index + 1 : index, 0, from);
	folderOrder.value = { ...folderOrder.value, [parent]: list };
	persistFolderOrder();
}
async function handleFolderDrop(draggingNode, dropNode, dropType) {
	const dragging = draggingNode?.data,
		target = dropNode?.data;
	if (dragging?.type !== "folder" || target?.type !== "folder" || !dragging.path || !target.path) return;
	if (uploading.value) {
		ElMessage.warning("请等待附件上传完成");
		await remountFolderTree();
		return;
	}
	const side = dropType === "inner" ? "inner" : dropType === "prev" || dropType === "before" ? "prev" : "next";
	const oldParent = parentPath(dragging.path),
		newParent = side === "inner" ? target.path : parentPath(target.path);
	if (newParent === oldParent) {
		if (side !== "inner") reorderFolder(dragging.path, target.path, side, oldParent);
		await remountFolderTree();
		return;
	}
	await act(async () => {
		const from = dragging.path,
			to = (newParent ? newParent + "/" : "") + dragging.label;
		await flush();
		try {
			await guardedApi("/move", "POST", { from, to });
			await load();
			cleanFolderOrder();
			if (folder.value === from || folder.value.startsWith(from + "/")) {
				folder.value = to + folder.value.slice(from.length);
				rememberNavigation({ type: "folder", path: folder.value });
			}
			const opened = selected.value?.path;
			if (opened && (opened === from || opened.startsWith(from + "/"))) {
				const nextPath = to + opened.slice(from.length);
				const entry = state.value.entries.find((item) => item.type === "note" && item.path === nextPath);
				if (entry) await openNote(entry);
				else clearNote();
			}
			ElMessage.success("已移动文件夹");
		} catch (e) {
			await load();
			throw e;
		}
	});
	cleanFolderOrder();
	await remountFolderTree();
}
async function openFolderTreeNode(data) {
	if (!data) return;
	await act(async () => {
		if (data.type === "note") {
			section.value = "all";
			folder.value = parentPath(data.path);
			query.value = "";
			await openNote(data.note || data);
		} else await openFolder(data.path);
	});
}
function openFolderTreeMenu(event, data) {
	openContextMenu(event, data.type === "note" ? "note" : "folder", data.path);
}
const draggingNotePath = ref(""),
	noteDropTarget = ref(null);
function startNoteDrag(event, note) {
	if (selectionMode.value || isMobile.value) {
		event.preventDefault();
		return;
	}
	draggingNotePath.value = note.path;
	noteDropTarget.value = null;
	if (event.dataTransfer) {
		event.dataTransfer.effectAllowed = "move";
		event.dataTransfer.setData("text/plain", note.path);
	}
}
function endNoteDrag() {
	draggingNotePath.value = "";
	noteDropTarget.value = null;
}
function onFolderDragOver(event, data) {
	if (!draggingNotePath.value || data?.type !== "folder") return;
	event.preventDefault();
	if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
	noteDropTarget.value = data.path;
}
function onFolderDragLeave(event, data) {
	if (noteDropTarget.value !== data?.path) return;
	const next = event.relatedTarget;
	if (next instanceof Node && event.currentTarget?.contains(next)) return;
	noteDropTarget.value = null;
}
function onRootDragOver(event) {
	if (!draggingNotePath.value) return;
	event.preventDefault();
	if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
	noteDropTarget.value = "";
}
function onRootDragLeave(event) {
	if (noteDropTarget.value !== "") return;
	const next = event.relatedTarget;
	if (next instanceof Node && event.currentTarget?.contains(next)) return;
	noteDropTarget.value = null;
}
function takeDraggedNote(event) {
	const path = draggingNotePath.value || event?.dataTransfer?.getData("text/plain") || "";
	draggingNotePath.value = "";
	noteDropTarget.value = null;
	return path;
}
async function dropNoteOnFolder(event, data) {
	const path = takeDraggedNote(event);
	if (!path || data?.type !== "folder") return;
	await moveNoteToDirectory(path, data.path);
}
async function dropNoteOnRoot(event) {
	const path = takeDraggedNote(event);
	if (!path) return;
	await moveNoteToDirectory(path, "");
}
async function moveNoteToDirectory(path, targetFolder) {
	const from = parentPath(path);
	if (from === targetFolder) {
		ElMessage.info("已在该文件夹");
		return;
	}
	if (uploading.value) {
		ElMessage.warning("请等待附件上传完成");
		return;
	}
	const to = (targetFolder ? targetFolder + "/" : "") + (path.split("/").at(-1) || "");
	if (state.value.entries.some((entry) => entry.path === to)) {
		ElMessage.warning("目标文件夹已存在同名笔记");
		return;
	}
	await act(async () => {
		await flush();
		await guardedApi("/move", "POST", { from: path, to });
		await load();
		if (selected.value?.path === path) {
			const entry = state.value.entries.find((item) => item.type === "note" && item.path === to);
			if (entry) await openNote(entry);
		}
		ElMessage.success("已移动笔记");
	});
}
const notes = computed(() => {
	const keyword = query.value.trim().toLowerCase();
	return state.value.entries
		.filter((e) => {
			if (e.type !== "note") return false;
			if (section.value === "favorites" && !state.value.favorites.includes(e.path)) return false;
			if (onlyFavorites.value && !state.value.favorites.includes(e.path)) return false;
			if (folder.value) {
				if (includeChildren.value) {
					if (!e.path.startsWith(folder.value + "/")) return false;
				} else if (parentPath(e.path) !== folder.value) return false;
			}
			if (keyword && !(e.path + " " + (e.content ?? "")).toLowerCase().includes(keyword)) return false;
			return true;
		})
		.sort((a, b) => {
			const field = sort.value === "updated" ? "modified" : sort.value;
			const comparison = field === "name" ? noteName(a.path).localeCompare(noteName(b.path), "zh-CN", { numeric: true }) : (a[field] || 0) - (b[field] || 0);
			return (sortDirection.value === "asc" ? comparison : -comparison) || a.path.localeCompare(b.path);
		});
});
const noteCards = computed(() =>
	notes.value.map((note, index) => {
		const locked = typeof note.content !== "string";
		return {
			...note,
			index,
			name: noteName(note.path),
			excerpt: locked ? "加锁笔记，解锁后查看摘要" : noteExcerpt(note.content),
			chars: locked ? null : countNoteChars(note.content),
			relativeModified: formatRelativeTime(note.modified),
		};
	}),
);
const isDateSort = computed(() => sort.value === "updated" || sort.value === "created");
const noteGroups = computed(() => {
	if (!groupDates.value || !isDateSort.value) return null;
	return groupNotesByDate(noteCards.value, sort.value === "created" ? "created" : "modified");
});
const listRows = computed(() => {
	if (!noteGroups.value) return noteCards.value.map((note) => ({ type: "note", note }));
	return noteGroups.value.flatMap((group) => [{ type: "group", key: group.key, label: group.label, count: group.notes.length }, ...group.notes.map((note) => ({ type: "note", note }))]);
});
const visualNotes = computed(() => listRows.value.filter((row) => row.type === "note").map((row) => row.note));
const hasActiveFilters = computed(() => onlyFavorites.value || !includeChildren.value || !!query.value.trim());
const filterScopeText = computed(() => {
	const scope = section.value === "favorites" ? "我的收藏" : folder.value || "全部笔记";
	const suffix = includeChildren.value ? "（含子文件夹）" : "（仅当前文件夹）";
	if (query.value.trim()) return `在 ${scope} 中搜索${suffix}`;
	const parts = [];
	if (onlyFavorites.value) parts.push("仅收藏");
	if (!includeChildren.value) parts.push("仅当前文件夹");
	return parts.length ? `在 ${scope} 中筛选：${parts.join(" · ")}` : "";
});
const activeFilterChips = computed(() => {
	const chips = [];
	const keyword = query.value.trim();
	if (keyword) chips.push(`关键词「${keyword}」`);
	if (onlyFavorites.value) chips.push("仅收藏");
	if (!includeChildren.value) chips.push("仅当前文件夹");
	return chips;
});
const emptyListText = computed(() => {
	if (section.value === "trash") return "没有笔记";
	if (query.value.trim()) return "搜索无结果";
	if (onlyFavorites.value) return "仅收藏为空";
	if (folder.value) return "当前文件夹暂无笔记";
	return "没有笔记";
});
const selectionMode = ref(false);
const checkedNotePaths = ref([]);
const allNotesChecked = computed(() => notes.value.length > 0 && notes.value.every((note) => checkedNotePaths.value.includes(note.path)));
const someNotesChecked = computed(() => checkedNotePaths.value.length > 0 && !allNotesChecked.value);
function enterSelectionMode() {
	selectionMode.value = true;
	checkedNotePaths.value = [];
}
function exitSelectionMode() {
	selectionMode.value = false;
	checkedNotePaths.value = [];
}
function toggleNoteSelection(path) {
	checkedNotePaths.value = checkedNotePaths.value.includes(path) ? checkedNotePaths.value.filter((item) => item !== path) : [...checkedNotePaths.value, path];
}
function selectAllNotes(checked) {
	checkedNotePaths.value = checked ? notes.value.map((note) => note.path) : [];
}
watch(notes, (list) => {
	if (!checkedNotePaths.value.length) return;
	const paths = new Set(list.map((note) => note.path));
	const next = checkedNotePaths.value.filter((path) => paths.has(path));
	if (next.length !== checkedNotePaths.value.length) checkedNotePaths.value = next;
});
watch([section, folderUnlock], () => {
	if (section.value === "trash" || folderUnlock.value) exitSelectionMode();
});
const sectionTitle = computed(() => (section.value === "trash" ? "回收站" : section.value === "favorites" ? "我的收藏" : folder.value.split("/").at(-1) || "全部笔记"));
const uploading = computed(() => activeUploads.value > 0);
const attachments = computed(() => extractAttachments(content.value, state.value.attachments));
const referenceNotes = computed(() =>
	state.value.entries
		.filter((entry) => entry.type === "note")
		.map((entry) => ({ ...entry, title: entry.title || noteName(entry.path) })),
);
const formatSize = (size) => (size === undefined ? "" : size < 1024 ? size + " B" : size < 1048576 ? (size / 1024).toFixed(1) + " KB" : (size / 1048576).toFixed(1) + " MB");
async function act(fn) {
	error.value = "";
	try {
		return await fn();
	} catch (e) {
		if (e === "cancel" || e === "close") return;
		if (e.status === 401 && ready.value) {
			ready.value = false;
			navOpen.value = false;
			error.value = "登录已过期，请重新登录。未保存内容会保留在当前页面。";
			ElMessage.warning(error.value);
			return;
		}
		error.value = e.message || "操作失败";
		ElMessage.error(error.value);
	}
}
async function load() {
	state.value = await api("/state");
}
async function login() {
	if (loginBusy.value) return;
	loginBusy.value = true;
	await act(async () => {
		if (!initialized.value) {
			if (password.value.length < 6 || password.value.length > 20) throw Error("登录密码须为 6 至 20 位");
			if (password.value !== confirmPassword.value) throw Error("两次输入的密码不一致");
			await api("/register", "POST", {
				password: password.value,
			});
			initialized.value = true;
		}
		await api("/login", "POST", {
			password: password.value,
		});
		password.value = "";
		confirmPassword.value = "";
		await load();
		ready.value = true;
		if (dirty && selected.value) await flush();
		if (!selected.value && !lockView.value) void act(restoreNavigation);
	});
	loginBusy.value = false;
}
function navigationKey() {
	return "notespace:navigation:" + (state.value.nasUserId ?? "local");
}
function rememberNavigation(target = selected.value ? { type: "note", path: selected.value.path } : folder.value ? { type: "folder", path: folder.value } : null) {
	sessionStorage.setItem(navigationKey(), JSON.stringify({ section: section.value, folder: folder.value, target }));
}
const integerMs = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value)) : value);
async function restoreNavigation() {
	let saved;
	try {
		saved = JSON.parse(sessionStorage.getItem(navigationKey()) || "null");
	} catch {
		sessionStorage.removeItem(navigationKey());
	}
	if (!saved) return;
	section.value = ["all", "favorites", "trash"].includes(saved.section) ? saved.section : "all";
	folder.value = typeof saved.folder === "string" ? saved.folder : "";
	if (saved.target?.type === "folder") await openFolder(saved.target.path);
	else if (saved.target?.type === "note") {
		const known = state.value.entries.some((entry) => entry.type === "note" && entry.path === saved.target.path);
		if (!known) {
			sessionStorage.removeItem(navigationKey());
			await choose(section.value, folder.value);
		} else {
			try {
				await openNote({ path: saved.target.path });
			} catch (e) {
				if (e?.status === 404) {
					sessionStorage.removeItem(navigationKey());
					await choose(section.value, folder.value);
				} else throw e;
			}
		}
	} else if (saved.target?.type === "trash") {
		const item = state.value.trash.find((entry) => entry.id === saved.target.id);
		if (item) await openTrash(item);
		else await choose("trash");
	} else await choose(section.value, folder.value);
}
watch(() => selected.value?.path, (path) => {
	if (path) rememberNavigation({ type: "note", path });
});
async function choose(value, path = "") {
	if (uploading.value) throw Error("请等待附件上传完成");
	const navigation = ++navigationVersion;
	loadingNavigation.value = navigation;
	try {
		cancelUnlock();
		await flush();
		if (navigation !== navigationVersion) return;
		clearNote();
		section.value = value;
		folder.value = path;
		query.value = "";
		rememberNavigation(null);
		navOpen.value = false;
		if (isMobile.value) mobilePane.value = "list";
		await load();
		if (navigation !== navigationVersion) return;
		if (value === "trash") {
			if (state.value.trash.length) await openTrash(state.value.trash[0]);
		} else if (notes.value.length) await openNote(notes.value[0]);
	} finally {
		if (loadingNavigation.value === navigation) loadingNavigation.value = 0;
	}
}
async function openTrash(item) {
	if (uploading.value) throw Error("请等待附件上传完成");
	const navigation = ++navigationVersion;
	loadingNavigation.value = navigation;
	try {
		cancelUnlock();
		await flush();
		if (navigation !== navigationVersion) return;
		clearNote();
		const target = { type: "trash", id: item.id, path: item.resource || "@trash/" + item.id };
		rememberNavigation(target);
		const preview = await withAccess(() => api("/trash-preview?id=" + encodeURIComponent(item.id)), { ...target, navigation });
		if (navigation !== navigationVersion) return;
		selectedTrash.value = preview;
		if (isMobile.value) mobilePane.value = "editor";
	} finally {
		if (loadingNavigation.value === navigation) loadingNavigation.value = 0;
	}
}
async function openNote(note) {
	if (uploading.value) throw Error("附件正在上传，请完成后再切换笔记");
	const navigation = ++navigationVersion;
	loadingNavigation.value = navigation;
	try {
		cancelUnlock();
		await flush();
		if (navigation !== navigationVersion) return;
		clearNote();
		rememberNavigation({ type: "note", path: note.path });
		note = await withAccess(() => api("/note?path=" + encodeURIComponent(note.path)), { path: note.path, type: "note", navigation });
		if (navigation !== navigationVersion) return;
		selected.value = { ...note };
		selected.value.modified = integerMs(selected.value.modified);
		editorSession.value++;
		title.value = note.title;
		content.value = note.content;
		dirty = false;
		revision++;
		saveStatus.value = "已保存";
		sessionStorage.setItem("notespace:last-note", note.path);
		rememberNavigation({ type: "note", path: note.path });
		jobs.value = [];
		if (isMobile.value) {
			mode.value = "edit";
			mobilePane.value = "editor";
			navOpen.value = false;
		}
	} finally {
		if (loadingNavigation.value === navigation) loadingNavigation.value = 0;
	}
}
function openAiSettings() {
	settings.value = false;
	aiSettings.value = true;
}
function openNoteFromAiSettings(path) {
	aiSettings.value = false;
	knowledgeDialog.value = false;
	act(() => openNote({ path }));
}
const AI_SELECTION_TASKS = new Set(["proofread", "punctuation", "polish", "rewrite", "expand", "condense", "translate", "continue"]);
const AI_TASK_COMMANDS = {
	"summary-one": { task: "summary", instruction: "用一句话概括这篇笔记的核心内容，不超过 40 字。" },
	"summary-points": { task: "summary", instruction: "提炼 3 到 5 条要点，使用无序列表。" },
	"summary-detail": { task: "summary", instruction: "分段详细总结笔记内容，保留关键细节。" },
	outline: { task: "outline" },
	todos: { task: "todos" },
	keypoints: { task: "keypoints" },
	title: { task: "title" },
	proofread: { task: "proofread" },
	punctuation: { task: "punctuation" },
	polish: { task: "polish" },
	rewrite: { task: "rewrite" },
	expand: { task: "expand" },
	condense: { task: "condense" },
	translate: { task: "translate" },
	continue: { task: "continue" },
};
function aiEnabledProviders() {
	return aiProviders.value.filter((provider) => provider.enabled !== false);
}
async function loadAiConfig(force = false) {
	if (aiConfigLoading.value) return;
	if (!force && aiProviders.value.length && aiSkills.value.length) return;
	aiConfigLoading.value = true;
	try {
		const [providerResult, skillResult] = await Promise.all([fetchAiProviders(), fetchAiSkills()]);
		aiProviders.value = providerResult.providers || [];
		const config = providerResult.settings || {};
		aiSettingsData.value = {
			defaultProviderId: config.defaultProviderId || "",
			defaultModel: config.defaultModel || "",
			taskModels: { writing: "", agent: "", canvas: "", ...(config.taskModels || {}) },
			contextBudget: Number(config.contextBudget) || 24000,
			attachCanvasImages: config.attachCanvasImages === true,
		};
		aiSkills.value = skillResult.skills || [];
	} catch (error) {
		if (error.status === 401) throw error;
		ElMessage.error(error.message || "AI 配置加载失败");
	} finally {
		aiConfigLoading.value = false;
	}
}
function resolveAiProvider(providerId = "") {
	const list = aiEnabledProviders();
	return list.find((provider) => provider.id === providerId) || list.find((provider) => provider.id === aiSettingsData.value.defaultProviderId) || list[0] || null;
}
function resolveAiWritingModel(provider) {
	if (!provider) return "";
	const config = aiSettingsData.value;
	const preferred = provider.id === config.defaultProviderId ? config.taskModels?.writing || config.defaultModel : "";
	return preferred || provider.models?.[0] || "";
}
async function openAiPanel() {
	if (!selected.value) return ElMessage.info("请先打开一篇笔记");
	aiSelectionText.value = editorRef.value?.getSelectionText?.() || "";
	aiPanel.value = true;
	await loadAiConfig();
}
async function openAiAction(task = "", instruction = "", selectionOverride = "") {
	if (!selected.value) return ElMessage.info("请先打开一篇笔记");
	const needsSelection = AI_SELECTION_TASKS.has(task) || !task;
	const currentSelection = selectionOverride || editorRef.value?.getSelectionText?.() || aiSelectionText.value || "";
	if (needsSelection && !currentSelection.trim()) return ElMessage.info("请先选中需要处理的文字");
	await loadAiConfig();
	const provider = resolveAiProvider();
	if (!provider) {
		ElMessage.warning("请先在 AI 设置中添加并启用服务商");
		openAiSettings();
		return;
	}
	aiSelectionText.value = currentSelection;
	aiAction.value = {
		open: true,
		task,
		instruction,
		selection: needsSelection ? currentSelection : "",
		providerId: provider.id,
		model: resolveAiWritingModel(provider),
	};
}
function openAiActionFromSelection(payload) {
	const text = String(payload?.text || "").trim();
	if (!text) return ElMessage.info("请先选中需要处理的文字");
	aiSelectionText.value = text;
	void openAiAction("", "", text);
}
function handleAiTaskCommand(command) {
	const config = AI_TASK_COMMANDS[command];
	if (!config) return;
	void openAiAction(config.task, config.instruction || "");
}
function openAiSettingsFromPanel() {
	aiPanel.value = false;
	openAiSettings();
}
function openKnowledgeFromSidebar() {
	navOpen.value = false;
	knowledgeDialog.value = true;
}
function openAiSettingsFromAction() {
	aiAction.value = { ...aiAction.value, open: false };
	openAiSettings();
}
async function prepareAiSend() {
	try {
		await flush();
	} catch (error) {
		ElMessage.error(error.message || "保存当前笔记失败");
	}
	const selection = editorRef.value?.getSelectionText?.() || "";
	aiSelectionText.value = selection;
	return { selection };
}
async function insertAiMarkdown(markdown) {
	const text = String(markdown || "");
	if (!text.trim()) return ElMessage.warning("没有可插入的内容");
	await act(async () => {
		await insertMarkdown(text);
		ElMessage.success("已插入到笔记");
	});
}
async function replaceAiSelection(markdown) {
	const text = String(markdown || "");
	if (!text.trim()) return ElMessage.warning("没有可替换的内容");
	await act(async () => {
		if (!selected.value) throw Error("请先打开一篇笔记");
		if (mode.value === "preview") {
			mode.value = "edit";
			await nextTick();
			await new Promise((resolve) => setTimeout(resolve, 120));
		}
		if (!editorRef.value?.replaceSelection) throw Error("编辑器尚未准备好，请稍后重试");
		editorRef.value.replaceSelection(text);
		ElMessage.success("已替换选区");
	});
}
async function applyAiActionResult(payload = {}) {
	const applyMode = payload.mode || "";
	const text = String(payload.markdown || "");
	if (!text.trim()) return ElMessage.warning("没有可应用的内容");
	await act(async () => {
		if (applyMode === "copy") {
			try {
				await navigator.clipboard.writeText(text);
			} catch {
				throw Error("复制失败，请检查浏览器剪贴板权限");
			}
			ElMessage.success("已复制到剪贴板");
			return;
		}
		if (!selected.value) throw Error("请先打开一篇笔记");
		if (applyMode === "replace") {
			if (mode.value === "preview") {
				mode.value = "edit";
				await nextTick();
				await new Promise((resolve) => setTimeout(resolve, 120));
			}
			if (!editorRef.value?.replaceSelection) throw Error("编辑器尚未准备好，请稍后重试");
			editorRef.value.replaceSelection(text);
			ElMessage.success("已替换选区");
			return;
		}
		await insertMarkdown(text);
		ElMessage.success("已插入到光标处");
	});
	aiAction.value = { ...aiAction.value, open: false };
}
async function createNoteFromProposal(payload = {}) {
	if (uploading.value) return ElMessage.warning("请等待附件上传完成");
	const displayTitle = String(payload.title || "").trim();
	const contentText = typeof payload.content === "string" ? payload.content : "";
	await act(async () => {
		await flush();
		const requested = String(payload.folder || "").trim().replace(/^\/+|\/+$/g, "");
		const parent = requested && folders.value.some((item) => item.path === requested) ? requested : selected.value ? parentPath(selected.value.path) : folder.value || "";
		const safeTitle =
			(displayTitle || "未命名笔记")
				.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
				.replace(/\s+/g, " ")
				.replace(/^\.+|\.+$/g, "")
				.trim()
				.slice(0, 80) || "未命名笔记";
		const dir = parent ? parent + "/" : "";
		let path = `${dir}${safeTitle}.md`,
			index = 1;
		while (state.value.entries.some((entry) => entry.path === path)) path = `${dir}${safeTitle} ${++index}.md`;
		const noteTitle = path.split("/").at(-1).replace(/\.md$/i, "");
		const created = await guardedApi("/note", "PUT", { path, content: contentText, title: noteTitle, modified: null });
		await load();
		const finalPath = created?.path || path;
		const entry = state.value.entries.find((item) => item.type === "note" && (item.path === finalPath || item.path.toLowerCase() === finalPath.toLowerCase()));
		if (!entry) throw Error("笔记已创建，但列表尚未刷新，请手动刷新");
		selected.value = null;
		mode.value = "edit";
		await openNote(entry);
		section.value = "all";
		folder.value = parent;
		ElMessage.success("已创建笔记");
	});
}
async function updateNoteFromProposal(payload = {}) {
	const contentText = typeof payload.content === "string" ? payload.content : "";
	if (!contentText.trim()) return ElMessage.warning("提案内容为空");
	await act(async () => {
		const targetPath = payload.path || state.value.entries.find((entry) => entry.id === payload.noteId)?.path || "";
		if (!targetPath) throw Error("找不到要更新的笔记");
		if (selected.value?.path === targetPath) {
			content.value = contentText;
			markDirty();
			await nextTick();
			await new Promise((resolve) => setTimeout(resolve, 60));
			await flush();
		} else {
			const target = await guardedApi("/note?path=" + encodeURIComponent(targetPath));
			await guardedApi("/note", "PUT", { path: targetPath, content: contentText, title: target.title, modified: target.modified });
			await load();
			if (selected.value?.path === targetPath) await openNote({ path: targetPath });
		}
		ElMessage.success("已更新笔记");
	});
}
async function createCanvasFromProposal(payload = {}) {
	let built;
	try {
		built = buildCanvasFromProposal(payload);
	} catch (error) {
		ElMessage.error(error.message || "画布生成失败");
		return;
	}
	if (!built?.markdown) {
		ElMessage.error("画布生成失败");
		return;
	}
	await act(async () => {
		await insertMarkdown(built.markdown);
		ElMessage.success("已插入画布");
	});
}
async function createReferenceFromProposal(payload = {}) {
	let markdown = typeof payload.markdown === "string" ? payload.markdown.trim() : "";
	if (!markdown) {
		const href = createReferenceHref({ noteId: payload.toNoteId, anchor: payload.anchor && typeof payload.anchor === "object" ? payload.anchor : null });
		if (!href) {
			ElMessage.error("无法生成引用链接");
			return;
		}
		const target = state.value.entries.find((entry) => entry.id === payload.toNoteId) || null;
		const label = String(payload.label || (target ? `《${target.title || noteName(target.path)}》` : "笔记引用")).replace(/[[\]]/g, "").trim() || "笔记引用";
		markdown = `[${label}](${href})`;
	}
	await act(async () => {
		await insertMarkdown(markdown);
		ElMessage.success("已插入引用");
	});
}
async function openAiReferencedNote(note) {
	const path = typeof note === "string" ? note : note?.path;
	if (!path) return;
	await act(() => openNote({ path }));
}
watch(
	() => selected.value?.path,
	() => {
		aiSelectionText.value = "";
		if (aiAction.value.open) aiAction.value = { ...aiAction.value, open: false };
	},
);
watch(aiSettings, (open) => {
	if (!open) void loadAiConfig(true);
});
async function backToList() {
	navigationVersion++;
	loadingNavigation.value = 0;
	cancelUnlock();
	await act(async () => {
		if (uploading.value) throw Error("请等待附件上传完成");
		await flush();
		mobilePane.value = "list";
	});
}
function downloadMarkdown() {
	const blob = URL.createObjectURL(new Blob([content.value], { type: "text/markdown;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = blob;
	link.download = selected.value?.path.split("/").at(-1) || "未保存笔记.md";
	link.click();
	setTimeout(() => URL.revokeObjectURL(blob), 1000);
}
function exportPayload() {
	return {
		title: title.value || selected.value?.path?.split("/").at(-1)?.replace(/\.md$/i, ""),
		updatedAt: docUpdatedAt.value,
		wordCount: noteChars.value,
		todoStats: todoStats.value,
	};
}
async function exportPdf() {
	const wasEdit = await ensurePreviewReady();
	try {
		const { ok, error } = await exportPreviewToPdf(exportPayload());
		if (ok) ElMessage.success("已导出 PDF");
		else ElMessage.error(error || "导出失败");
	} finally {
		if (wasEdit) mode.value = "edit";
	}
}
async function ensurePreviewReady() {
	const wasEdit = mode.value === "edit";
	if (wasEdit) {
		mode.value = "preview";
		await nextTick();
		await new Promise((resolve) => setTimeout(resolve, 300));
	}
	return wasEdit;
}
async function exportWord() {
	const wasEdit = await ensurePreviewReady();
	try {
		const { ok, error } = await exportPreviewToWord(exportPayload());
		if (ok) ElMessage.success("已导出 Word");
		else ElMessage.error(error || "导出失败");
	} finally {
		if (wasEdit) mode.value = "edit";
	}
}
async function runExport(target) {
	if (exportBusy.value) return;
	if (target === "markdown") {
		downloadMarkdown();
		ElMessage.success("已导出 Markdown");
		exportDialog.value = false;
		return;
	}
	exportBusy.value = true;
	exportTarget.value = target;
	try {
		if (target === "pdf") await exportPdf();
		else await exportWord();
		exportDialog.value = false;
	} finally {
		exportBusy.value = false;
		exportTarget.value = "";
	}
}
function openPasswordDialog() {
	passwordForm.value = { current: "", next: "", confirm: "" };
	passwordError.value = "";
	passwordDialog.value = true;
}
async function changePassword() {
	if (passwordBusy.value) return;
	passwordBusy.value = true;
	passwordError.value = "";
	try {
		if (uploading.value) throw Error("请等待附件上传完成");
		if (passwordForm.value.next.length < 6 || passwordForm.value.next.length > 20) throw Error("登录密码须为 6 至 20 位");
		if (passwordForm.value.next !== passwordForm.value.confirm) throw Error("两次输入的新密码不一致");
		await flush();
		await api("/account/password", "POST", {
			currentPassword: passwordForm.value.current,
			newPassword: passwordForm.value.next,
		});
		passwordForm.value = { current: "", next: "", confirm: "" };
		passwordDialog.value = false;
		settings.value = false;
		ready.value = false;
		password.value = "";
		ElMessage.success("密码已更新，请重新登录");
	} catch (e) {
		passwordError.value = e.message;
	} finally {
		passwordBusy.value = false;
	}
}
function openRemoveLoginPassword() {
	removeLoginForm.value = "";
	removeLoginError.value = "";
	removeLoginDialog.value = true;
}
async function submitRemoveLoginPassword() {
	if (removeLoginBusy.value) return;
	removeLoginBusy.value = true;
	removeLoginError.value = "";
	try {
		if (uploading.value) throw Error("请等待附件上传完成");
		if (!removeLoginForm.value) throw Error("请输入当前登录密码");
		await flush();
		await api("/account/password", "POST", {
			currentPassword: removeLoginForm.value,
			remove: true,
		});
		removeLoginDialog.value = false;
		settings.value = false;
		ElMessage.success("已取消登录密码，将使用飞牛账号登录");
		window.location.reload();
	} catch (e) {
		removeLoginError.value = e.message || "操作失败";
	} finally {
		removeLoginBusy.value = false;
	}
}
function networkChange() {
	offline.value = !navigator.onLine;
	if (!offline.value && dirty && ready.value) act(flush);
}
function updateContent(value) {
	if (value === content.value) return;
	content.value = value;
	markDirty();
}
function updateTitle(value) {
	title.value = value;
	markDirty();
}
function markDirty() {
	dirty = true;
	revision++;
	saveStatus.value = "等待保存";
	clearTimeout(timer);
	timer = setTimeout(() => act(flush), 700);
}
const saveQueue = createSaveQueue({
	isDirty: () => dirty && !!selected.value,
	snapshot: () => ({
		note: selected.value,
		text: content.value,
		title: title.value,
		version: revision,
	}),
	write: async ({ note, text, title }) => {
		saveStatus.value = "保存中";
		return guardedApi("/note", "PUT", {
			path: note.path,
			content: text,
			title,
			modified: note.modified,
		});
	},
	commit: ({ note, text, title: submittedTitle, version }, result) => {
		const previous = note.path;
		const old = state.value.entries.find((e) => e.path === previous);
		Object.assign(note, result);
		note.modified = integerMs(result.modified);
		note.content = text;
		if (old) Object.assign(old, result, { content: text });
		state.value.favorites = state.value.favorites.map((path) => (path === previous ? result.path : path));
		state.value.shares.forEach((share) => {
			if (share.path === previous) share.path = result.path;
		});
		sessionStorage.setItem("notespace:last-note", result.path);
		if (version === revision) {
			dirty = false;
			title.value = submittedTitle.trim() ? result.title : "";
			saveStatus.value = "已保存";
		}
	},
	onError: () => (saveStatus.value = "保存失败"),
});
async function flush() {
	if (editorRef.value) {
		const latest = editorRef.value.getMarkdown();
		if (latest !== content.value) content.value = latest;
	}
	clearTimeout(timer);
	saveBusy.value = true;
	try {
		await saveQueue();
	} finally {
		saveBusy.value = false;
	}
}
async function manualSave() {
	await act(async () => {
		await flush();
		ElMessage.success("笔记已保存到 NAS");
	});
}
async function enterBody() {
	await act(flush);
	await nextTick();
	editorRef.value?.focusStart();
}
async function createUntitledNote(parent = "") {
	await act(async () => {
		await flush();
		const dir = parent ? parent + "/" : "";
		let index = 1,
			key = dir + "未命名笔记.md";
		while (state.value.entries.some((e) => e.path === key)) key = dir + "未命名笔记 " + ++index + ".md";
		await guardedApi("/note", "PUT", { path: key, content: "", modified: null });
		await load();
		selected.value = null;
		mode.value = "edit";
		await openNote(state.value.entries.find((e) => e.path === key));
		section.value = "all";
		folder.value = parent;
		await nextTick();
		await nextTick();
		editorRef.value?.focusTitle();
		ElMessage.success("已创建未命名笔记");
	});
}
function pickMarkdownFiles() {
	if (uploading.value) return ElMessage.warning("请等待附件上传完成");
	if (importBusy.value) return;
	error.value = "";
	navOpen.value = false;
	markdownInput.value?.click();
}
function markdownImportPath(parent, base, reserved) {
	const dir = parent ? parent + "/" : "";
	let path = dir + base + ".md",
		index = 2;
	while (reserved.has(path)) path = dir + base + " " + index++ + ".md";
	return path;
}
async function importMarkdownFiles(event) {
	const files = Array.from(event.target.files || []);
	event.target.value = "";
	if (!files.length || importBusy.value) return;
	const markdownFiles = files.filter((file) => /\.(md|markdown)$/i.test(file.name));
	if (markdownFiles.length !== files.length) ElMessage.warning("仅支持导入 .md 或 .markdown 文件");
	if (!markdownFiles.length) return;
	const parent = folder.value || "";
	const imported = [],
		failed = [];
	importBusy.value = true;
	try {
		await act(async () => {
			await flush();
			const reserved = new Set(state.value.entries.map((entry) => entry.path));
			for (const file of markdownFiles) {
				try {
					if (file.size > 10 * 1024 * 1024) throw Error("文件超过 10MB");
					const base =
						file.name
							.replace(/\.(md|markdown)$/i, "")
							.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
							.replace(/^\.+/, "")
							.trim()
							.slice(0, 120) || "导入笔记";
					const path = markdownImportPath(parent, base, reserved);
					const content = (await file.text()).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
					await guardedApi("/note", "PUT", { path, content, modified: null });
					reserved.add(path);
					imported.push(path);
				} catch (caught) {
					failed.push(`${file.name}：${caught.message || "导入失败"}`);
				}
			}
			if (!imported.length) throw Error(failed[0] || "没有可导入的 Markdown 文件");
			await load();
			const first = state.value.entries.find((entry) => entry.path === imported[0]);
			if (first) {
				selected.value = null;
				mode.value = "edit";
				await openNote(first);
				section.value = "all";
				folder.value = parent;
			}
		});
		if (imported.length) ElMessage.success(`已导入 ${imported.length} 篇 Markdown 笔记`);
		if (failed.length) {
			const summary = failed.slice(0, 3).join("；");
			ElMessage.warning(`${failed.length} 个文件未导入：${summary}${failed.length > 3 ? "…" : ""}`);
		}
	} finally {
		importBusy.value = false;
	}
}
function newItem(kind = "note", parent = folder.value) {
	if (uploading.value) return ElMessage.warning("请等待附件上传完成");
	error.value = "";
	navOpen.value = false;
	if (kind === "note") return createUntitledNote(parent);
	itemForm.value = { kind, name: "", parent, from: "", mode: "create" };
	itemDialog.value = true;
}
function renameItem(path) {
	if (uploading.value) return ElMessage.warning("请等待附件上传完成");
	error.value = "";
	itemForm.value = {
		kind: state.value.entries.find((e) => e.path === path)?.type || "note",
		name: state.value.entries.find((e) => e.path === path)?.type === "folder" ? path.split("/").at(-1) : noteName(path),
		parent: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "",
		from: path,
		mode: "rename",
	};
	itemDialog.value = true;
	navOpen.value = false;
}
function moveItem(path) {
	if (uploading.value) return ElMessage.warning("请等待附件上传完成");
	error.value = "";
	const entry = state.value.entries.find((e) => e.path === path);
	itemForm.value = {
		kind: entry?.type || "note",
		name: entry?.type === "folder" ? path.split("/").at(-1) : noteName(path),
		parent: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "",
		from: path,
		mode: "move",
	};
	itemDialog.value = true;
	navOpen.value = false;
}
async function submitItem() {
	if (itemBusy.value) return;
	itemBusy.value = true;
	try {
		await act(async () => {
			await flush();
			const form = itemForm.value;
			if (form.mode === "batch-move") {
				await submitBatchMove(form);
				return;
			}
			const name = form.mode === "move" ? (form.from.split("/").at(-1) || "").replace(/\.md$/i, "") : form.name.trim();
			if (!name || /[\\/:*?"<>|]/.test(name) || name.startsWith(".")) throw Error("名称不能为空，且不能包含路径分隔符或特殊字符");
			const key = (form.parent ? form.parent + "/" : "") + name + (form.kind === "note" ? ".md" : "");
			if (form.from === key) {
				itemDialog.value = false;
				return;
			}
			if (state.value.entries.some((e) => e.path === key)) throw Error("该目录中已经存在同名内容");
			if (form.from) await guardedApi("/move", "POST", { from: form.from, to: key });
			else if (form.kind === "folder") await guardedApi("/folder", "POST", { path: key });
			else
				await guardedApi("/note", "PUT", {
					path: key,
					content: "# " + name + "\n\n",
					modified: null,
				});
			const previous = selected.value?.path;
			await load();
			if (form.mode === "move") {
				// 移动不改变当前浏览位置，仅在移动的是已打开内容时同步选中路径
				if (form.kind === "note" && previous === form.from) {
					await openNote(state.value.entries.find((e) => e.path === key));
				} else if (form.kind === "folder" && previous?.startsWith(form.from + "/")) {
					selected.value = null;
					await openNote(state.value.entries.find((e) => e.path === key + previous.slice(form.from.length)));
				}
			} else if (form.kind === "note") {
				selected.value = null;
				await openNote(state.value.entries.find((e) => e.path === key));
				section.value = "all";
				folder.value = form.parent;
			} else if (form.from && previous?.startsWith(form.from + "/")) {
				selected.value = null;
				await openNote(state.value.entries.find((e) => e.path === key + previous.slice(form.from.length)));
			}
			if (form.kind === "folder" && folder.value === form.from) folder.value = key;
			itemDialog.value = false;
			ElMessage.success(form.mode === "move" ? "已移动到新位置" : form.from ? "已更新名称与位置" : "创建成功");
		});
	} finally {
		itemBusy.value = false;
	}
}
async function removeItem(path) {
	await act(async () => {
		if (uploading.value) throw Error("请等待上传完成");
		await ElMessageBox.confirm("内容将移入回收站，文件夹中的笔记也会一起移动。", "移入回收站", {
			type: "warning",
			confirmButtonText: "移入回收站",
			cancelButtonText: "取消",
		});
		await flush();
		await guardedApi("/delete", "POST", { path });
		if (selected.value?.path === path || selected.value?.path.startsWith(path + "/")) {
			selected.value = null;
			content.value = "";
		}
		if (folder.value === path || folder.value.startsWith(path + "/")) await choose("all");
		await load();
		ElMessage.success("已移入回收站");
	});
}
async function favorite() {
	await act(async () => {
		await guardedApi("/favorite", "POST", { path: selected.value.path });
		await load();
	});
}
async function duplicate() {
	await act(async () => {
		if (uploading.value) throw Error("请等待附件上传完成");
		await flush();
		const original = selected.value;
		let path = original.path.replace(/\.md$/, " - 副本.md"),
			i = 2;
		while (state.value.entries.some((e) => e.path === path)) path = original.path.replace(/\.md$/, ` - 副本 ${i++}.md`);
		await guardedApi("/note", "PUT", {
			path,
			content: content.value,
			modified: null,
		});
		await load();
		await openNote(state.value.entries.find((e) => e.path === path));
	});
}
async function processUpload(file) {
	const job = {
		id: createUploadId(),
		name: file.name,
		size: file.size,
		progress: 0,
		status: "uploading",
		error: "",
	};
	jobs.value.push(job);
	const live = () => jobs.value.find((j) => j.id === job.id);
	try {
		const result = await withAccess(() => uploadFile(file, (percent) => (live().progress = percent), selected.value.path));
		Object.assign(live(), { status: "success", url: result.url });
		state.value.attachments ??= [];
		state.value.attachments.push({ ...result, size: file.size });
		return result;
	} catch (e) {
		Object.assign(live(), { status: "error", error: e.message });
		throw e;
	}
}
function markdownAttachment(file, result) {
	const label = file.name.replace(/[\[\]\\\r\n]/g, "_");
	const image = /^image\/(png|jpeg|jpg|gif|webp|bmp|svg|heic|avif)$/i.test(file.type);
	const url = image ? result.url : withFileSize(result.url, file.size);
	return `\n${image ? "!" : ""}[${label}](${url})\n`;
}
async function insertMarkdown(text) {
	if (mode.value === "preview") {
		mode.value = "edit";
		await nextTick();
	}
	if (editorRef.value) editorRef.value.insertMarkdown(text);
	else updateContent(content.value + text);
	await nextTick();
}
function openReferencePicker() {
	if (!selected.value) return ElMessage.info("请先打开一篇笔记");
	referencePicker.value = true;
}
async function handleReferenceSelect(payload) {
	if (!payload?.markdown) return;
	pendingReferenceSelection.value = payload;
	referencePicker.value = false;
	try {
		await act(async () => {
			await flush();
			if (mode.value === "preview") {
				mode.value = "edit";
				await nextTick();
				await new Promise((resolve) => setTimeout(resolve, 120));
			}
			await nextTick();
			if (editorRef.value?.insertReference) editorRef.value.insertReference(payload.markdown);
			else if (editorRef.value?.insertMarkdown) editorRef.value.insertMarkdown(payload.markdown);
			else {
				await navigator.clipboard.writeText(payload.markdown);
				ElMessage.info("引用链接已复制，请粘贴到正文");
			}
		});
	} finally {
		pendingReferenceSelection.value = null;
	}
}
function referenceTargetTitle() {
	return (title.value || "").trim() || noteName(selected.value?.path || "") || "笔记";
}
async function handleCopyReference(payload) {
	if (!selected.value) return;
	const text = String(payload?.text || "").trim();
	if (!text) {
		ElMessage.info("请先选中需要引用的文字");
		return;
	}
	const info = payload?.anchor || {};
	const anchor =
		info.anchor && info.anchor.v
			? info.anchor
			: {
					v: 1,
					h: Array.isArray(info.headingPath) ? info.headingPath : [],
					q: text.slice(0, 80),
					i: Number.isInteger(info.index) ? info.index : 0,
				};
	const markdown = buildReferenceMarkdown({
		targetTitle: referenceTargetTitle(),
		target: selected.value,
		block: { anchor, quote: text, headingPath: anchor.h, index: anchor.i },
	});
	if (!markdown) {
		ElMessage.error("无法生成引用链接");
		return;
	}
	try {
		await navigator.clipboard.writeText(markdown);
		ElMessage.success("引用链接已复制");
	} catch {
		ElMessage.error("复制失败，请检查浏览器剪贴板权限");
	}
}
async function openReference(payload) {
	if (!payload?.noteId || referenceFlash.value) return;
	referenceFlash.value = "locating";
	try {
		let targetPath = "";
		let targetTitle = "";
		const entry =
			state.value.entries.find((item) => item.type === "note" && item.id === payload.noteId) ||
			(selected.value?.id === payload.noteId ? selected.value : null);
		if (entry?.path) {
			targetPath = entry.path;
			targetTitle = entry.title || noteName(entry.path);
		}
		if (!targetPath) {
			const checked = await api("/references/check", "POST", { items: [{ toId: payload.noteId }] });
			const target = checked.items?.[0];
			if (!target?.exists) {
				const replaced = target?.replacedBy;
				if (!replaced?.path) {
					ElMessage.warning("引用目标不可用");
					return;
				}
				try {
					await ElMessageBox.confirm(`原引用目标已不可用，是否打开替代笔记「${replaced.title || noteName(replaced.path)}」？`, "引用目标已变更", {
						confirmButtonText: "打开替代笔记",
						cancelButtonText: "取消",
					});
				} catch {
					return;
				}
				targetPath = replaced.path;
				targetTitle = replaced.title || noteName(replaced.path);
			} else if (target.locked || !target.path) {
				ElMessage.warning("引用目标已加锁，请先解锁");
				return;
			} else {
				targetPath = target.path;
				targetTitle = target.title || noteName(target.path);
			}
		}
		if (!targetPath) {
			ElMessage.warning("引用目标不可用");
			return;
		}
		if (selected.value?.path !== targetPath) {
			const noteEntry = state.value.entries.find((item) => item.path === targetPath) || { path: targetPath, title: targetTitle };
			await openNote(noteEntry);
		}
		await nextTick();
		await new Promise((resolve) => setTimeout(resolve, 200));
		const result = mode.value === "edit" ? editorRef.value?.jumpToAnchor?.(payload.anchor) : previewRef.value?.jumpToAnchor?.(payload.anchor);
		if (!result?.found) ElMessage.info("引用位置可能已更新，请手动查找");
		else if (result.exact === false) ElMessage.info("已定位到相近位置，引用内容可能已更新");
	} catch (e) {
		if (e === "cancel" || e === "close") return;
		ElMessage.error(e?.message || "打开引用失败");
	} finally {
		referenceFlash.value = "";
	}
}
function pickAttachmentFiles() {
	const input = document.createElement("input");
	input.type = "file";
	input.multiple = true;
	input.addEventListener("change", () => {
		for (const file of Array.from(input.files || [])) uploadRequest({ file, onSuccess() {}, onError() {} });
	});
	input.click();
}
async function uploadRequest(options) {
	activeUploads.value++;
	try {
		if (!selected.value) throw Error("请先选择或新建笔记");
		await flush();
		const result = await processUpload(options.file);
		await insertMarkdown(markdownAttachment(options.file, result));
		await flush();
		options.onSuccess(result);
		ElMessage.success("附件已上传并插入笔记");
	} catch (e) {
		options.onError(e);
		error.value = e.message;
		ElMessage.error(e.message);
	} finally {
		activeUploads.value--;
	}
}
async function uploadEditorImage(file) {
	if (!selected.value) throw Error("请先选择或新建笔记");
	activeUploads.value++;
	try {
		await flush();
		const result = await processUpload(file);
		ElMessage.success("图片已上传到 NAS");
		return result.url;
	} catch (e) {
		error.value = e.message;
		ElMessage.error(e.message);
		throw e;
	} finally {
		activeUploads.value--;
	}
}
async function uploadEditorFile(file) {
	if (!selected.value) throw Error("请先选择或新建笔记");
	activeUploads.value++;
	try {
		await flush();
		const result = await processUpload(file);
		ElMessage.success("附件已上传并插入笔记");
		return { name: file.name, url: result.url };
	} catch (e) {
		error.value = e.message;
		ElMessage.error(e.message);
		throw e;
	} finally {
		activeUploads.value--;
	}
}
async function revokeNoteShare(path) {
	const share = activeNoteShare(path);
	if (!share) return;
	await ElMessageBox.confirm("取消分享后，原链接将无法访问。", "取消分享", { confirmButtonText: "取消分享", cancelButtonText: "保留分享", type: "warning" });
	await api("/revoke", "POST", { token: share.token });
	await load();
	ElMessage.success("已取消分享");
}
function openShare() {
	if (!selected.value) return;
	if (selected.value.protected) return ElMessage.warning("加锁内容不能分享");
	shareLink.value = "";
	sharePassword.value = "";
	shareHours.value = 24;
	shareDialog.value = true;
}
async function share() {
	if (shareBusy.value) return;
	shareBusy.value = true;
	await act(async () => {
		await flush();
		const result = await api("/share", "POST", {
			path: selected.value.path,
			password: sharePassword.value,
			hours: shareHours.value,
		});
		shareLink.value = location.origin + appBase + "/s/" + result.token;
		await load();
	});
	shareBusy.value = false;
}
async function copyLink() {
	await act(async () => {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(shareLink.value);
			ElMessage.success("分享链接已复制");
			return;
		}
		const input = document.createElement("textarea");
		input.value = shareLink.value;
		input.style.position = "fixed";
		input.style.top = "0";
		input.style.left = "0";
		input.style.opacity = "0";
		document.body.appendChild(input);
		input.focus();
		input.select();
		let copied = false;
		try {
			copied = document.execCommand("copy");
		} finally {
			input.remove();
		}
		if (copied) ElMessage.success("分享链接已复制");
		else ElMessage.info("请长按或选中分享链接进行复制");
	});
}
async function trashAction(item, purge = false) {
	if (trashBatchBusy.value) return;
	await act(async () => {
		if (purge)
			await ElMessageBox.confirm("永久删除后无法恢复。", "永久删除", {
				type: "warning",
				confirmButtonText: "永久删除",
				cancelButtonText: "取消",
			});
		await guardedApi(purge ? "/purge" : "/restore", "POST", { id: item.id });
		await load();
		if (section.value === "trash" && (selectedTrash.value?.id === item.id || !selectedTrash.value)) {
			if (state.value.trash.length) await openTrash(state.value.trash[0]);
			else {
				clearNote();
				rememberNavigation(null);
			}
		}
		ElMessage.success(purge ? "已永久删除" : "已恢复到原目录");
	});
}
async function batchTrashAction(purge = false) {
	if (trashBatchBusy.value || !checkedTrashIds.value.length) return;
	const items = state.value.trash.filter((item) => checkedTrashIds.value.includes(item.id));
	trashBatchBusy.value = true;
	trashBatchError.value = "";
	await act(async () => {
		let started = false, completed = 0, cancelled = false;
		const failures = [];
		try {
			if (purge) await ElMessageBox.confirm(`确定永久删除选中的 ${items.length} 项内容吗？文件夹中的内容也会删除，无法恢复。`, "批量永久删除", {
				confirmButtonText: "永久删除",
				cancelButtonText: "取消",
				type: "warning",
			});
			started = true;
			for (const item of items) {
				try {
					await guardedApi(purge ? "/purge" : "/restore", "POST", { id: item.id });
					completed++;
					checkedTrashIds.value = checkedTrashIds.value.filter((id) => id !== item.id);
				} catch (error) {
					if (error === "cancel" || error === "close") { cancelled = true; break; }
					if (error.status === 401) throw error;
					failures.push(`${item.path}：${error.message || "操作失败"}`);
				}
			}
			trashBatchError.value = failures.join("；");
			if (failures.length || cancelled) ElMessage.warning(`已${purge ? "删除" : "恢复"} ${completed} 项，未完成的内容保留在回收站`);
			else ElMessage.success(`已${purge ? "永久删除" : "恢复"} ${completed} 项内容`);
		} finally {
			trashBatchBusy.value = false;
			if (started) {
				await load();
				if (section.value === "trash" && !lockView.value) {
					const item = state.value.trash.find((entry) => entry.id === selectedTrash.value?.id) || state.value.trash[0];
					if (item) await openTrash(item);
					else { clearNote(); rememberNavigation(null); }
				}
			}
		}
	});
	trashBatchBusy.value = false;
}
function batchMoveNotes() {
	if (!checkedNotePaths.value.length || itemBusy.value) return;
	if (uploading.value) return ElMessage.warning("请等待附件上传完成");
	itemForm.value = { kind: "note", name: "", parent: "", from: "", paths: [...checkedNotePaths.value], mode: "batch-move" };
	itemDialog.value = true;
	navOpen.value = false;
}
async function submitBatchMove(form) {
	const paths = Array.isArray(form.paths) ? [...form.paths] : [];
	const parent = form.parent || "";
	const planned = new Set();
	const moved = new Map();
	let skipped = 0,
		failed = 0;
	for (const path of paths) {
		const key = (parent ? parent + "/" : "") + (path.split("/").at(-1) || "");
		if (key === path) continue;
		const occupied = state.value.entries.some((entry) => entry.path === key && !moved.has(entry.path));
		if (planned.has(key) || occupied) {
			skipped++;
			continue;
		}
		planned.add(key);
		try {
			await guardedApi("/move", "POST", { from: path, to: key });
			moved.set(path, key);
		} catch (e) {
			if (e.status === 401) throw e;
			failed++;
		}
	}
	const opened = selected.value?.path;
	await load();
	if (opened && moved.has(opened)) {
		const entry = state.value.entries.find((item) => item.type === "note" && item.path === moved.get(opened));
		if (entry) await openNote(entry);
		else clearNote();
	}
	itemDialog.value = false;
	selectionMode.value = false;
	checkedNotePaths.value = [];
	const summary = [`已移动 ${moved.size} 篇`];
	if (skipped) summary.push(`跳过 ${skipped} 篇同名`);
	if (failed) summary.push(`失败 ${failed} 篇`);
	if (skipped || failed) ElMessage.warning(summary.join("，"));
	else ElMessage.success(summary.join("，"));
}
async function batchDeleteNotes() {
	if (!checkedNotePaths.value.length || itemBusy.value) return;
	if (uploading.value) return ElMessage.warning("请等待附件上传完成");
	const paths = [...checkedNotePaths.value];
	itemBusy.value = true;
	try {
		await act(async () => {
			await ElMessageBox.confirm(`将选中的 ${paths.length} 篇笔记移入回收站，可在回收站中恢复。`, "移入回收站", {
				type: "warning",
				confirmButtonText: "移入回收站",
				cancelButtonText: "取消",
			});
			await flush();
			const opened = selected.value?.path;
			let done = 0,
				failed = 0;
			for (const path of paths) {
				try {
					await guardedApi("/delete", "POST", { path });
					done++;
				} catch (e) {
					if (e.status === 401) throw e;
					failed++;
				}
			}
			if (paths.includes(opened)) clearNote();
			await load();
			selectionMode.value = false;
			checkedNotePaths.value = [];
			if (failed) ElMessage.warning(`已移入回收站 ${done} 篇，${failed} 篇未完成`);
			else ElMessage.success(`已移入回收站 ${done} 篇笔记`);
		});
	} finally {
		itemBusy.value = false;
	}
}
async function backup() {
	backupBusy.value = true;
	await act(async () => {
		await flush();
		const result = await guardedApi("/backup", "POST", {});
		await ElMessageBox.alert(result.path, "备份完成", {
			confirmButtonText: "知道了",
		});
	});
	backupBusy.value = false;
}
async function logout() {
	await act(async () => {
		await ElMessageBox.confirm("确定退出登录吗？", "退出登录", {
			confirmButtonText: "退出登录",
			cancelButtonText: "取消",
			type: "warning",
		});
		if (uploading.value) throw Error("请等待附件上传完成");
		await flush();
		await api("/logout", "POST");
		navigationVersion++;
		loadingNavigation.value = 0;
		cancelUnlock();
		sessionStorage.removeItem(navigationKey());
		ready.value = false;
		clearNote();
		state.value = {
			entries: [],
			favorites: [],
			shares: [],
			trash: [],
			attachments: [],
		};
		sessionStorage.removeItem("notespace:last-note");
	});
}
async function refresh() {
	await act(async () => {
		if (uploading.value) throw Error("请等待附件上传完成");
		await flush();
		await load();
		if (lockView.value) return;
		if (section.value === "trash") {
			const item = state.value.trash.find((entry) => entry.id === selectedTrash.value?.id) || state.value.trash[0];
			if (item) await openTrash(item);
			else clearNote();
			return;
		}
		if (selected.value) {
			const note = state.value.entries.find((e) => e.path === selected.value.path);
			if (note) await openNote(note);
			else if (folder.value) await openFolder(folder.value);
			else if (notes.value.length) await openNote(notes.value[0]);
			else clearNote();
		}
		else if (folder.value) await openFolder(folder.value);
		else if (notes.value.length) await openNote(notes.value[0]);
	});
}
function beforeUnload(e) {
	if (dirty || saveBusy.value || uploading.value) {
		e.preventDefault();
		e.returnValue = "";
	}
}
function clearSearch() {
	query.value = "";
	searchInput.value?.blur?.();
}
function focusNote(index) {
	if (!visualNotes.value.length) return;
	const nextIndex = Math.min(Math.max(index, 0), visualNotes.value.length - 1);
	const path = visualNotes.value[nextIndex]?.path;
	activeNotePath.value = path;
	if (!path) return;
	nextTick(() => {
		const card = document.querySelector(`.note-card[data-path="${CSS.escape(path)}"]`);
		if (!card) return;
		card.focus({ preventScroll: true });
		card.scrollIntoView({ block: "nearest" });
	});
}
function onNotesKeydown(e) {
	if (section.value === "trash") return;
	if (e.target?.closest?.("input, textarea")) return;
	const note = notes.value.find((item) => item.path === activeNotePath.value);
	if (selectionMode.value) {
		if (e.key === "Enter") {
			if (!note) return;
			e.preventDefault();
			toggleNoteSelection(note.path);
			return;
		}
		if (e.key === "Escape") {
			e.preventDefault();
			activeNotePath.value = "";
			exitSelectionMode();
			e.currentTarget?.focus?.();
			return;
		}
		if (e.key === "F2" || e.key === "Delete") {
			e.preventDefault();
			return;
		}
	}
	if (e.key === "ArrowDown" || e.key === "ArrowUp") {
		if (!visualNotes.value.length) return;
		e.preventDefault();
		const delta = e.key === "ArrowDown" ? 1 : -1;
		const current = visualNotes.value.findIndex((item) => item.path === activeNotePath.value);
		if (current < 0) focusNote(delta > 0 ? 0 : visualNotes.value.length - 1);
		else focusNote(current + delta);
	} else if (e.key === "Enter") {
		if (!note) return;
		e.preventDefault();
		act(() => openNote(note));
	} else if (e.key === "F2") {
		if (!note) return;
		e.preventDefault();
		renameItem(note.path);
	} else if (e.key === "Delete") {
		if (!note) return;
		e.preventDefault();
		act(() => removeItem(note.path));
	} else if (e.key === "Escape") {
		activeNotePath.value = "";
		e.currentTarget?.focus?.();
	}
}
watch([() => notes.value.length, section, folder], () => {
	activeNotePath.value = "";
});
function hasVisibleOverlay() {
	return Array.from(document.querySelectorAll(".el-overlay")).some((element) => {
		const style = getComputedStyle(element);
		return style.display !== "none" && style.visibility !== "hidden" && element.getBoundingClientRect().height > 0;
	});
}
function keydown(e) {
	if (selectionMode.value && e.key === "Escape" && !navOpen.value && !itemDialog.value && !listOptionsOpen.value && !contextMenu.value && !hasVisibleOverlay()) {
		e.preventDefault();
		exitSelectionMode();
		return;
	}
	if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
		e.preventDefault();
		if (isMobile.value) mobilePane.value = "list";
		nextTick(() => searchInput.value?.focus());
		return;
	}
	if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "j") {
		e.preventDefault();
		if (isMobile.value) mobilePane.value = "list";
		nextTick(() => {
			searchInput.value?.focus();
			if (searchInput.value?.select) searchInput.value.select();
			else searchInput.value?.input?.select?.();
		});
		return;
	}
	if (isMobile.value && navOpen.value) {
		if (e.key === "Escape") {
			e.preventDefault();
			navOpen.value = false;
			return;
		}
		if (e.key === "Tab") {
			const items = [...document.querySelectorAll('.sidebar button:not([disabled]), .sidebar a[href], .sidebar [tabindex="0"]')].filter((node) => node.getClientRects().length);
			if (items.length) {
				if (e.shiftKey && document.activeElement === items[0]) {
					e.preventDefault();
					items.at(-1).focus();
				} else if (!e.shiftKey && document.activeElement === items.at(-1)) {
					e.preventDefault();
					items[0].focus();
				}
			}
		}
	}
	if ((e.ctrlKey || e.metaKey) && e.key === "s" && selected.value) {
		e.preventDefault();
		act(flush);
	}
}
/* ------------------------------ 长期记忆空闲整理 ----------------------------- */

const MEMORY_IDLE_DELAY = 3 * 60 * 1000;
const MEMORY_CONSOLIDATE_INTERVAL = 30 * 60 * 1000;
let memoryIdleTimer = 0;
let memoryConsolidating = false;
let memoryConsolidatedAt = 0;

async function runMemoryConsolidation() {
	if (memoryConsolidating || document.visibilityState !== "visible") return;
	if (Date.now() - memoryConsolidatedAt < MEMORY_CONSOLIDATE_INTERVAL) return;
	memoryConsolidating = true;
	memoryConsolidatedAt = Date.now();
	try {
		const result = await fetchAiSettings();
		if (result?.settings?.memoryEnabled === false) return;
		await consolidateAiMemories();
	} catch {
		/* 空闲整理失败保持静默，不影响聊天。 */
	} finally {
		memoryConsolidating = false;
	}
}

function scheduleMemoryConsolidation() {
	if (memoryIdleTimer) clearTimeout(memoryIdleTimer);
	memoryIdleTimer = 0;
	if (document.visibilityState !== "visible") return;
	memoryIdleTimer = window.setTimeout(() => {
		memoryIdleTimer = 0;
		void runMemoryConsolidation();
	}, MEMORY_IDLE_DELAY);
}

function onMemoryActivity() {
	scheduleMemoryConsolidation();
}

function onMemoryVisibilityChange() {
	if (document.visibilityState === "visible") scheduleMemoryConsolidation();
	else if (memoryIdleTimer) {
		clearTimeout(memoryIdleTimer);
		memoryIdleTimer = 0;
	}
}

onMounted(async () => {
	deviceChange();
	deviceQuery.addEventListener("change", deviceChange);
	window.visualViewport?.addEventListener("resize", deviceChange);
	window.addEventListener("resize", deviceChange);
	window.addEventListener("online", networkChange);
	window.addEventListener("offline", networkChange);
	window.addEventListener("beforeunload", beforeUnload);
	window.addEventListener("keydown", keydown);
	document.addEventListener("fullscreenchange", syncFullscreen);
	window.addEventListener("pointerdown", onMemoryActivity, { passive: true });
	window.addEventListener("keydown", onMemoryActivity);
	window.addEventListener("scroll", onMemoryActivity, { passive: true, capture: true });
	document.addEventListener("visibilitychange", onMemoryVisibilityChange);
	scheduleMemoryConsolidation();
	try {
		initialized.value = (await api("/status")).initialized;
		if (initialized.value) {
			try {
				await load();
				ready.value = true;
				void act(restoreNavigation);
			} catch (e) {
				if (e.status !== 401) throw e;
			}
		}
	} catch (e) {
		error.value = e.message;
	} finally {
		booting.value = false;
	}
});
onBeforeUnmount(() => {
	document.documentElement.style.removeProperty("--app-height");
	deviceQuery.removeEventListener("change", deviceChange);
	window.visualViewport?.removeEventListener("resize", deviceChange);
	window.removeEventListener("resize", deviceChange);
	window.removeEventListener("online", networkChange);
	window.removeEventListener("offline", networkChange);
	clearTimeout(timer);
	window.removeEventListener("beforeunload", beforeUnload);
	window.removeEventListener("keydown", keydown);
	document.removeEventListener("fullscreenchange", syncFullscreen);
	if (memoryIdleTimer) clearTimeout(memoryIdleTimer);
	window.removeEventListener("pointerdown", onMemoryActivity);
	window.removeEventListener("keydown", onMemoryActivity);
	window.removeEventListener("scroll", onMemoryActivity, true);
	document.removeEventListener("visibilitychange", onMemoryVisibilityChange);
});
</script>

<template>
	<div v-if="booting" class="boot-screen" v-loading="true">
	</div>
	<div v-else-if="!ready" class="login-page">
		<section class="login-intro">
			<div class="brand">
				<div class="brand-mark">
					<img :src="logoUrl" alt="知间笔记 Logo" />
				</div>
				<div>
					知间笔记
					<span>NoteSpace</span>
				</div>
			</div>
			<div class="intro-copy">
				<span class="eyebrow">PRIVATE NOTES, YOUR OWN SPACE</span>
				<h1>
					记录有处可放，
					<br />
					想法自在生长。
				</h1>
				<p>以 Markdown 记录日常，用文件夹整理内容。 <br /> 笔记与附件，始终留在自己的 NAS 上。</p>
				<div class="intro-tags">
					<span><el-icon><Lock /></el-icon> 私有存储</span>
					<span><el-icon><EditPen /></el-icon> 即写即存</span>
					<span><el-icon><Folder /></el-icon> 文件管理</span>
				</div>
			</div>
			<small>知间笔记 · 一处安静的私人空间</small>
		</section>
		<section class="login-form">
			<div v-if="isMobile" class="brand mobile-login-brand">
				<div class="brand-mark">
					<img :src="logoUrl" alt="知间笔记 Logo" />
				</div>
				<div>
					知间笔记
					<span>NoteSpace</span>
				</div>
			</div>
			<el-card shadow="never">
				<el-tag effect="plain">{{ initialized ? "欢迎回来" : "首次使用" }}</el-tag>
				<h2>{{ initialized ? "登录知间笔记" : "设置登录密码" }}</h2>
				<p>{{ initialized ? "输入登录密码，查看和编辑你的笔记。" : "设置一个登录密码，保护你的笔记。" }}</p>
				<el-form @keydown="submitFormOnEnter" label-position="top" @submit.prevent="login">
					<el-form-item :label="initialized ? '登录密码' : '登录密码（6 至 20 位）'">
						<el-input v-model="password" size="large" type="password" show-password :prefix-icon="Lock" :autocomplete="initialized ? 'current-password' : 'new-password'" maxlength="20" :placeholder="initialized ? '请输入登录密码' : '请设置 6 至 20 位的登录密码'" />
					</el-form-item>
					<el-form-item v-if="!initialized" label="确认密码">
						<el-input v-model="confirmPassword" type="password" show-password size="large" autocomplete="new-password" maxlength="20" placeholder="再次输入密码" />
					</el-form-item>
					<el-button type="primary" size="large" native-type="submit" :loading="loginBusy" class="login-submit">{{ initialized ? "登录" : "保存密码并开始使用" }} <el-icon><ArrowRight /></el-icon></el-button>
				</el-form>
				<el-alert v-if="error && !lockView" :title="error" type="error" :closable="false" />
				<div class="login-foot">
					<el-icon><Lock /></el-icon>
					内容存储在你的设备，不依赖第三方云
				</div>
			</el-card>
		</section>
	</div>
	<div v-else class="app-shell" :class="{ 'focus-mode': focusMode && !isMobile, 'sidebar-collapsed': sidebarCollapsed && !isMobile, 'mobile-editor': mobilePane === 'editor', 'mobile-nav-open': navOpen, 'doc-wide': docWide, }" :style="{ '--app-height': viewportHeight + 'px', ...typographyStyle }">
		<header v-if="isMobile" class="mobile-header" :inert="navOpen">
			<el-button text :icon="mobilePane === 'editor' ? ArrowLeft : Menu" @click="mobilePane === 'editor' ? backToList() : (navOpen = true)" :aria-label="mobilePane === 'editor' ? '返回笔记列表' : '打开导航'" />
			<strong>{{ mobilePane === "editor" && lockView ? (lockView.type === "folder" ? lockView.path.split("/").at(-1) : noteName(lockView.path)) : mobilePane === "editor" && selected ? noteName(selected.path) : sectionTitle }}</strong>
			<template v-if="mobilePane === 'editor' && selected && !lockView">
				<el-button text :icon="ChatDotRound" aria-label="AI 助手" @click="openAiPanel" />
				<el-button text :icon="mode === 'edit' ? View : EditPen" :aria-label="mode === 'edit' ? '预览' : '编辑'" @click="togglePreview" />
				<el-dropdown trigger="click" @command="(cmd) => resourceCommand(cmd, selected.path)">
					<el-button text :icon="MoreFilled" aria-label="笔记操作" />
					<template #dropdown>
						<el-dropdown-menu>
							<el-dropdown-item v-for="item in editorMenuItems" :key="item.command" :command="item.command" :icon="item.icon" :disabled="item.disabled" :divided="item.divided" :class="{ 'folder-menu-danger': item.danger, 'note-favorite-menu-active': item.favorited }">{{ item.label }}</el-dropdown-item>
						</el-dropdown-menu>
					</template>
				</el-dropdown>
			</template>
			<template v-else><el-button text :icon="FolderOpened" @click="navOpen = true" aria-label="打开文件夹导航" /> <el-button text :icon="Plus" @click="newItem('note')" aria-label="新建笔记" /></template>
		</header>
		<div v-if="isMobile && navOpen" class="mobile-nav-backdrop" @click="navOpen = false">
		</div>
		<aside v-show="isMobile || !sidebarCollapsed" id="folder-sidebar" class="sidebar" :inert="isMobile && !navOpen" :aria-hidden="isMobile && !navOpen" @contextmenu.prevent.stop="contextMenu = null">
			<el-button v-if="isMobile" class="mobile-nav-close" text @click="navOpen = false">关闭导航</el-button>
			<div class="brand">
				<el-tooltip v-if="!isMobile" content="收起侧栏">
					<el-button class="sidebar-collapse-button" text :icon="Fold" @click="sidebarCollapsed = true" aria-label="收起侧栏" aria-controls="folder-sidebar" :aria-expanded="true" />
				</el-tooltip>
				<div class="brand-mark">
					<img :src="logoUrl" alt="知间笔记 Logo" />
				</div>
				<div>
					知间笔记
					<span>NoteSpace</span>
				</div>
			</div>
			<div class="note-create-row">
				<el-button type="primary" :icon="Plus" class="new-note-button" @click="newItem('note')">新建笔记</el-button>
				<el-button class="import-note-button" :icon="UploadFilled" :loading="importBusy" :disabled="uploading" aria-label="导入 Markdown" @click="pickMarkdownFiles">导入</el-button>
			</div>
			<input ref="markdownInput" class="markdown-import-input" type="file" accept=".md,.markdown,text/markdown" multiple @change="importMarkdownFiles" />
			<div class="sidebar-library">
				<div class="folder-tools">
					<el-input v-model="folderQuery" class="folder-search" size="small" :prefix-icon="Search" clearable placeholder="搜索文件夹与笔记" aria-label="搜索文件夹与笔记" @keydown.esc="clearFolderSearch" />
					<el-tooltip content="全部展开" placement="top">
						<el-button class="folder-tool" text :icon="Expand" @click="expandAllFolders" aria-label="全部展开" />
					</el-tooltip>
					<el-tooltip content="全部收起" placement="top">
						<el-button class="folder-tool" text :icon="Fold" @click="collapseAllFolders" aria-label="全部收起" />
					</el-tooltip>
				</div>
				<div class="library-navigation">
					<el-menu :default-active="folder ? 'folder' : section" @select="(key) => act(() => choose(key))">
						<el-menu-item index="all" :class="{ 'is-drop-target': noteDropTarget === '' && !!draggingNotePath }" @dragover="onRootDragOver" @dragleave="onRootDragLeave" @drop.prevent="dropNoteOnRoot">
							<el-icon><Document /></el-icon>
							<span>全部笔记</span>
							<span class="nav-count">{{ noteCount }}</span>
						</el-menu-item>
					</el-menu>
				</div>
				<el-scrollbar class="folder-scroll">
					<el-tree v-if="folders.length" ref="folderTreeRef" :key="treeKey" :data="tree" :indent="12" node-key="path" :current-node-key="folder" highlight-current :default-expanded-keys="expandedKeys" :expand-on-click-node="false" :filter-node-method="treeFilterMethod" :draggable="!isMobile" :allow-drag="allowFolderDrag" :allow-drop="allowFolderDrop" @node-click="openFolderTreeNode" @node-expand="handleNodeExpand" @node-collapse="handleNodeCollapse" @node-drop="handleFolderDrop">
						<template #default="{ data }">
							<div class="tree-row" :class="{ 'is-note': data.type === 'note', 'is-active-note': data.type === 'note' && data.path === activeNoteTreePath, 'is-ancestor': data.type === 'folder' && isNoteAncestor(data.path), 'is-drop-target': data.type === 'folder' && noteDropTarget === data.path }" @contextmenu="openFolderTreeMenu($event, data)" @dragover="onFolderDragOver($event, data)" @dragleave="onFolderDragLeave($event, data)" @drop.prevent="dropNoteOnFolder($event, data)">
								<el-icon v-if="data.type === 'note'" class="tree-note-icon"><Document /></el-icon>
								<el-icon v-else><FolderOpened v-if="folder === data.path" /> <Folder v-else /></el-icon>
								<span>{{ data.label }}</span>
								<span v-if="data.type === 'folder' && data.noteCount" class="tree-count">{{ data.noteCount }}</span>
								<el-icon v-if="data.type === 'folder' && data.protected" :title="data.locked ? '已锁定' : '已解锁'"><Lock /></el-icon>
								<el-dropdown v-if="data.type === 'folder'" trigger="click" @command="(cmd) => folderCommand(cmd, data.path)">
									<el-button class="tree-more" text :icon="MoreFilled" @click.stop aria-label="文件夹操作" />
									<template #dropdown>
										<el-dropdown-menu>
											<el-dropdown-item v-for="item in folderMenuItems(data)" :key="item.command" :command="item.command" :icon="item.icon" :disabled="item.disabled" :divided="item.divided" :class="{ 'folder-menu-danger': item.danger }">{{ item.label }}</el-dropdown-item>
										</el-dropdown-menu>
									</template>
								</el-dropdown>
							</div>
						</template>
					</el-tree>
					<div v-if="folderSearchEmpty" class="folder-empty">没有匹配的目录</div>
					<div v-else-if="!folders.length" class="folder-empty">
						还没有文件夹
						<br />
						<el-button link type="primary" @click="newItem('folder')">创建一个文件夹</el-button>
					</div>
				</el-scrollbar>
			</div>
			<div class="sidebar-footer">
				<div class="storage-status"><i></i> NAS 本地存储 <el-tag size="small" type="success" effect="plain">私有</el-tag></div>
				<el-button class="sidebar-utility-nav" text :icon="Collection" @click="openKnowledgeFromSidebar()">知识库与令牌</el-button>
				<el-button class="sidebar-utility-nav" :class="{ 'is-active': section === 'favorites' && !folder }" text :icon="Star" :aria-current="section === 'favorites' && !folder ? 'page' : undefined" @click="act(() => choose('favorites'))">我的收藏 <span class="nav-count">{{ state.favorites.length }}</span></el-button>
				<el-button class="sidebar-utility-nav" :class="{ 'is-active': section === 'trash' }" text :icon="Delete" :aria-current="section === 'trash' ? 'page' : undefined" @click="act(() => choose('trash'))">回收站 <span class="nav-count">{{ state.trash.length }}</span></el-button>
				<el-button text :icon="Setting" @click=" settings = true; navOpen = false; ">设置与备份</el-button>
				<el-button text :icon="SwitchButton" @click="logout" aria-label="退出登录" />
				<el-button text :icon="Share" class="share-management-nav" @click=" shareManagementOpen = true; navOpen = false; ">分享管理</el-button>
				<el-button class="theme-toggle-nav" text :icon="isDark ? Sunny : Moon" @click="toggleTheme" :aria-label="isDark ? '切换浅色模式' : '切换深色模式'">{{ isDark ? "浅色模式" : "深色模式" }}</el-button>
			</div>
		</aside>
		<section class="list-panel" :class="{ 'compact-list': listView === 'compact', 'comfortable-list': listView === 'comfortable' }" :inert="isMobile && navOpen" @contextmenu="openListContext">
			<div class="search-wrap">
				<el-tooltip v-if="sidebarCollapsed && !isMobile" content="展开侧栏">
					<el-button class="sidebar-expand-button" text :icon="Expand" @click="sidebarCollapsed = false" aria-label="展开侧栏" aria-controls="folder-sidebar" :aria-expanded="false" />
				</el-tooltip>
				<el-input ref="searchInput" v-model="query" :disabled="folderUnlock" :prefix-icon="Search" clearable placeholder="搜索笔记 ⌘J / Ctrl+Shift+F" aria-label="搜索笔记标题和正文" @keydown.esc="clearSearch" />
				<el-tooltip content="刷新列表">
					<el-button text :icon="Refresh" class="list-toolbar-button" @click="refresh" aria-label="刷新列表" />
				</el-tooltip>
				<el-tooltip v-if="isMobile && section !== 'trash' && !folderUnlock" :content="selectionMode ? '退出选择' : '批量选择'">
					<el-button text :icon="Check" class="list-toolbar-button" :aria-label="selectionMode ? '退出选择' : '批量选择'" @click="selectionMode ? exitSelectionMode() : enterSelectionMode()" />
				</el-tooltip>
				<el-popover v-if="section !== 'trash' && !folderUnlock" v-model:visible="listOptionsOpen" trigger="click" placement="bottom-end" :width="200" popper-class="note-list-options-popper">
					<template #reference>
						<el-button text :icon="Operation" class="list-options-button" aria-label="笔记列表显示和排序设置" :aria-expanded="listOptionsOpen" />
					</template>
					<div class="list-options-menu" role="menu">
						<div class="list-options-title">列表密度</div>
						<button type="button" class="list-option-item" role="menuitemradio" :aria-checked="listView === 'compact'" @click="selectListOption('view:compact')">紧凑 <el-icon v-if="listView === 'compact'"><Check /></el-icon></button>
						<button type="button" class="list-option-item" role="menuitemradio" :aria-checked="listView === 'comfortable'" @click="selectListOption('view:comfortable')">舒适 <el-icon v-if="listView === 'comfortable'"><Check /></el-icon></button>
						<div class="list-options-divider" role="separator">
						</div>
						<div class="list-options-title">排序方式</div>
						<button v-for="option in sortOptions" :key="option.key" type="button" class="list-option-item" :class="{ active: sort === option.key }" role="menuitemradio" :aria-checked="sort === option.key" @click="selectListOption('sort:' + option.key)">{{ option.label }} <el-icon><component :is="sortDirection === 'asc' ? ArrowUp : ArrowDown" v-if="sort === option.key" /></el-icon></button>
						<div class="list-options-divider" role="separator">
						</div>
						<button type="button" class="list-option-item" role="menuitemcheckbox" :aria-checked="showListDates" @click="selectListOption('dates')">显示所在文件夹 <el-icon><Check v-if="showListDates" /></el-icon></button>
						<button type="button" class="list-option-item" role="menuitemcheckbox" :aria-checked="groupDates" :disabled="!isDateSort" @click="selectListOption('group')">按日期分组 <el-icon><Check v-if="groupDates" /></el-icon></button>
						<p v-if="!isDateSort" class="list-option-hint">仅按修改/创建时间排序可用</p>
						<div class="list-options-divider" role="separator">
						</div>
						<div class="list-options-title">筛选</div>
						<button type="button" class="list-option-item" role="menuitemcheckbox" :aria-checked="onlyFavorites" @click="selectListOption('favorites')">仅收藏 <el-icon><Check v-if="onlyFavorites" /></el-icon></button>
						<button type="button" class="list-option-item" role="menuitemcheckbox" :aria-checked="includeChildren" @click="selectListOption('children')">包含子文件夹 <el-icon><Check v-if="includeChildren" /></el-icon></button>
					</div>
				</el-popover>
			</div>
			<header class="list-header">
				<div>
					<h2>{{ sectionTitle }}</h2>
					<span v-if="filterScopeText" class="list-scope">{{ filterScopeText }}</span>
				</div>
				<span v-if="!folderUnlock" class="list-meta">{{ section === "trash" ? state.trash.length : notes.length }} 篇 {{ section === "trash" ? "已删除内容" : "笔记" }}</span>
				<el-button v-if="selectionMode" class="list-select-button" text size="small" @click="exitSelectionMode">完成</el-button>
				<el-button v-else-if="section !== 'trash' && !folderUnlock" class="list-select-button" text size="small" @click="enterSelectionMode">选择</el-button>
			</header>
			<div v-if="hasActiveFilters && section !== 'trash'" class="list-filter-bar">
				<span v-for="chip in activeFilterChips" :key="chip" class="list-filter-chip">{{ chip }}</span>
				<el-button link type="primary" class="clear-filters" @click="clearFilters">清除筛选</el-button>
			</div>
			<div v-if="selectionMode && section !== 'trash' && !folderUnlock" class="trash-batch-toolbar note-batch-toolbar">
				<div class="trash-batch-selection">
					<el-checkbox :model-value="allNotesChecked" :indeterminate="someNotesChecked" :disabled="itemBusy" @change="selectAllNotes">全选</el-checkbox>
					<span>已选 {{ checkedNotePaths.length }} 篇</span>
				</div>
				<div class="trash-batch-actions">
					<el-button size="small" link type="primary" :icon="FolderOpened" :disabled="!checkedNotePaths.length || itemBusy" @click="batchMoveNotes">移动</el-button>
					<el-button size="small" link type="danger" :icon="Delete" :disabled="!checkedNotePaths.length || itemBusy" @click="batchDeleteNotes">移入回收站</el-button>
					<el-button size="small" link :disabled="itemBusy" @click="exitSelectionMode">取消</el-button>
				</div>
				<span v-if="itemBusy" class="trash-batch-progress">正在处理，请稍候…</span>
			</div>
			<div v-if="section === 'trash' && state.trash.length" class="trash-batch-toolbar">
				<div class="trash-batch-selection">
					<el-checkbox :model-value="allTrashChecked" :indeterminate="someTrashChecked" :disabled="trashBatchBusy" @change="selectAllTrash">全选</el-checkbox>
					<span>已选 {{ checkedTrashIds.length }} 项</span>
				</div>
				<div class="trash-batch-actions">
					<el-button size="small" link type="primary" :icon="Refresh" :disabled="!checkedTrashIds.length || trashBatchBusy" @click="batchTrashAction()">恢复所选</el-button>
					<el-button size="small" link type="danger" :icon="Delete" :disabled="!checkedTrashIds.length || trashBatchBusy" @click="batchTrashAction(true)">永久删除</el-button>
				</div>
				<span v-if="trashBatchBusy" class="trash-batch-progress">正在处理，请稍候…</span>
			</div>
			<el-alert v-if="section === 'trash' && trashBatchError" class="trash-batch-error" type="warning" :title="trashBatchError" show-icon @close="trashBatchError = ''" />
			<section v-if="folderUnlock" class="reading-lock-panel" aria-label="阅读密码解锁">
				<div class="reading-lock-context">{{ lockView.path.startsWith("@trash/") ? "回收站中的加锁内容" : lockView.path }}</div>
				<el-form @keydown="submitFormOnEnter" class="reading-lock-form" @submit.prevent="submitUnlock">
					<el-icon class="reading-lock-icon"><Lock /></el-icon>
					<p>输入阅读密码解锁 {{ lockView.type === "folder" ? "文件夹" : "笔记" }}</p>
					<el-input v-model="lockPassword" type="password" show-password autocomplete="off" aria-label="阅读密码" placeholder="请输入阅读密码" :disabled="unlockBusy" />
					<el-alert v-if="unlockError" :title="unlockError" type="error" :closable="false" class="lock-feedback" />
					<el-button class="reading-unlock-button" type="primary" native-type="submit" :loading="unlockBusy">解锁</el-button>
					<div class="reading-lock-links">
						<el-button link :disabled="unlockBusy" @click="cancelReadingLock">取消阅读密码</el-button>
						<span></span>
						<el-button link :disabled="unlockBusy" @click="configureReadingPassword(true)">{{ state.user?.accessPasswordConfigured ? "忘记密码" : "设置阅读密码" }}</el-button>
					</div>
				</el-form>
			</section>
			<el-scrollbar v-else class="notes-scroll" tabindex="0" @keydown="onNotesKeydown">
				<template v-if="section === 'trash'">
					<div v-for="item in state.trash" :key="item.id" class="trash-card" :class="{ selected: selectedTrash?.id === item.id || lockView?.id === item.id, checked: checkedTrashIds.includes(item.id) }" role="button" tabindex="0" :aria-disabled="trashBatchBusy" @click="!trashBatchBusy && act(() => openTrash(item))" @keydown.enter.self.prevent="!trashBatchBusy && act(() => openTrash(item))" @keydown.space.self.prevent="!trashBatchBusy && act(() => openTrash(item))">
						<el-checkbox class="trash-item-checkbox" :model-value="checkedTrashIds.includes(item.id)" :disabled="trashBatchBusy" :aria-label="'选择 ' + item.path" @click.stop @change="(checked) => selectTrash(item.id, checked)" />
						<div class="trash-card-body">
							<div class="trash-card-title">
								<el-icon><Document v-if="item.path.endsWith('.md')" /> <Folder v-else /></el-icon>
								<strong :title="item.path">{{ noteName(item.path) }}</strong>
								<el-icon v-if="item.protected" title="加锁内容"><Lock /></el-icon>
							</div>
							<div v-if="item.path.includes('/')" class="trash-card-location" :title="item.path">{{ item.path.slice(0, item.path.lastIndexOf('/')) }}</div>
							<div class="trash-card-meta">
								<time :datetime="new Date(item.deleted).toISOString()" :title="'删除时间：' + new Date(item.deleted).toLocaleString()">{{ new Date(item.deleted).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) }}</time>
								<el-dropdown trigger="click" @command="(command) => trashAction(item, command === 'purge')">
									<el-button class="trash-card-more" text :icon="MoreFilled" :disabled="trashBatchBusy" aria-label="回收站内容操作" @click.stop />
									<template #dropdown>
										<el-dropdown-menu>
											<el-dropdown-item command="restore" :icon="Refresh">恢复到原位置</el-dropdown-item>
											<el-dropdown-item command="purge" :icon="Delete" divided class="folder-menu-danger">永久删除</el-dropdown-item>
										</el-dropdown-menu>
									</template>
								</el-dropdown>
							</div>
						</div>
					</div>
				</template>
				<template v-else>
					<template v-for="row in listRows" :key="row.type === 'group' ? 'group:' + row.key : row.note.path">
						<div v-if="row.type === 'group'" class="note-group-header">
							<span>{{ row.label }}</span>
							<span class="note-group-count">{{ row.count }}</span>
						</div>
						<div v-else class="note-card" :class="{ selected: (lockView?.path || selected?.path) === row.note.path, 'keyboard-active': activeNotePath === row.note.path, 'is-checked': checkedNotePaths.includes(row.note.path) }" role="button" tabindex="0" :data-path="row.note.path" :draggable="!isMobile && !selectionMode" @click="selectionMode ? toggleNoteSelection(row.note.path) : act(() => openNote(row.note))" @focus="activeNotePath = row.note.path" @contextmenu="openContextMenu($event, 'note', row.note.path)" @dragstart="startNoteDrag($event, row.note)" @dragend="endNoteDrag">
							<div class="note-card-heading">
								<el-checkbox v-if="selectionMode" class="note-item-checkbox" :model-value="checkedNotePaths.includes(row.note.path)" :aria-label="'选择 ' + row.note.name" @click.stop @change="toggleNoteSelection(row.note.path)" />
								<span class="markdown-file-icon" aria-hidden="true">M</span>
								<strong :title="row.note.name">{{ row.note.name }}</strong>
								<el-icon v-if="row.note.protected" :title="row.note.locked ? '已锁定，点击输入密码' : '已解锁'"><Lock /></el-icon>
								<el-icon v-if="state.favorites.includes(row.note.path)" class="star-icon"><StarFilled /></el-icon>
								<el-dropdown trigger="click" class="note-card-more-dropdown" @command="(command) => noteCardCommand(row.note, command)">
									<el-button class="note-card-more" text :icon="MoreFilled" aria-label="笔记操作" @click.stop @mousedown.stop />
									<template #dropdown>
										<el-dropdown-menu>
											<el-dropdown-item v-for="item in noteMenuItems(row.note)" :key="item.command" :command="item.command" :icon="item.icon" :disabled="item.disabled" :divided="item.divided" :class="{ 'folder-menu-danger': item.danger, 'note-favorite-menu-active': item.favorited }">{{ item.label }}</el-dropdown-item>
										</el-dropdown-menu>
									</template>
								</el-dropdown>
							</div>
							<p v-if="listView === 'comfortable'" class="note-card-excerpt">{{ row.note.excerpt || "空白笔记" }}</p>
							<div class="note-card-footer">
								<span class="note-card-time">{{ row.note.relativeModified }}</span>
								<span class="note-card-chars">{{ row.note.chars === null ? "—" : row.note.chars + " 字" }}</span>
								<span v-if="showListDates && row.note.path.includes('/')" class="note-card-folder" :title="parentPath(row.note.path)">{{ parentPath(row.note.path) }}</span>
							</div>
						</div>
					</template>
				</template>
				<el-empty v-if="!(section === 'trash' ? state.trash.length : notes.length)" :image-size="75" :description="emptyListText">
					<el-button v-if="hasActiveFilters && section !== 'trash'" @click="clearFilters">清除筛选</el-button>
					<el-button v-if="section === 'all' && !hasActiveFilters" type="primary" plain :icon="Plus" @click="newItem('note')">新建笔记</el-button>
				</el-empty>
			</el-scrollbar>
			<footer class="list-footer">
				{{ folder || "所有文件夹" }}
				<el-icon><Lock /></el-icon>
			</footer>
		</section>
		<main class="editor-panel" :inert="isMobile && navOpen" @contextmenu="openEditorContext">
			<el-alert v-if="offline && !lockView" title="网络已断开，编辑内容暂留在页面中，连接恢复后会重试保存。" type="warning" :closable="false" show-icon />
			<el-alert v-if="error" :title="error" type="error" show-icon @close="error = ''" />
			<div v-if="focusMode && !isMobile" class="focus-exit">
				<el-button aria-label="退出专注模式" @click="focusMode = false">退出专注</el-button>
			</div>
			<template v-if="selected && !lockView">
				<div v-if="saveStatus === '保存失败'" class="save-recovery">
					<span>编辑内容尚未保存，请重试或导出副本。</span>
					<el-button link type="primary" @click="manualSave">重试保存</el-button>
					<el-button link type="primary" @click="downloadMarkdown">导出 Markdown</el-button>
				</div>
				<header class="editor-topbar">
					<div v-if="!isMobile" class="editor-topbar-start">
						<el-tooltip :content="sidebarCollapsed ? '展开侧栏' : '收起侧栏'">
							<el-button text :icon="sidebarCollapsed ? Expand : Fold" :aria-label="sidebarCollapsed ? '展开侧栏' : '收起侧栏'" aria-controls="folder-sidebar" :aria-expanded="!sidebarCollapsed" @click="sidebarCollapsed = !sidebarCollapsed" />
						</el-tooltip>
					</div>
					<div class="editor-actions">
						<el-tooltip v-if="!isMobile" :content="state.favorites.includes(selected.path) ? '取消收藏' : '收藏笔记'">
							<el-button class="note-favorite-button" :class="{ 'is-favorited': state.favorites.includes(selected.path) }" text :icon="state.favorites.includes(selected.path) ? StarFilled : Star" @click="favorite" :aria-label="state.favorites.includes(selected.path) ? '取消收藏' : '收藏笔记'" :aria-pressed="state.favorites.includes(selected.path)" />
						</el-tooltip>
						<el-tooltip v-if="!isMobile" content="目录">
							<el-button text :icon="Operation" aria-label="目录" :aria-pressed="outlineOpen" @click="outlineOpen = !outlineOpen" />
						</el-tooltip>
						<el-button text :icon="mode === 'edit' ? View : EditPen" :aria-label="mode === 'edit' ? '预览' : '编辑'" @click="togglePreview"><span class="editor-action-label">{{ mode === "edit" ? "预览" : "编辑" }}</span></el-button>
						<el-dropdown v-if="!isMobile" trigger="click" @command="handleAiTaskCommand">
							<el-button text :icon="MagicStick"><span class="editor-action-label">AI 处理</span></el-button>
							<template #dropdown>
								<el-dropdown-menu>
									<el-dropdown-item command="summary-one">一句话摘要</el-dropdown-item>
									<el-dropdown-item command="summary-points">要点摘要</el-dropdown-item>
									<el-dropdown-item command="summary-detail">详细摘要</el-dropdown-item>
									<el-dropdown-item command="outline" divided>生成大纲</el-dropdown-item>
									<el-dropdown-item command="todos">提取待办</el-dropdown-item>
									<el-dropdown-item command="keypoints">关键点</el-dropdown-item>
									<el-dropdown-item command="title">标题建议</el-dropdown-item>
									<el-dropdown-item command="proofread" divided>纠错</el-dropdown-item>
									<el-dropdown-item command="punctuation">标点</el-dropdown-item>
									<el-dropdown-item command="polish">润色</el-dropdown-item>
									<el-dropdown-item command="rewrite">改写</el-dropdown-item>
									<el-dropdown-item command="expand">扩写</el-dropdown-item>
									<el-dropdown-item command="condense">精简</el-dropdown-item>
									<el-dropdown-item command="translate">翻译</el-dropdown-item>
									<el-dropdown-item command="continue">续写</el-dropdown-item>
								</el-dropdown-menu>
							</template>
						</el-dropdown>
						<el-tooltip v-if="!isMobile" content="AI 助手">
							<el-button text :icon="ChatDotRound" aria-label="AI 助手" @click="openAiPanel" />
						</el-tooltip>
						<el-button v-if="!isMobile" :icon="Share" :disabled="selected.protected" :title="selected.protected ? '加锁内容不能分享' : '分享笔记'" @click="openShare"><span class="editor-action-label">分享</span></el-button>
						<el-dropdown trigger="click" @command="(cmd) => resourceCommand(cmd, selected.path)">
							<el-button text :icon="MoreFilled" aria-label="笔记操作" />
							<template #dropdown>
								<el-dropdown-menu>
									<el-dropdown-item v-for="item in editorMenuItems" :key="item.command" :command="item.command" :icon="item.icon" :disabled="item.disabled" :divided="item.divided" :class="{ 'folder-menu-danger': item.danger, 'note-favorite-menu-active': item.favorited }">{{ item.label }}</el-dropdown-item>
								</el-dropdown-menu>
							</template>
						</el-dropdown>
					</div>
				</header>
				<div class="markdown-area">
					<MarkdownEditor v-if="mode === 'edit'" :key="editorSession" ref="editorRef" :model-value="content" :title="title" :meta-updated="docUpdatedAt" :word-count="noteChars" :save-status="saveStatus" :upload-image="uploadEditorImage" :upload-file="uploadEditorFile" placeholder="正文从这里开始，输入 / 可插入标题、表格、代码块等内容" @update:model-value="updateContent" @update:title="updateTitle" @title-commit="act(flush)" @title-enter="enterBody" @request-attachment="attachmentDialog = true" @copy-reference="handleCopyReference" @open-reference="openReference" @ai-action="openAiActionFromSelection" />
					<div v-else class="preview-doc">
						<h1 class="editor-title-display">{{ title.trim() || "无标题" }}</h1>
						<div class="editor-title-meta">
							<span v-if="docUpdatedAt">{{ docUpdatedAt }}</span>
							<span>{{ noteChars }} 字</span>
							<span v-if="todoStats.total">待办 {{ todoStats.checked }} / {{ todoStats.total }}</span>
							<span v-if="saveStatus">{{ saveStatus }}</span>
						</div>
						<MarkdownPreview ref="previewRef" :theme="editorTheme" editor-id="doc-preview" :model-value="content" @open-reference="openReference" />
					</div>
					<EditorOutline v-if="!isMobile && outlineOpen && selected && !lockView" :content="content" :mode="mode" />
				</div>
				<div v-if="uploading" class="inline-upload">
					<el-icon><UploadFilled /></el-icon>
					<span>正在上传附件…</span>
					<el-progress :percentage="jobs.filter((j) => j.status === 'uploading')[0]?.progress || 0" :stroke-width="4" />
				</div>
			</template>
			<section v-else-if="selectedTrash && !lockView" class="trash-preview">
				<header class="trash-preview-header">
					<div>
						<h2>{{ noteName(selectedTrash.path) }}</h2>
						<p>{{ selectedTrash.path }} · 回收站内容，仅供预览</p>
					</div>
					<div>
						<el-button :disabled="trashBatchBusy" @click="trashAction(selectedTrash)">恢复</el-button>
						<el-button type="danger" plain :disabled="trashBatchBusy" @click="trashAction(selectedTrash, true)">永久删除</el-button>
					</div>
				</header>
				<el-scrollbar class="trash-preview-body">
					<template v-if="selectedTrash.type === 'folder'">
						<p>文件夹内容</p>
						<div v-for="entry in selectedTrash.entries" :key="entry.path" class="trash-preview-entry">
							<el-icon><Folder v-if="entry.type === 'folder'" /> <Document v-else /></el-icon>
							{{ entry.path }}
						</div>
						<el-empty v-if="!selectedTrash.entries.length" description="文件夹为空" :image-size="60" />
					</template>
					<MarkdownPreview v-else :theme="editorTheme" editor-id="trash-preview" :model-value="selectedTrash.content" />
				</el-scrollbar>
			</section>
			<section v-else-if="lockView && !folderUnlock" class="reading-lock-panel" aria-label="阅读密码解锁">
				<div class="reading-lock-context">{{ lockView.path.startsWith("@trash/") ? "回收站中的加锁内容" : lockView.path }}</div>
				<el-form @keydown="submitFormOnEnter" class="reading-lock-form" @submit.prevent="submitUnlock">
					<el-icon class="reading-lock-icon"><Lock /></el-icon>
					<p>输入阅读密码解锁 {{ lockView.type === "folder" ? "文件夹" : "笔记" }}</p>
					<el-input v-model="lockPassword" type="password" show-password autocomplete="off" aria-label="阅读密码" placeholder="请输入阅读密码" :disabled="unlockBusy" />
					<el-alert v-if="unlockError" :title="unlockError" type="error" :closable="false" class="lock-feedback" />
					<el-button class="reading-unlock-button" type="primary" native-type="submit" :loading="unlockBusy">解锁</el-button>
					<div class="reading-lock-links">
						<el-button link :disabled="unlockBusy" @click="cancelReadingLock">取消阅读密码</el-button>
						<span></span>
						<el-button link :disabled="unlockBusy" @click="configureReadingPassword(true)">{{ state.user?.accessPasswordConfigured ? "忘记密码" : "设置阅读密码" }}</el-button>
					</div>
				</el-form>
			</section>
		</main>
	</div>
	<NoteReferencePicker v-model="referencePicker" :notes="referenceNotes" title="插入笔记引用" :current-path="selected?.path || ''" @select="handleReferenceSelect" />
	<ContextMenu v-if="contextMenu" :key="contextMenu.id" :x="contextMenu.x" :y="contextMenu.y" :items="contextItems" @select="contextCommand" @close="contextMenu = null" />
	<el-dialog v-model="itemDialog" :title="itemForm.mode === 'rename' ? '重命名' : itemForm.mode === 'move' ? '移动到' : itemForm.mode === 'batch-move' ? '批量移动笔记' : itemForm.kind === 'note' ? '新建笔记' : '新建文件夹'" width="460px" :close-on-click-modal="!itemBusy">
		<el-form @keydown="submitFormOnEnter" id="note-item-form" label-position="top" :disabled="itemBusy" @submit.prevent="submitItem">
			<el-form-item v-if="itemForm.mode === 'batch-move'" label="已选笔记">
				<span class="item-readonly-text">共 {{ itemForm.paths.length }} 篇笔记</span>
			</el-form-item>
			<el-form-item v-else-if="itemForm.mode === 'move'" label="名称">
				<span class="item-readonly-text">{{ itemForm.name }}</span>
			</el-form-item>
			<el-form-item v-else :label="itemForm.kind === 'note' ? '笔记名称' : '文件夹名称'">
				<el-input v-model="itemForm.name" placeholder="请输入名称" autofocus>
					<template #suffix>
						<span v-if="itemForm.kind === 'note'">.md</span>
					</template>
				</el-input>
			</el-form-item>
			<el-form-item v-if="itemForm.mode === 'rename'" label="保存位置">
				<span class="item-readonly-text">{{ itemForm.parent || "根目录" }}</span>
			</el-form-item>
			<el-form-item v-else :label="itemForm.mode === 'batch-move' ? '目标文件夹' : '保存位置'">
				<el-select v-model="itemForm.parent" :empty-values="[null, undefined]" style="width: 100%">
					<el-option label="根目录" value="" />
					<el-option v-for="f in destinations" :key="f.path" :label="f.path" :value="f.path" />
				</el-select>
			</el-form-item>
		</el-form>
		<el-alert v-if="error" :title="error" type="error" :closable="false" />
		<template #footer>
			<el-button @click="itemDialog = false">取消</el-button>
			<el-button type="primary" :loading="itemBusy" native-type="submit" form="note-item-form">{{ itemForm.mode === "create" ? "创建" : itemForm.mode === "move" || itemForm.mode === "batch-move" ? "移动" : "保存" }}</el-button>
		</template>
	</el-dialog>
	<el-dialog v-model="exportDialog" title="导出为" width="420px" :close-on-click-modal="!exportBusy" :close-on-press-escape="!exportBusy" :show-close="!exportBusy">
		<div class="export-options">
			<button type="button" class="export-option" :disabled="exportBusy" @click="runExport('markdown')"><el-icon class="export-option-icon"><Document /></el-icon> <span class="export-option-text"><strong>Markdown</strong> <span>保留原始 Markdown 文本，便于继续编辑</span></span> <el-icon v-if="exportBusy && exportTarget === 'markdown'" class="is-loading export-option-spinner"><Loading /></el-icon></button>
			<button type="button" class="export-option" :disabled="exportBusy" @click="runExport('pdf')"><el-icon class="export-option-icon"><Printer /></el-icon> <span class="export-option-text"><strong>PDF</strong> <span>保留排版样式，适合打印与分享</span></span> <el-icon v-if="exportBusy && exportTarget === 'pdf'" class="is-loading export-option-spinner"><Loading /></el-icon></button>
			<button type="button" class="export-option" :disabled="exportBusy" @click="runExport('word')"><el-icon class="export-option-icon"><DocumentCopy /></el-icon> <span class="export-option-text"><strong>Word</strong> <span>生成可继续编辑的 .docx 文档</span></span> <el-icon v-if="exportBusy && exportTarget === 'word'" class="is-loading export-option-spinner"><Loading /></el-icon></button>
		</div>
	</el-dialog>
	<el-dialog v-model="attachmentDialog" title="笔记附件" width="640px" :close-on-click-modal="!uploading">
		<el-upload drag multiple :http-request="uploadRequest" :show-file-list="false" :disabled="uploading">
			<el-icon class="el-icon--upload"><UploadFilled /></el-icon>
			<div class="el-upload__text">
				拖拽图片或文件到这里，或
				<em>点击上传</em>
			</div>
			<template #tip>
				<div class="el-upload__tip">每个文件最大 500MB。上传后自动插入当前笔记并保存到 NAS。</div>
			</template>
		</el-upload>
		<div class="upload-jobs" v-if="jobs.length">
			<div v-for="job in jobs" :key="job.id" class="upload-job">
				<el-icon><Document /></el-icon>
				<div>
					<strong>{{ job.name }} <small>{{ formatSize(job.size) }}</small></strong>
					<el-progress v-if="job.status === 'uploading'" :percentage="job.progress" :stroke-width="4" />
					<small class="upload-error" v-else-if="job.status === 'error'">{{ job.error }} ，请重新选择文件上传。</small>
				</div>
				<el-tag v-if="job.status === 'success'" type="success" size="small">已上传</el-tag>
			</div>
		</div>
		<h3 class="attachment-heading">
			当前笔记引用的附件
			<el-tag size="small" type="info">{{ attachments.length }}</el-tag>
		</h3>
		<el-empty v-if="!attachments.length" :image-size="55" description="还没有附件" />
		<div v-for="asset in attachments" :key="asset.url" class="attachment-row">
			<img v-if="asset.image" :src="asset.url" :alt="asset.name" />
			<div v-else class="attachment-file-icon">
				<el-icon><Document /></el-icon>
			</div>
			<div>
				<strong>{{ asset.name }}</strong>
				<small>{{ asset.image ? "图片" : "文件" }} {{ formatSize(asset.size) }}</small>
			</div>
			<el-button tag="a" :href="parseAttachmentUrl(asset.url)?.downloadUrl || asset.url" :icon="Download" target="_blank" rel="noopener">下载</el-button>
		</div>
	</el-dialog>
	<el-dialog v-model="shareDialog" title="私密分享" width="480px">
		<el-alert title="仅分享当前笔记和它引用的附件，访问者只能阅读。" type="info" :closable="false" show-icon />
		<el-form @keydown="submitFormOnEnter" id="note-share-form" label-position="top" class="dialog-form" :disabled="shareBusy" @submit.prevent="share">
			<el-form-item label="有效期">
				<div class="share-expiry-field">
					<div class="share-expiry-custom">
						<el-input-number v-model="shareHours" :min="0" :max="8760" :precision="0" />
						<span class="unit-label">{{ shareHours === 0 ? "长期有效" : "小时" }}</span>
					</div>
					<div class="share-expiry-shortcuts">
						<el-button v-for="option in shareExpiryOptions" :key="option.hours" size="small" :type="shareHours === option.hours ? 'primary' : 'default'" :plain="shareHours !== option.hours" @click="shareHours = option.hours">{{ option.label }}</el-button>
					</div>
					<span class="share-expiry-hint">默认 24 小时，可自定义；0 表示长期，1 个月按 30 天计算。</span>
				</div>
			</el-form-item>
			<el-form-item label="访问密码（可选）">
				<el-input v-model="sharePassword" type="password" show-password placeholder="留空则凭链接访问" />
			</el-form-item>
		</el-form>
		<el-button type="primary" :loading="shareBusy" native-type="submit" form="note-share-form">生成分享链接</el-button>
		<div v-if="shareLink" class="share-result">
			<el-input :model-value="shareLink" readonly @focus="$event.target.select()" />
			<el-button :icon="CopyDocument" @click="copyLink">复制</el-button>
		</div>
		<p class="dialog-hint">外网分享需要 NAS 已配置可访问的网络入口。</p>
	</el-dialog>
	<el-dialog v-model="settings" title="设置与数据安全" width="680px">
		<div class="theme-settings">
			<span>外观</span>
			<el-radio-group v-model="themePreference" size="small" aria-label="外观模式">
				<el-radio-button value="light">浅色</el-radio-button>
				<el-radio-button value="dark">深色</el-radio-button>
				<el-radio-button value="system">跟随系统</el-radio-button>
			</el-radio-group>
		</div>
		<el-descriptions :column="1" :label-width="isMobile ? 86 : 120" border>
			<el-descriptions-item label="数据保存目录">
				<code>{{ state.dataDir }}</code>
			</el-descriptions-item>
			<el-descriptions-item label="文件存储">标准 Markdown 文件 · 附件保存在本地</el-descriptions-item>
			<el-descriptions-item label="账号与分享">SQLite 持久化存储</el-descriptions-item>
		</el-descriptions>
		<p class="dialog-hint">数据目录通过 NOTESPACE_DATA_DIR 配置。切换目录前，请停机复制数据并确认读写权限。</p>
		<div class="backup-box">
			<div>
				<strong>完整备份</strong>
				<p>备份笔记、附件、回收站与应用设置。</p>
			</div>
			<el-button type="primary" :loading="backupBusy" @click="backup">立即备份</el-button>
		</div>
		<el-divider content-position="left">登录密码</el-divider>
		<p class="account-caption">{{ state.nasUserId ? "修改后需要重新登录；也可以取消登录密码，之后使用飞牛账号登录。" : "修改登录密码后，需要重新登录。" }}</p>
		<el-button @click="openPasswordDialog">修改登录密码</el-button>
		<el-button v-if="state.nasUserId && state.user?.loginPasswordConfigured" link type="primary" @click="openRemoveLoginPassword">取消登录密码</el-button>
		<el-divider content-position="left">账号阅读密码</el-divider>
		<p class="lock-description">{{ state.user?.accessPasswordConfigured ? "已设置，所有加锁笔记和文件夹共用。" : "尚未设置，首次加锁时设置一次即可。" }}</p>
		<el-button @click="configureReadingPassword(false)">{{ state.user?.accessPasswordConfigured ? "修改阅读密码" : "设置阅读密码" }}</el-button>
		<el-button v-if="state.user?.accessPasswordConfigured" link type="primary" @click="configureReadingPassword(true)">忘记阅读密码</el-button>
		<el-divider content-position="left">AI 与集成</el-divider>
		<div class="backup-box ai-settings-entry">
			<div>
				<strong>AI 服务、技能、MCP 与知识库</strong>
				<p>管理 AI 服务商、技能、外部 MCP 服务，以及知识库和访问令牌。</p>
			</div>
			<el-button type="primary" @click="openAiSettings">管理 AI 服务、技能、MCP 与知识库</el-button>
		</div>
	</el-dialog>
	<ShareManagement v-if="ready" v-model="shareManagementOpen" @changed="act(load)" />
	<el-dialog align-center v-model="passwordDialog" title="修改登录密码" width="440px" :close-on-click-modal="false" :close-on-press-escape="!passwordBusy" :show-close="!passwordBusy" @closed="passwordForm = { current: '', next: '', confirm: '' }; passwordError = ''">
		<p class="lock-description">修改后，当前笔记空间的所有登录会话将失效，请使用新密码重新登录。</p>
		<el-form @keydown="submitFormOnEnter" id="login-password-form" label-position="top" :disabled="passwordBusy" @submit.prevent="changePassword">
			<el-form-item label="当前登录密码">
				<el-input v-model="passwordForm.current" type="password" show-password autocomplete="current-password" maxlength="20" />
			</el-form-item>
			<el-form-item label="新登录密码（6 至 20 位）">
				<el-input v-model="passwordForm.next" type="password" show-password autocomplete="new-password" maxlength="20" />
			</el-form-item>
			<el-form-item label="再次输入新登录密码">
				<el-input v-model="passwordForm.confirm" type="password" show-password autocomplete="new-password" maxlength="20" />
			</el-form-item>
			<el-alert v-if="passwordError" :title="passwordError" type="error" :closable="false" />
		</el-form>
		<template #footer>
			<el-button :disabled="passwordBusy" @click="passwordDialog = false">取消</el-button>
			<el-button type="primary" :loading="passwordBusy" native-type="submit" form="login-password-form">保存登录密码</el-button>
		</template>
	</el-dialog>
	<el-dialog align-center v-model="removeLoginDialog" title="取消登录密码" width="440px" :close-on-click-modal="false" :close-on-press-escape="!removeLoginBusy" :show-close="!removeLoginBusy" @closed="removeLoginForm = ''; removeLoginError = ''">
		<p class="lock-description">取消后，当前笔记空间不再保留登录密码，将通过飞牛账号登录。请输入当前登录密码以确认。</p>
		<el-form @keydown="submitFormOnEnter" id="remove-login-form" label-position="top" :disabled="removeLoginBusy" @submit.prevent="submitRemoveLoginPassword">
			<el-form-item label="当前登录密码">
				<el-input v-model="removeLoginForm" type="password" show-password autocomplete="current-password" maxlength="20" />
			</el-form-item>
			<el-alert v-if="removeLoginError" :title="removeLoginError" type="error" :closable="false" />
		</el-form>
		<template #footer>
			<el-button :disabled="removeLoginBusy" @click="removeLoginDialog = false">取消</el-button>
			<el-button type="primary" :loading="removeLoginBusy" native-type="submit" form="remove-login-form">确认取消登录密码</el-button>
		</template>
	</el-dialog>
	<el-dialog align-center v-model="lockDialog" :title="!state.user?.accessPasswordConfigured ? '设置账号阅读密码' : readingReset ? '重设账号阅读密码' : '修改账号阅读密码'" width="440px" :close-on-click-modal="false" :show-close="!lockBusy">
		<p class="lock-description">阅读密码绑定当前账号，所有加锁笔记和文件夹共用这一份密码。 {{ lockTarget ? "保存后会为选中的内容加锁。" : "" }}</p>
		<el-form @keydown="submitFormOnEnter" id="reading-password-form" label-position="top" :disabled="lockBusy" @submit.prevent="submitLock">
			<el-form-item v-if="state.user?.accessPasswordConfigured && readingReset" label="验证登录密码">
				<el-input v-model="lockForm.login" type="password" show-password autocomplete="current-password" placeholder="请输入登录密码" />
			</el-form-item>
			<el-form-item v-else-if="state.user?.accessPasswordConfigured" label="当前阅读密码">
				<el-input v-model="lockForm.current" type="password" show-password autocomplete="off" />
			</el-form-item>
			<el-form-item label="阅读密码（6 至 20 位）">
				<el-input v-model="lockForm.password" maxlength="20" type="password" show-password autocomplete="new-password" />
			</el-form-item>
			<el-form-item label="再次输入阅读密码">
				<el-input v-model="lockForm.confirm" maxlength="20" type="password" show-password autocomplete="new-password" />
			</el-form-item>
			<el-alert v-if="readingError" :title="readingError" type="error" :closable="false" />
		</el-form>
		<template #footer>
			<el-button :disabled="lockBusy" @click="lockDialog = false">取消</el-button>
			<el-button type="primary" :loading="lockBusy" native-type="submit" form="reading-password-form">保存阅读密码</el-button>
		</template>
	</el-dialog>
	<TypographySettings v-model="typographyDialog" :note-path="selected?.path || ''" @applied="typographyRevision++" />
	<AiSettingsDialog v-model="aiSettings" :notes="state.entries.filter((entry) => entry.type === 'note')" @open-note="openNoteFromAiSettings" />
	<KnowledgeBaseDialog v-model="knowledgeDialog" :notes="state.entries.filter((entry) => entry.type === 'note')" @open-note="openNoteFromAiSettings" />
	<el-drawer v-model="aiPanel" :size="isMobile ? '100%' : '420px'" :with-header="false" append-to-body class="ai-assistant-drawer">
		<AiAssistantPanel :note-path="selected?.path || ''" :note-title="title.trim() || noteName(selected?.path || '')" :note-content="content" :selection="aiSelectionText" :notes="referenceNotes" :providers="aiProviders" :settings="aiSettingsData" :skills="aiSkills" :before-send="prepareAiSend" @close="aiPanel = false" @insert-markdown="insertAiMarkdown" @replace-selection="replaceAiSelection" @create-note="createNoteFromProposal" @update-note="updateNoteFromProposal" @create-canvas="createCanvasFromProposal" @create-reference="createReferenceFromProposal" @open-note="openAiReferencedNote" @open-settings="openAiSettingsFromPanel" @refresh-notes="act(load)" />
	</el-drawer>
	<AiActionPopover v-model="aiAction.open" :task="aiAction.task" :instruction="aiAction.instruction" :selection="aiAction.selection" :note-path="selected?.path || ''" :note-title="title.trim() || noteName(selected?.path || '')" :provider-id="aiAction.providerId" :model="aiAction.model" @apply="applyAiActionResult" @open-settings="openAiSettingsFromAction" />
	<el-dialog v-model="historyDialog" fullscreen :show-close="false" class="history-fullscreen">
		<template #header>
			<div class="history-header">
				<el-button text class="history-back" @click="historyDialog = false"><el-icon><ArrowLeft /></el-icon> 历史记录</el-button>
				<div class="history-header-actions">
					<el-button :disabled="historyBusy" @click="act(snapshotVersion)">保存为版本</el-button>
					<el-button type="primary" :disabled="!historyPreview || historyBusy" @click="act(restoreVersion)">恢复此记录</el-button>
				</div>
			</div>
		</template>
		<div class="history-toolbar">
			<div class="history-toolbar-filters">
				<el-segmented v-model="historyTab" :options="historyTabs" />
				<el-checkbox v-if="historyTab === 'all'" disabled title="当前版本均为本地记录">仅显示已发布的历史记录</el-checkbox>
			</div>
			<div class="history-toolbar-actions">
				<el-select :model-value="historyPreview?.id" placeholder="选择版本时间" style="width: 220px" @change="selectHistoryVersion">
					<el-option v-for="version in historyFiltered" :key="version.id" :label="new Date(version.created).toLocaleString()" :value="version.id" />
				</el-select>
				<el-tooltip content="暂不支持版本对比">
					<span><el-button disabled>对比</el-button></span>
				</el-tooltip>
			</div>
		</div>
		<div class="history-layout">
			<div class="history-list">
				<el-empty v-if="!historyFiltered.length" :description="historyTab === 'local' ? '本地缓存仅在浏览器端暂存，暂无可用记录' : '暂无历史版本'" :image-size="60" />
				<button v-for="version in historyFiltered" :key="version.id" class="version-item" :class="{ active: historyPreview?.id === version.id }" @click="act(() => previewVersion(version))">
					<div class="version-item-heading">
						<strong>{{ new Date(version.created).toLocaleString() }}</strong>
						<el-tag v-if="isLocalVersion(version)" size="small" type="info" effect="plain">离线缓存备份</el-tag>
					</div>
					<span>{{ versionAuthor(version) }} · {{ version.characters }} 字符</span>
				</button>
			</div>
			<div class="history-content" v-loading="historyBusy">
				<MarkdownPreview v-if="historyPreview" :theme="editorTheme" editor-id="history-preview" :model-value="historyPreview.content" />
				<el-empty v-else description="选择版本查看正文" :image-size="80" />
			</div>
		</div>
	</el-dialog>
</template>
