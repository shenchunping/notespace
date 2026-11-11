// 画布内核常量与主题定义。

export const CANVAS_LANGUAGES = [
	{ kind: 'board', language: 'ns-board', label: '画板', slash: 'hb', color: '#3370ff', defaultTitle: '未命名画板' },
	{ kind: 'mindmap', language: 'ns-mindmap', label: '思维导图', slash: 'swdt', color: '#7b61ff', defaultTitle: '未命名导图' },
	{ kind: 'flowchart', language: 'ns-flowchart', label: '流程图', slash: 'lct', color: '#00a870', defaultTitle: '未命名流程图' }
];

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;
export const GRID_SIZE = 8;
export const NODE_ANCHORS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'];

export const CANVAS_LIMITS = {
	sourceBytes: 2 * 1024 * 1024,
	nodes: 2000,
	edges: 4000,
	penPoints: 20000
};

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
	shadow: false
};

export const STICKY_COLORS = ['#fff3b0', '#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff'];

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
