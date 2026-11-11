// 文本度量与换行工具，纯计算、不依赖浏览器。

const CJK_RE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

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

export function measureText(text, fontSize = 14, fontWeight = 400) {
	const content = String(text ?? '');
	const size = Number(fontSize) > 0 ? Number(fontSize) : 14;
	const weightFactor = Number(fontWeight) >= 600 ? 1.04 : 1;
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

export function splitTextLines(text, maxWidth = 240, fontSize = 14, fontWeight = 400) {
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
			if (measureText(line + token.text, fontSize, fontWeight) <= limit) {
				line += token.text;
				continue;
			}
			if (measureText(token.text, fontSize, fontWeight) > limit) {
				for (const ch of token.text) {
					if (line && measureText(line + ch, fontSize, fontWeight) > limit) pushLine();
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

export function escapeXml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export function textLinesHeight(lines, fontSize = 14) {
	const list = Array.isArray(lines) ? lines : [];
	return list.length * Number(fontSize || 14) * 1.4;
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
