// SVG 渲染：画板 / 流程图 / 思维导图。

import { BOARD_THEME, MINDMAP_THEMES } from './constants.js';
import { getNodesBounds } from './geometry.js';
import { layoutMindmap, mindmapNodeSize } from './layout.js';
import { buildEdgeGeometry } from './route.js';
import { shapePath } from './shapes.js';
import { escapeXml, measureText, splitTextLines, truncateText } from './text.js';

const FONT_FAMILY = `-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif`;
const GRID_STEP = 12;

function fmt(value) {
	const num = Number(value);
	if (!Number.isFinite(num)) return '0';
	return String(Math.round(num * 10) / 10);
}

function dashArray(strokeStyle) {
	if (strokeStyle === 'dashed') return '6 4';
	if (strokeStyle === 'dotted') return '2 3';
	return '';
}

function safeId(id) {
	return String(id || 'node').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function isLightColor(color) {
	const match = /^#([0-9a-f]{6})$/i.exec(String(color || ''));
	if (!match) return true;
	const value = parseInt(match[1], 16);
	const r = (value >> 16) & 255;
	const g = (value >> 8) & 255;
	const b = value & 255;
	return (r * 299 + g * 587 + b * 114) / 1000 > 150;
}

function textBlock(lines, options) {
	const {
		x = 0,
		y = 0,
		w = 0,
		h = 0,
		fontSize = 14,
		fontWeight = 400,
		fontStyle = 'normal',
		color = '#1f2329',
		align = 'center',
		valign = 'middle',
		padX = 8,
		padY = 8
	} = options;
	const lineHeight = Math.round(fontSize * 1.4);
	const total = lines.length * lineHeight;
	const contentTop =
		valign === 'top' ? y + padY : valign === 'bottom' ? y + h - padY - total : y + (h - total) / 2;
	const firstBaseline = contentTop + fontSize * 0.86;
	const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle';
	const tx = align === 'left' ? x + padX : align === 'right' ? x + w - padX : x + w / 2;
	const attrs = [
		`x="${fmt(tx)}"`,
		`y="${fmt(firstBaseline)}"`,
		`fill="${escapeXml(color)}"`,
		`font-size="${fmt(fontSize)}"`,
		`font-weight="${fmt(fontWeight)}"`,
		`text-anchor="${anchor}"`,
		fontStyle === 'italic' ? 'font-style="italic"' : ''
	]
		.filter(Boolean)
		.join(' ');
	const tspans = lines
		.map((line, index) => {
			const dy = index === 0 ? 0 : lineHeight;
			return `<tspan x="${fmt(tx)}" dy="${fmt(dy)}">${escapeXml(line || ' ')}</tspan>`;
		})
		.join('');
	return `<text ${attrs} xml:space="preserve">${tspans}</text>`;
}

function nodeTransform(node) {
	const rotation = Number(node.rotation) || 0;
	const translate = `translate(${fmt(node.x)} ${fmt(node.y)})`;
	if (!rotation) return translate;
	return `${translate} rotate(${fmt(rotation)} ${fmt((Number(node.w) || 0) / 2)} ${fmt((Number(node.h) || 0) / 2)})`;
}

function strokeAttrs(style, fill) {
	const parts = [`fill="${escapeXml(fill)}"`];
	if (style.stroke) parts.push(`stroke="${escapeXml(style.stroke)}"`);
	if (Number(style.strokeWidth)) parts.push(`stroke-width="${fmt(style.strokeWidth)}"`);
	const dash = dashArray(style.strokeStyle);
	if (dash) parts.push(`stroke-dasharray="${dash}"`);
	return parts.join(' ');
}

function nodeTextMarkup(node, style, ctx, options = {}) {
	const fontSize = Number(style.fontSize) || 14;
	const fontWeight = Number(style.fontWeight) || 400;
	const color = style.color || ctx.text;
	const lines = splitTextLines(
		String(node.text ?? ''),
		Math.max(16, (options.w ?? node.w) - (options.padX ?? 10) * 2),
		fontSize,
		fontWeight
	);
	return textBlock(lines, {
		x: options.x ?? 0,
		y: options.y ?? 0,
		w: options.w ?? node.w,
		h: options.h ?? node.h,
		fontSize,
		fontWeight,
		fontStyle: style.fontStyle,
		color,
		align: options.align || style.align,
		valign: options.valign || style.valign,
		padX: options.padX ?? 10,
		padY: options.padY ?? 10
	});
}

function polylinePath(points, closed, smooth) {
	if (!points.length) return '';
	if (points.length === 1) {
		const [x, y] = points[0];
		return `M ${fmt(x)} ${fmt(y)} L ${fmt(x + 0.1)} ${fmt(y)}`;
	}
	if (!smooth || points.length < 3) {
		const d = points
			.map((point, index) => `${index === 0 ? 'M' : 'L'} ${fmt(point[0])} ${fmt(point[1])}`)
			.join(' ');
		return closed ? `${d} Z` : d;
	}
	let d = `M ${fmt(points[0][0])} ${fmt(points[0][1])}`;
	for (let index = 0; index < points.length - 1; index += 1) {
		const p0 = points[index - 1] || points[index];
		const p1 = points[index];
		const p2 = points[index + 1];
		const p3 = points[index + 2] || p2;
		const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
		const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
		d += ` C ${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(p2[0])} ${fmt(p2[1])}`;
	}
	return closed ? `${d} Z` : d;
}

function renderShapeNode(node, style, ctx) {
	const geo = shapePath(node.shape, node.w, node.h);
	const fill = style.fill || '#ffffff';
	const baseAttrs = strokeAttrs(style, fill);
	const attrs = geo.dash ? `${baseAttrs} stroke-dasharray="4 3"` : baseAttrs;
	const shapeMarkup =
		geo.kind === 'ellipse'
			? `<ellipse cx="${fmt(geo.cx)}" cy="${fmt(geo.cy)}" rx="${fmt(geo.rx)}" ry="${fmt(geo.ry)}" ${attrs}/>`
			: geo.d ? `<path d="${geo.d}" ${attrs}/>` : '';
	const lineAttrs = strokeAttrs(style, 'none');
	const lineMarkup = (geo.lines || []).map(d => `<path d="${d}" ${lineAttrs}/>`).join('');
	return `${shapeMarkup}${lineMarkup}${nodeTextMarkup(node, style, ctx)}`;
}

function renderTextNode(node, style, ctx) {
	return nodeTextMarkup(node, style, ctx, { x: 0, y: 0, w: node.w, h: node.h, padX: 4, padY: 4 });
}

function renderStickyNode(node, style, ctx) {
	const fill = style.fill && style.fill !== '#ffffff' ? style.fill : '#fff3b0';
	const fold = Math.min(18, node.w / 5, node.h / 5);
	const attrs = strokeAttrs(style, fill);
	return `<path d="M 0 0 H ${fmt(node.w)} V ${fmt(node.h)} H 0 Z" ${attrs}/><path d="M 0 0 L ${fmt(fold)} 0 L 0 ${fmt(fold)} Z" fill="rgba(0,0,0,0.08)" stroke="rgba(0,0,0,0.12)" stroke-width="1"/>${nodeTextMarkup(
		node,
		style,
		ctx,
		{ padX: 14, padY: 14 }
	)}`;
}

function renderImageNode(node, style, ctx) {
	const clipId = `clip-${safeId(node.id)}`;
	const radius = Math.max(0, Number(style.radius) || 0);
	const source = String(node.src || '');
	const clip = `<clipPath id="${clipId}"><rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" rx="${fmt(radius)}"/></clipPath>`;
	if (!source) {
		return `${clip}<rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" rx="${fmt(radius)}" fill="#f2f3f5" stroke="#dee0e3"/><text x="${fmt(node.w / 2)}" y="${fmt(node.h / 2 + 4)}" text-anchor="middle" font-size="12" fill="#8f959e">图片</text>`;
	}
	const fit = style.fit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice';
	return `${clip}<image href="${escapeXml(source)}" x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" preserveAspectRatio="${fit}" clip-path="url(#${clipId})"/>`;
}

function renderPenNode(node, style) {
	const d = polylinePath(node.points || [], false, true);
	if (!d) return '';
	const attrs = [
		`d="${d}"`,
		'fill="none"',
		`stroke="${escapeXml(style.stroke || '#1f2329')}"`,
		`stroke-width="${fmt(style.strokeWidth || 2)}"`,
		'stroke-linecap="round"',
		'stroke-linejoin="round"'
	];
	const dash = dashArray(style.strokeStyle);
	if (dash) attrs.push(`stroke-dasharray="${dash}"`);
	return `<path ${attrs.join(' ')}/>`;
}

function renderPathNode(node, style) {
	const d = polylinePath(node.points || [], !!node.closed, node.smooth !== false);
	if (!d) return '';
	const fill = node.closed ? style.fill || '#ffffff' : 'none';
	const attrs = [`d="${d}"`, `fill="${escapeXml(fill)}"`];
	if (style.stroke) attrs.push(`stroke="${escapeXml(style.stroke)}"`);
	if (Number(style.strokeWidth)) attrs.push(`stroke-width="${fmt(style.strokeWidth)}"`);
	attrs.push('stroke-linejoin="round"');
	const dash = dashArray(style.strokeStyle);
	if (dash) attrs.push(`stroke-dasharray="${dash}"`);
	return `<path ${attrs.join(' ')}/>`;
}

function renderGroupNode(node, style, ctx) {
	const rect = `<rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" rx="${fmt(
		Number(style.radius) || 6
	)}" fill="${escapeXml(style.fill === 'none' ? 'none' : style.fill || 'none')}" stroke="${escapeXml(
		style.stroke || '#9aa0a6'
	)}" stroke-width="${fmt(style.strokeWidth || 1.5)}" stroke-dasharray="6 4"/>`;
	const title = truncateText(String(node.text ?? ''), node.w - 16, 12, 600);
	const label = title
		? `<text x="8" y="${fmt(16)}" font-size="12" font-weight="600" fill="${escapeXml(ctx.text)}" opacity="0.75">${escapeXml(title)}</text>`
		: '';
	return `${rect}${label}`;
}

function renderLaneNode(node, style, ctx) {
	const fill = style.fill && style.fill !== '#ffffff' ? style.fill : ctx.dark ? '#23272e' : '#f7f8fa';
	const stroke = style.stroke || ctx.line;
	const barFill = ctx.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.035)';
	const title = truncateText(String(node.text ?? ''), node.orientation === 'vertical' ? node.h - 24 : node.w - 24, 13, 600);
	const base = `<rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${fmt(style.strokeWidth || 1)}" rx="${fmt(Number(style.radius) || 0)}"/>`;
	if (node.orientation === 'vertical') {
		return `${base}<rect x="0" y="0" width="32" height="${fmt(node.h)}" fill="${barFill}" stroke="${escapeXml(stroke)}" stroke-width="1"/><text transform="rotate(-90 16 ${fmt(node.h / 2)})" x="16" y="${fmt(node.h / 2)}" text-anchor="middle" font-size="13" font-weight="600" fill="${escapeXml(ctx.text)}">${escapeXml(title)}</text>`;
	}
	return `${base}<rect x="0" y="0" width="${fmt(node.w)}" height="32" fill="${barFill}" stroke="${escapeXml(stroke)}" stroke-width="1"/><text x="12" y="${fmt(21)}" font-size="13" font-weight="600" fill="${escapeXml(ctx.text)}">${escapeXml(title)}</text>`;
}

