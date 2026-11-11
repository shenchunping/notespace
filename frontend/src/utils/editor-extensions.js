import { diagramPlugin } from "./diagrams.js";
import { canvasFencePlugin } from "./canvas/integration.js";
import { createLinkCardPlugin, escapeHtml } from "./link-card.js";
import { parseAttachmentUrl, formatFileSize } from "./attachments.js";
import {
	parseImageStyle,
	hasImageStyle,
	imageStyleClassList,
	imageStyleAttributes,
} from "./image-style.js";

const attachmentIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M2 12.5C2 9.46 4.46 7 7.5 7H18c2.21 0 4 1.79 4 4s-1.79 4-4 4H9.5C8.12 15 7 13.88 7 12.5S8.12 10 9.5 10H17v2H9.41c-.55 0-.55 1 0 1H18c1.1 0 2-.9 2-2s-.9-2-2-2H7.5C5.57 9 4 10.57 4 12.5S5.57 16 7.5 16H17v2H7.5C4.46 18 2 15.54 2 12.5z"/></svg>`;
const umlIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M22 11V3h-7v3H9V3H2v8h7V8h2v10h4v3h7v-8h-7v3h-2V8h2v3z"/></svg>`;
const alertIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>`;
const collapseIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm0 2v14h14V5H5zm3.3 3.3L12 12l3.7-3.7 1.4 1.4L12 14.8 6.9 9.7l1.4-1.4z"/></svg>`;
const fileIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z"/></svg>`;
const audioIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>`;
const videoIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z"/></svg>`;
const emojiIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zM8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM12 17.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z"/></svg>`;
const dateIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M19 3h-1V1h-2v2H8V1H6v2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 18H5V9h14v12zM5 7V5h14v2H5zm3 3h2v2H8v-2zm4 0h2v2h-2v-2z"/></svg>`;
const statusIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.4-3.9-3.9 1.4-1.4 2.5 2.5 5.7-5.7 1.4 1.4-7.1 7.1z"/></svg>`;

export const customSlashItems = [
	{ id: "alert", group: "advanced", label: "高亮块", icon: alertIcon },
	{ id: "collapse", group: "advanced", label: "折叠块", icon: collapseIcon },
	{ id: "attachment", group: "advanced", label: "附件", icon: attachmentIcon },
	{ id: "diagram", group: "advanced", label: "文本绘图", icon: umlIcon },
	{ id: "file", group: "insert", label: "本地文件", icon: fileIcon },
	{ id: "audio", group: "insert", label: "本地音频", icon: audioIcon },
	{ id: "video", group: "insert", label: "本地视频", icon: videoIcon },
	{ id: "emoji", group: "insert", label: "表情", icon: emojiIcon },
	{ id: "date", group: "insert", label: "日期", icon: dateIcon },
	{ id: "status", group: "insert", label: "状态", icon: statusIcon },
];

function renderStyledImage(token) {
	const src = token?.attrGet?.("src") || "";
	const rawAlt = token?.attrGet?.("alt") || "";
	const title = token?.attrGet?.("title") || token?.title || "";
	const { base, style } = parseImageStyle(src);
	const alt = style.alt || (/^\d+(\.\d+)?$/.test(rawAlt.trim()) ? "" : rawAlt);
	const classes = ["md-image-figure", ...imageStyleClassList(style)].join(" ");
	const { figureStyle, frameStyle, imgStyle } = imageStyleAttributes(style);
	const caption = title ? `<figcaption>${escapeHtml(title)}</figcaption>` : "";
	const imageTag = `<img class="ns-image" src="${escapeHtml(base)}" alt="${escapeHtml(alt)}" title="${escapeHtml(title)}" style="${escapeHtml(imgStyle)}">`;
	const linked = style.link
		? `<a class="ns-image-link" href="${escapeHtml(style.link)}" target="_blank" rel="noopener noreferrer">${imageTag}</a>`
		: imageTag;
	return `<figure class="${classes}" style="${escapeHtml(figureStyle)}"><div class="md-image-frame" style="${escapeHtml(frameStyle)}">${linked}</div>${caption}</figure>`;
}

