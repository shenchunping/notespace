<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Crepe, CrepeFeature } from "@milkdown/crepe";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import { commandsCtx, editorViewCtx } from "@milkdown/kit/core";
import { insert, replaceAll } from "@milkdown/kit/utils";
import { clearTextInCurrentBlockCommand, codeBlockSchema, setBlockTypeCommand } from "@milkdown/kit/preset/commonmark";
import { redoCommand, undoCommand } from "@milkdown/kit/plugin/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import { customSlashItems } from "../utils/editor-extensions.js";

const props = defineProps({
	modelValue: { type: String, default: "" },
	title: { type: String, default: "" },
	titlePlaceholder: { type: String, default: "无标题" },
	placeholder: { type: String, default: "正文从这里开始，输入 / 可插入标题、表格、代码块等内容" },
	uploadImage: { type: Function, default: null },
	uploadFile: { type: Function, default: null },
	metaUpdated: { type: String, default: "" },
	wordCount: { type: Number, default: 0 },
	saveStatus: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "update:title", "title-commit", "title-enter", "request-attachment"]);

const headingOptions = [
	{ label: "正文", level: null },
	{ label: "一级标题", level: 1 },
	{ label: "二级标题", level: 2 },
	{ label: "三级标题", level: 3 },
	{ label: "四级标题", level: 4 },
	{ label: "五级标题", level: 5 },
	{ label: "六级标题", level: 6 },
];

const undoIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.4-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg>`;
const redoIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16a8 8 0 0 1 7.6-5.5c1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z"/></svg>`;

const rootEl = ref(null);
const titleHost = ref(null);
const titleEl = ref(null);
let crepe = null;
let lastMarkdown = props.modelValue ?? "";
let disposed = false;
let ready = false;

function sanitizeLabel(name) {
	return (name || "附件").replace(/[\[\]\\\r\n]/g, "_");
}

function applyExternalMarkdown(value) {
	if (disposed || !crepe || !ready || typeof value !== "string") return;
	if (value === lastMarkdown) return;
	crepe.editor.action(replaceAll(value));
	lastMarkdown = crepe.getMarkdown();
}

function insertPlantUml(ctx) {
	const commands = ctx.get(commandsCtx);
	commands.call(clearTextInCurrentBlockCommand.key);
	commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx), attrs: { language: "plantuml" } });
	const view = ctx.get(editorViewCtx);
	const { from } = view.state.selection;
	const tr = view.state.tr.insertText("@startuml\n\n@enduml", from);
	tr.setSelection(TextSelection.create(tr.doc, from + "@startuml\n".length));
	view.dispatch(tr.scrollIntoView());
	view.focus();
}

const slashActions = {
	attachment: (ctx) => {
		ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
		emit("request-attachment");
	},
	plantuml: (ctx) => insertPlantUml(ctx),
};

function blockEditConfig() {
	return {
		textGroup: {
			label: "基础",
			text: { label: "正文 /p" },
			h1: { label: "一级标题 /h1" },
			h2: { label: "二级标题 /h2" },
			h3: { label: "三级标题 /h3" },
			h4: { label: "四级标题 /h4" },
			h5: { label: "五级标题 /h5" },
			h6: { label: "六级标题 /h6" },
			quote: { label: "引用 /quote" },
			divider: { label: "分割线 /hr" },
		},
		listGroup: {
			label: "列表",
			bulletList: { label: "无序列表 /ul" },
			orderedList: { label: "有序列表 /ol" },
			taskList: { label: "任务列表 /task" },
		},
		advancedGroup: {
			label: "插入",
			image: { label: "图片 /tp" },
			codeBlock: { label: "代码块 /dm" },
			table: { label: "表格 /bg" },
			math: null,
		},
		buildMenu: (builder) => {
			customSlashItems.forEach((item) => {
				builder.getGroup(item.group).addItem(item.id, {
					label: item.label,
					icon: item.icon,
					onRun: (ctx) => slashActions[item.id](ctx),
				});
			});
		},
	};
}

async function handleFiles(fileList, event) {
	const files = Array.from(fileList ?? []);
	if (!files.length || disposed) return;
	const others = files.filter((file) => !file.type.startsWith("image/"));
	if (!others.length) return;
	if (!files.some((file) => file.type.startsWith("image/"))) {
		event.preventDefault();
		event.stopPropagation();
	}
	if (typeof props.uploadFile !== "function") return;
	for (const file of others) {
		const result = await props.uploadFile(file).catch(() => null);
		if (!result?.url) continue;
		insertMarkdown(`[${sanitizeLabel(file.name)}](${result.url})\n`);
	}
}

function handlePaste(event) {
	void handleFiles(event.clipboardData?.files, event);
}

function handleDrop(event) {
	void handleFiles(event.dataTransfer?.files, event);
}

function getMarkdown() {
	if (!crepe || !ready || disposed) return props.modelValue ?? "";
	return crepe.getMarkdown();
}

function insertMarkdown(markdown) {
	if (!markdown || disposed) return;
	if (!crepe || !ready) {
		emit("update:modelValue", `${props.modelValue ?? ""}${markdown}`);
		return;
	}
	crepe.editor.action(insert(markdown));
	focus();
}

function undo() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => ctx.get(commandsCtx).call(undoCommand.key));
}