function renderMindmapNodeBox(node, style, ctx) {
	const radius = Number(style.radius) || 10;
	const fill = style.fill && style.fill !== '#ffffff' ? style.fill : ctx.dark ? '#262b33' : '#f7f8ff';
	const stroke = style.stroke || '#c7d2fe';
	return `<rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" rx="${fmt(radius)}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.5"/>${nodeTextMarkup(
		node,
		style,
		ctx,
		{ padX: 16, padY: 10 }
	)}<text x="${fmt(node.w - 8)}" y="${fmt(node.h - 6)}" text-anchor="end" font-size="10" fill="${escapeXml(ctx.text)}" opacity="0.5">双击进入</text>`;
}

function renderNode(node, ctx) {
	if (!node || node.hidden) return '';
	const style = node.style || {};
	const opacity = style.opacity === undefined ? 1 : Number(style.opacity);
	const shadow = style.shadow ? ' filter="url(#node-shadow)"' : '';
	let inner = '';
	switch (node.type) {
		case 'text':
			inner = renderTextNode(node, style, ctx);
			break;
		case 'sticky':
			inner = renderStickyNode(node, style, ctx);
			break;
		case 'image':
			inner = renderImageNode(node, style, ctx);
			break;
		case 'pen':
			inner = renderPenNode(node, style);
			break;
		case 'path':
			inner = renderPathNode(node, style);
			break;
		case 'group':
			inner = renderGroupNode(node, style, ctx);
			break;
		case 'lane':
			inner = renderLaneNode(node, style, ctx);
			break;
		case 'mindmap':
			inner = renderMindmapNodeBox(node, style, ctx);
			break;
		default:
			inner = renderShapeNode(node, style, ctx);
	}
	return `<g transform="${nodeTransform(node)}" opacity="${fmt(opacity)}"${shadow}>${inner}</g>`;
}

