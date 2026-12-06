// 文本度量与换行工具，纯计算、不依赖浏览器。

const CJK_RE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;
export const DEFAULT_LINE_HEIGHT = 1.4;

// 行高倍数限制在 1.0~3.0，缺省保持 1.4，旧文档渲染不变。
export function resolveLineHeight(lineHeight, fallback = DEFAULT_LINE_HEIGHT) {
	const value = Number(lineHeight);
	if (!Number.isFinite(value)) return fallback;
	return Math.min(3, Math.max(1, value));
}

// 行高像素沿用四舍五入，与历史 1.4 倍计算保持一致。
export function lineHeightPx(fontSize = 14, lineHeight = DEFAULT_LINE_HEIGHT) {
	const size = Number(fontSize) > 0 ? Number(fontSize) : 14;
	return Math.round(size * resolveLineHeight(lineHeight));
}

function charWidth(ch, fontSize, weightFactor) {
	if (!ch) return 0;
	if (/\s/.test(ch)) return fontSize * 0.3;
	if (CJK_RE.test(ch)) return fontSize * weightFactor;
	if (/[MW@%m]/.test(ch)) return fontSize * 0.86 * weightFactor;
	if (/[ilI.,:;!'|]/.test(ch)) return fontSize * 0.3 * weightFactor;
	if (/[A-Z]/.test(ch)) return fontSize * 0.66 * weightFactor;
	if (/[0-9]/.test(ch)) return fontSize * 0.55 * weightFactor;
	if (ch === '-' || ch === '_') return fontSize * 0.38 * weightFactor;
	return fontSize * 0.55 * weightFactor;
}

// 字体族只做轻微宽度修正，保证测量与渲染使用同一字体时换行一致。
function fontFactor(fontFamily) {
	const family = String(fontFamily || '').toLowerCase();
	if (!family) return 1;
	if (family.includes('mono') || family.includes('等宽')) return 1.08;
	if (family.includes('kai') || family.includes('楷')) return 1.03;
	return 1;
}

export function measureText(text, fontSize = 14, fontWeight = 400, fontFamily = '') {
	const content = String(text ?? '');
	const size = Number(fontSize) > 0 ? Number(fontSize) : 14;
	const weightFactor = (Number(fontWeight) >= 600 ? 1.04 : 1) * fontFactor(fontFamily);
	let width = 0;
	for (const ch of content) width += charWidth(ch, size, weightFactor);
	return width;
}

function tokenize(paragraph) {
	const tokens = [];
	let word = '';
	const flush = () => {
		if (word) {
			tokens.push({ type: 'word', text: word });
			word = '';
		}
	};
	for (const ch of paragraph) {
		if (CJK_RE.test(ch)) {
			flush();
			tokens.push({ type: 'cjk', text: ch });
		} else if (/\s/.test(ch)) {
			flush();
			tokens.push({ type: 'space', text: ch });
		} else {
			word += ch;
		}
	}
	flush();
	return tokens;
}

export function splitTextLines(text, maxWidth = 240, fontSize = 14, fontWeight = 400, fontFamily = '') {
	const content = String(text ?? '');
	const limit = Number(maxWidth) > 0 ? Number(maxWidth) : 240;
	const lines = [];
	const paragraphs = content.split('\n');
	for (const paragraph of paragraphs) {
		const tokens = tokenize(paragraph);
		if (!tokens.length) {
			lines.push('');
			continue;
		}
		let line = '';
		const pushLine = () => {
			lines.push(line.replace(/\s+$/, ''));
			line = '';
		};
		for (const token of tokens) {
			if (token.type === 'space') {
				if (line) line += ' ';
				continue;
			}
			if (measureText(line + token.text, fontSize, fontWeight, fontFamily) <= limit) {
				line += token.text;
				continue;
			}
			if (measureText(token.text, fontSize, fontWeight, fontFamily) > limit) {
				for (const ch of token.text) {
					if (line && measureText(line + ch, fontSize, fontWeight, fontFamily) > limit) pushLine();
					line += ch;
				}
				continue;
			}
			if (line) pushLine();
			line = token.text;
		}
		pushLine();
	}
	return lines.length ? lines : [''];
}

// ---------- 分栏文本 ----------
// 单独一行 --- 表示形状内的分区边界，用于 UML/ER 等分栏形状。
export const SECTION_DIVIDER = '---';
export const SHAPE_TEXT_PAD_X = 10;
export const SHAPE_TEXT_PAD_Y = 10;
export const SECTION_DIVIDER_GAP = 6;

export function splitSectionText(text) {
	const segments = [];
	let current = [];
	for (const line of String(text ?? '').split('\n')) {
		if (line.trim() === SECTION_DIVIDER) {
			segments.push(current);
			current = [];
			continue;
		}
		current.push(line);
	}
	segments.push(current);
	return segments;
}

// 供渲染与高度计算共用：每段换行结果、行高与自然高度。
export function sectionTextLayout(text, maxWidth, fontSize = 14, fontWeight = 400, fontFamily = '', lineHeight = DEFAULT_LINE_HEIGHT) {
	const size = Number(fontSize) > 0 ? Number(fontSize) : 14;
	const height = lineHeightPx(size, lineHeight);
	const segments = splitSectionText(text);
	const lines = segments.map(segment =>
		splitTextLines(segment.join('\n'), maxWidth, size, fontWeight, fontFamily)
	);
	const heights = lines.map(list => Math.max(1, list.length) * height);
	return { segments, lines, lineHeight: height, heights };
}

// 分栏形状所需最小高度；没有 --- 分隔时返回 0，保持旧文本行为。
export function sectionTextRequiredHeight(text, width, fontSize = 14, fontWeight = 400, fontFamily = '', lineHeight = DEFAULT_LINE_HEIGHT) {
	const maxWidth = Math.max(16, (Number(width) || 0) - SHAPE_TEXT_PAD_X * 2);
	const layout = sectionTextLayout(text, maxWidth, fontSize, fontWeight, fontFamily, lineHeight);
	if (layout.segments.length < 2) return 0;
	const content = layout.heights.reduce((sum, value) => sum + value, 0);
	return Math.ceil(content + (layout.segments.length - 1) * SECTION_DIVIDER_GAP + SHAPE_TEXT_PAD_Y * 2);
}

export function escapeXml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export function textLinesHeight(lines, fontSize = 14, lineHeight = DEFAULT_LINE_HEIGHT) {
	const list = Array.isArray(lines) ? lines : [];
	return list.length * lineHeightPx(fontSize, lineHeight);
}

export function truncateText(text, maxWidth, fontSize = 14, fontWeight = 400) {
	const content = String(text ?? '');
	const limit = Number(maxWidth) > 0 ? Number(maxWidth) : Infinity;
	if (measureText(content, fontSize, fontWeight) <= limit) return content;
	let out = '';
	for (const ch of content) {
		if (measureText(out + ch + '…', fontSize, fontWeight) > limit) break;
		out += ch;
	}
	return out ? `${out}…` : '…';
}
