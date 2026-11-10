import { nextTick, watch } from "vue";
import vizUrl from "@plantuml/core/viz-global.js?url";
import themesUrl from "@plantuml/core/themes.js?url";
import { isDark } from "../stores/theme.js";
import { sanitizeDiagramSvg } from "./sanitize.js";

const cache = new Map();
const cacheLimit = 50;
let enginePromise = null;
let themesPromise = null;
let mermaidPromise = null;
let mermaidTheme = "";
let flowchartPromise = null;
let vizPromise = null;
let refreshing = false;
let refreshQueued = false;
let renderVersion = 0;

export const DIAGRAM_LANGUAGES = [
	{
		id: "plantuml",
		label: "PlantUML",
		aliases: ["plantuml", "puml"],
		color: "#4c8bf5",
		templates: [
			{
				id: "sequence",
				label: "序列图 (Sequence)",
				source: `@startuml
Alice -> Bob: 认证请求
Bob --> Alice: 认证响应
@enduml`,
			},
			{
				id: "timing",
				label: "时序图 (Timing)",
				source: `@startuml
robust "Web Browser" as WB
concise "Web User" as WU

@0
WB is Idle
WU is Waiting

@100
WB is Processing
WU is Waiting

@300
WB is Waiting
@enduml`,
			},
			{
				id: "usecase",
				label: "用例图 (Use Case)",
				source: `@startuml
left to right direction
actor 用户
rectangle 系统 {
  用户 --> (登录)
  用户 --> (查看订单)
  (登录) .> (校验密码) : include
}
@enduml`,
			},
			{
				id: "class",
				label: "类图 (Class)",
				source: `@startuml
class 用户 {
  +String 名称
  +登录()
}
class 订单 {
  +String 编号
  +提交()
}
用户 "1" --> "*" 订单 : 创建
@enduml`,
			},
			{
				id: "flowchart",
				label: "流程图 (Flowchart)",
				source: `@startuml
start
:接收请求;
if (参数合法?) then (是)
  :处理业务;
else (否)
  :返回错误;
endif
stop
@enduml`,
			},
			{
				id: "activity",
				label: "活动图 (Activity)",
				source: `@startuml
|用户|
start
:提交表单;
|系统|
:校验参数;
:保存数据;
|用户|
:收到结果;
stop
@enduml`,
			},
			{
				id: "component",
				label: "组件图 (Component)",
				source: `@startuml
package "前端" {
  [Web 应用]
}
package "后端" {
  [API 服务]
}
database "数据库" {
  [MySQL]
}
[Web 应用] --> [API 服务]
[API 服务] --> [MySQL]
@enduml`,
			},
			{
				id: "state",
				label: "状态图 (State)",
				source: `@startuml
[*] --> 待支付
待支付 --> 已支付 : 支付成功
待支付 --> 已取消 : 超时
已支付 --> 已完成 : 发货
已完成 --> [*]
@enduml`,
			},
			{
				id: "object",
				label: "对象图 (Object)",
				source: `@startuml
object 用户 {
  名称 = "张三"
  角色 = "管理员"
}
object 订单 {
  编号 = "A1001"
  金额 = 99.00
}
用户 --> 订单 : 创建
@enduml`,
			},
			{
				id: "deployment",
				label: "部署图 (Deployment)",
				source: `@startuml
node "浏览器" {
  [Web 应用]
}
node "应用服务器" {
  [API 服务]
}
database "数据库服务器" {
  [MySQL]
}
[Web 应用] --> [API 服务] : HTTPS
[API 服务] --> [MySQL] : SQL
@enduml`,
			},
		],
	},
	{
		id: "mermaid",
		label: "Mermaid",
		aliases: ["mermaid"],
		color: "#e5534b",
		templates: [
			{
				id: "flowchart",
				label: "流程图 (Flowchart)",
				source: `flowchart TD
  A[开始] --> B{是否通过}
  B -->|是| C[执行操作]
  B -->|否| D[返回修改]
  C --> E[结束]
  D --> E`,
			},
			{
				id: "sequence",
				label: "时序图 (Sequence)",
				source: `sequenceDiagram
  participant U as 用户
  participant S as 服务端
  U->>S: 提交请求
  S-->>U: 返回结果`,
			},
			{
				id: "class",
				label: "类图 (Class)",
				source: `classDiagram
  class 用户 {
    +String 名称
    +登录()
  }
  class 订单 {
    +String 编号
    +提交()
  }
  用户 "1" --> "*" 订单 : 创建`,
			},
			{
				id: "state",
				label: "状态图 (State)",
				source: `stateDiagram-v2
  [*] --> 待支付
  待支付 --> 已支付 : 支付成功
  已支付 --> 已完成 : 发货
  已完成 --> [*]`,
			},
			{
				id: "gantt",
				label: "甘特图 (Gantt)",
				source: `gantt
  title 项目计划
  dateFormat YYYY-MM-DD
  section 阶段一
  需求 :a1, 2026-01-01, 7d
  设计 :a2, after a1, 5d
  section 阶段二
  开发 :b1, after a2, 10d`,
			},
			{
				id: "pie",
				label: "饼图 (Pie)",
				source: `pie title 流量来源
  "搜索" : 45
  "直接访问" : 30
  "外部链接" : 25`,
			},
			{
				id: "er",
				label: "ER 图 (ER)",
				source: `erDiagram
  用户 ||--o{ 订单 : 创建
  订单 ||--|{ 订单项 : 包含
  用户 {
    string 名称
  }
  订单 {
    string 编号
  }`,
			},
			{
				id: "journey",
				label: "用户旅程图 (Journey)",
				source: `journey
  title 用户下单旅程
  section 浏览
    打开首页: 5: 用户
    搜索商品: 4: 用户
  section 下单
    加入购物车: 4: 用户
    提交订单: 3: 用户`,
			},
		],
	},
	{
		id: "flowchart",
		label: "Flowchart",
		aliases: ["flowchart", "flow"],
		color: "#3fa66b",
		templates: [
			{
				id: "basic",
				label: "基础流程 (Basic)",
				source: `st=>start: 开始
op=>operation: 处理数据
e=>end: 结束
st->op->e`,
			},
			{
				id: "branch",
				label: "条件分支 (Branch)",
				source: `st=>start: 开始
cond=>condition: 是否通过?
yes=>operation: 执行操作
no=>operation: 返回修改
e=>end: 结束
st->cond
cond(yes)->yes->e
cond(no)->no->e`,
			},
			{
				id: "loop",
				label: "循环流程 (Loop)",
				source: `st=>start: 开始
op=>operation: 读取数据
cond=>condition: 还有数据?
e=>end: 结束
st->op->cond
cond(yes)->op
cond(no)->e`,
			},
		],
	},
	{
		id: "graphviz",
		label: "Graphviz",
		aliases: ["graphviz", "dot"],
		color: "#6f7cff",
		templates: [
			{
				id: "basic",
				label: "基础有向图 (Basic)",
				source: `digraph G {
  rankdir=LR;
  A [label="开始"];
  B [label="处理"];
  C [label="结束"];
  A -> B -> C;
}`,
			},
			{
				id: "org",
				label: "组织结构 (Org Chart)",
				source: `digraph hierarchy {
  node [shape=box];
  总经理 -> {市场部 人事部 技术部};
  市场部 -> {销售处 广告处};
  技术部 -> IT经理;
  {rank=same; IT经理 销售处 广告处}
}`,
			},
			{
				id: "dependency",
				label: "模块依赖 (Dependency)",
				source: `digraph G {
  main -> parse -> execute;
  main -> init;
  main -> cleanup;
  execute -> make_string;
  execute -> printf;
}`,
			},
			{
				id: "chain",
				label: "证书链 (Certificate Chain)",
				source: `digraph G {
  "根证书" [style=filled, fillcolor=green];
  "中间证书" [style=filled, fillcolor=cyan];
  "服务器证书" [style=filled, fillcolor=peru];
  "根证书" -> "中间证书" -> "服务器证书";
}`,
			},
		],
	},
];

