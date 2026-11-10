const BR_PLACEHOLDER = /^[ \t]*<br\s*\/?>[ \t]*$/i;
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;
const EMPTY_PARAGRAPH = "<p><br /></p>";

// Milkdown 用独占一行的 <br /> 表示空段落，裸 <br> 只有行内高度，这里替换为等价段落；围栏代码块内保持原样。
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
      return BR_PLACEHOLDER.test(line) ? EMPTY_PARAGRAPH : line;
    })
    .join("\n");
}
