/**
 * 将当前笔记预览导出为 Word (.docx) 文件。
 *
 * 工作流程：
 *   1. 定位页面中的 .preview-doc (预览态) 或回退到 .md-editor-preview
 *   2. 用 docx 库构建 Paragraph / Table 等块级元素
 *   3. 将段落内联元素 (strong / em / code / a / img) 转为对应 TextRun / ImageRun
 *   4. 异步处理图片（SVG 先栅格化，远程图片先下载）
 *   5. Packer.toBlob 生成 .docx 文件并触发下载
 */

export async function exportPreviewToWord({ title = "", updatedAt = "", wordCount = 0, todoStats = null } = {}) {
	const previewDoc = document.querySelector(".preview-doc");
	let previewEl = null;
	if (previewDoc) {
		previewEl = previewDoc.querySelector(".md-editor-preview");
	}
	if (!previewEl) {
		previewEl = document.querySelector(".md-editor-preview");
	}
	if (!previewEl) {
		return { ok: false, error: "请先切换到预览模式再导出 Word" };
	}

	try {
		const docx = await import("docx");

		const children = [];

		// 文档标题
		if (title?.trim()) {
			children.push(new docx.Paragraph({ heading: docx.HeadingLevel.HEADING_1, spacing: { after: 120 }, children: [new docx.TextRun({ text: title.trim(), bold: true, size: 44 })] }));
		}

		// 元信息
		const metaParts = [];
		if (updatedAt) metaParts.push(updatedAt);
		if (wordCount) metaParts.push(`${wordCount} 字`);
		if (todoStats?.total) metaParts.push(`待办 ${todoStats.checked || 0} / ${todoStats.total}`);
		if (metaParts.length > 0) {
			children.push(new docx.Paragraph({ spacing: { after: 200 }, children: [new docx.TextRun({ text: metaParts.join(" · "), italics: true, color: "888888", size: 20 })] }));
		}

		// 解析预览 DOM
		const blocks = await parseBlocks(previewEl, docx);
		for (const b of blocks) children.push(b);

		const doc = new docx.Document({
			styles: {
				default: {
					document: {
						run: { font: "Microsoft YaHei", size: 24 },
						paragraph: { spacing: { line: 360 } },
					},
				},
			},
			sections: [{ children }],
		});

		const blob = await docx.Packer.toBlob(doc);
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = `${title?.trim() || "未保存笔记"}.docx`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		return { ok: true };
	} catch (error) {
		console.error("导出 Word 失败：", error);
		return { ok: false, error: error?.message || String(error) };
	}
}

/* ========== 块级解析 ========== */

async function parseBlocks(root, docx) {
	const results = [];
	const nodes = root ? root.childNodes : [];
	for (let i = 0; i < nodes.length; i++) {
		const child = nodes[i];
		const parsed = await parseNode(child, docx, { listLevel: 0, listKind: null });
		if (parsed == null) continue;
		if (Array.isArray(parsed)) {
			for (const item of parsed) results.push(item);
		} else {
			results.push(parsed);
		}
	}
	return results;
}

