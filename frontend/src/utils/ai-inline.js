// AI 输入与用户消息共用的内嵌标签文案与引用标识。

export function referenceKey(reference) {
	if (!reference) return "";
	const identity = reference.noteId || reference.notePath || "";
	if (reference.kind === "note") return `note:${identity}`;
	if (reference.kind === "canvas") return `canvas:${identity}:${reference.canvasIndex ?? ""}`;
	return `range:${identity}:${String(reference.quote || "").replace(/\s+/g, " ").trim()}`;
}

export function referenceKindLabel(reference) {
	if (reference?.kind === "canvas") return "画板";
	if (reference?.kind === "note") return "整篇";
	if (reference?.kind === "range") return "文字片段";
	return "引用";
}

export function referenceTagLabel(reference) {
	const title = String(reference?.title || "").trim();
	const kind = referenceKindLabel(reference);
	return title ? `《${title}》· ${kind}` : kind;
}
