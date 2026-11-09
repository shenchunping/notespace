import { plantUmlPlugin } from "./plantuml.js";
import { createLinkCardPlugin, escapeHtml } from "./link-card.js";

const attachmentIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M2 12.5C2 9.46 4.46 7 7.5 7H18c2.21 0 4 1.79 4 4s-1.79 4-4 4H9.5C8.12 15 7 13.88 7 12.5S8.12 10 9.5 10H17v2H9.41c-.55 0-.55 1 0 1H18c1.1 0 2-.9 2-2s-.9-2-2-2H7.5C5.57 9 4 10.57 4 12.5S5.57 16 7.5 16H17v2H7.5C4.46 18 2 15.54 2 12.5z"/></svg>`;
const umlIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M22 11V3h-7v3H9V3H2v8h7V8h2v10h4v3h7v-8h-7v3h-2V8h2v3z"/></svg>`;

export const customSlashItems = [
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

export const previewPlugins = [
	{ type: "plantuml", plugin: plantUmlPlugin, options: {} },
	{ type: "link-card", plugin: createLinkCardPlugin, options: {} },
	{ type: "image-caption", plugin: createImageCaptionPlugin, options: {} },
];
