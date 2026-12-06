// 语雀图形导入：识别语雀 Lakeboard JSON 或 SVG 剪贴板内容，转换为知间 canvas 文档。
// 输入可能来自：
//   - 剪贴板 text/html 中的 <svg> 元素
//   - 剪贴板 text/html 中的 <lake-box value="..."> / <card value="..."> （URL 编码的 Lakeboard JSON）
//   - 剪贴板 text/plain 中的纯 JSON（极少见）

import { createId } from "./constants.js";
import { encodeCanvasDocument } from "./codec.js";

// ============ SVG 解析 ============

// 知间支持的 shape 类型与 SVG 基本元素的映射。
// 语雀画板的 SVG 渲染（YuqueOut board-converter）中：
//   <rect> → 矩形/圆角矩形/流程起止符等
//   <ellipse>/<circle> → 圆形/起止符
//   <polygon> → 菱形/三角形/箭头
//   <path> → 复杂形状/箭头/贝塞尔线
//   <text> → 文本节点
//   <g> → 分组容器
//   <line> → 连线
const SVG_SHAPE_MAP = {
	rect: "rect",
	ellipse: "ellipse",
	circle: "ellipse",
	polygon: "diamond", // 默认菱形，后续根据 points 判断三角形/梯形等
};

function parseSvgNumber(value) {
	const num = parseFloat(String(value).trim());
	return Number.isFinite(num) ? num : 0;
}

