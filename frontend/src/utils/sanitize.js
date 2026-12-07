import DOMPurify from "dompurify";

const EXTRA_TAGS = ["figure", "figcaption", "audio", "video", "source", "details", "summary"];

const EXTRA_ATTR = [
  "class",
  "style",
  "controls",
  "preload",
  "poster",
  "download",
  "width",
  "height",
  // 高级表格：合并单元格与表格级属性（DOMPurify 默认放行，显式保留避免配置变动误删）
  "colspan",
  "rowspan",
  "data-ns-table",
  "data-border",
  "data-width",
  "data-color-scheme",
  "data-colwidth",
  "data-header-column",
];

const SAFE_STYLE_PROPERTIES = new Set([
  "width",
  "max-width",
  "height",
  "max-height",
  "aspect-ratio",
  "object-fit",
  "object-position",
  "transform",
  "transform-origin",
  "border",
  "border-color",
  "border-width",
  "border-style",
  "border-radius",
  "box-shadow",
  "text-align",
  "vertical-align",
  "margin",
  "margin-left",
  "margin-right",
  "color",
  "background-color",
  "font-size",
]);

const UNSAFE_STYLE_VALUE = /(?:url\s*\(|expression|javascript:|@import|behavior)/i;

function filterStyleAttribute(node) {
  if (!node || node.nodeType !== 1 || typeof node.hasAttribute !== "function") return;
  if (!node.hasAttribute("style")) return;
  const raw = node.getAttribute("style") || "";
  const kept = raw
    .split(";")
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .filter((declaration) => {
      const colon = declaration.indexOf(":");
      if (colon <= 0) return false;
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      if (!SAFE_STYLE_PROPERTIES.has(property) || !value) return false;
      return !UNSAFE_STYLE_VALUE.test(value);
    })
    .join("; ");
  if (kept) node.setAttribute("style", kept);
  else node.removeAttribute("style");
}

if (!DOMPurify.nsStyleFilterAttached) {
  DOMPurify.addHook("afterSanitizeAttributes", filterStyleAttribute);
  DOMPurify.nsStyleFilterAttached = true;
}

export function sanitizeMarkdown(html) {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    ADD_TAGS: EXTRA_TAGS,
    ADD_ATTR: EXTRA_ATTR,
    // These are SVG drawing data, not URLs. Preserve the editor's native path
    // icons without allowing event handlers or bypassing href/src validation.
    ADD_URI_SAFE_ATTR: ["d", "viewBox", "points", "transform"],
    // Authorized share attachments are rendered through local object URLs.
    // #notespace-note/ 是站内笔记引用（hash 链接默认放行），旧 notespace://note/ 继续兼容。
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|blob:https?:|notespace:\/\/note\/|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const EXTERNAL_CSS_URL = /url\(\s*['"]?(?!#|data:image\/)[^)]*\)/gi;
const EXTERNAL_REFERENCE = /^(?:#|data:image\/|blob:)/i;
const CSS_AT_RULE = /@import[^;]*;?/gi;
const CSS_EXPRESSION = /expression\s*\(/gi;

function sanitizeCssText(css) {
  if (!css) return css;
  return css
    .replace(CSS_AT_RULE, "")
    .replace(CSS_EXPRESSION, "")
    .replace(EXTERNAL_CSS_URL, "none");
}

function sanitizeCssAttribute(node) {
  if (!node || node.nodeType !== 1 || typeof node.getAttribute !== "function") return;
  if (!node.hasAttribute("style")) return;
  const raw = sanitizeCssText(node.getAttribute("style") || "");
  if (raw) node.setAttribute("style", raw);
  else node.removeAttribute("style");
}

function sanitizeStyleElement(node) {
  if (!node || node.nodeType !== 1) return;
  if (String(node.tagName || "").toLowerCase() !== "style") return;
  node.textContent = sanitizeCssText(node.textContent || "");
}

function blockExternalReferences(node) {
  if (!node || node.nodeType !== 1 || typeof node.getAttribute !== "function") return;
  const names = node.getAttributeNames?.() || [];
  for (const attr of names) {
    const value = node.getAttribute(attr) || "";
    if (!EXTERNAL_CSS_URL.test(value)) continue;
    EXTERNAL_CSS_URL.lastIndex = 0;
    node.setAttribute(attr, value.replace(EXTERNAL_CSS_URL, "none"));
  }
  const tag = String(node.tagName || "").toLowerCase();
  if (!["image", "use", "feimage", "a", "script"].includes(tag)) return;
  for (const attr of ["href", "xlink:href", "src"]) {
    if (!node.hasAttribute(attr)) continue;
    const value = (node.getAttribute(attr) || "").trim();
    if (!EXTERNAL_REFERENCE.test(value)) node.removeAttribute(attr);
  }
}

// SVG 属性值多数是绘图数据（viewBox、transform、fill 等）而非 URL，
// 使用宽松匹配保留几何属性，外部引用由 blockExternalReferences 单独清理。
const SAFE_URI_PATTERN = /^(?:(?:https?|mailto|tel):|blob:https?:|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i;

let diagramPurifier = null;

function getDiagramPurifier() {
  if (diagramPurifier) return diagramPurifier;
  // 独立的 DOMPurify 实例，避免沿用正文的内联样式白名单。
  const purify = DOMPurify();
  purify.addHook("uponSanitizeElement", (node, data) => {
    if (data.tagName !== "foreignobject") return;
    const parent = node.parentElement;
    if (!parent || parent.namespaceURI !== SVG_NAMESPACE) {
      node.parentNode?.removeChild(node);
    }
  });
  purify.addHook("afterSanitizeAttributes", (node) => {
    sanitizeCssAttribute(node);
    sanitizeStyleElement(node);
    blockExternalReferences(node);
  });
  diagramPurifier = (dirty) =>
    purify.sanitize(dirty, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ["style", "foreignObject"],
      ADD_ATTR: ["xmlns", "xmlns:xlink"],
      ADD_URI_SAFE_ATTR: ["viewBox", "d", "points", "transform", "width", "height"],
      HTML_INTEGRATION_POINTS: { foreignobject: true },
      ALLOWED_URI_REGEXP: SAFE_URI_PATTERN,
    });
  return diagramPurifier;
}

// 文本绘图输出的 SVG 需要保留填充、描边、marker 与内部 <style>，
// 但必须移除脚本、事件、javascript: 与外部资源引用。
export function sanitizeDiagramSvg(svg) {
  if (typeof svg !== "string" || !svg.trim()) return "";
  return getDiagramPurifier()(svg);
}
