// 画布工具栏配置：顶部横向主工具条与左侧纵向资源栏共用同一套图标与动作定义。

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';

function svg(paths) {
	return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" ${STROKE}>${paths}</svg>`;
}

export const TOOLBAR_ICONS = {
	templates: svg('<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>'),
	stickers: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.2 2 1.8 3.5 1.8s2.6-.6 3.5-1.8"/><circle cx="9" cy="9.8" r=".9" fill="currentColor" stroke="none"/><circle cx="15" cy="9.8" r=".9" fill="currentColor" stroke="none"/>'),
	select: svg('<path d="M5 3l13 8-5.6 1.2L9.6 18z"/>'),
	hand: svg('<path d="M8 11V6.5a1.5 1.5 0 0 1 3 0V11M11 10V5.5a1.5 1.5 0 0 1 3 0V11M14 10.5V7a1.5 1.5 0 0 1 3 0v6M17 10.5a1.5 1.5 0 0 1 3 0V16a5 5 0 0 1-5 5h-2.2a5 5 0 0 1-3.9-1.9L5.4 14a1.6 1.6 0 0 1 2.4-2.1L8 11"/>'),
	pen: svg('<path d="M4 20l1.2-4.4L15 5.8l3.2 3.2L8.4 18.8z"/><path d="M13.6 7.2l3.2 3.2"/>'),
	path: svg('<path d="M4 18c3.2-11 12.8-11 16 0"/><circle cx="4" cy="18" r="1.9"/><circle cx="20" cy="18" r="1.9"/>'),
	eraser: svg('<path d="M8 20h11"/><path d="M5.4 15.2l6.6-6.6a1.9 1.9 0 0 1 2.7 0l2.7 2.7a1.9 1.9 0 0 1 0 2.7l-4.8 4.8H8.1z"/><path d="M10.6 9.7l5.4 5.4"/>'),
	text: svg('<path d="M5 5h14M12 5v14M9 19h6"/>'),
	shape: svg('<rect x="3" y="9" width="9.5" height="9.5" rx="1.6"/><circle cx="16" cy="8" r="4.2"/>'),
	edge: svg('<circle cx="5.5" cy="5.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/><path d="M7.6 7.6l8.8 8.8"/>'),
	mindmap: svg('<circle cx="12" cy="12" r="3.2"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="5" r="2"/><circle cx="4" cy="19" r="2"/><path d="M9.4 10.4L5.6 6.4M14.6 10.4l3.8-4M9.4 13.6l-3.8 4"/>'),
	image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 18l5-5 4 4 3-3 4 4"/>'),
	undo: svg('<path d="M9 7L4 12l5 5"/><path d="M4 12h9.5a5 5 0 0 1 5 5v1"/>'),
	redo: svg('<path d="M15 7l5 5-5 5"/><path d="M20 12h-9.5a5 5 0 0 0-5 5v1"/>'),
	shortcuts: svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.1M9.5 10h.1M13 10h.1M16.5 10h.1M8 14h8"/>'),
	shapes: svg('<rect x="3" y="3" width="9" height="9" rx="1.6"/><circle cx="17" cy="17" r="4.2"/><path d="M14 3l3 3-3 3"/>'),
	lane: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M8 9v11"/>'),
	section: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18"/><path d="M6.5 6.8h5"/>'),
	note: svg('<path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5"/>'),
	"mindmap-child": svg('<rect x="3" y="9" width="9" height="6" rx="1.6"/><path d="M14.5 12h6M17.5 9v6"/>'),
	"mindmap-sibling": svg('<rect x="3" y="4" width="9" height="6" rx="1.6"/><rect x="3" y="14" width="9" height="6" rx="1.6"/><path d="M14.5 12h6M17.5 9v6"/>'),
	"mindmap-delete": svg('<path d="M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13"/>'),
	theme: svg('<path d="M12 3a9 9 0 1 0 0 18h1.3a2 2 0 0 0 0-4H12a2 2 0 0 1 0-4h4a5 5 0 0 0 0-10z"/><circle cx="7.6" cy="10.4" r="1" fill="currentColor" stroke="none"/><circle cx="10.8" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="8.2" r="1" fill="currentColor" stroke="none"/>'),
	layout: svg('<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="2.5" y="16" width="6" height="5" rx="1.2"/><rect x="15.5" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M5.5 16v-4h13v4"/>'),
	outline: svg('<path d="M4 6h16M8 12h12M12 18h8"/>'),
	search: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'),
	export: svg('<path d="M12 15V3M8 7l4-4 4 4"/><path d="M4 15v5h16v-5"/>'),
	present: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 8.5l6 3.5-6 3.5z" fill="currentColor" stroke="none"/>'),
};

