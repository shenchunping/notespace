const MAX_URL_LENGTH = 2048;
const MAX_LABEL_LENGTH = 80;

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function isLinkCardUrl(text) {
  if (typeof text !== "string") return false;
  const value = text.trim();
  if (!value || value.length > MAX_URL_LENGTH) return false;
  if (!/^https?:\/\//i.test(value)) return false;
  return !/\s/.test(value);
}

export function linkCardInfo(url) {
  if (!isLinkCardUrl(url)) return null;
  const value = url.trim();
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  const domain = parsed.hostname.replace(/^www\./i, "");
  const withoutProtocol = value.replace(/^https?:\/\//i, "");
  const readable = withoutProtocol.endsWith("/") ? withoutProtocol.slice(0, -1) : withoutProtocol;
  const label = readable.length > MAX_LABEL_LENGTH ? `${readable.slice(0, MAX_LABEL_LENGTH - 1)}…` : readable;
  return { url: value, domain, label };
}

function linkCardHtml(info) {
  const url = escapeHtml(info.url);
  const domain = escapeHtml(info.domain);
  const label = escapeHtml(info.label);
  return `<div class="link-card"><a class="link-card-link" href="${url}" target="_blank" rel="noopener noreferrer"><span class="link-card-domain">${domain}</span><span class="link-card-label">${label}</span></a></div>`;
}

function linkCardRule(state) {
  const tokens = state.tokens;
  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index].type !== "paragraph_open") continue;
    const inline = tokens[index + 1];
    const close = tokens[index + 2];
    if (!inline || inline.type !== "inline" || !close || close.type !== "paragraph_close") continue;
    const children = inline.children;
    if (!Array.isArray(children) || children.length !== 3) continue;
    const [open, text, linkClose] = children;
    if (open.type !== "link_open" || text.type !== "text" || linkClose.type !== "link_close") continue;
    const href = open.attrGet("href");
    if (!href || text.content.trim() !== href || !isLinkCardUrl(href)) continue;
    const info = linkCardInfo(href);
    if (!info) continue;

    const token = new state.Token("html_block", "", 0);
    token.content = linkCardHtml(info);
    token.block = true;
    token.map = tokens[index].map;
    tokens.splice(index, 3, token);
  }
}

export function createLinkCardPlugin(md) {
  md.core.ruler.push("link_card", linkCardRule);
  return md;
}
