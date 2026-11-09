import { plantUmlPlugin } from "./plantuml.js";
import { createLinkCardPlugin, escapeHtml } from "./link-card.js";

const attachmentIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M2 12.5C2 9.46 4.46 7 7.5 7H18c2.21 0 4 1.79 4 4s-1.79 4-4 4H9.5C8.12 15 7 13.88 7 12.5S8.12 10 9.5 10H17v2H9.41c-.55 0-.55 1 0 1H18c1.1 0 2-.9 2-2s-.9-2-2-2H7.5C5.57 9 4 10.57 4 12.5S5.57 16 7.5 16H17v2H7.5C4.46 18 2 15.54 2 12.5z"/></svg>`;
const umlIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M22 11V3h-7v3H9V3H2v8h7V8h2v10h4v3h7v-8h-7v3h-2V8h2v3z"/></svg>`;
const alertIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>`;
const collapseIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm0 2v14h14V5H5zm3.3 3.3L12 12l3.7-3.7 1.4 1.4L12 14.8 6.9 9.7l1.4-1.4z"/></svg>`;

export const customSlashItems = [
	{ id: "alert", group: "advanced", label: "高亮块", icon: alertIcon },
	{ id: "collapse", group: "advanced", label: "折叠块", icon: collapseIcon },
	{ id: "attachment", group: "advanced", label: "附件", icon: attachmentIcon },
	{ id: "plantuml", group: "advanced", label: "文本绘图", icon: umlIcon },
];

// 图片存在 title 时包裹 figure 与 figcaption 作为图注。
export function createImageCaptionPlugin(md) {
	const rules = md.renderer.rules;
	if (rules.image && rules.image.captionWrapped) return md;
	const renderImage =
		rules.image ||
		((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
	const wrapped = (tokens, index, options, env, self) => {
		const rendered = renderImage(tokens, index, options, env, self);
		const token = tokens[index];
		const caption = token?.attrGet?.("title") || token?.title;
		if (!caption) return rendered;
		if (rendered.trimStart().startsWith("<figure")) return rendered;
		return `<figure class="md-image-figure">${rendered}<figcaption>${escapeHtml(caption)}</figcaption></figure>`;
	};
	wrapped.captionWrapped = true;
	rules.image = wrapped;
	return md;
}

export const ALERT_TYPE_PATTERN = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/i;
export const COLLAPSE_MARKER = "[!COLLAPSE]";
const COLLAPSE_PATTERN = /^\[!COLLAPSE\][ \t]*([^\n]*)(?:\n|$)/i;

// 用深度计数配对引用块，忽略嵌套层级差异。
function blockquotePairs(tokens) {
	const stack = [];
	const pairs = [];
	for (let index = 0; index < tokens.length; index += 1) {
		const token = tokens[index];
		if (token.type === "blockquote_open") {
			stack.push({ openIndex: index, openToken: token });
		} else if (token.type === "blockquote_close") {
			const frame = stack.pop();
			if (!frame) continue;
			pairs.push({ ...frame, closeToken: token });
		}
	}
	return pairs;
}

// 引用块内首段必须是 paragraph_open + inline + paragraph_close。
function blockquoteLead(pair, tokens) {
	const paragraphOpen = tokens[pair.openIndex + 1];
	const inline = tokens[pair.openIndex + 2];
	const paragraphClose = tokens[pair.openIndex + 3];
	if (
		!paragraphOpen ||
		paragraphOpen.type !== "paragraph_open" ||
		!inline ||
		inline.type !== "inline" ||
		!paragraphClose ||
		paragraphClose.type !== "paragraph_close"
	) {
		return null;
	}
	return { inline };
}

// 从 inline children 开头删除指定字符数，可跨 text 与 softbreak/hardbreak。
function trimInlinePrefix(inline, length) {
	let remaining = length;
	const children = Array.isArray(inline.children) ? inline.children : [];
	for (let index = 0; index < children.length && remaining > 0; index += 1) {
		const child = children[index];
		if (child.type === "text") {
			const content = child.content || "";
			const take = Math.min(remaining, content.length);
			child.content = content.slice(take);
			remaining -= take;
			if (!child.content) {
				children.splice(index, 1);
				index -= 1;
			}
			continue;
		}
		if (child.type === "softbreak" || child.type === "hardbreak") {
			remaining -= 1;
			children.splice(index, 1);
			index -= 1;
			continue;
		}
		break;
	}
	inline.content = inline.content.slice(length);
}

export function createAlertPlugin(md) {
	const alertRule = (state) => {
		const tokens = state.tokens;
		const removals = [];
		blockquotePairs(tokens).forEach((pair) => {
			const lead = blockquoteLead(pair, tokens);
			if (!lead) return;
			const match = ALERT_TYPE_PATTERN.exec(lead.inline.content || "");
			if (!match) return;
			const type = match[1].toLowerCase();
			pair.openToken.type = "md_alert_open";
			pair.openToken.tag = "div";
			pair.openToken.attrSet("class", `md-alert md-alert-${type}`);
			pair.openToken.attrSet("data-alert", type);
			pair.closeToken.type = "md_alert_close";
			pair.closeToken.tag = "div";
			const rest = lead.inline.content.slice(match[0].length);
			if (!rest.trim()) {
				removals.push(pair.openIndex + 1);
			} else {
				trimInlinePrefix(lead.inline, match[0].length);
			}
		});
		removals.sort((a, b) => b - a).forEach((start) => tokens.splice(start, 3));
	};
	md.core.ruler.after("inline", "md_alert", alertRule);
	md.renderer.rules.md_alert_open = (tokens, index) => {
		const token = tokens[index];
		return `<div class="${token.attrGet("class")}" data-alert="${token.attrGet("data-alert")}">`;
	};
	md.renderer.rules.md_alert_close = () => "</div>";
	return md;
}

export function createCollapsePlugin(md) {
	const collapseRule = (state) => {
		const tokens = state.tokens;
		const removals = [];
		blockquotePairs(tokens).forEach((pair) => {
			const lead = blockquoteLead(pair, tokens);
			if (!lead) return;
			const match = COLLAPSE_PATTERN.exec(lead.inline.content || "");
			if (!match) return;
			const title = match[1].trim();
			pair.openToken.type = "md_collapse_open";
			pair.openToken.tag = "div";
			pair.openToken.meta = { title };
			pair.closeToken.type = "md_collapse_close";
			pair.closeToken.tag = "div";
			const rest = lead.inline.content.slice(match[0].length);
			if (!rest.trim()) {
				removals.push(pair.openIndex + 1);
			} else {
				trimInlinePrefix(lead.inline, match[0].length);
			}
		});
		removals.sort((a, b) => b - a).forEach((start) => tokens.splice(start, 3));
	};
	md.core.ruler.after("inline", "md_collapse", collapseRule);
	md.renderer.rules.md_collapse_open = (tokens, index) => {
		const title = tokens[index].meta?.title || "";
		return `<details open class="md-collapse"><summary>${md.utils.escapeHtml(title)}</summary><div class="md-collapse-body">`;
	};
	md.renderer.rules.md_collapse_close = () => "</div></details>";
	return md;
}

export const previewPlugins = [
	{ type: "plantuml", plugin: plantUmlPlugin, options: {} },
	{ type: "link-card", plugin: createLinkCardPlugin, options: {} },
	{ type: "image-caption", plugin: createImageCaptionPlugin, options: {} },
	{ type: "md-alert", plugin: createAlertPlugin, options: {} },
	{ type: "md-collapse", plugin: createCollapsePlugin, options: {} },
];
