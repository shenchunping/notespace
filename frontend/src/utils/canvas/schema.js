// 文档创建、归一化与校验。

import {
	CANVAS_LANGUAGES,
	DEFAULT_BOARD_BACKGROUND,
	DEFAULT_LINE_HEIGHT,
	DEFAULT_NODE_STYLE,
	MINDMAP_THEMES,
	ZOOM_MAX,
	ZOOM_MIN,
	createId
} from './constants.js';

export const NODE_TYPES = ['shape', 'text', 'sticky', 'image', 'pen', 'path', 'group', 'lane', 'section', 'mindmap'];
export const EDGE_TYPES = ['straight', 'elbow', 'curve'];
export const EDGE_ARROWS = ['none', 'arrow', 'openArrow', 'dot', 'diamond'];
export const MINDMAP_LAYOUTS = ['both', 'right', 'left', 'org', 'tree'];
const MINDMAP_THEME_KEYS = Object.keys(MINDMAP_THEMES);
const MINDMAP_SHAPES = ['roundRect', 'rect', 'ellipse', 'diamond', 'underline'];
const MIND_SUMMARY_LIMIT = 50;
const MIND_RELATIONSHIP_LIMIT = 200;
const MIND_SUMMARY_NODES_LIMIT = 100;
const FLOATING_PARENT_KEY = '__floating__';

const DEFAULT_EDGE_STYLE = { stroke: '#646a73', strokeWidth: 1.5, strokeStyle: 'solid' };
// 分区容器默认浅色底、虚线边框，老文档不含 section 时不受影响。
const SECTION_STYLE_DEFAULTS = {
	fill: '#eef3ff',
	stroke: '#a9bde0',
	strokeWidth: 1.5,
	strokeStyle: 'dashed',
	radius: 10
};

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

// 裁剪框使用 0~1 的归一化比例：x/y 为左上角，w/h 为宽高，默认全图。
function normalizeCrop(raw) {
	const source = isPlainObject(raw) ? raw : {};
	const x = num(source.x, 0, 0, 0.99);
	const y = num(source.y, 0, 0, 0.99);
	const w = num(source.w, 1, 0.01, 1 - x);
	const h = num(source.h, 1, 0.01, 1 - y);
	return { x, y, w, h };
}

// 兼容旧版 grid: boolean；旧版 true 视为点阵，false 视为关闭网格。
function normalizeGridType(value) {
	if (value === 'dot' || value === 'line' || value === 'none') return value;
	if (value === false) return 'none';
	return 'dot';
}

function normalizeBackground(raw) {
	const source = isPlainObject(raw) ? raw : {};
	return {
		grid: normalizeGridType(source.grid),
		color: str(source.color, DEFAULT_BOARD_BACKGROUND.color),
		gridColor: str(source.gridColor, DEFAULT_BOARD_BACKGROUND.gridColor),
		snap: bool(source.snap, DEFAULT_BOARD_BACKGROUND.snap)
	};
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
	style.fontFamily = str(style.fontFamily, '');
	style.underline = bool(style.underline, false);
	style.strikethrough = bool(style.strikethrough, false);
	style.highlight = str(style.highlight, '');
	style.lineHeight = num(style.lineHeight, DEFAULT_LINE_HEIGHT, 1, 3);
	style.align = ['left', 'center', 'right'].includes(style.align) ? style.align : 'center';
	style.valign = ['top', 'middle', 'bottom'].includes(style.valign) ? style.valign : 'middle';
	style.opacity = num(style.opacity, 1, 0, 1);
	style.shadow = bool(style.shadow, false);
	style.flipH = bool(style.flipH, false);
	style.flipV = bool(style.flipV, false);
	if (kind === 'image') {
		const fits = ['cover', 'contain', 'stretch'];
		const legacyFit = fits.includes(style.fit) ? style.fit : '';
		style.imageFit = fits.includes(style.imageFit) ? style.imageFit : legacyFit || 'cover';
		style.fit = style.imageFit;
		style.crop = normalizeCrop(style.crop);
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
		boundary: bool(source.boundary, false),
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
		section: 'section',
		mindmap: 'mindmap'
	};
	const isSection = type === 'section';
	const defaultSize = isSection ? { w: 520, h: 360 } : { w: 160, h: 80 };
	const styleSource = isSection
		? { ...SECTION_STYLE_DEFAULTS, ...(isPlainObject(source.style) ? source.style : {}) }
		: source.style;
	const node = {
		id: typeof source.id === 'string' && source.id ? source.id : createId('n'),
		type,
		shape: typeof source.shape === 'string' && source.shape ? source.shape : fallbackShape[type] || 'rect',
		x: num(source.x, 0),
		y: num(source.y, 0),
		w: num(source.w, defaultSize.w, 8),
		h: num(source.h, defaultSize.h, 8),
		rotation: num(source.rotation, 0, 0, 360),
		text: str(source.text, ''),
		name: str(source.name, ''),
		style: normalizeStyle(styleSource, type),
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
		// 方向与形状互为兜底：老数据只存了 laneV/laneH 时也能还原方向。
		const shapeOrientation =
			source.shape === 'laneV' || source.shape === 'swimlane-vertical'
				? 'vertical'
				: source.shape === 'laneH' || source.shape === 'swimlane-horizontal'
					? 'horizontal'
					: '';
		node.orientation =
			source.orientation === 'vertical' || source.orientation === 'horizontal'
				? source.orientation
				: shapeOrientation || 'horizontal';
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
		fontFamily: str(source.fontFamily, ''),
		bold: bool(source.bold, false),
		italic: bool(source.italic, false),
		underline: bool(source.underline, false),
		strikethrough: bool(source.strikethrough, false),
		highlight: str(source.highlight, ''),
		lineHeight: num(source.lineHeight, DEFAULT_LINE_HEIGHT, 1, 3),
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
		boundary: bool(source.boundary, false),
		style: normalizeMindStyle(source.style, depth === 0),
		children: []
	};
	if (depth < 60 && Array.isArray(source.children)) {
		node.children = source.children.filter(isPlainObject).map(child => normalizeMindNode(child, depth + 1));
	}
	return node;
}

