// 画布内核常量与主题定义。

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';

export const CANVAS_LANGUAGES = [
	{ kind: 'board', language: 'ns-board', label: '画板', slash: 'hb', color: '#3370ff', defaultTitle: '未命名画板',
		icon: `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" ${STROKE}><rect x="3.2" y="3.2" width="7.6" height="7.6" rx="1.5"/><circle cx="16.5" cy="7" r="3.8"/><rect x="3.2" y="13.2" width="7.6" height="7.6" rx="1.5"/><path d="M12.5 17h7.5M16.3 14v6.2"/></svg>` },
	{ kind: 'mindmap', language: 'ns-mindmap', label: '思维导图', slash: 'swdt', color: '#7b61ff', defaultTitle: '未命名导图',
		icon: `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" ${STROKE}><circle cx="12" cy="12" r="3.3"/><circle cx="4.2" cy="5.2" r="1.8"/><circle cx="19.8" cy="5.2" r="1.8"/><circle cx="4.2" cy="18.8" r="1.8"/><circle cx="19.8" cy="18.8" r="1.8"/><path d="M9.3 9.3L5.8 6.7M14.7 9.3l3.5-2.6M9.3 14.7l-3.5 2.6M14.7 14.7l3.5 2.6"/></svg>` },
	{ kind: 'flowchart', language: 'ns-flowchart', label: '流程图', slash: 'lct', color: '#00a870', defaultTitle: '未命名流程图',
		icon: `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" ${STROKE}><rect x="6.2" y="2.8" width="11.6" height="4.4" rx="2.2"/><rect x="6.2" y="9.8" width="11.6" height="4.4" rx="1"/><path d="M6.2 17.5 12 13l5.8 4.5L12 22z"/><path d="M12 7.2v2.6M12 14.2v3.3"/></svg>` }
];

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;
export const GRID_SIZE = 8;
export const NODE_ANCHORS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'];

// 画板/流程图的默认页面背景；grid 取 'dot' | 'line' | 'none'。
export const DEFAULT_BOARD_BACKGROUND = {
	grid: 'dot',
	color: '#fafbfc',
	gridColor: '#d9dedb',
	snap: true
};

export const CANVAS_LIMITS = {
	sourceBytes: 2 * 1024 * 1024,
	nodes: 2000,
	edges: 4000,
	penPoints: 20000
};

export const DEFAULT_LINE_HEIGHT = 1.4;

export const DEFAULT_NODE_STYLE = {
	fill: '#ffffff',
	stroke: '#c9d1cc',
	strokeWidth: 1.5,
	strokeStyle: 'solid',
	radius: 8,
	color: '#1f2329',
	fontSize: 14,
	fontWeight: 400,
	fontStyle: 'normal',
	align: 'center',
	valign: 'middle',
	opacity: 1,
	shadow: false,
	highlight: '',
	lineHeight: DEFAULT_LINE_HEIGHT
};

export const STICKY_COLORS = ['#fff3b0', '#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff'];

// 便签预设：fill 为底色，color 为对应可读的文字色，深浅色模式共用。
export const STICKY_PRESETS = [
	{ id: 'yellow', label: '柠檬黄', fill: '#fff3b0', color: '#5c4400' },
	{ id: 'orange', label: '杏橙', fill: '#ffd6a5', color: '#6b3d00' },
	{ id: 'green', label: '薄荷绿', fill: '#caffbf', color: '#1f5a23' },
	{ id: 'cyan', label: '天空蓝', fill: '#9bf6ff', color: '#0b4a55' },
	{ id: 'purple', label: '淡紫', fill: '#bdb2ff', color: '#382a7a' },
	{ id: 'pink', label: '樱粉', fill: '#ffc2d4', color: '#6d1f38' },
	{ id: 'blue', label: '灰蓝', fill: '#d7e3f4', color: '#2b3d57' },
	{ id: 'sand', label: '米灰', fill: '#e9e5dc', color: '#4a4436' }
];

export const STICKY_SIZE_PRESETS = [
	{ id: 's', label: 'S', w: 160, h: 120 },
	{ id: 'm', label: 'M', w: 220, h: 160 },
	{ id: 'l', label: 'L', w: 280, h: 200 }
];

export const MINDMAP_THEMES = {
	default: {
		canvas: '#ffffff',
		line: '#c9d1cc',
		rootFill: '#7b61ff',
		rootColor: '#ffffff',
		levelColors: ['#7b61ff', '#3370ff', '#00a870', '#ff7d00', '#f54a45', '#7b61ff']
	},
	blue: {
		canvas: '#ffffff',
		line: '#c7dbff',
		rootFill: '#3370ff',
		rootColor: '#ffffff',
		levelColors: ['#3370ff', '#5c8dff', '#7aa7ff', '#98c0ff', '#b6d4ff']
	},
	green: {
		canvas: '#ffffff',
		line: '#c6e8da',
		rootFill: '#00a870',
		rootColor: '#ffffff',
		levelColors: ['#00a870', '#22b682', '#4cc79a', '#77d7b3', '#a3e7cd']
	},
	orange: {
		canvas: '#ffffff',
		line: '#ffe0c2',
		rootFill: '#ff7d00',
		rootColor: '#ffffff',
		levelColors: ['#ff7d00', '#ff9433', '#ffab66', '#ffc299', '#ffd9cc']
	},
	purple: {
		canvas: '#ffffff',
		line: '#ded6ff',
		rootFill: '#7b61ff',
		rootColor: '#ffffff',
		levelColors: ['#7b61ff', '#957fff', '#b09dff', '#cabbff', '#e5deff']
	},
	dark: {
		canvas: '#1f2329',
		line: '#4a4f57',
		rootFill: '#3370ff',
		rootColor: '#ffffff',
		levelColors: ['#5c8dff', '#7aa7ff', '#4cc79a', '#ff9433', '#ff6b68', '#957fff']
	}
};

export const BOARD_THEME = {
	light: { canvas: '#fafbfc', grid: '#d9dedb', text: '#1f2329', line: '#646a73' },
	dark: { canvas: '#1b1e24', grid: '#3a4048', text: '#e6e8eb', line: '#9aa0a6' }
};

export function canvasDefinition(kind) {
	return CANVAS_LANGUAGES.find(item => item.kind === kind) || null;
}

export function resolveCanvasKind(language) {
	const value = String(language || '');
	const found = CANVAS_LANGUAGES.find(item => item.language === value || item.kind === value);
	return found ? found.kind : null;
}

export function isCanvasLanguage(language) {
	return resolveCanvasKind(language) !== null;
}

export function canvasLanguageOf(kind) {
	return canvasDefinition(kind)?.language || null;
}

export function canvasLabelOf(kind) {
	return canvasDefinition(kind)?.label || '画布';
}

export function createId(prefix = 'n') {
	const rand = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
	return `${prefix}${Date.now().toString(36)}${rand}`;
}
