const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const INDENTED_CODE = /^(?: {4,}|\t)/;

// 去掉目录展示用的 Markdown 行内标记，只保留可读文字。
function cleanHeadingText(raw) {
  return raw
    .replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/`+/g, "")
    .replace(/\*\*|__|~~|\*|_/g, "")
    .trim();
}

// 从 Markdown 正文提取 ATX 标题，忽略围栏代码块与缩进代码。
export function extractHeadings(markdown) {
  if (typeof markdown !== "string") return [];
  const lines = markdown.split(/\r?\n/);
  const headings = [];
  let fence = "";
  for (const line of lines) {
    if (fence) {
      const match = line.match(FENCE);
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length && /^ {0,3}[`~]+[ \t]*$/.test(line)) {
        fence = "";
      }
      continue;
    }
    if (INDENTED_CODE.test(line)) continue;
    const open = line.match(FENCE);
    if (open) {
      fence = open[1];
      continue;
    }
    const match = line.match(ATX_HEADING);
    if (!match) continue;
    const text = cleanHeadingText(match[2] ?? "");
    headings.push({ level: match[1].length, text, index: headings.length });
  }
  return headings;
}

const TASK_ITEM = /^\s{0,3}[-*+]\s+\[([ xX])\]/;
const CANVAS_LANGUAGES = new Set(["ns-board", "ns-flowchart", "ns-mindmap"]);

// 取围栏起始行的语言标记，如 ```ns-board、~~~ns-flowchart。
function fenceLanguage(line) {
  const match = line.match(/^ {0,3}(?:`{3,}|~{3,})[ \t]*([^\s`~]+)?/);
  return (match?.[1] || "").toLowerCase();
}

// 统计正文字符数：画布类围栏（含围栏行与整段内容）不计入，其余按 String.length 累计。
export function countNoteChars(markdown) {
  if (typeof markdown !== "string") return 0;
  const parts = markdown.split(/(\r?\n)/);
  let total = 0;
  let fence = "";
  let canvas = false;
  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i];
    const newline = parts[i + 1] || "";
    const match = line.match(FENCE);
    if (fence) {
      const closed = match && match[1][0] === fence[0] && match[1].length >= fence.length && /^ {0,3}[`~]+[ \t]*$/.test(line);
      if (!canvas) total += line.length + newline.length;
      if (closed) {
        fence = "";
        canvas = false;
      }
      continue;
    }
    if (match) {
      fence = match[1];
      canvas = CANVAS_LANGUAGES.has(fenceLanguage(line));
      if (!canvas) total += line.length + newline.length;
      continue;
    }
    total += line.length + newline.length;
  }
  return total;
}

// 统计任务列表完成进度，跳过围栏代码块。
export function countTaskItems(markdown) {
  if (typeof markdown !== "string") return { total: 0, checked: 0 };
  let total = 0;
  let checked = 0;
  let fence = "";
  for (const line of markdown.split(/\r?\n/)) {
    const match = line.match(FENCE);
    if (fence) {
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length && /^ {0,3}[`~]+[ \t]*$/.test(line)) {
        fence = "";
      }
      continue;
    }
    if (match) {
      fence = match[1];
      continue;
    }
    const task = line.match(TASK_ITEM);
    if (!task) continue;
    total += 1;
    if (task[1].toLowerCase() === "x") checked += 1;
  }
  return { total, checked };
}
