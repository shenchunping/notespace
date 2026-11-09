import { nextTick, watch } from "vue";
import vizUrl from "@plantuml/core/viz-global.js?url";
import themesUrl from "@plantuml/core/themes.js?url";
import { isDark } from "../stores/theme.js";
import { sanitizeMarkdown } from "./sanitize.js";

const cache = new Map();
const cacheLimit = 50;
let enginePromise = null;
let themesPromise = null;
let refreshing = false;
let refreshQueued = false;
let renderVersion = 0;

export function encodeBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodeBase64(value) {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function injectScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = url;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error(`脚本加载失败：${url}`));
    };
    document.head.appendChild(script);
  });
}

function loadEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      await injectScript(vizUrl);
      globalThis.PLANTUML_VIZ = globalThis.PLANTUML_VIZ || globalThis.Viz;
      return import("@plantuml/core");
    })().catch((error) => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

function loadThemes() {
  if (!themesPromise) {
    themesPromise = injectScript(themesUrl).catch((error) => {
      themesPromise = null;
      console.warn("PlantUML 主题加载失败，图将继续按默认主题渲染", error);
    });
  }
  return themesPromise;
}

function normalizeSource(source) {
  const value = source.trim();
  return value.startsWith("@startuml") ? value : `@startuml\n${value}\n@enduml`;
}

function remember(key, svg) {
  cache.set(key, svg);
  if (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
}

function renderPlantUml(source, dark) {
  const key = `${dark ? "d" : "l"}|${source}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  return (async () => {
    const engine = await loadEngine();
    if (/^\s*!theme\b/m.test(source)) await loadThemes();
    const lines = normalizeSource(source).split("\n");
    const svg = await new Promise((resolve, reject) => {
      engine.renderToString(
        lines,
        resolve,
        (message) => reject(new Error(message || "未知错误")),
        { dark, maxSvgSize: 8192 },
      );
    });
    remember(key, svg);
    return svg;
  })();
}

async function renderBlock(block) {
  const encoded = block.dataset.plantumlSource;
  const source = encoded ? decodeBase64(encoded) : "";
  if (!source) return;
  block.dataset.plantumlState = "pending";
  const version = renderVersion;
  try {
    const svg = await renderPlantUml(source, isDark.value);
    if (version !== renderVersion || !block.isConnected) return;
    const figure = document.createElement("figure");
    figure.className = "plantuml-figure";
    figure.innerHTML = sanitizeMarkdown(svg);
    block.replaceChildren(figure);
    block.dataset.plantumlState = "done";
  } catch (error) {
    if (version !== renderVersion || !block.isConnected) return;
    const message = document.createElement("p");
    message.className = "plantuml-error";
    message.textContent = `PlantUML 渲染失败：${error?.message || error || "未知错误"}`;
    const pre = document.createElement("pre");
    pre.className = "plantuml-source";
    const code = document.createElement("code");
    code.textContent = source;
    pre.append(code);
    block.classList.add("plantuml-block-error");
    block.replaceChildren(message, pre);
    block.dataset.plantumlState = "done";
  }
}

export async function refreshPlantUml() {
  if (refreshing) {
    refreshQueued = true;
    return;
  }
  refreshing = true;
  try {
    do {
      refreshQueued = false;
      await nextTick();
      const blocks = [...document.querySelectorAll(".plantuml-block")].filter((block) => !block.dataset.plantumlState);
      await Promise.all(blocks.map(renderBlock));
    } while (refreshQueued);
  } finally {
    refreshing = false;
  }
}

export function plantUmlPlugin(md) {
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = function (tokens, index, options, env, self) {
    const token = tokens[index];
    const language = (token.info || "").trim().split(/\s+/)[0].toLowerCase();
    if (language !== "plantuml" && language !== "puml") return fence.call(md.renderer, tokens, index, options, env, self);
    const source = token.content.trim();
    if (!source) return "";
    return `<div class="plantuml-block" data-plantuml-source="${encodeBase64(source)}"><span class="plantuml-loading">正在渲染 PlantUML 图…</span></div>\n`;
  };
}

watch(isDark, () => {
  renderVersion += 1;
  document.querySelectorAll(".plantuml-block").forEach((block) => {
    delete block.dataset.plantumlState;
    block.classList.remove("plantuml-block-error");
    const loading = document.createElement("span");
    loading.className = "plantuml-loading";
    loading.textContent = "正在渲染 PlantUML 图…";
    block.replaceChildren(loading);
  });
  refreshPlantUml();
});