function markerDefs(colors) {
	const parts = [];
	colors.forEach((color, index) => {
		const fill = escapeXml(color);
		parts.push(
			`<marker id="arrow-${index}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="${fill}"/></marker>`
		);
		parts.push(
			`<marker id="openArrow-${index}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="${fill}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker>`
		);
		parts.push(
			`<marker id="dot-${index}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5"><circle cx="5" cy="5" r="3.2" fill="${fill}"/></marker>`
		);
		parts.push(
			`<marker id="diamond-${index}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7"><path d="M 5 0 L 10 5 L 5 10 L 0 5 Z" fill="${fill}"/></marker>`
		);
	});
	return parts.join('');
}

function baseDefs(ctx) {
	return `<defs>${markerDefs(ctx.markerColors)}<filter id="node-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000000" flood-opacity="0.14"/></filter><pattern id="grid-dots" width="${GRID_STEP}" height="${GRID_STEP}" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1" fill="${escapeXml(ctx.grid)}"/></pattern></defs>`;
}

function backgroundMarkup(ctx, width, height, options) {
	if (options.background === false) return '';
	const rect = `<rect x="0" y="0" width="${fmt(width)}" height="${fmt(height)}" fill="${escapeXml(ctx.canvas)}"/>`;
	if (options.exportMode) return rect;
	const doc = options.doc;
	const gridOn = doc?.background?.grid !== false;
	if (!gridOn) return rect;
	return `${rect}<rect x="0" y="0" width="${fmt(width)}" height="${fmt(height)}" fill="url(#grid-dots)"/>`;
}

