// 导出 SVG / PNG / PDF 与复制 PNG 到剪贴板，浏览器运行时防护。

import { findMindNode } from './mindmap.js';
import { renderCanvasSvg, svgToDataUrl } from './render.js';

export function sanitizeFileName(name) {
	const cleaned = String(name ?? '')
		.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
		.replace(/\s+/g, ' ')
		.replace(/^\.+/, '')
		.trim()
		.slice(0, 80);
	return cleaned || '画布';
}

function requireDocument() {
	if (typeof document === 'undefined') throw new Error('当前环境不支持文件导出');
}

function triggerDownload(blob, filename) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImage(url) {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error('导出图片失败，请检查画布中的图片资源'));
		image.src = url;
	});
}

async function renderPngBlob(kind, doc, options = {}) {
	const scale = Number(options.scale) > 0 ? Number(options.scale) : 2;
	const transparent = !!options.transparent;
	const rendered = renderCanvasSvg(kind, doc, { exportMode: true, background: !transparent });
	const width = Math.max(1, Math.round(rendered.width * scale));
	const height = Math.max(1, Math.round(rendered.height * scale));
	const image = await loadImage(svgToDataUrl(rendered.svg));
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('当前环境不支持导出图片');
	context.drawImage(image, 0, 0, width, height);
	return new Promise((resolve, reject) => {
		try {
			canvas.toBlob(blob => {
				if (blob) resolve(blob);
				else reject(new Error('导出图片失败'));
			}, 'image/png');
		} catch (error) {
			reject(new Error('画布包含跨域图片，无法导出，请移除后重试'));
		}
	});
}

export function downloadCanvasSvg(kind, doc, filename) {
	requireDocument();
	const rendered = renderCanvasSvg(kind, doc, { exportMode: true });
	const blob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
	const name = sanitizeFileName(filename || doc?.title || '画布');
	triggerDownload(blob, `${name}.svg`);
	return true;
}

export async function downloadCanvasPng(kind, doc, options = {}) {
	requireDocument();
	const scale = Number(options.scale) > 0 ? Number(options.scale) : 2;
	const blob = await renderPngBlob(kind, doc, {
		scale,
		transparent: !!options.transparent
	});
	const name = sanitizeFileName(options.filename || doc?.title || '画布');
	triggerDownload(blob, `${name}.png`);
	return true;
}

export async function copyCanvasPng(kind, doc, options = {}) {
	try {
		if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
			return false;
		}
		const blob = await renderPngBlob(kind, doc, { scale: options.scale, transparent: false });
		await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
		return true;
	} catch (error) {
		return false;
	}
}

function cloneDocValue(value) {
	return JSON.parse(JSON.stringify(value));
}

// 选中导出：按节点 id 收集节点及其子节点，保留两端都在范围内的连线。
function buildSelectionDoc(kind, doc, nodeIds, edgeIds) {
	if (!doc) return null;
	const ids = (Array.isArray(nodeIds) ? nodeIds : []).map(String);
	const selectedEdges = new Set((Array.isArray(edgeIds) ? edgeIds : []).map(String));
	if (kind === 'mindmap') {
		const root = ids.length ? findMindNode(doc.root, ids[0]) : null;
		if (!root) return null;
		const nextRoot = cloneDocValue(root);
		const validIds = new Set();
		const walk = node => {
			if (!node) return;
			validIds.add(node.id);
			for (const child of node.children || []) walk(child);
		};
		walk(nextRoot);
		const next = cloneDocValue(doc);
		next.root = nextRoot;
		next.relationships = (doc.relationships || []).filter(
			item => validIds.has(item?.fromId) && validIds.has(item?.toId)
		);
		next.summaries = (doc.summaries || []).filter(
			item => Array.isArray(item?.nodeIds) && item.nodeIds.length && item.nodeIds.every(id => validIds.has(id))
		);
		next.floating = (doc.floating || []).filter(item => validIds.has(item?.id));
		return next;
	}
	const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
	const byId = new Map();
	for (const node of nodes) {
		if (node) byId.set(node.id, node);
	}
	const selected = new Set(ids);
	for (const edge of doc.edges || []) {
		if (!selectedEdges.has(edge?.id)) continue;
		if (edge?.from?.nodeId) selected.add(edge.from.nodeId);
		if (edge?.to?.nodeId) selected.add(edge.to.nodeId);
	}
	const isIncluded = node => {
		let current = node;
		while (current) {
			if (selected.has(current.id)) return true;
			current = current.parentId ? byId.get(current.parentId) : null;
		}
		return false;
	};
	const included = new Set();
	for (const node of nodes) {
		if (node && !node.hidden && isIncluded(node)) included.add(node.id);
	}
	if (!included.size) return null;
	const next = cloneDocValue(doc);
	next.nodes = cloneDocValue(nodes.filter(node => included.has(node.id)));
	next.edges = cloneDocValue(
		(doc.edges || []).filter(edge => included.has(edge?.from?.nodeId) && included.has(edge?.to?.nodeId))
	);
	return next;
}