async function parseNode(node, docx, ctx) {
	if (!node) return null;
	if (node.nodeType === Node.TEXT_NODE) {
		const text = node.textContent || "";
		if (!text.trim()) return null;
		return new docx.Paragraph({ children: [new docx.TextRun({ text })] });
	}
	if (node.nodeType !== Node.ELEMENT_NODE) return null;

	const tag = (node.tagName || "").toLowerCase();

	// 跳过 lightbox / dialog 等非内容元素
	if (node.closest && node.closest(".ns-image-lightbox, .ns-canvas-lightbox")) return null;

	switch (tag) {
		case "h1":
		case "h2":
		case "h3":
		case "h4":
		case "h5":
		case "h6": {
			const level = Number(tag[1]) || 1;
			const headingMap = {
				1: docx.HeadingLevel.HEADING_1,
				2: docx.HeadingLevel.HEADING_2,
				3: docx.HeadingLevel.HEADING_3,
				4: docx.HeadingLevel.HEADING_4,
				5: docx.HeadingLevel.HEADING_5,
				6: docx.HeadingLevel.HEADING_6,
			};
			const runs = await collectInlineRuns(node, docx);
			return new docx.Paragraph({
				heading: headingMap[level],
				spacing: { before: 240, after: 120 },
				children: runs,
			});
		}

		case "p": {
			// 空段落跳过
			if (!node.textContent?.trim() && !node.querySelector("img")) return null;
			const runs = await collectInlineRuns(node, docx);
			return new docx.Paragraph({ spacing: { after: 160 }, children: runs });
		}

		case "br":
			return new docx.Paragraph({ children: [new docx.TextRun({ text: " " })] });

		case "hr":
			return new docx.Paragraph({ border: { bottom: { style: docx.BorderStyle.SINGLE, size: 6, color: "CCCCCC" } }, children: [] });

		case "blockquote": {
			const inner = [];
			const nodes = node.childNodes || [];
			for (let i = 0; i < nodes.length; i++) {
				const r = await parseNode(nodes[i], docx, ctx);
				if (r == null) continue;
				if (Array.isArray(r)) {
					for (const item of r) inner.push(item);
				} else {
					inner.push(r);
				}
			}
			return inner.map((p) => {
				if (p instanceof docx.Paragraph) {
					return new docx.Paragraph({ spacing: p.spacing, children: p.children, indent: { left: 360 } });
				}
				return p;
			});
		}

		case "ul":
		case "ol":
			return await parseList(node, docx, ctx);

		case "pre":
			return await parseCodeBlock(node, docx);

		case "code":
			return null;

		case "table":
			return await parseTable(node, docx);

		case "figure":
			return await parseFigure(node, docx);

		case "div": {
			if (node.classList?.contains("ns-canvas") || node.classList?.contains("ns-diagram")) {
				return await parseCanvasOrDiagram(node, docx);
			}
			return parseChildrenAsBlocks(node, docx, ctx);
		}

		case "script":
		case "style":
			return null;

		default:
			return parseChildrenAsBlocks(node, docx, ctx);
	}
}

async function parseChildrenAsBlocks(node, docx, ctx) {
	const results = [];
	const nodes = node.childNodes || [];
	for (let i = 0; i < nodes.length; i++) {
		const r = await parseNode(nodes[i], docx, ctx);
		if (r == null) continue;
		if (Array.isArray(r)) {
			for (const item of r) results.push(item);
		} else {
			results.push(r);
		}
	}
	return results.length > 0 ? results : null;
}

/* ========== 内联解析 ========== */

async function collectInlineRuns(node, docx) {
	const runs = [];
	const nodes = node.childNodes || [];
	for (let i = 0; i < nodes.length; i++) {
		const result = await parseInline(nodes[i], docx, { bold: false, italics: false, code: false, link: null });
		if (result == null) continue;
		if (Array.isArray(result)) {
			for (const item of result) {
				if (item) runs.push(item);
			}
		} else {
			runs.push(result);
		}
	}
	// 过滤纯空 TextRun
	return runs.filter((r) => {
		if (!(r instanceof docx.TextRun)) return true;
		const t = String(r.text || "");
		if (!t.length && !r.bold && !r.italics) return false;
		return true;
	});
}

async function parseInline(node, docx, style) {
	if (!node) return null;
	if (node.nodeType === Node.TEXT_NODE) {
		const text = node.textContent || "";
		if (!text) return null;
		if (style.code) {
			return new docx.TextRun({ text, font: "Consolas", size: 20 });
		}
		const run = { text, size: 22 };
		if (style.bold) run.bold = true;
		if (style.italics) run.italics = true;
		if (style.link) run.hyperlink = { link: style.link };
		return new docx.TextRun(run);
	}
	if (node.nodeType !== Node.ELEMENT_NODE) return null;

	const tag = (node.tagName || "").toLowerCase();

	switch (tag) {
		case "strong":
		case "b":
			return collectInlineRunsWithStyle(node, docx, { ...style, bold: true });
		case "em":
		case "i":
			return collectInlineRunsWithStyle(node, docx, { ...style, italics: true });
		case "code":
		case "kbd":
			return collectInlineRunsWithStyle(node, docx, { ...style, code: true });
		case "a":
			return collectInlineRunsWithStyle(node, docx, { ...style, link: node.getAttribute("href") || "" });
		case "br":
			return new docx.TextRun({ text: " ", break: 1 });
		case "img": {
			try {
				const data = await getImageData(node);
				if (!data) return null;
				return new docx.ImageRun({ data: data.buffer, transformation: { width: data.width, height: data.height } });
			} catch {
				return new docx.TextRun({ text: "[图片]", italics: true, color: "888888" });
			}
		}
		default:
			return collectInlineRunsWithStyle(node, docx, style);
	}
}