const EDIT_ACTIONS = [
	{ id: "undo", label: "撤销", icon: "undo", type: "action", divided: true, shortcut: "Cmd/Ctrl+Z" },
	{ id: "redo", label: "重做", icon: "redo", type: "action", shortcut: "Shift+Cmd/Ctrl+Z" },
];

// 顶部横向主工具条只放高频绘图动作；左侧纵向资源栏放面板入口。
export const TOOLBAR_LAYOUTS = {
	board: {
		top: [
			{ id: "select", label: "选择", icon: "select", type: "tool", shortcut: "V" },
			{ id: "pan", label: "抓手", icon: "hand", type: "tool", shortcut: "H" },
			{ id: "pen", label: "自由画笔", icon: "pen", type: "tool", shortcut: "P", divided: true },
			{ id: "path", label: "矢量笔", icon: "path", type: "tool", shortcut: "B" },
			{ id: "eraser", label: "橡皮擦", icon: "eraser", type: "tool", shortcut: "E" },
			{ id: "text", label: "文本", icon: "text", type: "tool", shortcut: "T" },
			{ id: "shape", label: "形状", icon: "shape", type: "tool", shortcut: "S" },
			{ id: "edge", label: "连线", icon: "edge", type: "tool", shortcut: "Cmd/Ctrl+L" },
			{ id: "mindmap", label: "思维导图", icon: "mindmap", type: "tool", shortcut: "M" },
			{ id: "sticky", label: "便签", icon: "note", type: "tool", shortcut: "N" },
			{ id: "section", label: "分区", icon: "section", type: "tool" },
			{ id: "image", label: "图片", icon: "image", type: "action" },
			{ id: "present", label: "演示", icon: "present", type: "action", divided: true },
			...EDIT_ACTIONS,
		],
		rail: [
			{ id: "templates", label: "模板", icon: "templates", type: "action" },
			{ id: "stickers", label: "贴纸", icon: "stickers", type: "action" },
			{ id: "shapes", label: "形状库", icon: "shapes", type: "action" },
			{ id: "shortcuts", label: "快捷键", icon: "shortcuts", type: "action", divided: true },
		],
	},
	flowchart: {
		top: [
			{ id: "select", label: "选择", icon: "select", type: "tool", shortcut: "V" },
			{ id: "pan", label: "抓手", icon: "hand", type: "tool", shortcut: "H" },
			{ id: "text", label: "文本", icon: "text", type: "tool", shortcut: "T", divided: true },
			{ id: "shape", label: "形状", icon: "shape", type: "tool", shortcut: "S" },
			{ id: "edge", label: "连线", icon: "edge", type: "tool", shortcut: "Cmd/Ctrl+L" },
			{ id: "lane", label: "泳道", icon: "lane", type: "tool", shortcut: "L" },
			{ id: "note", label: "便签", icon: "note", type: "tool", shortcut: "N" },
			{ id: "image", label: "图片", icon: "image", type: "action" },
			...EDIT_ACTIONS,
		],
		rail: [
			{ id: "shapes", label: "形状库", icon: "shapes", type: "action" },
			{ id: "templates", label: "模板", icon: "templates", type: "action" },
			{ id: "shortcuts", label: "快捷键", icon: "shortcuts", type: "action", divided: true },
		],
	},
	mindmap: {
		top: [
			{ id: "select", label: "选择", icon: "select", type: "tool", shortcut: "V" },
			{ id: "pan", label: "抓手", icon: "hand", type: "tool", shortcut: "H" },
			{ id: "mind-add", label: "添加子主题", icon: "mindmap-child", type: "action", shortcut: "Tab", divided: true },
			{ id: "mindmap-sibling", label: "添加同级", icon: "mindmap-sibling", type: "action", shortcut: "Enter" },
			{ id: "mindmap-delete", label: "删除主题", icon: "mindmap-delete", type: "action", shortcut: "Delete" },
			...EDIT_ACTIONS,
		],
		rail: [
			{ id: "theme", label: "主题", icon: "theme", type: "action" },
			{ id: "layout", label: "布局", icon: "layout", type: "action" },
			{ id: "outline", label: "大纲", icon: "outline", type: "action" },
			{ id: "search", label: "搜索", icon: "search", type: "action" },
			{ id: "export", label: "导出", icon: "export", type: "action" },
			{ id: "shortcuts", label: "快捷键", icon: "shortcuts", type: "action", divided: true },
		],
	},
};

export function toolbarLayout(kind) {
	return TOOLBAR_LAYOUTS[kind] || TOOLBAR_LAYOUTS.board;
}

export function toolbarIcon(name) {
	return TOOLBAR_ICONS[name] || TOOLBAR_ICONS.shape;
}
