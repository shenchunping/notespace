<script setup>
import { computed, ref } from "vue";
import EditorIcon from "./EditorIcon.vue";

const props = defineProps({
	state: { type: Object, required: true },
	position: { type: Object, required: true },
	fullscreen: { type: Boolean, default: false },
});
const emit = defineEmits(["command", "close"]);

const HEADER_OPTIONS = [
	{ command: "header-mode:row", value: "row", label: "标题行" },
	{ command: "header-mode:column", value: "column", label: "标题列" },
	{ command: "header-mode:row-column", value: "row-column", label: "标题行+列" },
	{ command: "header-mode:none", value: "none", label: "无标题" },
];

const COLOR_OPTIONS = [
	{ command: "color-scheme:default", value: "default", label: "配色：默认" },
	{ command: "color-scheme:zebra", value: "zebra", label: "配色：斑马纹" },
	{ command: "color-scheme:plain", value: "plain", label: "配色：无配色" },
];

const WIDTH_OPTIONS = [
	{ command: "width-mode:full", value: "full", label: "宽度：自适应" },
	{ command: "width-mode:fixed", value: "fixed", label: "宽度：固定" },
];

const BACKGROUND_OPTIONS = [
	{ command: "cell-bg:none", value: "", label: "无底色", color: "" },
	{ command: "cell-bg:#f5f5f5", value: "#f5f5f5", label: "浅灰", color: "#f5f5f5" },
	{ command: "cell-bg:#f3faf5", value: "#f3faf5", label: "浅绿", color: "#f3faf5" },
	{ command: "cell-bg:#f2f7ff", value: "#f2f7ff", label: "浅蓝", color: "#f2f7ff" },
	{ command: "cell-bg:#fffbe6", value: "#fffbe6", label: "浅黄", color: "#fffbe6" },
	{ command: "cell-bg:#fff2f0", value: "#fff2f0", label: "浅红", color: "#fff2f0" },
];

const ALIGN_OPTIONS = [
	{ command: "cell-align:left", value: "left", label: "左对齐" },
	{ command: "cell-align:center", value: "center", label: "居中" },
	{ command: "cell-align:right", value: "right", label: "右对齐" },
	{ command: "cell-align:top", value: "top", label: "顶端对齐", divided: true },
	{ command: "cell-align:middle", value: "middle", label: "垂直居中" },
	{ command: "cell-align:bottom", value: "bottom", label: "底端对齐" },
];

const backgroundVisible = ref(false);

const toolbarStyle = computed(() => ({ left: `${props.position.left}px`, top: `${props.position.top}px` }));
const headerMode = computed(() => props.state.headerMode || (props.state.headerColumn ? "column" : "row"));
const headerLabel = computed(() => HEADER_OPTIONS.find((item) => item.value === headerMode.value)?.label || "标题行");
const colorScheme = computed(() => props.state.colorScheme || "default");
const widthMode = computed(() => (props.state.widthMode === "fixed" ? "fixed" : "full"));
const widthLabel = computed(() => (widthMode.value === "fixed" ? "固定宽度" : "自适应宽度"));
const widthTitle = computed(() => (widthMode.value === "fixed" ? "切换为自适应宽度：表格铺满正文宽度" : "切换为固定宽度：表格按列宽与内容收缩"));
const horizontalAlign = computed(() => props.state.textAlign || props.state.alignment || "left");
const verticalAlign = computed(() => props.state.verticalAlign || "middle");
const backgroundValue = computed(() => String(props.state.background || "").toLowerCase());
const backgroundActive = computed(() => Boolean(backgroundValue.value));

function isAlignActive(value) {
	return value === horizontalAlign.value || value === verticalAlign.value;
}

function onCommand(command) {
	emit("command", command);
}

function toggleWidthMode() {
	onCommand(widthMode.value === "fixed" ? "width-mode:full" : "width-mode:fixed");
}

function pickBackground(command) {
	backgroundVisible.value = false;
	onCommand(command);
}

function onMoreCommand(command) {
	if (command === "close-toolbar") {
		emit("close");
		return;
	}
	onCommand(command);
}
</script>