function resolveCanvasSize(bounds, options, minWidth, minHeight) {
	const padding = Number.isFinite(options.padding) ? Number(options.padding) : 32;
	const explicitWidth = Number(options.width) > 0 ? Number(options.width) : 0;
	const explicitHeight = Number(options.height) > 0 ? Number(options.height) : 0;
	const width = Math.max(explicitWidth, Math.ceil((bounds.w || 0) + padding * 2), minWidth);
	const height = Math.max(explicitHeight, Math.ceil((bounds.h || 0) + padding * 2), minHeight);
	return { width, height, padding };
}

function renderEdgeMarkup(doc, ctx) {
	const labels = [];
	let markup = '';
	for (const edge of doc.edges || []) {
		if (!edge) continue;
		const fromNode = (doc.nodes || []).find(node => node.id === edge?.from?.nodeId);
		const toNode = (doc.nodes || []).find(node => node.id === edge?.to?.nodeId);
		if (!fromNode || !toNode || fromNode.hidden || toNode.hidden) continue;
		const geometry = buildEdgeGeometry(doc, edge);
		if (!geometry.d) continue;
		const style = edge.style || {};
		const color = style.stroke || '#646a73';
		const colorIndex = ctx.markerColorIndex.get(color) ?? 0;
		const attrs = [
			`d="${geometry.d}"`,
			'fill="none"',
			`stroke="${escapeXml(color)}"`,
			`stroke-width="${fmt(style.strokeWidth || 1.5)}"`,
			'stroke-linecap="round"',
			'stroke-linejoin="round"'
		];
		const dash = dashArray(style.strokeStyle);
		if (dash) attrs.push(`stroke-dasharray="${dash}"`);
		if (edge.arrowStart && edge.arrowStart !== 'none') {
			attrs.push(`marker-start="url(#${edge.arrowStart}-${colorIndex})"`);
		}
		if (edge.arrowEnd && edge.arrowEnd !== 'none') {
			attrs.push(`marker-end="url(#${edge.arrowEnd}-${colorIndex})"`);
		}
		markup += `<path ${attrs.join(' ')}/>`;
		if (edge.label) labels.push({ x: geometry.label.x, y: geometry.label.y, text: edge.label, color });
	}
	return { markup, labels };
}