function parseSvgPoints(points) {
	if (!points) return [];
	return String(points)
		.trim()
		.split(/\s+/)
		.map(part => part.split(",").map(parseSvgNumber))
		.filter(pt => pt.length === 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
}

function parseSvgTransform(transform) {
	if (!transform) return { x: 0, y: 0 };
	const translate = /translate\(\s*([\d.\-]+)\s+([\d.\-]+)\s*\)/.exec(transform) || /translate\(\s*([\d.\-]+)\s*,\s*([\d.\-]+)\s*\)/.exec(transform);
	if (translate) return { x: parseSvgNumber(translate[1]), y: parseSvgNumber(translate[2]) };
	return { x: 0, y: 0 };
}

function firstTextContent(element) {
	if (!element) return "";
	// 只取直接文本节点，忽略嵌套 <tspan> 的嵌套层
	return element.textContent?.trim() || "";
}

// 从 group 或 svg 根节点中提取子元素，递归进入 <g>
function collectElements(root) {
	const rects = [];
	const ellipses = [];
	const polygons = [];
	const paths = [];
	const lines = [];
	const texts = [];
	const markers = []; // <marker defs> 通常跳过

	function walk(node, transformStack) {
		if (!(node instanceof Element)) return;
		const tag = node.tagName.toLowerCase();
		const translate = parseSvgTransform(node.getAttribute("transform"));
		const currentStack = [...transformStack, translate];

		if (tag === "g") {
			// 递归进入分组
			Array.from(node.children).forEach(child => walk(child, currentStack));
			return;
		}
		if (tag === "defs" || tag === "marker" || tag === "style" || tag === "script" || tag === "metadata") {
			return;
		}
		if (tag === "rect") rects.push({ el: node, stack: currentStack });
		else if (tag === "ellipse" || tag === "circle") ellipses.push({ el: node, stack: currentStack });
		else if (tag === "polygon") polygons.push({ el: node, stack: currentStack });
		else if (tag === "path") paths.push({ el: node, stack: currentStack });
		else if (tag === "line") lines.push({ el: node, stack: currentStack });
		else if (tag === "text") texts.push({ el: node, stack: currentStack });
	}

	Array.from(root.children).forEach(child => walk(child, []));
	return { rects, ellipses, polygons, paths, lines, texts };
}

function computeOffset(stack) {
	let x = 0;
	let y = 0;
	for (const t of stack) {
		x += t.x;
		y += t.y;
	}
	return { x, y };
}

function isShapeElement(tag, element) {
	if (!element) return false;
	const fill = element.getAttribute("fill");
	// 纯描边元素多半是连线而非形状
	if ((tag === "rect" || tag === "ellipse" || tag === "polygon") && fill === "none") return false;
	return true;
}

// 检测元素是形状还是连线
function isLikelyEdge(element, tag) {
	if (tag === "line") return true;
	if (tag === "path") {
		const fill = element.getAttribute("fill");
		const d = element.getAttribute("d") || "";
		if (fill === "none") {
			// 简单路径 M x y L x y 是连线；复杂多边形可能是形状但 fill=none
			if (/^M[\s\d.\-]+L[\s\d.\-]+$/.test(d.replace(/\s+/g, " ").trim())) return true;
		}
	}
	if (tag === "polygon") {
		const fill = element.getAttribute("fill");
		if (fill === "none") return true;
	}
	return false;
}

function svgColor(value, fallback = "#1f2329") {
	if (!value || value === "none" || value === "transparent") return "";
	if (value === "currentColor") return fallback;
	return value;
}

// ============ Lakeboard JSON 解析 ============

// 语雀 Lakeboard JSON 结构：
// { diagramData: { body: [ { type, shape, x, y, width, height, html, stroke, fill, rotate, zIndex, ... } ] } }
// 或直接 { body: [...] }

function parseLakeboardJson(raw) {
	try {
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return null;
		// 寻找 body 数组
		let body = null;
		if (Array.isArray(parsed.body)) body = parsed.body;
		else if (parsed.diagramData && Array.isArray(parsed.diagramData.body)) body = parsed.diagramData.body;
		else if (parsed.content && Array.isArray(parsed.content.body)) body = parsed.content.body;
		if (!body || !body.length) return null;
		return { body, bbox: parsed.graphicsBBox || parsed.bbox || null };
	} catch {
		return null;
	}
}

// 从 <lake-box value="..."> 或 <card value="..."> 中解码
function decodeLakeboxValue(value) {
	if (!value) return null;
	// 可能是 data: 开头的 URL 编码 JSON
	let decoded = value;
	if (decoded.startsWith("data:")) {
		// 跳过 data:*;base64, 或 data:text/plain;utf8,
		const comma = decoded.indexOf(",");
		if (comma >= 0) decoded = decoded.slice(comma + 1);
	}
	try {
		// 先尝试 URL decode
		const urlDecoded = decodeURIComponent(decoded);
		const parsed = parseLakeboardJson(urlDecoded);
		if (parsed) return parsed;
	} catch { /* 继续 */ }
	try {
		const parsed = parseLakeboardJson(decoded);
		if (parsed) return parsed;
	} catch { /* 继续 */ }
	try {
		// 尝试 base64 解码
		const binary = atob(decoded.replace(/-/g, "+").replace(/_/g, "/"));
		const text = decodeURIComponent(
			Array.from(binary).map(c => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join("")
		);
		const parsed = parseLakeboardJson(text);
		if (parsed) return parsed;
	} catch { /* 忽略 */ }
	return null;
}

// Lakeboard shape → 知间 shape 映射
const LAKE_SHAPE_MAP = {
	rect: "rect",
	"round-rect": "roundRect",
	roundedrect: "roundRect",
	circle: "ellipse",
	ellipse: "ellipse",
	diamond: "diamond",
	triangle: "triangle",
	parallelogram: "parallelogram",
	trapezoid: "trapezoid",
	cross: "cross",
	star: "star",
	cloud: "cloud",
	// 流程图
	process: "rect",
	decision: "diamond",
	"start-end": "roundRect",
	start: "roundRect",
	finish: "roundRect",
	document: "rect",
	subroutine: "rect",
	// UML
	actor: "ellipse",
};

function lakeShapeToShape(shape) {
	const key = String(shape || "").toLowerCase().replace(/[\s_-]+/g, "-");
	return LAKE_SHAPE_MAP[key] || "rect";
}

// ============ 主入口 ============

/**
 * 从剪贴板 HTML 中检测并导入图形，返回知间 canvas 文档源码。
 * @param {string} html 剪贴板 text/html
 * @returns { { kind: string, source: string } | null } kind 为 'board' | 'flowchart'，source 为 code_block 源码
 */
export function importGraphicsFromClipboard(html) {
	if (!html || typeof html !== "string") return null;

	// 1. 优先检查语雀 Lakeboard 内嵌卡片（<lake-box> 或 <card>）
	const lakeboxMatch = html.match(/<lake-box\s[^>]*value="([^"]+)"[^>]*>/i);
	const cardMatch = html.match(/<card\s[^>]*value="([^"]+)"[^>]*>/i);
	const embeddedValue = lakeboxMatch?.[1] || cardMatch?.[1];
	if (embeddedValue) {
		const lakeboard = decodeLakeboxValue(embeddedValue);
		if (lakeboard) {
			const result = convertLakeboardToCanvas(lakeboard);
			if (result) return result;
		}
	}

	// 2. 检查剪贴板是否有纯文本 JSON（极少见但防御一下）
	// 不在这里做，因为上层还要区分 text/plain

	// 3. 检查 <svg> 元素
	const svgMatch = html.match(/<svg[\s\S]*?<\/svg>/i);
	if (svgMatch) {
		const result = convertSvgToCanvas(svgMatch[0]);
		if (result) return result;
	}

	// 4. 检查 text/plain 中的纯 Lakeboard JSON（由调用方传入）

	return null;
}

