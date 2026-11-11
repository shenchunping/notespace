// 文档创建、归一化与校验。

import {
	CANVAS_LANGUAGES,
	DEFAULT_NODE_STYLE,
	MINDMAP_THEMES,
	ZOOM_MAX,
	ZOOM_MIN,
	createId
} from './constants.js';

export const NODE_TYPES = ['shape', 'text', 'sticky', 'image', 'pen', 'path', 'group', 'lane', 'mindmap'];
export const EDGE_TYPES = ['straight', 'elbow', 'curve'];
export const EDGE_ARROWS = ['none', 'arrow', 'openArrow', 'dot', 'diamond'];
export const MINDMAP_LAYOUTS = ['both', 'right', 'left', 'org', 'tree'];
const MINDMAP_THEME_KEYS = Object.keys(MINDMAP_THEMES);
const MINDMAP_SHAPES = ['roundRect', 'rect', 'ellipse', 'diamond', 'underline'];

const DEFAULT_EDGE_STYLE = { stroke: '#646a73', strokeWidth: 1.5, strokeStyle: 'solid' };

function isPlainObject(value) {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
	return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function num(value, fallback = 0, min = -1e6, max = 1e6) {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.min(max, Math.max(min, parsed));
}

function str(value, fallback = '') {
	return typeof value === 'string' ? value : fallback;
}

function bool(value, fallback = false) {
	return typeof value === 'boolean' ? value : fallback;
}

function normalizeStyle(raw, kind) {
	const source = isPlainObject(raw) ? raw : {};
	const style = { ...DEFAULT_NODE_STYLE, ...source };
	style.fill = str(style.fill, DEFAULT_NODE_STYLE.fill);
	style.stroke = str(style.stroke, DEFAULT_NODE_STYLE.stroke);
	style.strokeWidth = num(style.strokeWidth, 1.5, 0, 20);
	style.strokeStyle = ['solid', 'dashed', 'dotted'].includes(style.strokeStyle) ? style.strokeStyle : 'solid';
	style.radius = num(style.radius, 8, 0, 400);
	style.color = str(style.color, DEFAULT_NODE_STYLE.color);
	style.fontSize = num(style.fontSize, 14, 8, 96);
	style.fontWeight = num(style.fontWeight, 400, 100, 900);
	style.fontStyle = style.fontStyle === 'italic' ? 'italic' : 'normal';
	style.align = ['left', 'center', 'right'].includes(style.align) ? style.align : 'center';
	style.valign = ['top', 'middle', 'bottom'].includes(style.valign) ? style.valign : 'middle';
	style.opacity = num(style.opacity, 1, 0, 1);
	style.shadow = bool(style.shadow, false);
	if (kind === 'image') {
		style.fit = style.fit === 'contain' ? 'contain' : 'cover';
	}
	return style;
}

function normalizePoints(raw) {
	const list = Array.isArray(raw) ? raw : [];
	const points = [];
	for (const point of list) {
		if (Array.isArray(point) && point.length >= 2) {
			const px = Number(point[0]);
			const py = Number(point[1]);
			if (Number.isFinite(px) && Number.isFinite(py)) points.push([px, py]);
		} else if (isPlainObject(point)) {
			const px = Number(point.x);
			const py = Number(point.y);
			if (Number.isFinite(px) && Number.isFinite(py)) points.push([px, py]);
		}
	}
	return points;
}

// 内嵌导图节点的子树与文档根结构一致，但只保留展示需要的字段。
function normalizeMindRoot(raw, fallbackText = "", depth = 0) {
	const source = isPlainObject(raw) ? raw : {};
	const node = {
		id: typeof source.id === 'string' && source.id ? source.id : createId('m'),
		text: str(source.text, '') || fallbackText,
		note: str(source.note, ''),
		link: str(source.link, ''),
		icons: Array.isArray(source.icons) ? source.icons.filter(icon => typeof icon === 'string') : [],
		image: typeof source.image === 'string' && source.image ? source.image : null,
		collapsed: bool(source.collapsed, false),
		style: normalizeMindStyle(source.style, depth === 0),
		children: []
	};
	if (depth < 50 && Array.isArray(source.children)) {
		node.children = source.children
			.filter(isPlainObject)
			.map(child => normalizeMindRoot(child, '', depth + 1));
	}
	return node;
}

function normalizeNode(raw) {
	const source = isPlainObject(raw) ? raw : {};
	const type = NODE_TYPES.includes(source.type) ? source.type : 'shape';
	const fallbackShape = {
		text: 'text',
		sticky: 'sticky',
		image: 'image',
		pen: 'pen',
		path: 'path',
		group: 'group',
		lane: 'lane',
		mindmap: 'mindmap'
	};
	const node = {
		id: typeof source.id === 'string' && source.id ? source.id : createId('n'),
		type,
		shape: typeof source.shape === 'string' && source.shape ? source.shape : fallbackShape[type] || 'rect',
		x: num(source.x, 0),
		y: num(source.y, 0),
		w: num(source.w, 160, 8),
		h: num(source.h, 80, 8),
		rotation: num(source.rotation, 0, 0, 360),
		text: str(source.text, ''),
		style: normalizeStyle(source.style, type),
		link: str(source.link, ''),
		locked: bool(source.locked, false),
		hidden: bool(source.hidden, false),
		z: num(source.z, 0, -1e6, 1e6),
		parentId: typeof source.parentId === 'string' && source.parentId ? source.parentId : null
	};
	if (type === 'pen' || type === 'path') {
		node.points = normalizePoints(source.points);
	}
	if (type === 'path') {
		node.closed = bool(source.closed, false);
		node.smooth = bool(source.smooth, true);
	}
	if (type === 'image') {
		node.src = str(source.src, '');
	}
	if (type === 'lane') {
		node.orientation = source.orientation === 'vertical' ? 'vertical' : 'horizontal';
	}
	if (type === 'mindmap') {
		const meta = isPlainObject(source.mindmap) ? source.mindmap : {};
		node.mindmap = {
			root: normalizeMindRoot(meta.root, node.text || '中心主题'),
			layout: MINDMAP_LAYOUTS.includes(meta.layout) ? meta.layout : 'both',
			theme: MINDMAP_THEME_KEYS.includes(meta.theme) ? meta.theme : 'default',
			lineStyle: ['curve', 'straight', 'elbow'].includes(meta.lineStyle) ? meta.lineStyle : 'curve'
		};
	}
	return node;
}

function normalizeEdge(raw) {
	const source = isPlainObject(raw) ? raw : {};
	const from = isPlainObject(source.from) ? source.from : {};
	const to = isPlainObject(source.to) ? source.to : {};
	const styleSource = isPlainObject(source.style) ? source.style : {};
	const style = { ...DEFAULT_EDGE_STYLE, ...styleSource };
	return {
		id: typeof source.id === 'string' && source.id ? source.id : createId('e'),
		from: {
			nodeId: str(from.nodeId, ''),
			anchor: typeof from.anchor === 'string' ? from.anchor : 'auto'
		},
		to: {
			nodeId: str(to.nodeId, ''),
			anchor: typeof to.anchor === 'string' ? to.anchor : 'auto'
		},
		type: EDGE_TYPES.includes(source.type) ? source.type : 'elbow',
		arrowStart: EDGE_ARROWS.includes(source.arrowStart) ? source.arrowStart : 'none',
		arrowEnd: EDGE_ARROWS.includes(source.arrowEnd) ? source.arrowEnd : 'arrow',
		waypoints: normalizePoints(source.waypoints),
		label: str(source.label, ''),
		style: {
			stroke: str(style.stroke, DEFAULT_EDGE_STYLE.stroke),
			strokeWidth: num(style.strokeWidth, 1.5, 0, 20),
			strokeStyle: ['solid', 'dashed', 'dotted'].includes(style.strokeStyle) ? style.strokeStyle : 'solid'
		}
	};
}

function normalizeMindStyle(raw, root) {
	const source = isPlainObject(raw) ? raw : {};
	return {
		fill: str(source.fill, ''),
		color: str(source.color, ''),
		fontSize: num(source.fontSize, root ? 18 : 14, 8, 72),
		bold: bool(source.bold, false),
		italic: bool(source.italic, false),
		shape: MINDMAP_SHAPES.includes(source.shape) ? source.shape : 'roundRect'
	};
}

function normalizeMindNode(raw, depth = 0) {
	const source = isPlainObject(raw) ? raw : {};
	const node = {
		id: typeof source.id === 'string' && source.id ? source.id : createId('m'),
		text: str(source.text, ''),
		note: str(source.note, ''),
		link: str(source.link, ''),
		icons: Array.isArray(source.icons) ? source.icons.filter(icon => typeof icon === 'string') : [],
		image: typeof source.image === 'string' && source.image ? source.image : null,
		collapsed: bool(source.collapsed, false),
		style: normalizeMindStyle(source.style, depth === 0),
		children: []
	};
	if (depth < 60 && Array.isArray(source.children)) {
		node.children = source.children.filter(isPlainObject).map(child => normalizeMindNode(child, depth + 1));
	}
	return node;
}

function createMeta(overrides) {
	const now = new Date().toISOString();
	const meta = isPlainObject(overrides?.meta) ? overrides.meta : {};
	return {
		createdAt: str(meta.createdAt, now),
		updatedAt: str(meta.updatedAt, now)
	};
}

function baseDocument(kind, overrides = {}) {
	const definition = CANVAS_LANGUAGES.find(item => item.kind === kind);
	const source = isPlainObject(overrides) ? overrides : {};
	return {
		version: 1,
		kind,
		title: str(source.title, definition?.defaultTitle || '画布'),
		meta: createMeta(source)
	};
}

export function createBoardDoc(overrides = {}) {
	const source = isPlainObject(overrides) ? overrides : {};
	const viewport = isPlainObject(source.viewport) ? source.viewport : {};
	const background = isPlainObject(source.background) ? source.background : {};
	const doc = {
		...baseDocument('board', source),
		viewport: { x: 0, y: 0, zoom: 1, ...viewport },
		background: { grid: true, color: '#fafbfc', ...background },
		nodes: Array.isArray(source.nodes) ? source.nodes : [],
		edges: Array.isArray(source.edges) ? source.edges : []
	};
	return normalizeDocument('board', doc);
}

export function createFlowchartDoc(overrides = {}) {
	const source = isPlainObject(overrides) ? overrides : {};
	const viewport = isPlainObject(source.viewport) ? source.viewport : {};
	const background = isPlainObject(source.background) ? source.background : {};
	const doc = {
		...baseDocument('flowchart', source),
		viewport: { x: 0, y: 0, zoom: 1, ...viewport },
		background: { grid: true, color: '#fafbfc', ...background },
		nodes: Array.isArray(source.nodes) ? source.nodes : [],
		edges: Array.isArray(source.edges) ? source.edges : []
	};
	return normalizeDocument('flowchart', doc);
}

export function createMindmapDoc(overrides = {}) {
	const source = isPlainObject(overrides) ? overrides : {};
	const doc = {
		...baseDocument('mindmap', source),
		layout: MINDMAP_LAYOUTS.includes(source.layout) ? source.layout : 'both',
		theme: MINDMAP_THEME_KEYS.includes(source.theme) ? source.theme : 'default',
		lineStyle: ['curve', 'straight', 'elbow'].includes(source.lineStyle) ? source.lineStyle : 'curve',
		root:
			source.root && isPlainObject(source.root)
				? source.root
				: {
						id: createId('m'),
						text: '中心主题',
						note: '',
						link: '',
						icons: [],
						image: null,
						collapsed: false,
						style: { fill: '', color: '', fontSize: 18, bold: true, italic: false, shape: 'roundRect' },
						children: []
					}
	};
	return normalizeDocument('mindmap', doc);
}

export function normalizeDocument(kind, raw) {
	if (!CANVAS_LANGUAGES.some(item => item.kind === kind)) throw new Error('画布数据格式不正确');
	if (!isPlainObject(raw)) throw new Error('画布数据格式不正确');
	const source = clone(raw);
	const meta = createMeta(source);
	if (kind === 'mindmap') {
		return {
			version: 1,
			kind,
			title: str(source.title, '未命名导图'),
			layout: MINDMAP_LAYOUTS.includes(source.layout) ? source.layout : 'both',
			theme: MINDMAP_THEME_KEYS.includes(source.theme) ? source.theme : 'default',
			lineStyle: ['curve', 'straight', 'elbow'].includes(source.lineStyle) ? source.lineStyle : 'curve',
			root: normalizeMindNode(source.root, 0),
			meta
		};
	}
	const viewport = isPlainObject(source.viewport) ? source.viewport : {};
	const background = isPlainObject(source.background) ? source.background : {};
	const nodes = (Array.isArray(source.nodes) ? source.nodes : []).filter(isPlainObject).map(normalizeNode);
	const edges = (Array.isArray(source.edges) ? source.edges : []).filter(isPlainObject).map(normalizeEdge);
	return {
		version: 1,
		kind,
		title: str(source.title, kind === 'flowchart' ? '未命名流程图' : '未命名画板'),
		viewport: {
			x: num(viewport.x, 0),
			y: num(viewport.y, 0),
			zoom: num(viewport.zoom, 1, ZOOM_MIN, ZOOM_MAX)
		},
		background: {
			grid: bool(background.grid, true),
			color: str(background.color, '#fafbfc')
		},
		nodes,
		edges,
		meta
	};
}

function mindDepth(node, depth = 0) {
	if (!node) return depth;
	let max = depth;
	for (const child of node.children || []) {
		max = Math.max(max, mindDepth(child, depth + 1));
	}
	return max;
}

export function validateDocument(kind, doc) {
	const errors = [];
	if (!isPlainObject(doc)) {
		return { ok: false, errors: [{ path: '', message: '文档为空' }] };
	}
	if (doc.kind !== kind) {
		errors.push({ path: 'kind', message: `文档类型不是 ${kind}` });
	}
	if (kind === 'mindmap') {
		if (!isPlainObject(doc.root)) {
			errors.push({ path: 'root', message: '思维导图缺少根节点' });
		} else {
			const seen = new Set();
			const walk = (node, path) => {
				const id = node?.id;
				if (typeof id !== 'string' || !id) {
					errors.push({ path: `${path}.id`, message: '节点缺少 id' });
				} else if (seen.has(id)) {
					errors.push({ path: `${path}.id`, message: `节点 id 重复：${id}` });
				} else {
					seen.add(id);
				}
				if (typeof node?.text !== 'string') {
					errors.push({ path: `${path}.text`, message: '节点文本必须是字符串' });
				}
				(node?.children || []).forEach((child, index) => walk(child, `${path}.children[${index}]`));
			};
			walk(doc.root, 'root');
			if (mindDepth(doc.root) > 50) {
				errors.push({ path: 'root', message: '思维导图层级超过 50 层' });
			}
		}
		return { ok: errors.length === 0, errors };
	}
	if (!Array.isArray(doc.nodes)) {
		errors.push({ path: 'nodes', message: 'nodes 必须是数组' });
	}
	if (!Array.isArray(doc.edges)) {
		errors.push({ path: 'edges', message: 'edges 必须是数组' });
	}
	const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
	const edges = Array.isArray(doc.edges) ? doc.edges : [];
	const ids = new Set();
	nodes.forEach((node, index) => {
		const id = node?.id;
		if (typeof id !== 'string' || !id) {
			errors.push({ path: `nodes[${index}].id`, message: '节点缺少 id' });
		} else if (ids.has(id)) {
			errors.push({ path: `nodes[${index}].id`, message: `节点 id 重复：${id}` });
		} else {
			ids.add(id);
		}
		if (!NODE_TYPES.includes(node?.type)) {
			errors.push({ path: `nodes[${index}].type`, message: `未知节点类型：${node?.type}` });
		}
	});
	edges.forEach((edge, index) => {
		if (!ids.has(edge?.from?.nodeId)) {
			errors.push({ path: `edges[${index}].from`, message: '连线起点节点不存在' });
		}
		if (!ids.has(edge?.to?.nodeId)) {
			errors.push({ path: `edges[${index}].to`, message: '连线终点节点不存在' });
		}
	});
	return { ok: errors.length === 0, errors };
}

export function migrateDocument(kind, doc) {
	const version = Number(doc?.version ?? 1);
	if (version !== 1) throw new Error(`不支持的画布版本：${version}`);
	return normalizeDocument(kind, doc);
}
