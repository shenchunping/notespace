const NS_IMG_PATTERN = /([#&?])ns-img=([^#]*)/;

const ALIGN_VALUES = new Set(["l", "c", "r"]);
const RATIO_VALUES = new Set(["1x1", "4x3", "16x9", "3x4"]);
const POS_VALUES = new Set(["t", "c", "b", "l", "r"]);
const ROT_VALUES = new Set([90, 180, 270]);
const LINK_PATTERN = /^(https?:|mailto:|tel:|\/|#)/i;

const RATIO_CSS = {
  "1x1": "1/1",
  "4x3": "4/3",
  "16x9": "16/9",
  "3x4": "3/4",
};

const POSITION_CSS = {
  t: "top",
  c: "center",
  b: "bottom",
  l: "left",
  r: "right",
};

export const IMAGE_WIDTH_PRESETS = [25, 50, 75, 100];

function emptyStyle() {
  return {
    width: null,
    height: null,
    align: null,
    border: false,
    shadow: false,
    ratio: null,
    pos: null,
    rot: null,
    alt: null,
    link: null,
  };
}

function normalizeAlt(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 500) : null;
}

function normalizeLink(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /javascript:/i.test(trimmed)) return null;
  return LINK_PATTERN.test(trimmed) ? trimmed : null;
}

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isValidInt(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function normalizeWidth(width) {
  if (!isPlainObject(width)) return null;
  const value = Number(width.value);
  if (width.unit === "%") {
    return isValidInt(value, 1, 100) ? { value, unit: "%" } : null;
  }
  if (width.unit === "px") {
    return isValidInt(value, 1, 4000) ? { value, unit: "px" } : null;
  }
  return null;
}

function normalizeStyle(style) {
  const next = emptyStyle();
  if (!isPlainObject(style)) return next;
  next.width = normalizeWidth(style.width);
  next.height = isValidInt(Number(style.height), 1, 4000) ? Number(style.height) : null;
  next.align = ALIGN_VALUES.has(style.align) ? style.align : null;
  next.border = style.border === true;
  next.shadow = style.shadow === true;
  next.ratio = RATIO_VALUES.has(style.ratio) ? style.ratio : null;
  next.pos = POS_VALUES.has(style.pos) ? style.pos : null;
  next.rot = ROT_VALUES.has(Number(style.rot)) ? Number(style.rot) : null;
  next.alt = normalizeAlt(style.alt);
  next.link = normalizeLink(style.link);
  return next;
}

function parseWidthToken(token) {
  const body = token.slice(2);
  const percent = /^(\d{1,3})p$/.exec(body);
  if (percent) {
    const value = Number(percent[1]);
    return isValidInt(value, 1, 100) ? { value, unit: "%" } : null;
  }
  const pixels = /^(\d{1,4})$/.exec(body);
  if (pixels) {
    const value = Number(pixels[1]);
    return isValidInt(value, 1, 4000) ? { value, unit: "px" } : null;
  }
  return null;
}

function parseHeightToken(token) {
  const match = /^h-(\d{1,4})$/.exec(token);
  if (!match) return null;
  const value = Number(match[1]);
  return isValidInt(value, 1, 4000) ? value : null;
}

function parseTokens(params, style) {
  if (typeof params !== "string" || !params) return;
  params.split(";").forEach((raw) => {
    const token = raw.trim();
    if (!token) return;
    if (!style.width && token.startsWith("w-")) {
      style.width = parseWidthToken(token);
      return;
    }
    if (style.height == null && token.startsWith("h-")) {
      style.height = parseHeightToken(token);
      return;
    }
    if (!style.align && token.startsWith("align-")) {
      const value = token.slice(6);
      if (ALIGN_VALUES.has(value)) style.align = value;
      return;
    }
    if (token === "border") {
      style.border = true;
      return;
    }
    if (token === "shadow") {
      style.shadow = true;
      return;
    }
    if (!style.ratio && token.startsWith("ratio-")) {
      const value = token.slice(6);
      if (RATIO_VALUES.has(value)) style.ratio = value;
      return;
    }
    if (!style.pos && token.startsWith("pos-")) {
      const value = token.slice(4);
      if (POS_VALUES.has(value)) style.pos = value;
      return;
    }
    if (style.rot == null && token.startsWith("rot-")) {
      const value = Number(token.slice(4));
      if (ROT_VALUES.has(value)) style.rot = value;
      return;
    }
    if (!style.alt && token.startsWith("alt-")) {
      try {
        style.alt = normalizeAlt(decodeURIComponent(token.slice(4)));
      } catch {
        style.alt = null;
      }
      return;
    }
    if (!style.link && token.startsWith("link-")) {
      try {
        style.link = normalizeLink(decodeURIComponent(token.slice(5)));
      } catch {
        style.link = null;
      }
    }
  });
}

export function parseImageStyle(src) {
  if (typeof src !== "string") return { base: "", style: emptyStyle() };
  const style = emptyStyle();
  const match = NS_IMG_PATTERN.exec(src);
  if (!match) return { base: src, style };
  const start = match.index;
  const base = src.slice(0, start) + src.slice(start + match[0].length);
  parseTokens(match[2], style);
  return { base, style };
}

export function hasImageStyle(style) {
  const next = normalizeStyle(style);
  return !!(
    next.width ||
    next.height != null ||
    next.align ||
    next.border ||
    next.shadow ||
    next.ratio ||
    next.pos ||
    next.rot != null ||
    next.alt ||
    next.link
  );
}

export function serializeImageStyle(style) {
  const next = normalizeStyle(style);
  const tokens = [];
  if (next.width) {
    tokens.push(next.width.unit === "%" ? `w-${next.width.value}p` : `w-${next.width.value}`);
  }
  if (next.height != null) tokens.push(`h-${next.height}`);
  if (next.align) tokens.push(`align-${next.align}`);
  if (next.border) tokens.push("border");
  if (next.shadow) tokens.push("shadow");
  if (next.ratio) tokens.push(`ratio-${next.ratio}`);
  if (next.pos) tokens.push(`pos-${next.pos}`);
  if (next.rot != null) tokens.push(`rot-${next.rot}`);
  if (next.alt) tokens.push(`alt-${encodeURIComponent(next.alt)}`);
  if (next.link) tokens.push(`link-${encodeURIComponent(next.link)}`);
  return tokens.join(";");
}

export function withImageStyle(src, patch) {
  if (typeof src !== "string") return "";
  const { base, style } = parseImageStyle(src);
  if (!isPlainObject(patch)) return src;
  const merged = { ...style };
  Object.keys(patch).forEach((key) => {
    const value = patch[key];
    if (value === undefined || value === null || value === false) {
      merged[key] = key === "border" || key === "shadow" ? false : null;
    } else {
      merged[key] = value;
    }
  });
  const tokens = serializeImageStyle(merged);
  if (!tokens) return base;
  const separator = base.includes("#") ? "&" : "#";
  return `${base}${separator}ns-img=${tokens}`;
}

export function resetImageStyle(src) {
  return parseImageStyle(src).base;
}

export function imageStyleClassList(style) {
  const next = normalizeStyle(style);
  const classes = [];
  if (next.align) classes.push(`ns-img-align-${next.align}`);
  if (next.border) classes.push("ns-img-border");
  if (next.shadow) classes.push("ns-img-shadow");
  if (next.rot != null) classes.push(`ns-img-rot-${next.rot}`);
  return classes;
}

export function imageStyleAttributes(style) {
  const next = normalizeStyle(style);
  const figureParts = [];
  if (next.width) {
    figureParts.push(`width:${next.width.value}${next.width.unit}`);
    figureParts.push("max-width:100%");
  }
  const frameParts = [];
  if (next.ratio) {
    frameParts.push(`aspect-ratio:${RATIO_CSS[next.ratio]}`);
  }
  const imgParts = [];
  if (next.height != null) imgParts.push(`height:${next.height}px`);
  if (next.pos) imgParts.push(`object-position:${POSITION_CSS[next.pos]}`);
  if (next.rot != null) imgParts.push(`transform:rotate(${next.rot}deg)`);
  return {
    figureStyle: figureParts.join(";"),
    frameStyle: frameParts.join(";"),
    imgStyle: imgParts.join(";"),
  };
}