const ALIAS_INDEX = new Map();
for (const item of DIAGRAM_LANGUAGES) {
	for (const alias of item.aliases) ALIAS_INDEX.set(alias, item);
}

export function resolveDiagramLanguage(language) {
	if (!language) return null;
	return ALIAS_INDEX.get(String(language).trim().toLowerCase()) || null;
}

export function isDiagramLanguage(language) {
	return Boolean(resolveDiagramLanguage(language));
}

export function diagramTemplates(language) {
	return resolveDiagramLanguage(language)?.templates || [];
}

export function diagramTemplate(language, templateId = "") {
	const templates = diagramTemplates(language);
	if (!templates.length) return "";
	const matched = templateId ? templates.find((item) => item.id === templateId) : null;
	return (matched || templates[0]).source;
}

export function diagramTemplateId(language, source) {
	const text = String(source ?? "").trim();
	if (!text) return "";
	const matched = diagramTemplates(language).find((item) => item.source.trim() === text);
	return matched?.id || "";
}

export function diagramLabel(language) {
	return resolveDiagramLanguage(language)?.label || "文本绘图";
}

// 绘图卡片布局：按「语言 + 规范化源码」指纹存到 localStorage，编辑态与阅读态共用。
const DIAGRAM_LAYOUT_PREFIX = "ns-diagram-layout:v1";
const DIAGRAM_WIDTH_MIN = 0.25;
const DIAGRAM_WIDTH_MAX = 0.75;
const DIAGRAM_HEIGHT_MIN = 240;
const DIAGRAM_HEIGHT_MAX = 1200;