// 记录每个节点的父节点，用于校验概要引用的主题属于同一父节点。
function buildMindParentKeys(root, floating) {
	const parentKeys = new Map();
	const walk = (node, parentId) => {
		if (!node) return;
		parentKeys.set(node.id, parentId);
		for (const child of node.children || []) walk(child, node.id);
	};
	walk(root, null);
	for (const item of floating) parentKeys.set(item.id, FLOATING_PARENT_KEY);
	return parentKeys;
}

function normalizeMindSummaries(raw, parentKeys) {
	const list = Array.isArray(raw) ? raw : [];
	const summaries = [];
	const seenIds = new Set();
	for (const item of list) {
		if (!isPlainObject(item)) continue;
		const nodeIds = [];
		for (const id of Array.isArray(item.nodeIds) ? item.nodeIds : []) {
			if (typeof id !== 'string' || !id || !parentKeys.has(id) || nodeIds.includes(id)) continue;
			nodeIds.push(id);
		}
		if (!nodeIds.length) continue;
		const parentKey = parentKeys.get(nodeIds[0]);
		const siblings = nodeIds.filter(id => parentKeys.get(id) === parentKey);
		if (!siblings.length) continue;
		let id = typeof item.id === 'string' && item.id ? item.id : createId('s');
		if (seenIds.has(id)) id = createId('s');
		seenIds.add(id);
		summaries.push({
			id,
			nodeIds: siblings.slice(0, MIND_SUMMARY_NODES_LIMIT),
			text: str(item.text, '')
		});
		if (summaries.length >= MIND_SUMMARY_LIMIT) break;
	}
	return summaries;
}

function normalizeMindRelationships(raw, parentKeys) {
	const list = Array.isArray(raw) ? raw : [];
	const relationships = [];
	const seenIds = new Set();
	for (const item of list) {
		if (!isPlainObject(item)) continue;
		const fromId = str(item.fromId, '');
		const toId = str(item.toId, '');
		if (!parentKeys.has(fromId) || !parentKeys.has(toId) || fromId === toId) continue;
		let id = typeof item.id === 'string' && item.id ? item.id : createId('r');
		if (seenIds.has(id)) id = createId('r');
		seenIds.add(id);
		relationships.push({
			id,
			fromId,
			toId,
			label: str(item.label, '')
		});
		if (relationships.length >= MIND_RELATIONSHIP_LIMIT) break;
	}
	return relationships;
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
		background: normalizeBackground(background),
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
		background: normalizeBackground(background),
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
		numbering: bool(source.numbering, false),
		summaries: Array.isArray(source.summaries) ? source.summaries : [],
		relationships: Array.isArray(source.relationships) ? source.relationships : [],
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
		const floating = (Array.isArray(source.floating) ? source.floating : [])
			.filter(isPlainObject)
			.slice(0, 200)
			.map(item => {
				const node = normalizeMindNode(item, 1);
				return {
					id: node.id,
					x: num(item.x, 0),
					y: num(item.y, 0),
					w: num(item.w, 180, 40, 1600),
					h: num(item.h, 48, 24, 1200),
					text: node.text,
					style: node.style
				};
			});
		const root = normalizeMindNode(source.root, 0);
		const parentKeys = buildMindParentKeys(root, floating);
		return {
			version: 1,
			kind,
			title: str(source.title, '未命名导图'),
			layout: MINDMAP_LAYOUTS.includes(source.layout) ? source.layout : 'both',
			theme: MINDMAP_THEME_KEYS.includes(source.theme) ? source.theme : 'default',
			lineStyle: ['curve', 'straight', 'elbow'].includes(source.lineStyle) ? source.lineStyle : 'curve',
			numbering: bool(source.numbering, false),
			root,
			floating,
			summaries: normalizeMindSummaries(source.summaries, parentKeys),
			relationships: normalizeMindRelationships(source.relationships, parentKeys),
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
		background: normalizeBackground(background),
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