// Lakeboard 连线端点锚点名称映射与合法锚点集合
const LAKE_ANCHOR_MAP = { top: "n", right: "e", bottom: "s", left: "w" };
const VALID_ANCHORS = new Set(["n", "e", "s", "w", "ne", "se", "sw", "nw", "auto"]);

function mapEdgeAnchor(connection) {
	if (!connection) return "auto";
	const key = String(connection).toLowerCase();
	if (VALID_ANCHORS.has(key)) return key;
	return LAKE_ANCHOR_MAP[key] || "auto";
}

// 连线端点可能是对象，也可能是 JSON 字符串
function parseEdgeEndpoint(raw) {
	if (!raw) return null;
	if (typeof raw === "string") {
		try {
			return parseEdgeEndpoint(JSON.parse(raw));
		} catch {
			return null;
		}
	}
	if (typeof raw !== "object") return null;
	return raw;
}

function convertLakeboardToCanvas(lakeboard) {
	const nodes = [];
	const edges = [];
	const seenIds = new Set();
	const nodeIds = new Set();
	const lineItems = [];
	let mindmapDetected = false;

	// 第一遍：收集所有节点，建立 id 集合
	for (const item of lakeboard.body) {
		if (!item || typeof item !== "object") continue;

		// 思维导图根节点或子节点
		if (item.type === "mindmap") {
			mindmapDetected = true;
			// 单独处理 mindmap body
			continue;
		}

		if (item.type === "line") {
			lineItems.push(item);
			continue;
		}

		if (item.type === "geometry" || item.type === "text" || item.type === "stack") {
			const shape = item.shape || "rect";
			const id = String(item.id || createId("n"));
			if (seenIds.has(id)) continue;
			seenIds.add(id);
			nodeIds.add(id);

			const nodeType = item.type === "text" ? "text" : "shape";
			const node = {
				id,
				type: nodeType,
				shape: lakeShapeToShape(shape),
				x: Number(item.x) || 0,
				y: Number(item.y) || 0,
				w: Number(item.width) || 100,
				h: Number(item.height) || 60,
				text: String(item.html || "").replace(/<[^>]+>/g, "").trim(), // 去掉 html 标签
				z: Number(item.zIndex) || 1,
				style: {
					fill: svgColor(item.fill?.color || "#ffffff"),
					stroke: svgColor(item.stroke?.color || "#c9d1cc"),
					strokeWidth: Number(item.stroke?.width) || 1.5,
					radius: nodeType === "shape" && shape === "round-rect" ? 8 : 0,
					color: "#1f2329",
					fontSize: 14,
					fontWeight: 400,
					fontStyle: "normal",
					align: "center",
					valign: "middle",
					opacity: 1,
					shadow: false,
				},
			};
			nodes.push(node);
		}
	}

	// 第二遍：处理连线，仅保留两端都能落到真实节点的边
	for (const item of lineItems) {
		const source = parseEdgeEndpoint(item.source);
		const target = parseEdgeEndpoint(item.target);
		if (!source || !target) continue;
		const fromId = String(source.id ?? "");
		const toId = String(target.id ?? "");
		if (!nodeIds.has(fromId) || !nodeIds.has(toId)) continue;

		const hasStartMarker = source.marker || item.arrowStart;
		edges.push({
			id: createId("e"),
			type: "straight",
			from: { nodeId: fromId, anchor: mapEdgeAnchor(source.connection) },
			to: { nodeId: toId, anchor: mapEdgeAnchor(target.connection) },
			arrowStart: hasStartMarker ? "arrow" : "none",
			arrowEnd: "arrow",
			style: { stroke: svgColor(item.stroke?.color || "#646a73"), strokeWidth: Number(item.stroke?.width) || 1.5, strokeStyle: "solid" },
		});
	}

	if (mindmapDetected && nodes.length === 0) {
		return convertMindmapBody(lakeboard.body);
	}

	if (!nodes.length && !edges.length) return null;

	// 推断 kind：如果形状多为流程图类型则用 flowchart，否则 board
	const flowchartShapes = new Set(["process", "decision", "start-end", "document", "subroutine", "data", "database", "hard-disk", "display"]);
	const hasFlowchartShape = lakeboard.body.some(item => flowchartShapes.has(String(item?.shape || "").toLowerCase()));
	const kind = hasFlowchartShape && edges.length ? "flowchart" : "board";

	const doc = {
		kind,
		nodes,
		edges,
	};
	const source = encodeCanvasDocument(kind, doc);
	return { kind, source };
}