function redo() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => ctx.get(commandsCtx).call(redoCommand.key));
}

function focus() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => ctx.get(editorViewCtx).focus());
}

function focusTitle() {
	void nextTick(() => titleEl.value?.focus());
}

function focusStart() {
	if (!crepe || !ready || disposed) return;
	crepe.editor.action((ctx) => {
		const view = ctx.get(editorViewCtx);
		const { doc } = view.state;
		const selection = TextSelection.near(doc.resolve(1), 1);
		view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
		view.focus();
	});
}

onMounted(async () => {
	await nextTick();
	if (disposed || !rootEl.value) return;
	const initial = props.modelValue ?? "";
	const featureConfigs = {
		[CrepeFeature.TopBar]: {
			headingOptions,
			buildTopBar: (builder) => {
				const group = builder.getGroup("heading");
				group.addItem("undo", { icon: undoIcon, active: () => false, onRun: (ctx) => ctx.get(commandsCtx).call(undoCommand.key) });
				group.addItem("redo", { icon: redoIcon, active: () => false, onRun: (ctx) => ctx.get(commandsCtx).call(redoCommand.key) });
			},
		},
		[CrepeFeature.Toolbar]: {
			boldLabel: "加粗",
			italicLabel: "斜体",
			strikethroughLabel: "删除线",
			codeLabel: "行内代码",
			linkLabel: "链接",
		},
		[CrepeFeature.Placeholder]: { text: props.placeholder, mode: "block" },
		// 虚拟光标按选区矩形叠加定位，配合自定义行高和中文输入法时容易与文字错行，改回浏览器原生光标。
		[CrepeFeature.Cursor]: { virtual: false },
		[CrepeFeature.BlockEdit]: blockEditConfig(),
	};
	if (typeof props.uploadImage === "function") featureConfigs[CrepeFeature.ImageBlock] = { onUpload: (file) => props.uploadImage(file) };

	crepe = new Crepe({
		root: rootEl.value,
		defaultValue: initial,
		features: {
			[CrepeFeature.TopBar]: true,
			[CrepeFeature.Toolbar]: true,
			[CrepeFeature.Placeholder]: true,
			[CrepeFeature.Table]: true,
			[CrepeFeature.CodeMirror]: true,
			[CrepeFeature.ImageBlock]: true,
			[CrepeFeature.ListItem]: true,
			[CrepeFeature.LinkTooltip]: true,
			[CrepeFeature.Cursor]: true,
			[CrepeFeature.BlockEdit]: true,
			[CrepeFeature.Latex]: false,
			[CrepeFeature.AI]: false,
		},
		featureConfigs,
	});
	crepe.on((listener) => {
		listener.markdownUpdated((_ctx, markdown) => {
			if (disposed || markdown === lastMarkdown) return;
			lastMarkdown = markdown;
			emit("update:modelValue", markdown);
		});
	});
	await crepe.create();
	if (disposed) {
		crepe.destroy();
		crepe = null;
		return;
	}
	ready = true;
	lastMarkdown = crepe.getMarkdown();
	if (props.modelValue !== initial) applyExternalMarkdown(props.modelValue);
	const editorRoot = rootEl.value?.querySelector(".milkdown .editor") || rootEl.value?.querySelector(".milkdown");
	const prose = editorRoot?.querySelector(".ProseMirror");
	if (editorRoot && prose && titleHost.value) editorRoot.insertBefore(titleHost.value, prose);
});

onBeforeUnmount(() => {
	disposed = true;
	ready = false;
	if (crepe) {
		crepe.destroy();
		crepe = null;
	}
});

watch(
	() => props.modelValue,
	(value) => applyExternalMarkdown(value),
);

defineExpose({ getMarkdown, insertMarkdown, undo, redo, focus, focusTitle, focusStart });
</script>

<template>
	<div class="wysiwyg-editor" @dragover.prevent @paste.capture="handlePaste" @drop.capture="handleDrop">
		<div ref="titleHost" class="editor-title-host">
			<input ref="titleEl" class="editor-title-input" :value="title" :placeholder="titlePlaceholder" aria-label="笔记标题" spellcheck="false" @input="emit('update:title', $event.target.value)" @keydown.enter.prevent="emit('title-enter')" @blur="emit('title-commit')" />
			<div class="editor-title-meta">
				<span v-if="metaUpdated">{{ metaUpdated }}</span>
				<span>{{ wordCount }} 字</span>
				<span v-if="saveStatus">{{ saveStatus }}</span>
			</div>
		</div>
		<div ref="rootEl" class="wysiwyg-editor-body">
		</div>
	</div>
</template>

<style scoped>
.wysiwyg-editor {
	display: flex;
	flex: 1;
	min-width: 0;
	flex-direction: column;
	overflow: hidden;
}
.wysiwyg-editor-body {
	display: flex;
	flex: 1;
	min-height: 0;
	flex-direction: column;
	overflow: hidden;
}
.wysiwyg-editor :deep(.milkdown) {
	display: flex;
	flex: 1;
	min-height: 0;
	flex-direction: column;
}
.wysiwyg-editor :deep(.milkdown .editor) {
	flex: 1;
	min-height: 0;
	overflow: auto;
}
</style>