<template>
	<div class="ns-table-toolbar" :style="toolbarStyle" role="toolbar" aria-label="表格操作" @mousedown.stop>
		<button type="button" class="ns-table-btn ns-table-btn-text" :title="widthTitle" @mousedown.prevent="toggleWidthMode"><EditorIcon name="table-width" /> <span>{{ widthLabel }}</span></button>
		<button type="button" class="ns-table-btn" :title="fullscreen ? '退出全屏' : '全屏'" @mousedown.prevent="onCommand('toggle-fullscreen')"><EditorIcon :name="fullscreen ? 'minimize' : 'maximize'" /></button>
		<button type="button" class="ns-table-btn" :class="{ active: !state.borderless }" :title="state.borderless ? '显示边框' : '隐藏边框'" @mousedown.prevent="onCommand('toggle-border')"><EditorIcon name="table-grid" /></button>
		<el-dropdown trigger="click" placement="bottom-start" :popper-style="{ zIndex: 3700 }" @command="onCommand">
			<button type="button" class="ns-table-btn ns-table-btn-arrow" :title="'表头结构：' + headerLabel" @mousedown.prevent><EditorIcon name="table-header" /> <EditorIcon name="chevron-down" class="ns-table-btn-caret" /></button>
			<template #dropdown>
				<el-dropdown-menu>
					<el-dropdown-item v-for="item in HEADER_OPTIONS" :key="item.command" :command="item.command">
						<span class="ns-table-check"><EditorIcon v-if="headerMode === item.value" name="check" /></span>
						<span>{{ item.label }}</span>
					</el-dropdown-item>
				</el-dropdown-menu>
			</template>
		</el-dropdown>
		<span class="ns-table-divider"></span>
		<el-popover v-model:visible="backgroundVisible" trigger="click" placement="bottom-start" :width="168" :popper-style="{ zIndex: 3700 }">
			<template #reference>
				<button type="button" class="ns-table-btn ns-table-btn-arrow" :class="{ active: backgroundActive }" title="单元格底色" @mousedown.prevent><EditorIcon name="cell-fill" /> <EditorIcon name="chevron-down" class="ns-table-btn-caret" /></button>
			</template>
			<div class="ns-table-swatches">
				<button v-for="item in BACKGROUND_OPTIONS" :key="item.command" type="button" class="ns-table-swatch" :class="{ active: backgroundValue === item.value, empty: !item.value }" :style="item.color ? { background: item.color } : null" :title="item.label" @mousedown.prevent="pickBackground(item.command)"></button>
			</div>
		</el-popover>
		<el-dropdown trigger="click" placement="bottom-start" :popper-style="{ zIndex: 3700 }" @command="onCommand">
			<button type="button" class="ns-table-btn ns-table-btn-arrow" title="对齐方式" @mousedown.prevent><EditorIcon name="align" /> <EditorIcon name="chevron-down" class="ns-table-btn-caret" /></button>
			<template #dropdown>
				<el-dropdown-menu>
					<el-dropdown-item v-for="item in ALIGN_OPTIONS" :key="item.command" :command="item.command" :divided="item.divided">
						<span class="ns-table-check"><EditorIcon v-if="isAlignActive(item.value)" name="check" /></span>
						<span>{{ item.label }}</span>
					</el-dropdown-item>
				</el-dropdown-menu>
			</template>
		</el-dropdown>
		<button v-if="state.canSplit" type="button" class="ns-table-btn ns-table-btn-text" title="取消合并单元格" @mousedown.prevent="onCommand('split-cells')"><EditorIcon name="split-cells" /> <span>取消合并</span></button>
		<button v-else type="button" class="ns-table-btn" :disabled="!state.canMerge" title="合并单元格" @mousedown.prevent="onCommand('merge-cells')"><EditorIcon name="merge-cells" /></button>
		<el-dropdown trigger="click" placement="bottom-end" :popper-style="{ zIndex: 3700 }" @command="onMoreCommand">
			<button type="button" class="ns-table-btn ns-table-btn-arrow" title="更多表格操作" @mousedown.prevent><EditorIcon name="more-horizontal" /> <EditorIcon name="chevron-down" class="ns-table-btn-caret" /></button>
			<template #dropdown>
				<el-dropdown-menu>
					<el-dropdown-item v-for="item in COLOR_OPTIONS" :key="item.command" :command="item.command">
						<span class="ns-table-check"><EditorIcon v-if="colorScheme === item.value" name="check" /></span>
						<span>{{ item.label }}</span>
					</el-dropdown-item>
					<el-dropdown-item v-for="item in WIDTH_OPTIONS" :key="item.command" :command="item.command" :divided="item.value === 'full'">
						<span class="ns-table-check"><EditorIcon v-if="widthMode === item.value" name="check" /></span>
						<span>{{ item.label }}</span>
					</el-dropdown-item>
					<el-dropdown-item command="clear-cells" :disabled="state.hasContent === false" divided>
						<span class="ns-table-check"></span>
						<span>清除内容</span>
					</el-dropdown-item>
					<el-dropdown-item command="clear-table-format">
						<span class="ns-table-check"></span>
						<span>清除表格样式</span>
					</el-dropdown-item>
					<el-dropdown-item command="toggle-fullscreen" divided>
						<span class="ns-table-check"></span>
						<span>{{ fullscreen ? '退出全屏' : '全屏' }}</span>
					</el-dropdown-item>
					<el-dropdown-item command="close-toolbar">
						<span class="ns-table-check"></span>
						<span>关闭工具条</span>
					</el-dropdown-item>
				</el-dropdown-menu>
			</template>
		</el-dropdown>
	</div>
