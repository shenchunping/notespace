import { computed, reactive } from "vue";

const GLOBAL_KEY = "notespace:typography:global";
const NOTE_KEY_PREFIX = "notespace:typography:note:";

const FONT_STACKS = {
  sans: 'Inter, "Segoe UI", "Microsoft YaHei", sans-serif',
  serif: '"Songti SC", SimSun, Georgia, serif',
  kai: '"Kaiti SC", KaiTi, serif',
  mono: 'Consolas, "Microsoft YaHei", monospace',
};

const DEFAULTS = {
  fontFamily: "sans",
  fontSize: 16,
  lineHeight: 1.8,
  paragraphGap: 0.9,
  pageWidth: 780,
};

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存储不可用时仅保留内存状态。 */
  }
}

function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* 存储不可用时忽略。 */
  }
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function inRange(value, min, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function normalizeTypography(input, base = DEFAULTS) {
  const source = input && typeof input === "object" ? input : {};
  const fallback = base || DEFAULTS;
  const fontFamily = Object.prototype.hasOwnProperty.call(FONT_STACKS, source.fontFamily) ? source.fontFamily : fallback.fontFamily;
  const fontSize = Number.isInteger(source.fontSize) && source.fontSize >= 14 && source.fontSize <= 20 ? source.fontSize : fallback.fontSize;
  const lineHeight = inRange(source.lineHeight, 1.4, 2.4) ? round1(source.lineHeight) : fallback.lineHeight;
  const paragraphGap = inRange(source.paragraphGap, 0.4, 1.6) ? round1(source.paragraphGap) : fallback.paragraphGap;
  const pageWidth = Number.isInteger(source.pageWidth) && source.pageWidth >= 640 && source.pageWidth <= 1000 ? source.pageWidth : fallback.pageWidth;
  return { fontFamily, fontSize, lineHeight, paragraphGap, pageWidth };
}

function noteKey(path) {
  return NOTE_KEY_PREFIX + path;
}

export const globalTypography = reactive(normalizeTypography(readJson(GLOBAL_KEY)));

export function readNoteTypography(path) {
  if (!path) return normalizeTypography(globalTypography);
  return normalizeTypography(readJson(noteKey(path)), globalTypography);
}

export function hasNoteOverride(path) {
  return Boolean(path) && readJson(noteKey(path)) !== null;
}

export function saveTypography(scope, path, settings) {
  const normalized = normalizeTypography(settings, scope === "note" ? globalTypography : DEFAULTS);
  if (scope === "note") {
    if (path) writeJson(noteKey(path), normalized);
    return normalized;
  }
  writeJson(GLOBAL_KEY, normalized);
  Object.assign(globalTypography, normalized);
  return normalized;
}

export function resetTypography(scope, path) {
  if (scope === "note") {
    if (path) removeKey(noteKey(path));
    return;
  }
  writeJson(GLOBAL_KEY, DEFAULTS);
  Object.assign(globalTypography, DEFAULTS);
}

export function typographyVars(settings) {
  const value = normalizeTypography(settings);
  return {
    "--doc-font-family": FONT_STACKS[value.fontFamily],
    "--doc-font-size": `${value.fontSize}px`,
    "--doc-line-height": String(value.lineHeight),
    "--doc-paragraph-gap": `${value.paragraphGap}em`,
    "--doc-width": `${value.pageWidth}px`,
  };
}

export const globalTypographyVars = computed(() => typographyVars(globalTypography));