// 图片存在 title 或 #ns-img 样式片段时包裹 figure，title 作为图注。
export function createImageCaptionPlugin(md) {
	const rules = md.renderer.rules;
	if (rules.image && rules.image.captionWrapped) return md;
	const renderImage =
		rules.image ||
		((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
	const wrapped = (tokens, index, options, env, self) => {
		const token = tokens[index];
		const src = token?.attrGet?.("src") || "";
		const title = token?.attrGet?.("title") || token?.title || "";
		const { style } = parseImageStyle(src);
		if (!hasImageStyle(style) && !title) {
			return renderImage(tokens, index, options, env, self);
		}
		return renderStyledImage(token);
	};
	wrapped.captionWrapped = true;
	rules.image = wrapped;
	return md;
}

function attachmentCardHtml(meta) {
	const info = meta && typeof meta === "object" ? meta : {};
	const name = escapeHtml(info.name || "附件");
	const downloadName = escapeHtml(info.name || "");
	const sizeText = info.size ? formatFileSize(info.size) : "";
	const downloadUrl = escapeHtml(info.downloadUrl || "");
	if (info.kind === "audio" || info.kind === "video") {
		const sizeNode = sizeText ? `<span class="ns-media-size">${escapeHtml(sizeText)}</span>` : "";
		const media =
			info.kind === "audio"
				? `<audio controls preload="metadata" src="${escapeHtml(info.base || "")}"></audio>`
				: `<video controls preload="metadata" src="${escapeHtml(info.base || "")}"></video>`;
		return `<span class="ns-media-card ns-media-${info.kind}">${media}<span class="ns-media-meta"><span class="ns-media-name">${name}</span>${sizeNode}</span><a class="ns-media-download" href="${downloadUrl}" download="${downloadName}">下载</a></span>`;
	}
	const ext = escapeHtml(String(info.ext || "file").toUpperCase());
	const sizeNode = sizeText ? `<span class="ns-attachment-size">${escapeHtml(sizeText)}</span>` : "";
	return `<a class="ns-attachment-card" href="${downloadUrl}" target="_blank" rel="noopener noreferrer" download="${downloadName}"><span class="ns-attachment-icon">${ext}</span><span class="ns-attachment-name">${name}</span>${sizeNode}<span class="ns-attachment-download">下载</span></a>`;
}

// 附件链接渲染为文件卡片，音频/视频渲染为媒体卡。
export function createAttachmentCardPlugin(md) {
	const attachmentRule = (state) => {
		state.tokens.forEach((token) => {
			if (token.type !== "inline" || !Array.isArray(token.children)) return;
			const children = token.children;
			for (let index = 0; index < children.length; index += 1) {
				const open = children[index];
				if (open.type !== "link_open") continue;
				let depth = 0;
				let closeIndex = -1;
				for (let cursor = index; cursor < children.length; cursor += 1) {
					const child = children[cursor];
					if (child.type === "link_open") {
						depth += 1;
					} else if (child.type === "link_close") {
						depth -= 1;
						if (depth === 0) {
							closeIndex = cursor;
							break;
						}
					}
				}
				if (closeIndex < 0) continue;
				const inner = children.slice(index + 1, closeIndex);
				if (!inner.length || inner[0].type === "image") {
					index = closeIndex;
					continue;
				}
				const href = open.attrGet("href") || "";
				const linkText = inner
					.filter((child) => child.type === "text" || child.type === "code_inline")
					.map((child) => child.content || "")
					.join("")
					.trim();
				const parsed = parseAttachmentUrl(href, linkText);
				if (!parsed || parsed.kind === "image") {
					index = closeIndex;
					continue;
				}
				open.type = "ns_attachment_open";
				open.tag = "";
				open.meta = parsed;
				const close = children[closeIndex];
				close.type = "ns_attachment_close";
				close.tag = "";
				close.meta = parsed;
				children.splice(index + 1, closeIndex - index - 1);
				index += 1;
			}
		});
	};
	md.core.ruler.after("inline", "ns_attachment", attachmentRule);
	md.renderer.rules.ns_attachment_open = (tokens, index) =>
		attachmentCardHtml(tokens[index].meta);
	md.renderer.rules.ns_attachment_close = () => "";
	return md;
}

// 预览端 markdown-it 会把非链接的 [ 转义为 \[，因此模式需兼容前导反斜杠。
export const ALERT_TYPE_PATTERN = /^\\?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/i;
export const COLLAPSE_MARKER = "[!COLLAPSE]";
const COLLAPSE_PATTERN = /^\\?\[!COLLAPSE\][ \t]*([^\n]*)(?:\n|$)/i;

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
	md.core.ruler.push("md_alert", alertRule);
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
	md.core.ruler.push("md_collapse", collapseRule);
	md.renderer.rules.md_collapse_open = (tokens, index) => {
		const title = tokens[index].meta?.title || "";
		return `<details open class="md-collapse"><summary>${md.utils.escapeHtml(title)}</summary><div class="md-collapse-body">`;
	};
	md.renderer.rules.md_collapse_close = () => "</div></details>";
	return md;
}

export const previewPlugins = [
	{ type: "diagram", plugin: diagramPlugin, options: {} },
	{ type: "ns-canvas", plugin: canvasFencePlugin, options: {} },
	{ type: "link-card", plugin: createLinkCardPlugin, options: {} },
	{ type: "image-caption", plugin: createImageCaptionPlugin, options: {} },
	{ type: "ns-attachment", plugin: createAttachmentCardPlugin, options: {} },
	{ type: "md-alert", plugin: createAlertPlugin, options: {} },
	{ type: "md-collapse", plugin: createCollapsePlugin, options: {} },
];