</template>

<style scoped>
.ns-table-toolbar {
	position: fixed;
	z-index: 3600;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 2px;
	box-sizing: border-box;
	width: max-content;
	max-width: calc(100vw - 16px);
	padding: 4px 6px;
	background: var(--el-bg-color, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 8px;
	box-shadow: 0 8px 16px 4px rgba(0, 0, 0, 0.04);
	transform: translateX(-50%);
	white-space: nowrap;
	overflow: visible;
}
.ns-table-toolbar > * {
	flex: 0 0 auto;
}
.ns-table-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	padding: 0;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--el-text-color-primary, #2f3b34);
	font-size: 15px;
	cursor: pointer;
}
.ns-table-btn:hover:not(:disabled) {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-table-btn.active {
	background: var(--el-color-primary-light-9, #eaf2ed);
	color: var(--el-color-primary, #4d7260);
}
.ns-table-btn:disabled {
	opacity: 0.4;
	cursor: not-allowed;
}
.ns-table-btn-text {
	width: auto;
	gap: 4px;
	padding: 0 6px;
	font-size: 12px;
}
.ns-table-btn-text .el-icon,
.ns-table-btn-text .ns-editor-icon {
	width: 15px;
	height: 15px;
	font-size: 15px;
}
.ns-table-btn-arrow {
	width: 28px;
	gap: 1px;
}
.ns-table-btn-arrow .el-icon,
.ns-table-btn-arrow .ns-editor-icon {
	width: 16px;
	height: 16px;
	font-size: 16px;
}
.ns-table-btn-arrow .ns-table-btn-caret {
	width: 10px;
	height: 10px;
	font-size: 10px;
	color: var(--el-text-color-secondary, #8a9a90);
}
.ns-editor-icon {
	display: block;
	flex-shrink: 0;
}
.ns-table-divider {
	width: 1px;
	height: 16px;
	margin: 0 3px;
	background: var(--el-border-color-light, #e0e7e3);
}
.ns-table-swatches {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	padding: 4px;
}
.ns-table-swatch {
	width: 16px;
	height: 16px;
	padding: 0;
	border: 1px solid var(--el-border-color, #cdd6d0);
	border-radius: 4px;
	cursor: pointer;
}
.ns-table-swatch:hover {
	border-color: var(--el-color-primary, #4d7260);
}
.ns-table-swatch.active {
	outline: 2px solid var(--el-color-primary, #4d7260);
	outline-offset: 1px;
}
.ns-table-swatch.empty {
	background: linear-gradient(to top right, transparent calc(50% - 1px), var(--el-color-danger, #f56c6c) calc(50% - 1px), var(--el-color-danger, #f56c6c) calc(50% + 1px), transparent calc(50% + 1px)), var(--el-bg-color, #fff);
}
.ns-table-check {
	display: inline-flex;
	justify-content: center;
	width: 14px;
	margin-right: 2px;
	color: var(--el-color-primary, #4d7260);
}
.ns-table-check .ns-editor-icon {
	width: 14px;
	height: 14px;
}
</style>
