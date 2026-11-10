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
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|blob:https?:|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}