function normalizeDiagramSource(source) {
	return String(source ?? "").replace(/\r\n?/g, "\n").trim();
}

function diagramLanguageId(language) {
	const definition = resolveDiagramLanguage(language);
	return definition?.id || String(language ?? "").trim().toLowerCase();
}

export function diagramLayoutKey(language, source) {
	const languageId = diagramLanguageId(language);
	const text = normalizeDiagramSource(source);
	if (!languageId || !text) return "";
	// FNV-1a 32 位，足够区分单篇文档内的绘图源码。
	let hash = 0x811c9dc5;
	for (let index = 0; index < text.length; index += 1) {
		hash ^= text.charCodeAt(index);
		hash = Math.imul(hash, 0x01000193);
	}
	return `${DIAGRAM_LAYOUT_PREFIX}:${languageId}:${(hash >>> 0).toString(36)}`;
}

function diagramStorage() {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
}

export function clampDiagramWidth(value) {
	const number = Number(value);
	if (!Number.isFinite(number)) return (DIAGRAM_WIDTH_MIN + DIAGRAM_WIDTH_MAX) / 2;
	return Math.min(DIAGRAM_WIDTH_MAX, Math.max(DIAGRAM_WIDTH_MIN, number));
}

export function clampDiagramHeight(value) {
	const limit = Math.min(typeof window === "undefined" ? DIAGRAM_HEIGHT_MAX : (Number(window.innerHeight) || DIAGRAM_HEIGHT_MAX) * 0.8, DIAGRAM_HEIGHT_MAX);
	const number = Number(value);
	if (!Number.isFinite(number)) return Math.min(limit, Math.max(DIAGRAM_HEIGHT_MIN, 336));
	return Math.min(limit, Math.max(DIAGRAM_HEIGHT_MIN, number));
}

function readDiagramLayoutRecord(key) {
	const storage = diagramStorage();
	if (!key || !storage) return null;
	try {
		const raw = storage.getItem(key);
		if (!raw) return null;
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : null;
	} catch {
		return null;
	}
}

function normalizeStoredWidth(value) {
	if (value === null || value === undefined || value === "") return null;
	const number = Number(value);
	return Number.isFinite(number) ? clampDiagramWidth(number) : null;
}

function normalizeStoredHeight(value) {
	if (value === null || value === undefined || value === "") return null;
	const number = Number(value);
	return Number.isFinite(number) ? clampDiagramHeight(number) : null;
}

export function readDiagramLayout(language, source) {
	const record = readDiagramLayoutRecord(diagramLayoutKey(language, source));
	return {
		width: normalizeStoredWidth(record?.width),
		height: normalizeStoredHeight(record?.height),
	};
}

export function writeDiagramLayout(language, source, patch) {
	const storage = diagramStorage();
	const key = diagramLayoutKey(language, source);
	if (!key || !storage || !patch) return;
	const record = { ...(readDiagramLayoutRecord(key) || {}) };
	if (Object.prototype.hasOwnProperty.call(patch, "width")) {
		if (patch.width === null || patch.width === undefined) delete record.width;
		else if (Number.isFinite(Number(patch.width))) record.width = clampDiagramWidth(patch.width);
	}
	if (Object.prototype.hasOwnProperty.call(patch, "height")) {
		if (patch.height === null || patch.height === undefined) delete record.height;
		else if (Number.isFinite(Number(patch.height))) record.height = clampDiagramHeight(patch.height);
	}
	const width = normalizeStoredWidth(record.width);
	const height = normalizeStoredHeight(record.height);
	try {
		if (width === null && height === null) {
			storage.removeItem(key);
			return;
		}
		const next = {};
		if (width !== null) next.width = width;
		if (height !== null) next.height = height;
		storage.setItem(key, JSON.stringify(next));
	} catch {
		// 隐私模式或配额不足时忽略，布局仅保留在当前会话。
	}
}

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

