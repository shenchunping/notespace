// 引用内容预览：单例浮层 + 按引用键缓存。
// 供输入框内嵌标签、已发送用户消息标签和历史会话标签共用，
// 走后端 /api/ai/references/preview，与发送时的上下文解析一致。

import { previewAiReference } from "../api/ai.js";
import { referenceKey, referenceTagLabel, referenceKindLabel } from "./ai-inline.js";

const cache = new Map();
const inflight = new Map();
let panel = null;
let styleEl = null;
let currentKey = "";
let hideTimer = null;
const HIDE_DELAY = 180;

function clearHide() {
	if (hideTimer) {
		clearTimeout(hideTimer);
		hideTimer = null;
	}
}
function scheduleHide() {
	clearHide();
	hideTimer = setTimeout(() => hide(), HIDE_DELAY);
}

function h(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
}

const STYLE_TEXT = `
.ns-reference-preview{position:fixed;z-index:30000;width:320px;max-width:calc(100vw - 16px);padding:10px 12px;border:1px solid var(--el-border-color);border-radius:8px;background:var(--el-bg-color-overlay);color:var(--el-text-color-primary);box-shadow:var(--el-box-shadow-light);font-size:12px;line-height:1.6;}
.ns-rp-head{display:flex;align-items:center;gap:6px;margin-bottom:6px;}
.ns-rp-kind{flex-shrink:0;padding:0 6px;border-radius:4px;background:var(--el-color-primary-light-8);color:var(--el-color-primary-dark-2);font-size:11px;line-height:1.6;}
.ns-rp-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.ns-rp-crumb{display:flex;flex-wrap:wrap;align-items:center;gap:2px;margin-bottom:6px;color:var(--el-text-color-secondary);font-size:11px;}
.ns-rp-crumb-sep{opacity:.6;}
.ns-rp-preview{max-height:240px;overflow:auto;white-space:pre-wrap;word-break:break-word;color:var(--el-text-color-regular);}
.ns-rp-loading,.ns-rp-error{color:var(--el-text-color-secondary);}
.ns-rp-error{color:var(--el-color-danger);}
`;

function ensureStyle() {
	if (styleEl) return;
	styleEl = document.createElement("style");
	styleEl.textContent = STYLE_TEXT;
	document.head.appendChild(styleEl);
}

function ensurePanel() {
	ensureStyle();
	if (panel) return panel;
	const root = h("div", "ns-reference-preview");
	root.setAttribute("role", "tooltip");
	root.style.display = "none";
	root.addEventListener("mouseenter", clearHide);
	root.addEventListener("mouseleave", scheduleHide);
	document.body.appendChild(root);
	panel = root;
	return root;
}

function positionPanel(anchor) {
	const root = ensurePanel();
	const rect = anchor.getBoundingClientRect();
	const margin = 8;
	const vw = window.innerWidth;
	const vh = window.innerHeight;
	root.style.visibility = "hidden";
	root.style.display = "block";
	const pw = root.offsetWidth;
	const ph = root.offsetHeight;
	let left = rect.left + rect.width / 2 - pw / 2;
	left = Math.max(margin, Math.min(left, vw - pw - margin));
	let top = rect.top - ph - margin;
	if (top < margin) top = rect.bottom + margin;
	if (top + ph > vh - margin) top = Math.max(margin, vh - ph - margin);
	root.style.left = `${left}px`;
	root.style.top = `${top}px`;
	root.style.visibility = "visible";
}

function renderLoading(reference) {
	const root = ensurePanel();
	root.innerHTML = "";
	const head = h("div", "ns-rp-head");
	head.appendChild(h("span", "ns-rp-kind", referenceKindLabel(reference) || "引用"));
	head.appendChild(
		h("span", "ns-rp-title", reference?.label ? referenceTagLabel(reference) : reference?.title || "引用"),
	);
	root.appendChild(head);
	const body = h("div", "ns-rp-body");
	body.appendChild(h("div", "ns-rp-loading", "加载预览…"));
	root.appendChild(body);
}

function breadcrumbParts(result) {
	if (Array.isArray(result.headingPath) && result.headingPath.length) return result.headingPath;
	if (result.path) return [result.path];
	return [];
}

function renderResult(result, reference) {
	const root = ensurePanel();
	root.innerHTML = "";
	const head = h("div", "ns-rp-head");
	const kind =
		referenceKindLabel(reference) ||
		(result.kind === "canvas" ? "画板" : result.kind === "note" ? "整篇" : "文字片段");
	head.appendChild(h("span", "ns-rp-kind", kind));
	head.appendChild(h("span", "ns-rp-title", result.canvasTitle || result.title || reference?.title || "引用"));
	root.appendChild(head);

	const crumbs = breadcrumbParts(result);
	if (crumbs.length) {
		const crumb = h("div", "ns-rp-crumb");
		crumbs.forEach((part, index) => {
			if (index) crumb.appendChild(h("span", "ns-rp-crumb-sep", "/"));
			crumb.appendChild(h("span", "ns-rp-crumb-part", part));
		});
		root.appendChild(crumb);
	}

	const body = h("div", "ns-rp-body");
	if (!result.ok) {
		body.appendChild(h("div", "ns-rp-error", result.reason || "引用暂不可用"));
	} else {
		body.appendChild(h("div", "ns-rp-preview", result.preview || "（无内容）"));
	}
	root.appendChild(body);
}

export function showReferencePreview(reference, anchor) {
	if (!reference || !anchor || typeof document === "undefined") return;
	clearHide();
	const key = referenceKey(reference);
	currentKey = key;
	renderLoading(reference);
	positionPanel(anchor);
	ensurePanel().style.display = "block";
	if (cache.has(key)) {
		renderResult(cache.get(key), reference);
		return;
	}
	if (inflight.has(key)) return;
	const promise = previewAiReference(reference)
		.then((result) => {
			cache.set(key, result);
			inflight.delete(key);
			if (currentKey === key) renderResult(result, reference);
		})
		.catch((error) => {
			inflight.delete(key);
			if (currentKey === key) {
				renderResult({ ok: false, reason: error?.message || "预览加载失败" }, reference);
			}
		});
	inflight.set(key, promise);
}

export function hideReferencePreview() {
	scheduleHide();
}

export function hideReferencePreviewNow() {
	clearHide();
	currentKey = "";
	if (panel) panel.style.display = "none";
}

export function clearReferencePreviewCache() {
	cache.clear();
}
