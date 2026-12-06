# 画板导入与笔记卫生修复 - 实现计划

## Task 1: 画板导入连线绑定（P0）
- **Status**: `completed`
- **Completion Evidence**:
  - `convertLakeboardToCanvas` 改为两遍处理：先收集节点与 `nodeIds`，再仅对两端都存在于集合的 `line` 生成边；`parseEdgeEndpoint` 支持对象/JSON 字符串，`mapEdgeAnchor` 映射 `top/right/bottom/left → n/e/s/w`。
  - 新增 `bindEdgeEnd`，SVG `<line>` 与 `<path>` 分支改为真实节点绑定，任一端绑定失败即丢弃。
  - 已无 `nodeId: createId(...)` 形式的悬空端点。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 修改 `frontend/src/utils/canvas/import-yuque.js` 的 `convertLakeboardToCanvas`：
    - 把 `source` / `target` 规范化为对象（字符串先 `JSON.parse`，失败则该边跳过），读取 `id` 与 `connection`。
    - `connection` 映射锚点：`top → n`、`right → e`、`bottom → s`、`left → w`，已是 `n/e/s/w` 原样保留。
    - 节点 id 统一 `String(item.id)`，节点与边使用同一 id；边仅在两端的 nodeId 均存在于本次节点集合时输出。
    - 箭头：`target.marker` / `item.markerEnd` / `item.arrowEnd` 有值时 `arrowEnd` 取 `arrow`，否则默认 `arrow`；`source.marker` / `item.arrowStart` 有值时 `arrowStart` 取 `arrow`，否则 `none`。
    - 需要先收集节点再生成边（或记录 id 集合后统一过滤），禁止输出随机 nodeId。
  - 同步修复 `convertSvgToCanvas` 中 `<line>`（L560-579）与 `<path>`（L581-606）分支：
    - 新增 `bindEdgeEnd(x, y, nodes, tolerance)`：端点落在某节点包围盒内（容差约 12px）则返回该节点与最接近的边锚点（按端点相对中心方向判定 n/e/s/w），否则返回 null。
    - 两端都绑定成功才 push 边，并写入真实 `nodeId` 与 `anchor`；否则丢弃该边。
  - 保持现有 kind 推断与空文档判断逻辑不变。
- **Acceptance Criteria Addressed**: AC-1
- **Test Requirements**:
  - `rule` TR-1.1: grep 确认 `convertLakeboardToCanvas` 中 line 分支不再出现 `createId("n")` 作为 `from/to` 的 nodeId。
  - `rule` TR-1.2: 静态检查所有 `edges.push` 前都有两端 nodeId 存在性校验。
  - `rule` TR-1.3: SVG 分支的 `line` / `path` 边生成使用 `bindEdgeEnd` 结果，缺失即 `continue`。
- **Notes**: 先 Read 文件最新内容，避免基于压缩历史编辑；注意 `source` 可能是 JSON 字符串也可能是对象。

