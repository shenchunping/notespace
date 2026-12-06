const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const TABLE_SEPARATOR = /^\s*\|?[\s:|-]+\|?\s*$/;

// 把时间值统一转成毫秒时间戳，无法解析时返回 NaN。
function toTime(value) {
	if (value instanceof Date) return value.getTime();
	if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
	if (typeof value === "string" && value.trim()) {
		const numeric = Number(value);
		if (Number.isFinite(numeric)) return numeric;
		const parsed = Date.parse(value);
		return Number.isFinite(parsed) ? parsed : NaN;
	}
	return NaN;
}

// 取本地自然日的 00:00 时间戳。
function startOfDay(time) {
	const date = new Date(time);
	date.setHours(0, 0, 0, 0);
	return date.getTime();
}

// 去掉单行 Markdown 标记，只保留可读文字。
function cleanLine(line) {
	let text = line;
	if (TABLE_SEPARATOR.test(text) && text.includes("-")) return "";
	text = text.replace(/^\s{0,3}(?:>\s?)+/, "");
	text = text.replace(/^\s{0,3}#{1,6}\s+/, "");
	text = text.replace(/^\s{0,3}[-*+]\s+\[[ xX]\]\s*/, "");
	text = text.replace(/^\s{0,3}(?:[-*+]|\d+[.)])\s+/, "");
	text = text.replace(/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/, "");
	text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "");
	text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
	text = text.replace(/<[^>]*>/g, "");
	text = text.replace(/`+([^`]*)`+/g, "$1");
	text = text.replace(/(\*\*|__)(.*?)\1/g, "$2");
	text = text.replace(/(~~)(.*?)\1/g, "$2");
	text = text.replace(/(\*|_)(.*?)\1/g, "$2");
	text = text.replace(/\|/g, " ");
	return text;
}

// 从 Markdown 正文提取纯文本摘要，跳过围栏代码块（含画布源码）与常见标记。
export function noteExcerpt(markdown, limit = 90) {
	if (typeof markdown !== "string") return "";
	const lines = markdown.split(/\r?\n/);
	const kept = [];
	let fence = "";
	for (const line of lines) {
		const match = line.match(FENCE);
		if (fence) {
			if (match && match[1][0] === fence[0] && match[1].length >= fence.length && /^ {0,3}[`~]+[ \t]*$/.test(line)) fence = "";
			continue;
		}
		if (match) {
			fence = match[1];
			continue;
		}
		kept.push(line);
	}
	const text = kept
		.map((line) => cleanLine(line))
		.join(" ")
		.replace(/\s+/g, " ")
		.trim();
	if (!text) return "";
	if (text.length <= limit) return text;
	return text.slice(0, limit).trimEnd() + "…";
}

// 相对时间：刚刚 / N 分钟前 / N 小时前 / 昨天 / N 天前（第 7 天仍显示）/ 本地日期（超过 7 天），按自然日比较。
export function formatRelativeTime(value, now = Date.now()) {
	const time = toTime(value);
	const current = toTime(now);
	if (!Number.isFinite(time) || !Number.isFinite(current)) return "";
	const diff = current - time;
	if (diff < 60 * 1000) return "刚刚";
	if (diff < 60 * 60 * 1000) return Math.floor(diff / (60 * 1000)) + " 分钟前";
	const todayStart = startOfDay(current);
	const dayDiff = Math.round((todayStart - startOfDay(time)) / (24 * 60 * 60 * 1000));
	if (dayDiff <= 0) return Math.max(1, Math.floor(diff / (60 * 60 * 1000))) + " 小时前";
	if (dayDiff === 1) return "昨天";
	if (dayDiff <= 7) return dayDiff + " 天前";
	return new Date(time).toLocaleDateString("zh-CN");
}

// 按日期把笔记分成今天、昨天、本周、更早四组，空分组不返回。
export function groupNotesByDate(notes, field = "modified", now = Date.now()) {
	const list = Array.isArray(notes) ? notes : [];
	const current = toTime(now);
	const base = Number.isFinite(current) ? current : Date.now();
	const todayStart = startOfDay(base);
	const yesterday = new Date(todayStart);
	yesterday.setDate(yesterday.getDate() - 1);
	const yesterdayStart = yesterday.getTime();
	const monday = new Date(todayStart);
	const weekday = monday.getDay();
	monday.setDate(monday.getDate() - ((weekday + 6) % 7));
	const weekStart = monday.getTime();
	const buckets = { today: [], yesterday: [], week: [], earlier: [] };
	for (const note of list) {
		const time = toTime(note?.[field]);
		if (!Number.isFinite(time)) buckets.earlier.push(note);
		else if (time >= todayStart) buckets.today.push(note);
		else if (time >= yesterdayStart) buckets.yesterday.push(note);
		else if (time >= weekStart) buckets.week.push(note);
		else buckets.earlier.push(note);
	}
	return [
		{ key: "today", label: "今天", notes: buckets.today },
		{ key: "yesterday", label: "昨天", notes: buckets.yesterday },
		{ key: "week", label: "本周", notes: buckets.week },
		{ key: "earlier", label: "更早", notes: buckets.earlier },
	].filter((group) => group.notes.length);
}