async function collectInlineRunsWithStyle(node, docx, style) {
	const runs = [];
	const nodes = node.childNodes || [];
	for (let i = 0; i < nodes.length; i++) {
		const r = await parseInline(nodes[i], docx, style);
		if (r == null) continue;
		if (Array.isArray(r)) {
			for (const item of r) if (item) runs.push(item);
		} else {
			runs.push(r);
		}
	}
	return runs;
}

/* ========== 列表 ========== */

async function parseList(node, docx, ctx) {
	const tag = (node.tagName || "").toLowerCase();
	if (tag !== "ul" && tag !== "ol") return null;
	const isOrdered = tag === "ol";
	const newCtx = { listLevel: (ctx.listLevel || 0) + 1, listKind: isOrdered ? "ol" : "ul" };
	const results = [];
	let index = 1;
	const liNodes = node.querySelectorAll(":scope > li");
	for (let i = 0; i < liNodes.length; i++) {
		const items = await parseListItem(liNodes[i], docx, newCtx, index++);
		if (!items) continue;
		if (Array.isArray(items)) {
			for (const item of items) results.push(item);
		} else {
			results.push(items);
		}
	}
	return results;
}

async function parseListItem(li, docx, ctx, index) {
	const results = [];
	const prefix = ctx.listKind === "ol" ? `${index}. ` : "• ";
	let firstBlockDone = false;

	const nodes = li.childNodes || [];
	for (let i = 0; i < nodes.length; i++) {
		const c = nodes[i];
		if (c.nodeType === Node.TEXT_NODE) {
			const text = c.textContent || "";
			if (!text.trim()) continue;
			const para = firstBlockDone
				? new docx.Paragraph({ indent: { left: ctx.listLevel * 360 }, children: [new docx.TextRun({ text, size: 22 })] })
				: new docx.Paragraph({ spacing: { after: 80 }, indent: { left: ctx.listLevel * 360 }, children: [new docx.TextRun({ text: prefix, bold: true, size: 22 }), new docx.TextRun({ text, size: 22 })] });
			results.push(para);
			firstBlockDone = true;
			continue;
		}
		if (c.nodeType !== Node.ELEMENT_NODE) continue;
		const ctag = (c.tagName || "").toLowerCase();
		if (ctag === "ul" || ctag === "ol") {
			const nested = await parseList(c, docx, ctx);
			if (Array.isArray(nested)) {
				for (const item of nested) results.push(item);
			}
			continue;
		}
		if (!firstBlockDone && (ctag === "p" || ctag === "div")) {
			const innerRuns = await collectInlineRuns(c, docx);
			results.push(new docx.Paragraph({ spacing: { after: 80 }, indent: { left: ctx.listLevel * 360 }, children: [new docx.TextRun({ text: prefix, bold: true, size: 22 }), ...innerRuns] }));
			firstBlockDone = true;
			continue;
		}
		const parsed = await parseNode(c, docx, ctx);
		if (parsed == null) continue;
		if (Array.isArray(parsed)) {
			for (const item of parsed) results.push(item);
		} else {
			results.push(parsed);
		}
	}
	return results;
}

/* ========== 代码块 ========== */

