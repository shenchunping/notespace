// SVG 渲染：画板 / 流程图 / 思维导图。

import { BOARD_THEME, DEFAULT_BOARD_BACKGROUND, GRID_SIZE, MINDMAP_THEMES } from './constants.js';
import { getNodesBounds, rectsIntersect } from './geometry.js';
import { layoutMindmap, mindmapNodeSize } from './layout.js';
import { buildEdgeGeometry } from './route.js';
import { shapePath, shapeSupportsSections } from './shapes.js';
import {
	SHAPE_TEXT_PAD_X,
	SHAPE_TEXT_PAD_Y,
	SECTION_DIVIDER_GAP,
	escapeXml,
	lineHeightPx,
	measureText,
	sectionTextLayout,
	splitSectionText,
	splitTextLines,
	truncateText
} from './text.js';

const FONT_FAMILY = `-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif`;
const LIGHT_BACKGROUND_COLORS = ['#fafbfc', '#ffffff', '#f7f8fa'];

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
		fontFamily = '',
		underline = false,
		strikethrough = false,
		color = '#1f2329',
		align = 'center',
		valign = 'middle',
		padX = 8,
		padY = 8,
		lineHeight = 1.4,
		highlight = ''
	} = options;
	const lineBox = lineHeightPx(fontSize, lineHeight);
	const total = lines.length * lineBox;
	const contentTop =
		valign === 'top' ? y + padY : valign === 'bottom' ? y + h - padY - total : y + (h - total) / 2;
	const firstBaseline = contentTop + fontSize * 0.86;
	const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle';
	const tx = align === 'left' ? x + padX : align === 'right' ? x + w - padX : x + w / 2;
	const decoration = [underline ? 'underline' : '', strikethrough ? 'line-through' : ''].filter(Boolean).join(' ');
	const decorationAttr = decoration ? ` text-decoration="${decoration}"` : '';
	const familyAttr = fontFamily ? ` font-family="${escapeXml(fontFamily)}"` : '';
	const attrs = [
		`x="${fmt(tx)}"`,
		`y="${fmt(firstBaseline)}"`,
		`fill="${escapeXml(color)}"`,
		`font-size="${fmt(fontSize)}"`,
		`font-weight="${fmt(fontWeight)}"`,
		`text-anchor="${anchor}"`,
		fontStyle === 'italic' ? 'font-style="italic"' : '',
		decorationAttr,
		familyAttr
	]
		.filter(Boolean)
		.join(' ');
	const highlightColor = String(highlight || '').trim();
	const showHighlight = !!highlightColor && highlightColor !== 'transparent' && highlightColor !== 'none';
	const highlightHeight = Math.min(lineBox, fontSize * 1.2);
	// 高亮矩形逐行铺在文字下层，宽度取实际文本宽度，不改变布局占位。
	const highlightMarkup = showHighlight
		? lines
				.map((line, index) => {
					const text = String(line || '');
					if (!text) return '';
					const width = measureText(text, fontSize, fontWeight, fontFamily);
					const left = align === 'left' ? tx : align === 'right' ? tx - width : tx - width / 2;
					const top = contentTop + index * lineBox + Math.max(0, (lineBox - highlightHeight) / 2);
					return `<rect x="${fmt(left)}" y="${fmt(top)}" width="${fmt(width)}" height="${fmt(highlightHeight)}" fill="${escapeXml(highlightColor)}"/>`;
				})
				.join('')
		: '';
	// text-decoration / font-family 同时写在 text 与 tspan 上，兼容不同渲染器。
	const tspans = lines
		.map((line, index) => {
			const dy = index === 0 ? 0 : lineBox;
			return `<tspan x="${fmt(tx)}" dy="${fmt(dy)}"${decorationAttr}${familyAttr}>${escapeXml(line || ' ')}</tspan>`;
		})
		.join('');
	return `${highlightMarkup}<text ${attrs} xml:space="preserve">${tspans}</text>`;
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
	const fontFamily = String(style.fontFamily || '');
	const color = style.color || ctx.text;
	const lines = splitTextLines(
		String(node.text ?? ''),
		Math.max(16, (options.w ?? node.w) - (options.padX ?? 10) * 2),
		fontSize,
		fontWeight,
		fontFamily
	);
	return textBlock(lines, {
		x: options.x ?? 0,
		y: options.y ?? 0,
		w: options.w ?? node.w,
		h: options.h ?? node.h,
		fontSize,
		fontWeight,
		fontStyle: style.fontStyle,
		fontFamily,
		underline: !!style.underline,
		strikethrough: !!style.strikethrough,
		color,
		align: options.align || style.align,
		valign: options.valign || style.valign,
		padX: options.padX ?? 10,
		padY: options.padY ?? 10,
		lineHeight: style.lineHeight,
		highlight: style.highlight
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

// 分栏文本：按 --- 切段，按各段行数分配高度，并在段间绘制分隔线。
function sectionedTextMarkup(node, style, ctx, geo) {
	const fontSize = Number(style.fontSize) || 14;
	const fontWeight = Number(style.fontWeight) || 400;
	const fontFamily = String(style.fontFamily || '');
	const color = style.color || ctx.text;
	const maxWidth = Math.max(16, node.w - SHAPE_TEXT_PAD_X * 2);
	const layout = sectionTextLayout(node.text, maxWidth, fontSize, fontWeight, fontFamily, style.lineHeight);
	const natural = layout.heights;
	const contentNatural = natural.reduce((sum, value) => sum + value, 0) || 1;
	const totalGap = SECTION_DIVIDER_GAP * (natural.length - 1);
	const inner = Math.max(0, node.h - SHAPE_TEXT_PAD_Y * 2);
	const available = Math.max(0, inner - totalGap);
	const scale = available / contentNatural;
	const stroke = style.stroke && style.stroke !== 'none' ? style.stroke : ctx.line;
	const dividers = [];
	const texts = [];
	let cursor = SHAPE_TEXT_PAD_Y;
	for (let index = 0; index < layout.lines.length; index += 1) {
		const height = natural[index] * scale;
		texts.push(
			textBlock(layout.lines[index], {
				x: 0,
				y: cursor,
				w: node.w,
				h: height,
				fontSize,
				fontWeight,
				fontStyle: style.fontStyle,
				fontFamily,
				underline: !!style.underline,
				strikethrough: !!style.strikethrough,
				color,
				align: style.align,
				valign: style.valign,
				padX: SHAPE_TEXT_PAD_X,
				padY: 0,
				lineHeight: style.lineHeight,
				highlight: style.highlight
			})
		);
		cursor += height;
		if (index < layout.lines.length - 1) {
			const y = cursor + SECTION_DIVIDER_GAP / 2;
			dividers.push(
				`<path d="M 0 ${fmt(y)} H ${fmt(node.w)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="1"/>`
			);
			cursor += SECTION_DIVIDER_GAP;
		}
	}
	const clipId = `text-clip-${safeId(node.id)}`;
	const clip = geo.d ? `<clipPath id="${clipId}"><path d="${geo.d}"/></clipPath>` : '';
	const wrapper = geo.d ? ` clip-path="url(#${clipId})"` : '';
	return `${clip}<g${wrapper}>${dividers.join('')}${texts.join('')}</g>`;
}

function renderShapeNode(node, style, ctx) {
	const geo = shapePath(node.shape, node.w, node.h, style.radius);
	const fill = style.fill || '#ffffff';
	const baseAttrs = strokeAttrs(style, fill);
	const attrs = geo.dash ? `${baseAttrs} stroke-dasharray="4 3"` : baseAttrs;
	const shapeMarkup =
		geo.kind === 'ellipse'
			? `<ellipse cx="${fmt(geo.cx)}" cy="${fmt(geo.cy)}" rx="${fmt(geo.rx)}" ry="${fmt(geo.ry)}" ${attrs}/>`
			: geo.d ? `<path d="${geo.d}" ${attrs}/>` : '';
	// 部分形状需要实心部分（如状态初始圆），用描边色填充。
	const fillColor = style.stroke && style.stroke !== 'none' ? style.stroke : ctx.text;
	const fillMarkup = (geo.fills || [])
		.map(d => `<path d="${d}" fill="${escapeXml(fillColor)}" stroke="none"/>`)
		.join('');
	const sectioned = shapeSupportsSections(node.shape) && splitSectionText(node.text).length > 1;
	const lineAttrs = strokeAttrs(style, 'none');
	// 分栏时改用按内容生成的分隔线，避免与形状自带的内部线形成双线。
	const lineMarkup = sectioned ? '' : (geo.lines || []).map(d => `<path d="${d}" ${lineAttrs}/>`).join('');
	const textMarkup = sectioned ? sectionedTextMarkup(node, style, ctx, geo) : nodeTextMarkup(node, style, ctx);
	return `${shapeMarkup}${fillMarkup}${lineMarkup}${textMarkup}`;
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

function imageFitValue(style) {
	const fit = style?.imageFit || style?.fit;
	if (fit === 'contain') return 'xMidYMid meet';
	if (fit === 'stretch') return 'none';
	return 'xMidYMid slice';
}

// 裁剪窗口为 0~1 归一化比例；按比例放大图片元素并用节点矩形裁剪，等价于裁剪后重新填充。
function cropWindow(raw) {
	const source = raw && typeof raw === 'object' ? raw : {};
	const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
	const toNumber = (value, fallback) => {
		const parsed = Number(value);
		return Number.isFinite(parsed) ? parsed : fallback;
	};
	const x = clamp(toNumber(source.x, 0), 0, 0.99);
	const y = clamp(toNumber(source.y, 0), 0, 0.99);
	const w = clamp(toNumber(source.w, 1), 0.01, 1 - x);
	const h = clamp(toNumber(source.h, 1), 0.01, 1 - y);
	return { x, y, w, h };
}

// 翻转在裁剪与填充之后应用，镜像中心始终为节点矩形中心，不改变 x/y/w/h。
function imageFlipTransform(style, w, h) {
	const flipH = !!style.flipH;
	const flipV = !!style.flipV;
	if (!flipH && !flipV) return '';
	if (flipH && flipV) return `translate(${fmt(w)} ${fmt(h)}) scale(-1 -1)`;
	if (flipH) return `translate(${fmt(w)} 0) scale(-1 1)`;
	return `translate(0 ${fmt(h)}) scale(1 -1)`;
}

function renderImageNode(node, style, ctx) {
	const clipId = `clip-${safeId(node.id)}`;
	const radius = Math.max(0, Number(style.radius) || 0);
	const source = String(node.src || '');
	const clip = `<clipPath id="${clipId}"><rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" rx="${fmt(radius)}"/></clipPath>`;
	if (!source) {
		return `${clip}<rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" rx="${fmt(radius)}" fill="#f2f3f5" stroke="#dee0e3"/><text x="${fmt(node.w / 2)}" y="${fmt(node.h / 2 + 4)}" text-anchor="middle" font-size="12" fill="#8f959e">图片</text>`;
	}
	const crop = cropWindow(style.crop);
	const imageW = node.w / crop.w;
	const imageH = node.h / crop.h;
	const imageX = -crop.x * imageW;
	const imageY = -crop.y * imageH;
	const flip = imageFlipTransform(style, node.w, node.h);
	const transform = flip ? ` transform="${flip}"` : '';
	return `${clip}<image href="${escapeXml(source)}" x="${fmt(imageX)}" y="${fmt(imageY)}" width="${fmt(imageW)}" height="${fmt(imageH)}" preserveAspectRatio="${imageFitValue(style)}" clip-path="url(#${clipId})"${transform}/>`;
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

function renderSectionNode(node, style, ctx) {
	// 分区是无泳道头的容器：浅色半透明底、虚线边框，标题固定在左上角。
	const fill = style.fill && style.fill !== '#ffffff' ? style.fill : ctx.dark ? '#2a3038' : '#eef3ff';
	const stroke = style.stroke || (ctx.dark ? '#4a5260' : '#a9bde0');
	const radius = Number(style.radius) || 0;
	const fillOpacity = ctx.dark ? 0.5 : 0.55;
	const base = `<rect x="0" y="0" width="${fmt(node.w)}" height="${fmt(node.h)}" rx="${fmt(radius)}" fill="${escapeXml(fill)}" fill-opacity="${fmt(fillOpacity)}" stroke="${escapeXml(stroke)}" stroke-width="${fmt(style.strokeWidth || 1.5)}" stroke-dasharray="6 4"/>`;
	const title = truncateText(String(node.text ?? '').trim() || '分区', Math.max(40, node.w - 24), 13, 600);
	const label = `<text x="12" y="22" font-size="13" font-weight="600" fill="${escapeXml(ctx.text)}" opacity="0.72">${escapeXml(title)}</text>`;
	return `${base}${label}`;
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
		case 'section':
			inner = renderSectionNode(node, style, ctx);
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
	return `<defs>${markerDefs(ctx.markerColors)}<filter id="node-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000000" flood-opacity="0.14"/></filter></defs>`;
}

// 背景与网格：color 为底色，grid 为 dot/line/none，gridColor 为网格颜色。
function backgroundGridType(raw) {
	if (raw === 'dot' || raw === 'line' || raw === 'none') return raw;
	if (raw === false) return 'none';
	return 'dot';
}

function backgroundMarkup(ctx, width, height, options) {
	if (options.background === false) return '';
	const dark = !!options.dark;
	const hasBackground = options.doc?.background && typeof options.doc.background === 'object';
	const source = hasBackground ? options.doc.background : {};
	const rawColor = String(source.color || DEFAULT_BOARD_BACKGROUND.color);
	const canvasColor =
		!hasBackground || (dark && LIGHT_BACKGROUND_COLORS.includes(rawColor.toLowerCase())) ? ctx.canvas : rawColor;
	const rect = `<rect x="0" y="0" width="${fmt(width)}" height="${fmt(height)}" fill="${escapeXml(canvasColor)}"/>`;
	const gridType = backgroundGridType(source.grid);
	if (gridType === 'none') return rect;
	// 思维导图保持原有行为：导出时只保留纯色底。
	if (options.kind === 'mindmap' && options.exportMode) return rect;
	const rawGridColor = String(source.gridColor || DEFAULT_BOARD_BACKGROUND.gridColor);
	const gridColor =
		!hasBackground || (dark && rawGridColor.toLowerCase() === DEFAULT_BOARD_BACKGROUND.gridColor)
			? ctx.grid
			: rawGridColor;
	const offsetX = Number(options.offsetX) || 0;
	const offsetY = Number(options.offsetY) || 0;
	const patternId = gridType === 'line' ? 'ns-grid-line' : 'ns-grid-dot';
	const pattern =
		gridType === 'line'
			? `<pattern id="${patternId}" width="${GRID_SIZE}" height="${GRID_SIZE}" patternUnits="userSpaceOnUse" patternTransform="translate(${fmt(offsetX)} ${fmt(offsetY)})"><path d="M ${GRID_SIZE} 0 H 0 V ${GRID_SIZE}" fill="none" stroke="${escapeXml(gridColor)}" stroke-width="1"/></pattern>`
			: `<pattern id="${patternId}" width="${GRID_SIZE}" height="${GRID_SIZE}" patternUnits="userSpaceOnUse" patternTransform="translate(${fmt(offsetX)} ${fmt(offsetY)})"><circle cx="1.5" cy="1.5" r="1" fill="${escapeXml(gridColor)}"/></pattern>`;
	return `${rect}<defs>${pattern}</defs><rect x="0" y="0" width="${fmt(width)}" height="${fmt(height)}" fill="url(#${patternId})"/>`;
}

function resolveCanvasSize(bounds, options, minWidth, minHeight) {
	const padding = Number.isFinite(options.padding) ? Number(options.padding) : 32;
	const explicitWidth = Number(options.width) > 0 ? Number(options.width) : 0;
	const explicitHeight = Number(options.height) > 0 ? Number(options.height) : 0;
	const width = Math.max(explicitWidth, Math.ceil((bounds.w || 0) + padding * 2), minWidth);
	const height = Math.max(explicitHeight, Math.ceil((bounds.h || 0) + padding * 2), minHeight);
	return { width, height, padding };
}

const JUMP_RADIUS = 6;
const JUMP_CLEARANCE = 8;

function pointsBounds(points) {
	if (!points || !points.length) return { x: 0, y: 0, w: 0, h: 0 };
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const point of points) {
		minX = Math.min(minX, point.x);
		minY = Math.min(minY, point.y);
		maxX = Math.max(maxX, point.x);
		maxY = Math.max(maxY, point.y);
	}
	return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// 只有水平/垂直线段参与跳线判定，斜线与曲线保持原样。
function axisSegment(a, b) {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	if (Math.abs(dy) < 0.6 && Math.abs(dx) >= 0.6) {
		return { horizontal: true, a, b, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), y: a.y };
	}
	if (Math.abs(dx) < 0.6 && Math.abs(dy) >= 0.6) {
		return { horizontal: false, a, b, minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y), x: a.x };
	}
	return null;
}

function orthogonalSegments(points) {
	if (!Array.isArray(points) || points.length < 2) return null;
	const segments = [];
	for (let index = 0; index < points.length - 1; index += 1) {
		const segment = axisSegment(points[index], points[index + 1]);
		if (!segment) return null;
		segments.push(segment);
	}
	return segments;
}

function jumpCrossing(under, over) {
	let horizontal;
	let vertical;
	if (under.horizontal && !over.horizontal) {
		horizontal = under;
		vertical = over;
	} else if (!under.horizontal && over.horizontal) {
		horizontal = over;
		vertical = under;
	} else {
		return null;
	}
	const x = vertical.x;
	const y = horizontal.y;
	if (x <= horizontal.minX + JUMP_CLEARANCE || x >= horizontal.maxX - JUMP_CLEARANCE) return null;
	if (y <= vertical.minY + JUMP_CLEARANCE || y >= vertical.maxY - JUMP_CLEARANCE) return null;
	if (under.horizontal) {
		if (x <= under.minX + JUMP_CLEARANCE || x >= under.maxX - JUMP_CLEARANCE) return null;
	} else if (y <= under.minY + JUMP_CLEARANCE || y >= under.maxY - JUMP_CLEARANCE) {
		return null;
	}
	if (over.horizontal) {
		if (x <= over.minX + JUMP_CLEARANCE || x >= over.maxX - JUMP_CLEARANCE) return null;
	} else if (y <= over.minY + JUMP_CLEARANCE || y >= over.maxY - JUMP_CLEARANCE) {
		return null;
	}
	return { x, y };
}

// 后绘制的连线压在上方，被穿过的先前连线在交叉点留出跳线弧。
function collectEdgeJumps(under, over) {
	for (const underSegment of under.segments) {
		for (const overSegment of over.segments) {
			const crossing = jumpCrossing(underSegment, overSegment);
			if (!crossing) continue;
			const close = under.jumps.some(
				jump => Math.hypot(jump.x - crossing.x, jump.y - crossing.y) < JUMP_RADIUS * 3
			);
			if (close) continue;
			under.jumps.push({ ...crossing, horizontal: underSegment.horizontal });
		}
	}
}

function pointOnSegment(point, a, b) {
	if (Math.abs(a.y - b.y) < 0.6) {
		return (
			Math.abs(point.y - a.y) < 0.6 &&
			point.x > Math.min(a.x, b.x) &&
			point.x < Math.max(a.x, b.x)
		);
	}
	if (Math.abs(a.x - b.x) >= 0.6) return false;
	return (
		Math.abs(point.x - a.x) < 0.6 && point.y > Math.min(a.y, b.y) && point.y < Math.max(a.y, b.y)
	);
}

// 交叉点前后各留 JUMP_RADIUS 的缺口，缺口两端用一段小弧连接。
function jumpArcs(a, b, jumps) {
	const horizontal = Math.abs(a.y - b.y) < 0.6;
	const direction = horizontal ? Math.sign(b.x - a.x) || 1 : Math.sign(b.y - a.y) || 1;
	const sorted = jumps
		.slice()
		.sort((first, second) =>
			horizontal ? (first.x - second.x) * direction : (first.y - second.y) * direction
		);
	return sorted.map(jump => ({
		before: horizontal
			? { x: jump.x - direction * JUMP_RADIUS, y: jump.y }
			: { x: jump.x, y: jump.y - direction * JUMP_RADIUS },
		after: horizontal
			? { x: jump.x + direction * JUMP_RADIUS, y: jump.y }
			: { x: jump.x, y: jump.y + direction * JUMP_RADIUS },
		control: horizontal
			? { x: jump.x, y: jump.y - JUMP_RADIUS * 1.8 }
			: { x: jump.x + JUMP_RADIUS * 1.8, y: jump.y }
	}));
}

// 主路径在跳线处断开，弧线单独在全部连线之后绘制，避免被交叉连线盖住。
function linePathSkippingJumps(points, jumps) {
	if (!points.length) return '';
	if (points.length === 1) {
		return `M ${fmt(points[0].x)} ${fmt(points[0].y)} L ${fmt(points[0].x + 0.1)} ${fmt(points[0].y)}`;
	}
	let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
	for (let index = 0; index < points.length - 1; index += 1) {
		const a = points[index];
		const b = points[index + 1];
		const onSegment = jumps.filter(jump => pointOnSegment(jump, a, b));
		if (onSegment.length) {
			for (const arc of jumpArcs(a, b, onSegment)) {
				d += ` L ${fmt(arc.before.x)} ${fmt(arc.before.y)}`;
				d += ` M ${fmt(arc.after.x)} ${fmt(arc.after.y)}`;
			}
		}
		d += ` L ${fmt(b.x)} ${fmt(b.y)}`;
	}
	return d;
}

function jumpArcMarkup(item) {
	const points = item.geometry.points;
	let d = '';
	for (let index = 0; index < points.length - 1; index += 1) {
		const a = points[index];
		const b = points[index + 1];
		const onSegment = item.jumps.filter(jump => pointOnSegment(jump, a, b));
		if (!onSegment.length) continue;
		for (const arc of jumpArcs(a, b, onSegment)) {
			d += `M ${fmt(arc.before.x)} ${fmt(arc.before.y)} Q ${fmt(arc.control.x)} ${fmt(arc.control.y)} ${fmt(arc.after.x)} ${fmt(arc.after.y)}`;
		}
	}
	if (!d) return '';
	return `<path d="${d}" fill="none" stroke="${escapeXml(item.color)}" stroke-width="${fmt(item.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function renderEdgeMarkup(doc, ctx) {
	const items = [];
	for (const edge of doc.edges || []) {
		if (!edge) continue;
		const fromNode = (doc.nodes || []).find(node => node.id === edge?.from?.nodeId);
		const toNode = (doc.nodes || []).find(node => node.id === edge?.to?.nodeId);
		if (!fromNode || !toNode || fromNode.hidden || toNode.hidden) continue;
		const geometry = buildEdgeGeometry(doc, edge);
		if (!geometry.d) continue;
		const style = edge.style || {};
		const color = style.stroke || '#646a73';
		const strokeWidth = style.strokeWidth || 1.5;
		const colorIndex = ctx.markerColorIndex.get(color) ?? 0;
		const attrs = [
			'fill="none"',
			`stroke="${escapeXml(color)}"`,
			`stroke-width="${fmt(strokeWidth)}"`,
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
		const item = {
			edge,
			geometry,
			color,
			strokeWidth,
			attrs,
			bbox: pointsBounds(geometry.points),
			segments: edge.type === 'curve' ? null : orthogonalSegments(geometry.points),
			jumps: []
		};
		items.push(item);
	}
	for (let underIndex = 0; underIndex < items.length; underIndex += 1) {
		const under = items[underIndex];
		if (!under.segments) continue;
		for (let overIndex = underIndex + 1; overIndex < items.length; overIndex += 1) {
			const over = items[overIndex];
			if (!over.segments) continue;
			if (!rectsIntersect(under.bbox, over.bbox)) continue;
			collectEdgeJumps(under, over);
		}
	}
	const labels = [];
	let markup = '';
	for (const item of items) {
		const d = item.jumps.length ? linePathSkippingJumps(item.geometry.points, item.jumps) : item.geometry.d;
		markup += `<path d="${d}" ${item.attrs.join(' ')}/>`;
		if (item.edge.label) {
			labels.push({
				x: item.geometry.label.x,
				y: item.geometry.label.y,
				text: item.edge.label,
				color: item.color
			});
		}
	}
	for (const item of items) {
		if (item.jumps.length) markup += jumpArcMarkup(item);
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
	const sections = nodes.filter(node => node.type === 'section').sort((a, b) => (a.z || 0) - (b.z || 0));
	const lanes = nodes.filter(node => node.type === 'lane').sort((a, b) => (a.z || 0) - (b.z || 0));
	const groups = nodes.filter(node => node.type === 'group').sort((a, b) => (a.z || 0) - (b.z || 0));
	const rest = nodes
		.filter(node => node.type !== 'lane' && node.type !== 'group' && node.type !== 'section')
		.sort((a, b) => (a.z || 0) - (b.z || 0));
	const edgeResult = renderEdgeMarkup(doc || {}, ctx);
	const body = [
		...sections.map(node => renderNode(node, ctx)),
		...lanes.map(node => renderNode(node, ctx)),
		...groups.map(node => renderNode(node, ctx)),
		edgeResult.markup,
		...rest.map(node => renderNode(node, ctx)),
		renderEdgeLabels(edgeResult.labels, ctx)
	].join('');
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}" font-family="${FONT_FAMILY}">${baseDefs(ctx)}${backgroundMarkup(ctx, width, height, { ...normalizedOptions, kind, offsetX: tx, offsetY: ty })}<g transform="translate(${fmt(tx)} ${fmt(ty)})">${body}</g></svg>`;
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

const SUMMARY_BRACKET_GAP = 12;

// 概要括号：从引用主题外侧连到括号竖线，再由括号中点到概要节点。
function summaryBracketPath(summary, byId) {
	const items = (summary.nodeIds || []).map(id => byId.get(id)).filter(Boolean);
	if (!items.length) return '';
	const box = summary.box || { x: summary.x, y: summary.y, w: summary.w, h: summary.h };
	const midY = box.y + box.h / 2;
	const midX = box.x + box.w / 2;
	let d = '';
	if (summary.side === 'left') {
		const bx = box.x - SUMMARY_BRACKET_GAP;
		for (const item of items) d += `M ${fmt(item.x)} ${fmt(item.y + item.h / 2)} H ${fmt(bx)} `;
		d += `M ${fmt(bx)} ${fmt(box.y)} V ${fmt(box.y + box.h)} M ${fmt(bx)} ${fmt(midY)} H ${fmt(summary.x + summary.w)}`;
	} else if (summary.side === 'bottom') {
		const by = box.y + box.h + SUMMARY_BRACKET_GAP;
		for (const item of items) d += `M ${fmt(item.x + item.w / 2)} ${fmt(item.y + item.h)} V ${fmt(by)} `;
		d += `M ${fmt(box.x)} ${fmt(by)} H ${fmt(box.x + box.w)} M ${fmt(midX)} ${fmt(by)} V ${fmt(summary.y)}`;
	} else {
		const bx = box.x + box.w + SUMMARY_BRACKET_GAP;
		for (const item of items) d += `M ${fmt(item.x + item.w)} ${fmt(item.y + item.h / 2)} H ${fmt(bx)} `;
		d += `M ${fmt(bx)} ${fmt(box.y)} V ${fmt(box.y + box.h)} M ${fmt(bx)} ${fmt(midY)} H ${fmt(summary.x)}`;
	}
	return d.trim();
}

function mindSummaryMarkup(layout, ctx, dark) {
	const summaries = layout.summaries || [];
	if (!summaries.length) return '';
	const byId = new Map((layout.nodes || []).map(item => [item.id, item]));
	const stroke = dark ? 'rgba(255,255,255,0.36)' : 'rgba(100,106,115,0.5)';
	const fill = dark ? 'rgba(255,255,255,0.08)' : 'rgba(51,112,255,0.06)';
	return summaries
		.map(summary => {
			const bracket = summaryBracketPath(summary, byId);
			if (!bracket) return '';
			const lines = splitTextLines(String(summary.text || '概要'), Math.max(20, summary.w - 20), 13, 400, '');
			const text = textBlock(lines, {
				x: summary.x,
				y: summary.y,
				w: summary.w,
				h: summary.h,
				fontSize: 13,
				fontWeight: 400,
				color: ctx.text,
				align: 'center',
				valign: 'middle',
				padX: 10,
				padY: 6
			});
			return `<g><path d="${bracket}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="${fmt(summary.x)}" y="${fmt(summary.y)}" width="${fmt(summary.w)}" height="${fmt(summary.h)}" rx="8" fill="${fill}" stroke="${escapeXml(stroke)}" stroke-width="1.2"/><g opacity="0.88">${text}</g></g>`;
		})
		.join('');
}

// 从矩形中心朝目标点方向求与矩形边界的交点，作为关系线端点。
function rectEdgePoint(item, point) {
	const cx = item.x + item.w / 2;
	const cy = item.y + item.h / 2;
	const dx = point.x - cx;
	const dy = point.y - cy;
	if (!dx && !dy) return { x: cx, y: cy };
	const scale = Math.min(item.w / 2 / Math.max(Math.abs(dx), 1e-6), item.h / 2 / Math.max(Math.abs(dy), 1e-6));
	return { x: cx + dx * scale, y: cy + dy * scale };
}

function mindRelationshipMarkup(doc, layout, ctx, color) {
	const relationships = doc?.relationships || [];
	if (!relationships.length) return '';
	const byId = new Map((layout.nodes || []).map(item => [item.id, item]));
	let markup = '';
	const labels = [];
	for (const item of relationships) {
		const from = byId.get(item.fromId);
		const to = byId.get(item.toId);
		if (!from || !to) continue;
		const start = rectEdgePoint(from, { x: to.x + to.w / 2, y: to.y + to.h / 2 });
		const end = rectEdgePoint(to, { x: from.x + from.w / 2, y: from.y + from.h / 2 });
		const dx = end.x - start.x;
		const dy = end.y - start.y;
		const length = Math.hypot(dx, dy) || 1;
		const offset = Math.min(48, Math.max(18, length * 0.16));
		const nx = (-dy / length) * offset;
		const ny = (dx / length) * offset;
		const c1 = { x: start.x + dx * 0.25 + nx, y: start.y + dy * 0.25 + ny };
		const c2 = { x: start.x + dx * 0.75 + nx, y: start.y + dy * 0.75 + ny };
		const d = `M ${fmt(start.x)} ${fmt(start.y)} C ${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(end.x)} ${fmt(end.y)}`;
		markup += `<path d="${d}" fill="none" stroke="${escapeXml(color)}" stroke-width="1.4" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#mind-rel-arrow)"/>`;
		if (item.label) {
			labels.push({
				x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8,
				y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8,
				text: String(item.label)
			});
		}
	}
	const labelMarkup = labels
		.map(label => {
			const width = measureText(label.text, 12, 400) + 10;
			const height = 18;
			const x = label.x - width / 2;
			const y = label.y - height / 2;
			return `<g><rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(width)}" height="${fmt(height)}" rx="3" fill="${escapeXml(ctx.canvas)}" opacity="0.92"/><text x="${fmt(label.x)}" y="${fmt(label.y + 4)}" text-anchor="middle" font-size="12" fill="${escapeXml(ctx.text)}">${escapeXml(label.text)}</text></g>`;
		})
		.join('');
	return `${markup}${labelMarkup}`;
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
	const boundaries = (layout.boundaries || [])
		.map(boundary => {
			const pad = 12;
			return `<rect x="${fmt(boundary.x - pad)}" y="${fmt(boundary.y - pad)}" width="${fmt(boundary.w + pad * 2)}" height="${fmt(boundary.h + pad * 2)}" rx="12" fill="rgba(51,112,255,0.06)" stroke="rgba(51,112,255,0.45)" stroke-width="1.5" stroke-dasharray="6 4"/>`;
		})
		.join('');
	const summaries = mindSummaryMarkup(layout, ctx, dark);
	const relationshipColor = dark ? '#aab2bd' : '#646a73';
	const relationships = mindRelationshipMarkup(doc || {}, layout, ctx, relationshipColor);
	const nodes = layout.nodes
		.map(item => {
			const node = item.node;
			const style = node.style || {};
			const isRoot = item.level === 0 && !item.floating;
			const label = item.label || '';
			const size = mindmapNodeSize(node, { root: isRoot, prefix: label });
			const palette = theme.levelColors;
			const branchColor = palette[(item.floating ? 1 : item.level) % palette.length] || theme.line;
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
			const displayText = [label, icons, node.text].filter(Boolean).join(' ');
			const imageMarkup = node.image
				? `<image href="${escapeXml(node.image)}" x="6" y="${fmt((h - 24) / 2)}" width="24" height="24" preserveAspectRatio="xMidYMid slice"/>`
				: '';
			const textPadLeft = node.image ? 34 : 12;
			const lines = splitTextLines(displayText, Math.max(24, w - textPadLeft - 12), fontSize, fontWeight, style.fontFamily || '');
			const textMarkup = textBlock(lines, {
				x: 0,
				y: 0,
				w,
				h,
				fontSize,
				fontWeight,
				fontStyle: style.italic ? 'italic' : 'normal',
				fontFamily: style.fontFamily || '',
				underline: !!style.underline,
				strikethrough: !!style.strikethrough,
				color,
				align: node.image ? 'left' : 'center',
				valign: 'middle',
				padX: textPadLeft,
				padY: 8,
				lineHeight: style.lineHeight,
				highlight: style.highlight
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
	const body = `${boundaries}${summaries}${edges}${relationships}${nodes}`;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}" font-family="${FONT_FAMILY}"><defs><marker id="mind-rel-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="${escapeXml(relationshipColor)}"/></marker></defs>${backgroundMarkup(ctx, width, height, { ...normalizedOptions, kind: 'mindmap', offsetX: tx, offsetY: ty })}<g transform="translate(${fmt(tx)} ${fmt(ty)})">${body}</g></svg>`;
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
