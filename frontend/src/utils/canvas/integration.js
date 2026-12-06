// 画布与 Markdown 的衔接：围栏代码块渲染、阅读态刷新与 Base64 传输。

import { CANVAS_LANGUAGES, canvasLabelOf, resolveCanvasKind } from './constants.js';
import { decodeCanvasDocument } from './codec.js';
import { renderCanvasSvg } from './render.js';

const CANVAS_FENCE_LANGUAGES = new Map(
	CANVAS_LANGUAGES.map(item => [item.language, item.kind])
);

function escapeHtml(value) {
	return String(value ?? '').replace(/[&<>"']/g, char => {
		if (char === '&') return '&amp;';
		if (char === '<') return '&lt;';
		if (char === '>') return '&gt;';
		if (char === '"') return '&quot;';
		return '&#39;';
	});
}

// UTF-8 安全的 Base64 编码，分块拼接避免大文档触发参数上限。
export function encodeBase64(value) {
	const text = String(value ?? '');
	if (!text) return '';
	if (typeof TextEncoder === 'undefined' || typeof btoa !== 'function') return '';
	try {
		const bytes = new TextEncoder().encode(text);
		const chunk = 0x8000;
		let binary = '';
		for (let index = 0; index < bytes.length; index += chunk) {
			binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
		}
		return btoa(binary);
	} catch {
		return '';
	}
}

export function decodeBase64(value) {
	const text = String(value ?? '');
	if (!text) return '';
	if (typeof atob !== 'function') throw new Error('当前环境不支持画布数据解码');
	let binary;
	try {
		binary = atob(text);
	} catch {
		throw new Error('画布数据解码失败');
	}
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	if (typeof TextDecoder === 'undefined') return binary;
	return new TextDecoder().decode(bytes);
}

// 与 CanvasPreview 保持一致的“空画布”判断。
function isEmptyDocument(kind, doc) {
	if (!doc) return true;
	if (kind === 'mindmap') {
		const root = doc.root;
		if (!root) return true;
		const children = root.children || [];
		return !children.length && (!root.text || root.text === '中心主题');
	}
	return !(doc.nodes || []).length;
}

export function canvasReadingLabel(kind) {
	return canvasLabelOf(kind);
}

// 解码并渲染画布，错误以中文文案返回，调用方决定展示方式。
export function renderCanvasBlock(kind, source, dark = false) {
	const resolved = resolveCanvasKind(kind);
	if (!resolved) return { svg: '', doc: null, error: '未知的画布类型' };
	const decoded = decodeCanvasDocument(resolved, typeof source === 'string' ? source : '');
	if (!decoded.ok) {
		return { svg: '', doc: null, error: decoded.error || '画布数据无法解析' };
	}
	if (isEmptyDocument(resolved, decoded.doc)) {
		return { svg: '', doc: decoded.doc, error: '' };
	}
	try {
		const rendered = renderCanvasSvg(resolved, decoded.doc, {
			dark: !!dark,
			background: true,
			exportMode: false
		});
		return { svg: rendered.svg, doc: decoded.doc, error: '' };
	} catch (error) {
		return { svg: '', doc: decoded.doc, error: `画布渲染失败：${error?.message || error}` };
	}
}

// 阅读态按 DOM 顺序重新渲染，主题切换时可直接重复调用。
export function refreshCanvasBlocks(root = document, dark = false) {
	const container =
		root && typeof root.querySelectorAll === 'function'
			? root
			: typeof document !== 'undefined'
				? document
				: null;
	if (!container) return;
	container.querySelectorAll('.ns-canvas').forEach(block => {
		if (block.classList.contains('is-empty')) return;
		const body = block.querySelector('.ns-canvas-body');
		if (!body) return;
		const kind = resolveCanvasKind(block.dataset.canvasKind || '');
		block.classList.remove('is-ready', 'is-error');
		if (!kind) {
			body.innerHTML = '<span class="ns-canvas-empty">未知的画布类型</span>';
			block.classList.add('is-error');
			return;
		}
		let source = '';
		try {
			source = decodeBase64(block.dataset.canvasSource || '');
		} catch (error) {
			body.innerHTML = `<span class="ns-canvas-error">${escapeHtml(error?.message || '画布数据解码失败')}</span>`;
			block.classList.add('is-error');
			return;
		}
		const result = renderCanvasBlock(kind, source, dark);
		if (result.error) {
			body.innerHTML = `<span class="ns-canvas-error">${escapeHtml(result.error)}</span>`;
			block.classList.add('is-error');
			return;
		}
		if (!result.svg) {
			body.innerHTML = `<span class="ns-canvas-empty">空${escapeHtml(canvasLabelOf(kind))}，回到编辑器点击「编辑」开始创作</span>`;
			block.classList.add('is-ready');
			return;
		}
		body.innerHTML = result.svg;
		block.classList.add('is-ready');
	});
}

// markdown-it 围栏规则：ns-board / ns-mindmap / ns-flowchart 输出画布容器。
export function canvasFencePlugin(md) {
	if (md.renderer.rules.fence?.nsCanvasWrapped) return md;
	const fence = md.renderer.rules.fence;
	const wrapped = function (tokens, index, options, env, self) {
		const token = tokens[index];
		const language = (token.info || '').trim().split(/\s+/)[0].toLowerCase();
		const kind = CANVAS_FENCE_LANGUAGES.get(language);
		if (!kind) return fence.call(md.renderer, tokens, index, options, env, self);
		const label = canvasReadingLabel(kind);
		const source = String(token.content || '').trim();
		if (!source) {
			return `<div class="ns-canvas is-empty" data-canvas-kind="${escapeHtml(kind)}"><div class="ns-canvas-body"><span class="ns-canvas-empty">空${escapeHtml(label)}，回到编辑器点击「编辑」开始创作</span></div></div>\n`;
		}
		const decoded = decodeCanvasDocument(kind, source);
		const encoded = encodeBase64(source);
		const title = escapeHtml(decoded.ok && decoded.doc?.title ? decoded.doc.title : label);
		return `<div class="ns-canvas" data-canvas-kind="${escapeHtml(kind)}" data-canvas-source="${escapeHtml(encoded)}" data-canvas-title="${title}"><div class="ns-canvas-bar"><span class="ns-canvas-kind"><i></i>${title}</span><span class="ns-canvas-actions"><button type="button" data-canvas-action="fit" title="适应画布">适应</button><button type="button" data-canvas-action="fullscreen" title="全屏查看">全屏</button></span></div><div class="ns-canvas-body"><span class="ns-canvas-loading">正在渲染${title}…</span></div></div>\n`;
	};
	wrapped.nsCanvasWrapped = true;
	md.renderer.rules.fence = wrapped;
	return md;
}