function convertMindmapBody(body) {
	// Lakeboard mindmap body 有一个 type="mindmap" 项，包含 children 树
	const mindItem = body.find(item => item?.type === "mindmap");
	if (!mindItem) return null;
	const root = {
		id: createId("m"),
		text: String(mindItem.html || mindItem.text || "中心主题").replace(/<[^>]+>/g, "").trim() || "中心主题",
		children: (mindItem.children || []).map(child => convertMindChild(child, 1)).filter(Boolean),
	};
	const doc = {
		kind: "mindmap",
		layout: "both",
		theme: "default",
		root,
	};
	const source = encodeCanvasDocument("mindmap", doc);
	return { kind: "mindmap", source };
}

function convertMindChild(child, depth) {
	if (!child || typeof child !== "object") return null;
	return {
		id: child.id || createId("m"),
		text: String(child.html || child.text || "").replace(/<[^>]+>/g, "").trim(),
		note: "",
		link: "",
		icons: [],
		image: null,
		collapsed: false,
		style: {},
		children: Array.isArray(child.children) ? child.children.map(c => convertMindChild(c, depth + 1)).filter(Boolean) : [],
	};
}

// ============ SVG 转换 ============

// 将坐标点绑定到最近的节点，命中范围按节点包围盒外扩 tolerance 判定
function bindEdgeEnd(x, y, nodes, tolerance = 12) {
	let best = null;
	let bestDist = Infinity;
	for (const node of nodes) {
		const nx = Number(node.x) || 0;
		const ny = Number(node.y) || 0;
		const nw = Number(node.w) || 0;
		const nh = Number(node.h) || 0;
		if (x < nx - tolerance || x > nx + nw + tolerance) continue;
		if (y < ny - tolerance || y > ny + nh + tolerance) continue;
		const cx = nx + nw / 2;
		const cy = ny + nh / 2;
		const dx = x - cx;
		const dy = y - cy;
		const dist = Math.hypot(dx, dy);
		if (dist >= bestDist) continue;
		bestDist = dist;
		const anchor = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "e" : "w") : (dy >= 0 ? "s" : "n");
		best = { nodeId: node.id, anchor };
	}
	return best;
}