## Task 2: 粘贴管线支持 data-language 与纯 Markdown（P0）
- **Status**: `completed`
- **Completion Evidence**:
  - `paste-clean.js` 的 `ALLOWED_ATTR` 增加 `data-language`，`ALLOW_DATA_ATTR: false` 保持不变；milkdown `code_block` 的 `parseDOM` 直接读取 `pre.dataset.language`，无需改写 DOM。
  - `MarkdownEditor.vue` 追加 `parserCtx` 导入与模块级 `editorCtx`，`setupBlockInteractions` 内保存编辑器上下文；`handlePaste` 新增纯文本 Markdown 分支（空文档整篇替换、非空文档插入）。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - `frontend/src/utils/paste-clean.js`：`ALLOWED_ATTR` 增加 `"data-language"`，保留 `ALLOW_DATA_ATTR: false`（只放行这一个属性），确保其它 `data-*` 仍被剥离。
  - `frontend/src/components/MarkdownEditor.vue` 的 `pasteCleanPlugin.handlePaste`：
    - HTML 分支无需改写 `<pre>` 结构：milkdown 7.23 的 `code_block` `parseDOM` 已直接读取 `pre.dataset.language`（见 `node_modules/@milkdown/preset-commonmark/lib/index.js` 的 `getAttrs: dom => ({ language: dom.dataset.language })`），只需消毒器不剥离该属性。
    - 无 `text/html` 时读取 `text/plain`：若包含块级 Markdown 标记（`#` 标题、``` 围栏、`-/*/+` 列表、有序列表、`>` 引用、表格分隔行、`---` 分隔线任一），用编辑器 Markdown 解析器解析（通过挂载时保存的编辑器 ctx 取 `parserCtx`，其类型为 `(text) => Node`），空文档（`doc.textContent.trim() === ""`）整篇替换，否则 `replaceSelection` 插入；成功后 `return true`。
    - 不含块级标记的纯文本保持原有行为（`return false`）。
    - 代码块内粘贴（`selection.$from.parent.type.spec.code`）的行为保持不变。
  - 仅在锁定版本支持的 `@milkdown/kit/core` 导出内取 `parserCtx`，不新增依赖。
- **Acceptance Criteria Addressed**: AC-2
- **Test Requirements**:
  - `rule` TR-2.1: grep `paste-clean.js` 白名单含 `data-language` 且 `ALLOW_DATA_ATTR` 仍为 `false`。
  - `rule` TR-2.2: `handlePaste` 中存在 `pre[data-language]` 归一化与 `text/plain` 块级标记判断两条分支。
  - `rule` TR-2.3: 纯文本无块级标记时不拦截（保留 `return false`）。
- **Notes**: 先确认 `parserCtx` 的导入方式与 `replaceAll` 用法与现有代码一致。

## Task 3: 笔记卫生（字数、恢复导航、前端版本号归一）（P1）
- **Status**: `completed`
- **Completion Evidence**:
  - `markdown-headings.js` 新增 `countNoteChars`，画布围栏（`ns-board` / `ns-flowchart` / `ns-mindmap`）整段跳过，普通代码块口径不变。
  - `WorkspaceLayout.vue` 新增 `noteChars` computed 并替换三处字数来源（导出元信息、编辑器属性、预览标题区）；`restoreNavigation` 增加 entries 存在性校验与 404 回退；`openNote` 与保存提交对 `modified` 做整数毫秒归一。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - `frontend/src/utils/markdown-headings.js` 新增 `countNoteChars(markdown)`：按行扫描，遇到 `ns-board` / `ns-flowchart` / `ns-mindmap` 围栏时整段跳过（含围栏行），其余内容按原样累计长度；非画布围栏代码块保持原有统计口径。
  - `frontend/src/layouts/WorkspaceLayout.vue`：
    - 新增 `const noteChars = computed(() => countNoteChars(content.value))`，替换导出元信息、编辑器 `:word-count`、预览标题区三处字数。
    - `restoreNavigation`：`target.type === "note"` 时先在 `state.value.entries` 中查找该路径（`type === "note"`）；不存在则清理导航缓存并回退 `choose(section.value, folder.value)`；存在再 `openNote`，若仍抛 404 同样清理并回退。
    - 打开笔记与保存提交时把 `modified` 归一为整数毫秒。
  - 不改动 `error` 提示组件本身，只消除失效路径这一常驻错误来源。
- **Acceptance Criteria Addressed**: AC-3, AC-5, AC-7（前端部分）
- **Test Requirements**:
  - `rule` TR-3.1: grep 确认 `WorkspaceLayout.vue` 不再用裸 `content.length` 作为字数来源。
  - `rule` TR-3.2: `restoreNavigation` 对 note 目标有 entries 存在性校验与 404 回退。
  - `rule` TR-3.3: 三处字数展示使用同一 computed。
- **Notes**: 保持 Vue 模板 Tab 缩进与现有条件 `template` 写法。

## Task 4: 阅读态画板标题（P1）
- **Status**: `completed`
- **Completion Evidence**:
  - `integration.js` fence 规则新增 `decodeCanvasDocument` 取标题：`decoded.ok && decoded.doc?.title` 时使用画布标题，否则回退类型名，二者共用同一转义结果。
  - 空画布分支与渲染/按钮结构未改动。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - `frontend/src/utils/canvas/integration.js` 的 `canvasFencePlugin` fence 规则：在解码 Base64 后，用 `decodeCanvasDocument(kind, source)` 取 `doc.title`。
  - 标题取值：`doc.title` 非空则使用，否则回退 `canvasReadingLabel(kind)`；对标题做 `escapeHtml`。
  - `data-canvas-title` 与标题栏文本使用同一标题；空画布分支保持现有类型名文案与结构不变。
  - 解码失败或标题为空时不影响 SVG 渲染，仍按回退标题输出。
- **Acceptance Criteria Addressed**: AC-4
- **Test Requirements**:
  - `rule` TR-4.1: fence 规则内 `title` 不再固定为 `canvasLabelOf(kind)`。
  - `rule` TR-4.2: `data-canvas-title` 与标题栏文本同源且经过转义。
- **Notes**: `decodeCanvasDocument` 已在文件顶部导入，直接复用。

## Task 5: 保存冲突语义与版本号精度（P1/P2）
- **Status**: `completed`
- **Completion Evidence**:
  - `resources.mjs` 新增 `timestamp` / `sameTimestamp`；`getNote` 与 `writeNote` 返回的 `modified` 均取整；`writeNote` 区分缺版本号（400）与版本冲突（409），新文件仍允许无版本号；`snapshot` / `restore` 改用容差比较。
  - `store.mjs` 扫描结果的 `modified` 改为 `Math.round(stat.mtimeMs)`。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - `backend/resources.mjs`：
    - 新增 `timestamp(value)` 与 `sameTimestamp(a, b)`：`timestamp` 返回安全整数毫秒；`sameTimestamp` 允许 ≤2ms 误差。
    - `getNote` 的 `modified` 与 `writeNote` 返回的 `modified` 使用 `timestamp`。
    - `writeNote` 版本校验：`old === null`（新文件）允许 `body.modified` 为 `null`/缺省；`old !== null` 时，`body.modified` 为 `null`/缺省 → 400 明确文案；否则版本不一致 → 现有 409 文案。
    - `snapshot` / `restore` 的版本比较改用 `sameTimestamp`。
  - `backend/store.mjs` 扫描结果的 `modified` 改为整数毫秒（`Math.round`）。
  - 不改动其它接口结构与错误码约定。
- **Acceptance Criteria Addressed**: AC-6, AC-7
- **Test Requirements**:
  - `rule` TR-5.1: `writeNote` 中缺失版本号与版本冲突是两条不同分支/文案。
  - `rule` TR-5.2: grep 确认所有对外的 `modified` 均经过 `timestamp` 或 `Math.round`。
  - `rule` TR-5.3: 新建笔记（文件不存在 + `modified: null`）路径不被 400 阻断。
- **Notes**: 只改版本相关逻辑，尽量不触碰 `writeNote` 其它行为。

## Task Dependencies
- 五个任务之间无代码文件重叠，可并行执行；建议顺序：Task 1 → Task 2 → Task 3 → Task 4 → Task 5。
