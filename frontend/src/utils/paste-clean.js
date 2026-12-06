import DOMPurify from "dompurify";

const ALLOWED_TAGS = [
  "p", "br", "div",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li",
  "blockquote", "pre", "code",
  "strong", "b", "em", "i", "del", "s",
  "a", "img",
  "table", "thead", "tbody", "tr", "th", "td",
  "hr",
];

const ALLOWED_ATTR = ["href", "src", "alt", "title", "data-language"];

// 网页与 Word 会带大量排版属性，显式禁止，防止依赖 DOMPurify 默认配置的变动。
const FORBID_ATTR = [
  "style", "class", "id",
  "color", "face", "size", "bgcolor",
  "width", "height", "align", "valign",
  "border", "cellpadding", "cellspacing", "dir", "lang",
];

const LINK_PROTOCOL = /^(?:https?:\/\/|mailto:|tel:)/i;
const HTTP_PROTOCOL = /^https?:\/\//i;
const ANY_PROTOCOL = /^[a-z][a-z0-9+.-]*:/i;
const SAFE_URI = /^(?:(?:https?|mailto|tel):|[^a-z+.-]|[a-z+.-]+(?:[^a-z+.-:]|$))/i;

function safeHref(value) {
  return typeof value === "string" && LINK_PROTOCOL.test(value.trim()) ? value : null;
}

function safeImgSrc(value) {
  if (typeof value !== "string") return null;
  const src = value.trim();
  if (!src) return null;
  if (HTTP_PROTOCOL.test(src)) return src;
  // 协议相对地址（//host）字面上是相对路径，实际会走外部协议，按外链处理。
  if (src.startsWith("//")) return null;
  // 安全的 data:image/* URI —— 剪贴板里的图片常以 data URI 形式存在
  if (/^data:image\/[a-z0-9+.-]+(?:;base64)?,/i.test(src)) return src;
  if (ANY_PROTOCOL.test(src)) return null;
  return src;
}

function stripUnsafeUrls(node) {
  if (!node || node.nodeType !== 1) return;
  const tag = node.nodeName.toLowerCase();
  if (tag === "a" && node.hasAttribute("href") && safeHref(node.getAttribute("href")) === null) {
    node.removeAttribute("href");
  }
  if (tag === "img" && safeImgSrc(node.getAttribute("src")) === null) {
    node.removeAttribute("src");
  }
}

export function cleanPastedHtml(html) {
  if (typeof html !== "string" || !html) return "";
  DOMPurify.addHook("afterSanitizeAttributes", stripUnsafeUrls);
  try {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      FORBID_ATTR,
      KEEP_CONTENT: true,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      ALLOWED_URI_REGEXP: SAFE_URI,
    });
  } finally {
    DOMPurify.removeHook("afterSanitizeAttributes", stripUnsafeUrls);
  }
}

export function extractPastedHtml(clipboardData) {
  if (!clipboardData || typeof clipboardData.getData !== "function") {
    return { html: "", text: "" };
  }
  return {
    html: cleanPastedHtml(clipboardData.getData("text/html") || ""),
    text: clipboardData.getData("text/plain") || "",
  };
}