function loadPlantUmlEngine() {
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

function loadPlantUmlThemes() {
	if (!themesPromise) {
		themesPromise = injectScript(themesUrl).catch((error) => {
			themesPromise = null;
			console.warn("PlantUML 主题加载失败，图将继续按默认主题渲染", error);
		});
	}
	return themesPromise;
}

function normalizePlantUmlSource(source) {
	const value = source.trim();
	return value.startsWith("@startuml") ? value : `@startuml\n${value}\n@enduml`;
}

async function renderPlantUml(source, dark) {
	const engine = await loadPlantUmlEngine();
	if (/^\s*!theme\b/m.test(source)) await loadPlantUmlThemes();
	const lines = normalizePlantUmlSource(source).split("\n");
	const rendered = new Promise((resolve, reject) => {
		engine.renderToString(
			lines,
			resolve,
			(message) => reject(new Error(message || "未知错误")),
			{ dark, maxSvgSize: 8192 },
		);
	});
	// PlantUML 语法错误时回调可能不触发，超时后按失败处理。
	let timer = null;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new Error("渲染超时，请检查 PlantUML 语法")), 12000);
	});
	try {
		return await Promise.race([rendered, timeout]);
	} finally {
		clearTimeout(timer);
	}
}

async function loadMermaid() {
	if (!mermaidPromise) {
		mermaidPromise = import("mermaid")
			.then((module) => module.default ?? module)
			.catch((error) => {
				mermaidPromise = null;
				throw error;
			});
	}
	return mermaidPromise;
}