function renderEdgeLabels(labels, ctx) {
	return labels
		.map(label => {
			const width = measureText(label.text, 12, 400) + 10;
			const height = 18;
			const x = label.x - width / 2;
			const y = label.y - height / 2;
			return `<g><rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(width)}" height="${fmt(height)}" rx="3" fill="${escapeXml(ctx.canvas)}" opacity="0.92"/><text x="${fmt(label.x)}" y="${fmt(label.y + 4)}" text-anchor="middle" font-size="12" fill="${escapeXml(ctx.text)}">${escapeXml(label.text)}</text></g>`;
		})
		.join('');
}

export function canvasThemeColors(kind, doc, dark = false) {
	if (kind === 'mindmap') {
		const theme = MINDMAP_THEMES[doc?.theme] || MINDMAP_THEMES.default;
		const canvas = dark ? MINDMAP_THEMES.dark.canvas : theme.canvas;
		const light = isLightColor(canvas);
		return {
			canvas,
			grid: light ? '#e5e6eb' : '#3a4048',
			text: light ? '#1f2329' : '#e6e8eb',
			line: theme.line
		};
	}
	const palette = BOARD_THEME[dark ? 'dark' : 'light'];
	return { ...palette };
}

function renderScene(kind, doc, options = {}) {
	const normalizedOptions = {
		dark: !!options.dark,
		background: options.background !== false,
		padding: Number.isFinite(options.padding) ? options.padding : 32,
		width: options.width,
		height: options.height,
		exportMode: !!options.exportMode,
		doc
	};
	const dark = normalizedOptions.dark;
	const colors = canvasThemeColors(kind, doc, dark);
	const ctx = {
		dark,
		canvas: colors.canvas,
		grid: colors.grid,
		text: colors.text,
		line: colors.line,
		markerColors: [],
		markerColorIndex: new Map()
	};
	const colorsSeen = new Set();
	for (const edge of doc?.edges || []) {
		const color = edge?.style?.stroke || '#646a73';
		if (!colorsSeen.has(color)) {
			colorsSeen.add(color);
			ctx.markerColorIndex.set(color, ctx.markerColors.length);
			ctx.markerColors.push(color);
		}
	}
	if (!ctx.markerColors.length) {
		ctx.markerColors.push('#646a73');
		ctx.markerColorIndex.set('#646a73', 0);
	}
	const bounds = getNodesBounds(doc?.nodes || []);
	const { width, height, padding } = resolveCanvasSize(bounds, normalizedOptions, 320, 240);
	const tx = padding - (bounds.x || 0);
	const ty = padding - (bounds.y || 0);
	const nodes = (doc?.nodes || []).filter(node => node && !node.hidden);
	const lanes = nodes.filter(node => node.type === 'lane').sort((a, b) => (a.z || 0) - (b.z || 0));
	const groups = nodes.filter(node => node.type === 'group').sort((a, b) => (a.z || 0) - (b.z || 0));
	const rest = nodes.filter(node => node.type !== 'lane' && node.type !== 'group').sort((a, b) => (a.z || 0) - (b.z || 0));
	const edgeResult = renderEdgeMarkup(doc || {}, ctx);
	const body = [
		...lanes.map(node => renderNode(node, ctx)),
		...groups.map(node => renderNode(node, ctx)),
		edgeResult.markup,
		...rest.map(node => renderNode(node, ctx)),
		renderEdgeLabels(edgeResult.labels, ctx)
	].join('');
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}" font-family="${FONT_FAMILY}">${baseDefs(ctx)}${backgroundMarkup(ctx, width, height, normalizedOptions)}<g transform="translate(${fmt(tx)} ${fmt(ty)})">${body}</g></svg>`;
	return { svg, width, height, viewBox: `0 0 ${fmt(width)} ${fmt(height)}`, bounds };
}

