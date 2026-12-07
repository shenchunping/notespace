// 将笔记中的画布块渲染为 PNG data URL，供支持视觉的模型按需读取。
import { decodeCanvasDocument } from "./canvas/codec.js";
import { renderCanvasSvg, svgToDataUrl } from "./canvas/render.js";

const CANVAS_FENCE = /```(ns-board|ns-mindmap|ns-flowchart)[^\n]*\n([\s\S]*?)```/g;
const MAX_EDGE = 2200;

function loadImage(url) {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error("画布预览图加载失败"));
		image.src = url;
	});
}

async function renderOne(kind, source, scale) {
	const decoded = decodeCanvasDocument(kind, source);
	if (!decoded.ok) throw new Error(decoded.error || "画布数据无法解析");
	const rendered = renderCanvasSvg(kind, decoded.doc, { exportMode: true, background: true });
	const width = Math.max(1, Math.round(rendered.width * scale));
	const height = Math.max(1, Math.round(rendered.height * scale));
	if (Math.max(width, height) > MAX_EDGE) {
		const ratio = MAX_EDGE / Math.max(width, height);
		return renderOneWithSize(rendered.svg, Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
	}
	return renderOneWithSize(rendered.svg, width, height);
}

async function renderOneWithSize(svg, width, height) {
	const image = await loadImage(svgToDataUrl(svg));
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("当前环境不支持画布预览图生成");
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, width, height);
	context.drawImage(image, 0, 0, width, height);
	return canvas.toDataURL("image/png");
}

export function listCanvasBlocks(markdown) {
	const blocks = [];
	const text = String(markdown || "");
	CANVAS_FENCE.lastIndex = 0;
	let match;
	while ((match = CANVAS_FENCE.exec(text))) {
		blocks.push({ kind: match[1].replace("ns-", ""), source: match[2] });
	}
	return blocks;
}

export async function collectCanvasImages(markdown, options = {}) {
	if (typeof document === "undefined") return [];
	const max = Math.max(0, Math.min(3, Number(options.max) || 2));
	const scale = Number(options.scale) > 0 ? Math.min(2, Number(options.scale)) : 1;
	const blocks = listCanvasBlocks(markdown).slice(0, max);
	const images = [];
	for (let index = 0; index < blocks.length; index += 1) {
		const block = blocks[index];
		try {
			const dataUrl = await renderOne(block.kind, block.source, scale);
			if (dataUrl && dataUrl.length < 4_000_000)
				images.push({ kind: block.kind, label: `${block.kind} 画布 ${index + 1}`, dataUrl });
		} catch {
			// 单张预览失败不影响文字上下文。
		}
	}
	return images;
}
