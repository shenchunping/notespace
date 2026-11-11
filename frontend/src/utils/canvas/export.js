// 导出 SVG / PNG 与复制 PNG 到剪贴板，浏览器运行时防护。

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