function curveEdgePath(from, to, lineStyle) {
	if (lineStyle === 'straight') return `M ${fmt(from.x)} ${fmt(from.y)} L ${fmt(to.x)} ${fmt(to.y)}`;
	if (lineStyle === 'elbow') {
		const midX = (from.x + to.x) / 2;
		return `M ${fmt(from.x)} ${fmt(from.y)} L ${fmt(midX)} ${fmt(from.y)} L ${fmt(midX)} ${fmt(to.y)} L ${fmt(to.x)} ${fmt(to.y)}`;
	}
	const midX = from.x + (to.x - from.x) / 2;
	return `M ${fmt(from.x)} ${fmt(from.y)} C ${fmt(midX)} ${fmt(from.y)} ${fmt(midX)} ${fmt(to.y)} ${fmt(to.x)} ${fmt(to.y)}`;
}

function renderMindmapScene(doc, options = {}) {
	const dark = !!options.dark;
	const theme = MINDMAP_THEMES[doc?.theme] || MINDMAP_THEMES.default;
	const colors = canvasThemeColors('mindmap', doc, dark);
	const layout = layoutMindmap(doc || {});
	const bounds = layout.bounds;
	const normalizedOptions = {
		dark,
		background: options.background !== false,
		padding: Number.isFinite(options.padding) ? options.padding : 32,
		width: options.width,
		height: options.height,
		exportMode: !!options.exportMode,
		doc
	};
	const { width, height, padding } = resolveCanvasSize(bounds, normalizedOptions, 320, 240);
	const tx = padding - (bounds.x || 0);
	const ty = padding - (bounds.y || 0);
	const ctx = {
		dark,
		canvas: colors.canvas,
		grid: colors.grid,
		text: colors.text,
		line: colors.line,
		markerColors: [],
		markerColorIndex: new Map()
	};
	const levelById = new Map(layout.nodes.map(item => [item.id, item.level]));
	const edges = layout.edges
		.map(edge => {
			const level = levelById.get(edge.childId) ?? 1;
			const palette = theme.levelColors;
			const color = palette[level % palette.length] || theme.line;
			const d = curveEdgePath(edge.from, edge.to, doc?.lineStyle || 'curve');
			return `<path d="${d}" fill="none" stroke="${escapeXml(color)}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
		})
		.join('');
	const nodes = layout.nodes
		.map(item => {
			const node = item.node;
			const style = node.style || {};
			const isRoot = item.level === 0;
			const size = mindmapNodeSize(node, { root: isRoot });
			const palette = theme.levelColors;
			const branchColor = palette[item.level % palette.length] || theme.line;
			const fill = style.fill || (isRoot ? theme.rootFill : dark ? '#262b33' : '#ffffff');
			const stroke = style.stroke || (isRoot ? theme.rootFill : branchColor);
			const color = style.color || (isRoot ? theme.rootColor : colors.text);
			const fontSize = style.fontSize || size.fontSize;
			const fontWeight = style.bold || isRoot ? 600 : 400;
			const shape = style.shape || 'roundRect';
			const x = item.x;
			const y = item.y;
			const w = item.w;
			const h = item.h;
			let shapeMarkup;
			if (shape === 'ellipse') {
				shapeMarkup = `<ellipse cx="${fmt(w / 2)}" cy="${fmt(h / 2)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.6"/>`;
			} else if (shape === 'diamond') {
				shapeMarkup = `<path d="M ${fmt(w / 2)} 0 L ${fmt(w)} ${fmt(h / 2)} L ${fmt(w / 2)} ${fmt(h)} L 0 ${fmt(h / 2)} Z" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.6"/>`;
			} else if (shape === 'underline') {
				shapeMarkup = `<path d="M 0 ${fmt(h)} H ${fmt(w)}" stroke="${escapeXml(stroke)}" stroke-width="2" fill="none"/>`;
			} else {
				const radius = shape === 'rect' ? 2 : 8;
				shapeMarkup = `<rect x="0" y="0" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(radius)}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.6"/>`;
			}
			const icons = (node.icons || []).join(' ');
			const displayText = icons ? `${icons} ${node.text || ''}`.trim() : String(node.text || '');
			const imageMarkup = node.image
				? `<image href="${escapeXml(node.image)}" x="6" y="${fmt((h - 24) / 2)}" width="24" height="24" preserveAspectRatio="xMidYMid slice"/>`
				: '';
			const textPadLeft = node.image ? 34 : 12;
			const lines = splitTextLines(displayText, Math.max(24, w - textPadLeft - 12), fontSize, fontWeight);
			const textMarkup = textBlock(lines, {
				x: 0,
				y: 0,
				w,
				h,
				fontSize,
				fontWeight,
				fontStyle: style.italic ? 'italic' : 'normal',
				color,
				align: node.image ? 'left' : 'center',
				valign: 'middle',
				padX: textPadLeft,
				padY: 8
			});
			const note = node.note
				? `<circle cx="${fmt(w - 7)}" cy="7" r="3" fill="#ff7d00"/>`
				: '';
			const badge =
				node.collapsed && (node.children || []).length
					? `<g><circle cx="${fmt(w - 2)}" cy="${fmt(h / 2)}" r="9" fill="${escapeXml(branchColor)}"/><text x="${fmt(w - 2)}" y="${fmt(h / 2 + 3.5)}" text-anchor="middle" font-size="10" fill="#ffffff">${(node.children || []).length}</text></g>`
					: '';
			return `<g transform="translate(${fmt(x)} ${fmt(y)})">${shapeMarkup}${imageMarkup}${textMarkup}${note}${badge}</g>`;
		})
		.join('');
	const body = `${edges}${nodes}`;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}" font-family="${FONT_FAMILY}"><defs><pattern id="grid-dots" width="${GRID_STEP}" height="${GRID_STEP}" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1" fill="${escapeXml(colors.grid)}"/></pattern></defs>${backgroundMarkup(ctx, width, height, normalizedOptions)}<g transform="translate(${fmt(tx)} ${fmt(ty)})">${body}</g></svg>`;
	return { svg, width, height, viewBox: `0 0 ${fmt(width)} ${fmt(height)}`, bounds };
}

export function renderBoardSvg(doc, options = {}) {
	return renderScene('board', doc, options);
}

export function renderFlowchartSvg(doc, options = {}) {
	return renderScene('flowchart', doc, options);
}

export function renderMindmapSvg(doc, options = {}) {
	return renderMindmapScene(doc, options);
}

export function renderCanvasSvg(kind, doc, options = {}) {
	if (kind === 'mindmap') return renderMindmapSvg(doc, options);
	if (kind === 'flowchart') return renderFlowchartSvg(doc, options);
	return renderBoardSvg(doc, options);
}

export function svgToDataUrl(svg) {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(String(svg || ''))}`;
}