function convertSvgToCanvas(svgString) {
	let container;
	try {
		container = document.createElement("div");
		container.innerHTML = svgString;
	} catch {
		return null;
	}
	const svgRoot = container.querySelector("svg");
	if (!svgRoot) return null;

	const nodes = [];
	const edges = [];

	// 拿到 viewBox 或 width/height
	const viewBox = svgRoot.getAttribute("viewBox")?.split(/[\s,]+/).map(parseFloat).filter(n => Number.isFinite(n)) || [];
	const svgWidth = viewBox.length >= 4 ? viewBox[2] : parseSvgNumber(svgRoot.getAttribute("width")) || 800;
	const svgHeight = viewBox.length >= 4 ? viewBox[3] : parseSvgNumber(svgRoot.getAttribute("height")) || 600;
	const offsetX = viewBox.length >= 4 ? viewBox[0] : 0;
	const offsetY = viewBox.length >= 4 ? viewBox[1] : 0;

	const { rects, ellipses, polygons, paths, lines, texts } = collectElements(svgRoot);

	// 处理形状元素
	const textSlots = []; // 收集每个形状周围的文本，尝试与形状绑定
	const rawTexts = texts.map(({ el, stack }) => {
		const x = parseSvgNumber(el.getAttribute("x")) || 0;
		const y = parseSvgNumber(el.getAttribute("y")) || 0;
		const offset = computeOffset(stack);
		return {
			x: x + offset.x - offsetX,
			y: y + offset.y - offsetY,
			text: firstTextContent(el),
			fontSize: parseSvgNumber(el.getAttribute("font-size")) || 14,
		};
	});

	// 处理 <rect>
	for (const { el, stack } of rects) {
		const fill = el.getAttribute("fill");
		const stroke = el.getAttribute("stroke");
		if (fill === "none" && stroke !== "none") {
			// 纯描边元素可能是边框或装饰，跳过
			continue;
		}
		const w = parseSvgNumber(el.getAttribute("width")) || 100;
		const h = parseSvgNumber(el.getAttribute("height")) || 60;
		const x = parseSvgNumber(el.getAttribute("x")) || 0;
		const y = parseSvgNumber(el.getAttribute("y")) || 0;
		const offset = computeOffset(stack);
		const rx = parseSvgNumber(el.getAttribute("rx")) || parseSvgNumber(el.getAttribute("ry")) || 0;

		const shape = rx > 0 ? "roundRect" : "rect";
		const text = findTextNear(rawTexts, x + w / 2 - offsetX, y + h / 2 - offsetY, Math.max(w, h) * 0.6);

		nodes.push({
			id: createId("n"),
			type: "shape",
			shape,
			x: x + offset.x - offsetX,
			y: y + offset.y - offsetY,
			w,
			h,
			text,
			z: nodes.length + 1,
			style: {
				fill: svgColor(fill, "#ffffff"),
				stroke: svgColor(stroke, "#c9d1cc"),
				strokeWidth: parseSvgNumber(el.getAttribute("stroke-width")) || 1.5,
				radius: rx,
				color: "#1f2329",
				fontSize: 14,
				fontWeight: 400,
				fontStyle: "normal",
				align: "center",
				valign: "middle",
				opacity: 1,
				shadow: false,
			},
		});
	}

	// 处理 <ellipse>/<circle>
	for (const { el, stack } of ellipses) {
		const fill = el.getAttribute("fill");
		if (fill === "none") continue;
		let cx, cy, rx, ry;
		if (el.tagName.toLowerCase() === "circle") {
			cx = parseSvgNumber(el.getAttribute("cx")) || 0;
			cy = parseSvgNumber(el.getAttribute("cy")) || 0;
			rx = ry = parseSvgNumber(el.getAttribute("r")) || 40;
		} else {
			cx = parseSvgNumber(el.getAttribute("cx")) || 0;
			cy = parseSvgNumber(el.getAttribute("cy")) || 0;
			rx = parseSvgNumber(el.getAttribute("rx")) || 40;
			ry = parseSvgNumber(el.getAttribute("ry")) || 40;
		}
		const offset = computeOffset(stack);
		const absCx = cx + offset.x - offsetX;
		const absCy = cy + offset.y - offsetY;
		const text = findTextNear(rawTexts, absCx, absCy, Math.max(rx, ry) * 0.6);

		nodes.push({
			id: createId("n"),
			type: "shape",
			shape: "ellipse",
			x: absCx - rx,
			y: absCy - ry,
			w: rx * 2,
			h: ry * 2,
			text,
			z: nodes.length + 1,
			style: {
				fill: svgColor(fill, "#ffffff"),
				stroke: svgColor(el.getAttribute("stroke"), "#c9d1cc"),
				strokeWidth: parseSvgNumber(el.getAttribute("stroke-width")) || 1.5,
				radius: 0,
				color: "#1f2329",
				fontSize: 14,
				fontWeight: 400,
				fontStyle: "normal",
				align: "center",
				valign: "middle",
				opacity: 1,
				shadow: false,
			},
		});
	}

	// 处理 <polygon>
	for (const { el, stack } of polygons) {
		const fill = el.getAttribute("fill");
		if (fill === "none") {
			// 可能是连线或箭头
			continue;
		}
		const points = parseSvgPoints(el.getAttribute("points"));
		if (points.length < 3) continue;
		const offset = computeOffset(stack);
		const absPoints = points.map(([px, py]) => [px + offset.x - offsetX, py + offset.y - offsetY]);

		// 计算包围盒
		const xs = absPoints.map(p => p[0]);
		const ys = absPoints.map(p => p[1]);
		const minX = Math.min(...xs), maxX = Math.max(...xs);
		const minY = Math.min(...ys), maxY = Math.max(...ys);
		const w = maxX - minX, h = maxY - minY;
		const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;

		// 根据点数判断形状
		let shape = "diamond";
		if (points.length === 3) shape = "triangle";
		else if (points.length === 4) {
			shape = "diamond"; // 语雀画板的菱形通常有 4 个顶点
		}

		const text = findTextNear(rawTexts, cx, cy, Math.max(w, h) * 0.6);
		nodes.push({
			id: createId("n"),
			type: "shape",
			shape,
			x: minX,
			y: minY,
			w,
			h,
			text,
			z: nodes.length + 1,
			style: {
				fill: svgColor(fill, "#ffffff"),
				stroke: svgColor(el.getAttribute("stroke"), "#c9d1cc"),
				strokeWidth: parseSvgNumber(el.getAttribute("stroke-width")) || 1.5,
				radius: 0,
				color: "#1f2329",
				fontSize: 14,
				fontWeight: 400,
				fontStyle: "normal",
				align: "center",
				valign: "middle",
				opacity: 1,
				shadow: false,
			},
		});
	}

	// 处理 <line> 和 <path> 作为连线
	for (const { el, stack } of lines) {
		const offset = computeOffset(stack);
		const x1 = parseSvgNumber(el.getAttribute("x1")) + offset.x - offsetX;
		const y1 = parseSvgNumber(el.getAttribute("y1")) + offset.y - offsetY;
		const x2 = parseSvgNumber(el.getAttribute("x2")) + offset.x - offsetX;
		const y2 = parseSvgNumber(el.getAttribute("y2")) + offset.y - offsetY;
		const from = bindEdgeEnd(x1, y1, nodes);
		const to = bindEdgeEnd(x2, y2, nodes);
		if (!from || !to) continue;
		edges.push({
			id: createId("e"),
			type: "straight",
			from,
			to,
			style: {
				stroke: svgColor(el.getAttribute("stroke"), "#646a73"),
				strokeWidth: parseSvgNumber(el.getAttribute("stroke-width")) || 1.5,
				strokeStyle: "solid",
			},
		});
	}

	for (const { el, stack } of paths) {
		if (!isLikelyEdge(el, "path")) continue;
		// path 作为连线：尝试提取起点/终点
		const d = el.getAttribute("d") || "";
		const coords = d.match(/([ML]|)([\d.\-]+)\s+([\d.\-]+)/g) || [];
		if (coords.length < 2) continue;
		const first = coords[0].match(/([\d.\-]+)\s+([\d.\-]+)/);
		const last = coords[coords.length - 1].match(/([\d.\-]+)\s+([\d.\-]+)/);
		if (!first || !last) continue;
		const offset = computeOffset(stack);
		const x1 = parseSvgNumber(first[1]) + offset.x - offsetX;
		const y1 = parseSvgNumber(first[2]) + offset.y - offsetY;
		const x2 = parseSvgNumber(last[1]) + offset.x - offsetX;
		const y2 = parseSvgNumber(last[2]) + offset.y - offsetY;
		const from = bindEdgeEnd(x1, y1, nodes);
		const to = bindEdgeEnd(x2, y2, nodes);
		if (!from || !to) continue;
		edges.push({
			id: createId("e"),
			type: "straight",
			from,
			to,
			style: {
				stroke: svgColor(el.getAttribute("stroke"), "#646a73"),
				strokeWidth: parseSvgNumber(el.getAttribute("stroke-width")) || 1.5,
				strokeStyle: "solid",
			},
		});
	}

	if (!nodes.length && !edges.length) return null;

	// 移除已绑定到形状的独立文本节点（避免重复）
	const usedTexts = new Set();
	for (const node of nodes) {
		const matched = rawTexts.findIndex(t => t.text === node.text && !usedTexts.has(t));
		if (matched >= 0) usedTexts.add(matched);
	}
	// 未绑定的独立文本转为 text 类型节点
	rawTexts.forEach((t, i) => {
		if (usedTexts.has(i) || !t.text) return;
		nodes.push({
			id: createId("n"),
			type: "text",
			shape: "text",
			x: t.x,
			y: t.y,
			w: Math.max(40, t.text.length * (t.fontSize || 14) * 0.6),
			h: (t.fontSize || 14) * 1.4,
			text: t.text,
			z: nodes.length + 1,
			style: {
				fill: "none",
				stroke: "none",
				strokeWidth: 0,
				radius: 0,
				color: "#1f2329",
				fontSize: t.fontSize,
				fontWeight: 400,
				fontStyle: "normal",
				align: "left",
				valign: "middle",
				opacity: 1,
				shadow: false,
			},
		});
	});

	const kind = nodes.some(n => n.shape === "diamond") || edges.length ? "flowchart" : "board";
	const doc = { kind, nodes, edges };
	const source = encodeCanvasDocument(kind, doc);
	return { kind, source };
}

function findTextNear(texts, cx, cy, radius) {
	let best = null;
	let bestDist = Infinity;
	for (const t of texts) {
		const dist = Math.hypot(t.x - cx, t.y - cy);
		if (dist < radius && dist < bestDist) {
			bestDist = dist;
			best = t;
		}
	}
	return best?.text || "";
}