function escapeHtml(value) {
	const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
	return String(value ?? '').replace(/[&<>"']/g, char => entities[char]);
}

// 单页打印文档：页面尺寸与 SVG 画布等比，过大时压到浏览器打印上限内，避免裁切。
const MAX_PAGE_PX = 19200;
function buildPdfPrintHtml(rendered, options = {}) {
	const width = Math.max(1, Math.round(Number(rendered?.width) || 1));
	const height = Math.max(1, Math.round(Number(rendered?.height) || 1));
	const pageScale = Math.min(1, MAX_PAGE_PX / Math.max(width, height));
	const pageWidth = Math.max(1, Math.round(width * pageScale));
	const pageHeight = Math.max(1, Math.round(height * pageScale));
	const title = escapeHtml(sanitizeFileName(options.title || '画布'));
	const style = `@page { size: ${pageWidth}px ${pageHeight}px; margin: 0; } html, body { margin: 0; padding: 0; width: ${pageWidth}px; height: ${pageHeight}px; overflow: hidden; background: transparent; -webkit-print-color-adjust: exact; print-color-adjust: exact; } svg { display: block; width: ${pageWidth}px; height: ${pageHeight}px; }`;
	return `<!doctype html><html><head><meta charset="utf-8"/><title>${title}</title><style>${style}</style></head><body>${rendered.svg}</body></html>`;
}

// 等待字体与 SVG 内的图片解码完成，超时后继续打印，避免死等。
function waitForWindowAssets(win, timeoutMs = 5000) {
	const tasks = [];
	try {
		const doc = win?.document;
		if (!doc) return Promise.resolve();
		if (doc.fonts?.ready) tasks.push(doc.fonts.ready.catch(() => {}));
		for (const image of Array.from(doc.querySelectorAll('image'))) {
			const href = image.getAttribute('href') || image.getAttribute('xlink:href') || '';
			if (!href) continue;
			tasks.push(
				new Promise(resolve => {
					const probe = new Image();
					probe.onload = () => resolve();
					probe.onerror = () => resolve();
					probe.src = href;
				})
			);
		}
	} catch (error) {
		return Promise.resolve();
	}
	const timer = new Promise(resolve => setTimeout(resolve, timeoutMs));
	return Promise.race([Promise.all(tasks), timer]);
}

function printHtmlViaIframe(html, width, height) {
	return new Promise((resolve, reject) => {
		const iframe = document.createElement('iframe');
		iframe.setAttribute('aria-hidden', 'true');
		iframe.tabIndex = -1;
		iframe.style.cssText = `position:fixed;left:${-Math.max(width, 1) - 40}px;top:0;width:${width}px;height:${height}px;border:0;opacity:0;pointer-events:none;`;
		const timer = setTimeout(() => {
			iframe.remove();
			reject(new Error('PDF 导出超时，请重试'));
		}, 15000);
		iframe.addEventListener(
			'load',
			async () => {
				clearTimeout(timer);
				const win = iframe.contentWindow;
				try {
					await waitForWindowAssets(win);
					if (!win || typeof win.print !== 'function') throw new Error('当前浏览器不支持内嵌打印');
					win.focus();
					win.print();
					// 部分浏览器打印对话框不阻塞脚本，延迟移除，避免打印内容丢失。
					setTimeout(() => iframe.remove(), 60000);
					resolve('iframe');
				} catch (error) {
					iframe.remove();
					reject(error);
				}
			},
			{ once: true }
		);
		document.body.appendChild(iframe);
		iframe.srcdoc = html;
	});
}

async function printHtmlViaWindow(html) {
	const win = window.open('', '_blank');
	if (!win) throw new Error('浏览器拦截了打印窗口，请允许弹窗后重试');
	win.document.open();
	win.document.write(html);
	win.document.close();
	try {
		await waitForWindowAssets(win);
		if (typeof win.print !== 'function') throw new Error('当前浏览器不支持打印导出');
		win.focus();
		win.print();
		return 'window';
	} catch (error) {
		try {
			win.close();
		} catch (closeError) {
			// 忽略关闭失败
		}
		throw error;
	}
}

// Safari / iOS 的 iframe 打印可能输出父页面，直接走新窗口打印。
function prefersWindowPrint() {
	if (typeof navigator === 'undefined') return false;
	const ua = String(navigator.userAgent || '');
	if (/iP(hone|ad|od)/i.test(ua)) return true;
	return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/i.test(ua);
}

// 导出 PDF：优先隐藏 iframe 打印，失败时回退到新窗口打印。
export async function downloadCanvasPdf(kind, doc, options = {}) {
	requireDocument();
	const targetDoc = options.selectionOnly ? buildSelectionDoc(kind, doc, options.selection, options.edges) : doc;
	if (!targetDoc) throw new Error('没有可导出的选中内容，请先选择');
	const rendered = renderCanvasSvg(kind, targetDoc, {
		exportMode: true,
		background: !options.transparent
	});
	const html = buildPdfPrintHtml(rendered, { title: options.filename || doc?.title || '画布' });
	const width = Math.max(1, Math.round(rendered.width));
	const height = Math.max(1, Math.round(rendered.height));
	if (prefersWindowPrint()) {
		try {
			return await printHtmlViaWindow(html);
		} catch {
			// 新窗口被拦截时再尝试 iframe 打印。
		}
	}
	try {
		return await printHtmlViaIframe(html, width, height);
	} catch (error) {
		try {
			return await printHtmlViaWindow(html);
		} catch (fallbackError) {
			throw new Error(fallbackError?.message || error?.message || 'PDF 导出失败');
		}
	}
}
