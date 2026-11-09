const BR_PLACEHOLDER = /^[ \t]*<br\s*\/?>[ \t]*$/i;
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;

// Milkdown 用 <br /> 表示空段落占位，预览前统一还原为空行；围栏代码块内保持原样。
export function normalizePreviewMarkdown(markdown) {
  if (typeof markdown !== "string" || !/<br/i.test(markdown)) return markdown || "";
  let fence = "";
  return markdown
    .split("\n")
    .map((line) => {
      const match = line.match(FENCE);
      if (fence) {
        if (match && match[1][0] === fence[0] && match[1].length >= fence.length) fence = "";
        return line;
      }
      if (match) {
        fence = match[1];
        return line;
      }
      return BR_PLACEHOLDER.test(line) ? "" : line;
    })
    .join("\n");
}