async function renderMermaid(source, dark) {
	const mermaid = await loadMermaid();
	const theme = dark ? "dark" : "default";
	if (mermaidTheme !== theme) {
		mermaid.initialize({
			startOnLoad: false,
			securityLevel: "strict",
			suppressErrorRendering: true,
			theme,
			fontFamily: "inherit",
			flowchart: { htmlLabels: false, useMaxWidth: true },
			sequence: { useMaxWidth: true },
			gantt: { useMaxWidth: true },
		});
		mermaidTheme = theme;
	}
	const id = `ns-mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	const { svg } = await mermaid.render(id, source);
	return svg;
}

async function loadFlowchart() {
	if (!flowchartPromise) {
		flowchartPromise = import("flowchart.js")
			.then((module) => module.default ?? module)
			.catch((error) => {
				flowchartPromise = null;
				throw error;
			});
	}
	return flowchartPromise;
}

async function renderFlowchart(source, dark) {
	const flowchart = await loadFlowchart();
	const chart = flowchart.parse(source);
	if (!chart) throw new Error("Flowchart 语法错误");
	const host = document.createElement("div");
	host.style.cssText = "position:fixed;left:-100000px;top:0;width:1000px;height:800px;visibility:hidden;";
	document.body.appendChild(host);
	try {
		chart.drawSVG(host, {
			"line-color": dark ? "#8aa79a" : "#4d7260",
			"element-color": dark ? "#8aa79a" : "#4d7260",
			"font-color": dark ? "#e6efe9" : "#2f3b34",
			"font-family": "inherit",
			"line-width": 1.5,
			fill: dark ? "#1f2a26" : "#ffffff",
			symbols: {
				start: { "fill-color": dark ? "#9ecfba" : "#4d7260", "font-color": "#ffffff" },
				end: { "fill-color": dark ? "#9ecfba" : "#4d7260", "font-color": "#ffffff" },
			},
		});
		return host.innerHTML;
	} finally {
		host.remove();
	}
}

async function loadViz() {
	if (!vizPromise) {
		vizPromise = import("@viz-js/viz")
			.then((module) => module.instance())
			.catch((error) => {
				vizPromise = null;
				throw error;
			});
	}
	return vizPromise;
}

async function renderGraphviz(source) {
	const viz = await loadViz();
	const result = viz.render(source, { format: "svg", engine: "dot" });
	if (result.status !== "success" || !result.output) {
		throw new Error(result.errors?.[0]?.message || "Graphviz 语法错误");
	}
	return result.output;
}

const RENDERERS = {
	plantuml: renderPlantUml,
	mermaid: renderMermaid,
	flowchart: renderFlowchart,
	graphviz: renderGraphviz,
};

function remember(key, svg) {
	cache.set(key, svg);
	if (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
}

export function renderDiagram(language, source, dark = isDark.value) {
	const definition = resolveDiagramLanguage(language);
	if (!definition) return Promise.reject(new Error("不支持的绘图语言"));
	const text = String(source ?? "").trim();
	if (!text) return Promise.resolve("");
	const key = `${definition.id}|${dark ? "d" : "l"}|${text}`;
	const cached = cache.get(key);
	if (cached) return Promise.resolve(cached);
	const pending = (async () => {
		const raw = await RENDERERS[definition.id](text, dark);
		const svg = sanitizeDiagramSvg(raw);
		if (!svg) throw new Error("未能生成图形");
		remember(key, svg);
		return svg;
	})();
	cache.set(key, pending);
	pending.catch(() => cache.delete(key));
	return pending;
}

// 阅读态只恢复高度，宽度由文档排版决定。
function applyReadingLayout(block, language, source) {
	const layout = readDiagramLayout(language, source);
	if (layout.height !== null) {
		block.style.height = `${layout.height}px`;
		block.classList.add("ns-diagram-has-height");
	} else {
		block.style.removeProperty("height");
		block.classList.remove("ns-diagram-has-height");
	}
}

async function renderReadingBlock(block) {
	const language = block.dataset.diagramLang;
	const encoded = block.dataset.diagramSource;
	const source = encoded ? decodeBase64(encoded) : "";
	if (!source) return;
	block.dataset.diagramState = "pending";
	const version = renderVersion;
	try {
		const svg = await renderDiagram(language, source, isDark.value);
		if (version !== renderVersion || !block.isConnected) return;
		const figure = document.createElement("figure");
		figure.className = "ns-diagram-figure";
		figure.innerHTML = svg;
		block.replaceChildren(figure);
		block.classList.remove("is-error");
		applyReadingLayout(block, language, source);
		block.dataset.diagramState = "done";
	} catch (error) {
		if (version !== renderVersion || !block.isConnected) return;
		const message = document.createElement("p");
		message.className = "ns-diagram-error";
		message.textContent = `${diagramLabel(language)} 渲染失败：${error?.message || error || "未知错误"}`;
		const pre = document.createElement("pre");
		pre.className = "ns-diagram-source";
		const code = document.createElement("code");
		code.textContent = source;
		pre.append(code);
		block.classList.add("is-error");
		block.replaceChildren(message, pre);
		applyReadingLayout(block, language, source);
		block.dataset.diagramState = "done";
	}
}

export async function refreshDiagrams() {
	if (refreshing) {
		refreshQueued = true;
		return;
	}
	refreshing = true;
	try {
		do {
			refreshQueued = false;
			await nextTick();
			const blocks = [...document.querySelectorAll(".ns-diagram")].filter((block) => !block.dataset.diagramState);
			await Promise.all(blocks.map(renderReadingBlock));
		} while (refreshQueued);
	} finally {
		refreshing = false;
	}
}

export function diagramPlugin(md) {
	const fence = md.renderer.rules.fence;
	md.renderer.rules.fence = function (tokens, index, options, env, self) {
		const token = tokens[index];
		const language = (token.info || "").trim().split(/\s+/)[0].toLowerCase();
		const definition = resolveDiagramLanguage(language);
		if (!definition) return fence.call(md.renderer, tokens, index, options, env, self);
		const source = token.content.trim();
		if (!source) return "";
		return `<div class="ns-diagram" data-diagram-lang="${definition.id}" data-diagram-source="${encodeBase64(source)}"><span class="ns-diagram-loading">正在渲染 ${definition.label} 图…</span></div>\n`;
	};
	return md;
}

watch(isDark, () => {
	renderVersion += 1;
	document.querySelectorAll(".ns-diagram").forEach((block) => {
		delete block.dataset.diagramState;
		block.classList.remove("is-error");
		const loading = document.createElement("span");
		loading.className = "ns-diagram-loading";
		loading.textContent = `正在渲染 ${diagramLabel(block.dataset.diagramLang)} 图…`;
		block.replaceChildren(loading);
	});
	refreshDiagrams();
});