async function parseCodeBlock(pre, docx) {
	const children = [];
	const text = pre.textContent || "";
	const lines = text.split("\n");
	for (let i = 0; i < lines.length; i++) {
		children.push(new docx.Paragraph({
			spacing: { line: 276 },
			shading: { type: "clear", fill: "F5F5F5" },
			border: { left: { style: docx.BorderStyle.SINGLE, size: 24, color: "CCCCCC" } },
			children: [new docx.TextRun({ text: lines[i] || " ", font: "Consolas", size: 20 })],
		}));
	}
	return children;
}

/* ========== 表格 ========== */

async function parseTable(table, docx) {
	const rows = [];
	const trNodes = table.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, tr");
	if (!trNodes || trNodes.length === 0) return null;
	const hasThead = !!table.querySelector(":scope > thead");

	for (let ri = 0; ri < trNodes.length; ri++) {
		const tr = trNodes[ri];
		const cells = [];
		const childrenList = tr.children || [];
		for (let ci = 0; ci < childrenList.length; ci++) {
			const tc = childrenList[ci];
			if (!tc || !["TD", "TH"].includes(String(tc.tagName || "").toUpperCase())) continue;
			const runs = await collectInlineRuns(tc, docx);
			cells.push(new docx.TableCell({
				width: { size: 3000, type: docx.WidthType.DXA },
				borders: {
					top: { style: docx.BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
					bottom: { style: docx.BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
					left: { style: docx.BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
					right: { style: docx.BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
				},
				children: [new docx.Paragraph({ children: runs.length > 0 ? runs : [new docx.TextRun({ text: "" })] })],
			}));
		}
		if (cells.length > 0) {
			rows.push(new docx.TableRow({ children: cells }));
		}
	}
	if (rows.length === 0) return null;
	return new docx.Table({ width: { size: 9000, type: docx.WidthType.DXA }, rows });
}

/* ========== Figure ========== */

async function parseFigure(fig, docx) {
	const results = [];
	const imgEl = fig.querySelector("img");
	if (imgEl) {
		try {
			const data = await getImageData(imgEl);
			if (data) {
				results.push(new docx.Paragraph({ alignment: docx.AlignmentType.CENTER, children: [new docx.ImageRun({ data: data.buffer, transformation: { width: data.width, height: data.height } })] }));
			}
		} catch {
			// 忽略
		}
	}
	const caption = fig.querySelector("figcaption");
	if (caption?.textContent?.trim()) {
		results.push(new docx.Paragraph({ alignment: docx.AlignmentType.CENTER, spacing: { after: 160 }, children: [new docx.TextRun({ text: caption.textContent.trim(), italics: true, color: "888888", size: 20 })] }));
	}
	return results;
}

/* ========== Canvas / Diagram ========== */

// Word A4 页面有效宽度约 640 twips 对应 cm，这里取 Word 中图片的最大像素宽度
// Word 的 PageSetup 默认 8.27in (A4) - 2*1in margin ≈ 6.27in ≈ 600px @96dpi
const WORD_MAX_IMAGE_PX = 1200; // 给 Word 一个稍大的位图，它会自动缩放适配页宽

async function parseCanvasOrDiagram(container, docx) {
	try {
		let svgString = "";

		if (container.classList?.contains("ns-canvas")) {
			// 画布/流程图/思维导图：从原始 Base64 数据重新渲染，不依赖 DOM（DOM 里 SVG 可能被 CSS overflow 裁剪）
			const rawSource = container.dataset?.canvasSource || "";
			const kind = container.dataset?.canvasKind || "";
			if (rawSource && kind) {
				const [{ renderCanvasSvg }, { decodeCanvasDocument }, { decodeBase64 }, { resolveCanvasKind }] = await Promise.all([
					import("./canvas/render.js"),
					import("./canvas/codec.js"),
					import("./canvas/integration.js"),
					import("./canvas/constants.js"),
				]);
				const dark = document.documentElement.classList.contains("dark");
				const resolvedKind = resolveCanvasKind(kind);
				const decoded = decodeCanvasDocument(resolvedKind, decodeBase64(rawSource));
				if (decoded.ok) {
					// exportMode: true → 纯色背景（不渲染网格），但尺寸跟正常渲染一样
					const rendered = renderCanvasSvg(resolvedKind, decoded.doc, { dark, background: true, exportMode: true });
					svgString = rendered.svg;
				}
			}
		} else if (container.classList?.contains("ns-diagram")) {
			// PlantUML / Mermaid / Flowchart / Graphviz：从原始源码重新渲染
			const rawSource = container.dataset?.diagramSource || "";
			const lang = container.dataset?.diagramLang || "";
			if (rawSource && lang) {
				const [{ renderDiagram }, { decodeBase64 }] = await Promise.all([
					import("./diagrams.js"),
					import("./canvas/integration.js"),
				]);
				const dark = document.documentElement.classList.contains("dark");
				svgString = await renderDiagram(lang, decodeBase64(rawSource), dark);
			}
		}

		// 回退：DOM 中找现成 SVG（可能被裁剪，作为兜底）
		if (!svgString) {
			const svg = container.querySelector("svg");
			if (!svg) return null;
			svgString = new XMLSerializer().serializeToString(svg);
		}

		if (!svgString) return null;

		const png = await svgStringToPngData(svgString);
		if (!png) return null;
		const { width, height } = fitToMaxSize(png.width, png.height, WORD_MAX_IMAGE_PX, WORD_MAX_IMAGE_PX);
		return new docx.Paragraph({
			alignment: docx.AlignmentType.CENTER,
			spacing: { after: 160 },
			children: [new docx.ImageRun({ data: png.buffer, transformation: { width, height } })],
		});
	} catch {
		return null;
	}
}

function fitToMaxSize(w, h, maxW, maxH) {
	if (w <= maxW && h <= maxH) return { width: w, height: h };
	const ratio = Math.min(maxW / w, maxH / h);
	return { width: Math.round(w * ratio), height: Math.round(h * ratio) };
}

/* ========== 图片数据 ========== */

async function getImageData(imgEl) {
	const src = imgEl.getAttribute("src") || imgEl.currentSrc || "";
	if (!src) return null;
	if (src.startsWith("data:image")) return await dataUrlToImageData(src);
	if (src.startsWith("blob:")) {
		const resp = await fetch(src);
		const blob = await resp.blob();
		return await blobToImageData(blob);
	}
	try {
		const resp = await fetch(src, { mode: "cors" });
		const blob = await resp.blob();
		return await blobToImageData(blob);
	} catch {
		return null;
	}
}

async function dataUrlToImageData(dataUrl) {
	const comma = dataUrl.indexOf(",");
	if (comma < 0) return null;
	const base64 = dataUrl.slice(comma + 1);
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	const buffer = bytes.buffer;
	const size = await getImageSize(dataUrl);
	return { buffer, width: size.width, height: size.height };
}

async function blobToImageData(blob) {
	const buffer = await blob.arrayBuffer();
	const url = URL.createObjectURL(blob);
	const size = await getImageSize(url);
	return { buffer, width: size.width, height: size.height };
}

function getImageSize(src) {
	return new Promise((resolve) => {
		const img = new Image();
		const done = () => {
			const w = Math.max(50, Math.min(img.naturalWidth || 400, 600));
			const h = Math.max(50, Math.min(img.naturalHeight || 300, 400));
			try { URL.revokeObjectURL(src); } catch {}
			resolve({ width: w, height: h });
		};
		img.onload = done;
		img.onerror = done;
		img.src = src;
	});
}

/* ========== SVG → PNG ========== */

// 从 SVG 字符串解析 intrinsic 尺寸：viewBox 为权威坐标空间，width/height 属性仅在缺 viewBox 时补全
function resolveSvgIntrinsicSizeFromString(svgString) {
	let width = 0;
	let height = 0;
	const getAttr = (name) => {
		const m = svgString.match(new RegExp(`\\b${name}=["']([^"']+)["']`, "i"));
		return m ? m[1] : "";
	};
	// 1. viewBox：存在即作为内禀尺寸（真实坐标空间）
	const vb = getAttr("viewBox");
	if (vb) {
		const parts = vb.trim().split(/[\s,]+/).map(Number);
		if (parts.length === 4) { width = parts[2]; height = parts[3]; }
	}
	// 2. width/height 属性：仅在 viewBox 缺失时补全，不得覆盖 viewBox。
	//    （mermaid 等会输出 width="100%" / height="<不可靠小值>"，覆盖后会把图形压成薄条。）
	const parseLen = (val) => {
		if (!val) return 0;
		if (val.endsWith("%")) return 0; // 百分比视为无效
		const m = String(val).match(/^([\d.]+)/);
		return m ? Number(m[1]) : 0;
	};
	const wAttr = parseLen(getAttr("width"));
	const hAttr = parseLen(getAttr("height"));
	if (!width && wAttr > 0) width = wAttr;
	if (!height && hAttr > 0) height = hAttr;

	width = Math.max(1, Math.round(width || 600));
	height = Math.max(1, Math.round(height || 400));

	// 安全上限
	const MAX = 8000;
	if (width > MAX || height > MAX) {
		const ratio = Math.min(MAX / width, MAX / height);
		width = Math.round(width * ratio);
		height = Math.round(height * ratio);
	}
	return { width, height };
}

// DOM 元素版（兼容回退路径）
function resolveSvgIntrinsicSizeFromElement(svgEl) {
	const svgNS = "http://www.w3.org/2000/svg";
	let width = 0;
	let height = 0;
	const vb = svgEl.getAttribute("viewBox") || svgEl.getAttributeNS?.(svgNS, "viewBox");
	if (vb) {
		const parts = vb.trim().split(/[\s,]+/).map(Number);
		if (parts.length === 4) { width = parts[2]; height = parts[3]; }
	}
	const parseLen = (val) => {
		if (!val || String(val).endsWith("%")) return 0;
		const m = String(val).match(/^([\d.]+)/);
		return m ? Number(m[1]) : 0;
	};
	const wAttr = parseLen(svgEl.getAttribute("width") || svgEl.getAttributeNS?.(svgNS, "width"));
	const hAttr = parseLen(svgEl.getAttribute("height") || svgEl.getAttributeNS?.(svgNS, "height"));
	// 与字符串版一致：viewBox 优先，属性仅补全缺失值
	if (!width && wAttr > 0) width = wAttr;
	if (!height && hAttr > 0) height = hAttr;
	if (!width || !height) {
		const bbox = svgEl.getBoundingClientRect();
		if (!width) width = Math.round(bbox.width || 600);
		if (!height) height = Math.round(bbox.height || 400);
	}
	width = Math.max(1, Math.round(width));
	height = Math.max(1, Math.round(height));
	const MAX = 8000;
	if (width > MAX || height > MAX) {
		const ratio = Math.min(MAX / width, MAX / height);
		width = Math.round(width * ratio);
		height = Math.round(height * ratio);
	}
	return { width, height };
}

// 核心：SVG 字符串 → PNG 字节
async function svgStringToPngData(svgString) {
	if (!svgString) return null;

	// 补全 xmlns
	if (!svgString.includes('xmlns="http://www.w3.org/2000/svg"')) {
		svgString = svgString.replace(/<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
	}

	const { width, height } = resolveSvgIntrinsicSizeFromString(svgString);

	const scale = 2;
	const canvas = document.createElement("canvas");
	canvas.width = width * scale;
	canvas.height = height * scale;
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.scale(scale, scale);

	const img = new Image();
	img.crossOrigin = "anonymous";
	img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
	await new Promise((resolve, reject) => {
		const done = () => { img.onload = null; img.onerror = null; resolve(); };
		img.onload = done;
		img.onerror = () => reject(new Error("SVG 加载失败"));
	});

	ctx.drawImage(img, 0, 0, width, height);

	return new Promise((resolve) => {
		canvas.toBlob((blob) => {
			if (!blob) { resolve(null); return; }
			blob.arrayBuffer().then((buffer) => resolve({ buffer, width: width * scale, height: height * scale }));
		}, "image/png");
	});
}

// 兼容入口：DOM SVG 元素 → PNG
async function svgToPngData(svgEl) {
	const svgString = new XMLSerializer().serializeToString(svgEl);
	return svgStringToPngData(svgString);
}
