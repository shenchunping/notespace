# 画板导入与笔记卫生修复 Spec

## Why
上一轮把语雀「MySQL」笔记照搬到知间后，暴露出画板导入、粘贴导入、字数统计、保存冲突与启动恢复等多处缺陷：导入的画板连线全断、纯 Markdown 无法粘贴、字数被画布 JSON 撑大十倍、失效路径导致常驻报错等。这些问题直接影响「从语雀迁移笔记」这一核心场景的可用性，需逐项修复。

## What Changes
- **P0 画板连线绑定**：语雀 Lakeboard `line` 节点改用 `source`/`target` 中的节点 id 与连接方向（connection）生成连线，不再生成随机的悬空节点 id；SVG 导入分支同样按端点坐标绑定到真实节点，无法绑定的边直接丢弃。保证输出的 `edges` 不引用不存在的节点。
- **P0 粘贴管线**：HTML 粘贴放行 `data-language`（milkdown `code_block` 的 `parseDOM` 直接读取 `pre.dataset.language` 作为语言，无需额外改写 DOM）；无 `text/html` 且 `text/plain` 含块级 Markdown 标记时，用编辑器 Markdown 解析器解析后插入，实现整篇 Markdown 粘贴导入。
- **P1 字数统计**：字数统计剔除 `ns-board` / `ns-flowchart` / `ns-mindmap` 围栏代码块的源码，仅统计可见正文。
- **P1 阅读态画板标题**：阅读态画板卡片标题优先使用画布文档自身的 `title`，为空时回退为类型名（画板/流程图/思维导图）。
- **P1 启动恢复**：恢复会话导航前校验目标笔记是否存在；不存在则清理缓存并回退到当前分区首篇，403/404 不再留下常驻错误提示。
- **P1 保存冲突语义**：区分「缺少版本号」（400，明确文案）与「版本不一致」（409，真正的并发冲突）；创建新笔记仍允许不带版本号。
- **P2 版本号精度**：前后端统一把 `modified` 归一为整数毫秒并使用容差比较，消除浮点精度导致的假冲突与量级异常。

## Impact
- Affected specs：`add-yuque-canvas-editors`（语雀画板导入）、`align-note-interactions-yuque`（编辑器交互）、`add-content-insertion-matrix`（粘贴矩阵）。
- Affected code：
  - `frontend/src/utils/canvas/import-yuque.js`
  - `frontend/src/utils/paste-clean.js`、`frontend/src/components/MarkdownEditor.vue`
  - `frontend/src/utils/markdown-headings.js`、`frontend/src/layouts/WorkspaceLayout.vue`
  - `frontend/src/utils/canvas/integration.js`
  - `backend/resources.mjs`、`backend/store.mjs`

## Background & Context

| # | 优先级 | 现象 | 根因位置 |
| --- | --- | --- | --- |
| 1 | P0 | 从语雀粘贴画板后，形状都在但连线全部断开/消失 | `import-yuque.js` L271-281：`from/to` 用 `createId("n")` 随机 id，未使用 `source`/`target` 的节点 id |
| 2 | P0 | 含 `<pre data-language>` 的 HTML 粘贴后语言信息丢失，画板围栏无法生成 | `paste-clean.js` L14 `ALLOWED_ATTR` 未含 `data-language`，L66 `ALLOW_DATA_ATTR: false` 直接剥离 |
| 3 | P0 | 从语雀复制的整篇 Markdown 粘贴无效（只有 HTML 才处理） | `MarkdownEditor.vue` L253-283 `handlePaste` 在无 `text/html` 时直接 `return false` |
| 4 | P1 | 1141 字笔记显示 39 万字 | `WorkspaceLayout.vue` L890/L1896/L1901 用 `content.length`，把画布 JSON 计入 |
| 5 | P1 | 阅读态画板卡片标题恒为「画板」，不显示画布标题 | `integration.js` L149-160 标题固定 `canvasLabelOf(kind)` |
| 6 | P1 | 失效路径恢复时报「内容不存在」并常驻 | `WorkspaceLayout.vue` L773-790 `restoreNavigation` 未校验路径是否仍存在 |
| 7 | P1 | 保存时未带 `modified` 也报「已被其他窗口修改」 | `resources.mjs` L166-167 一律 409 且文案误导 |
| 8 | P2 | PUT 返回的 `modified` 量级异常（约为正确毫秒值的 1/10），且浮点严格比较易假冲突 | `resources.mjs` L161/L166/L190、`backend/store.mjs` L58、前端 `note.modified` 直接透传 |

## ADDED Requirements

### Requirement: 画板导入连线绑定
系统 SHALL 在导入语雀 Lakeboard 与 SVG 图形时，把连线的两端绑定到真实存在的节点 id 与锚点；无法确定端点的连线 SHALL 被丢弃，不得输出引用不存在节点的边。

#### Scenario: Lakeboard 连线绑定成功
- **WHEN** 粘贴含 `type: "line"` 与 `source`/`target`（对象或 JSON 字符串，含 `id` 与 `connection`）的语雀画板
- **THEN** 生成的 `edges` 中 `from.nodeId` / `to.nodeId` 等于对应节点的 id，`anchor` 按 connection 映射到 `n/e/s/w`
- **AND** 画布可通过 `decodeCanvasDocument` 校验并正常渲染、编辑

#### Scenario: 端点缺失时丢弃边
- **WHEN** 某条边的 `source.id` 或 `target.id` 在本次导入的节点集合中不存在
- **THEN** 该边不出现在输出中，且不产生任何随机 nodeId

#### Scenario: SVG 连线按坐标绑定
- **WHEN** 粘贴的 SVG `<line>` / `<path>` 端点落在某个形状节点的包围盒内（含少量容差）
- **THEN** 该端点绑定到该节点；两端都绑定成功才输出这条边

### Requirement: 粘贴管线支持 data-language 与纯 Markdown
系统 SHALL 保留粘贴 HTML 中的 `data-language` 属性，并将其转换为代码块语言；在剪贴板没有 HTML、但纯文本包含块级 Markdown 标记时，SHALL 使用编辑器 Markdown 解析器解析并插入内容。

#### Scenario: data-language 代码块
- **WHEN** 粘贴 `<pre data-language="ns-board">…</pre>`
- **THEN** 插入的代码块 language 为 `ns-board`，不被消毒规则剥离

#### Scenario: 整篇 Markdown 粘贴
- **WHEN** 剪贴板只有 `text/plain`，内容含 `# 标题`、``` 围栏、列表或表格等块级标记
- **THEN** 内容按 Markdown 结构插入光标处；空文档粘贴时整体替换

#### Scenario: 普通纯文本不误判
- **WHEN** 粘贴的是不含块级标记的普通文本
- **THEN** 保持浏览器默认纯文本粘贴行为

### Requirement: 字数统计剔除画布源码
系统 SHALL 在统计字数时排除 `ns-board`、`ns-flowchart`、`ns-mindmap` 围栏代码块的整段源码，编辑器状态栏、预览标题区与导出元信息使用同一份字数。

#### Scenario: 含画布的笔记字数正常
- **WHEN** 笔记正文约 1141 字且包含一段较长的 `ns-board` 画布源码
- **THEN** 显示字数接近正文实际字数，不再出现数十万量级

### Requirement: 阅读态画板标题
系统 SHALL 在阅读态画布卡片标题中优先展示画布文档的 `title`，仅在标题为空时回退到类型名。

#### Scenario: 有标题的画板
- **WHEN** 画布文档 `title` 为「用户旅程」
- **THEN** 卡片标题栏与 `data-canvas-title` 均为「用户旅程」

#### Scenario: 无标题时回退
- **WHEN** 画布文档 `title` 缺失或为空
- **THEN** 卡片标题回退为「画板 / 流程图 / 思维导图」等类型名

### Requirement: 启动恢复校验
系统 SHALL 在恢复上次会话导航前校验目标笔记仍存在；不存在时清理导航缓存并回退到当前分区首篇，且不残留持久错误提示。

#### Scenario: 失效路径恢复
- **WHEN** 会话缓存的笔记路径已被删除或重命名
- **THEN** 不发起注定 404 的请求，自动打开当前分区第一篇笔记
- **AND** 错误提示可被后续切换笔记清除

#### Scenario: 有效路径恢复
- **WHEN** 缓存路径仍存在
- **THEN** 与现有行为一致，直接打开该笔记

### Requirement: 保存冲突语义
系统 SHALL 在笔记已存在但请求未携带版本号时返回 400 与明确文案；仅在版本号与磁盘版本不一致时返回 409 冲突。

#### Scenario: 缺少版本号
- **WHEN** 对已存在的笔记调用 `PUT /api/note` 且未传 `modified`
- **THEN** 返回 400，提示需刷新后重试，而不是「已被其他窗口修改」

#### Scenario: 真正冲突
- **WHEN** `modified` 与磁盘 mtime 不一致
- **THEN** 返回 409 冲突

#### Scenario: 新建笔记
- **WHEN** 目标文件不存在且 `modified` 为 `null`/缺省
- **THEN** 正常创建并按现有逻辑处理

### Requirement: 版本号精度一致
系统 SHALL 在服务端对 `modified` 统一取整为整数毫秒返回，并以前后端一致的容差进行版本比较；前端保存成功后将 `modified` 归一为整数毫秒。

#### Scenario: 保存后版本号可比
- **WHEN** 保存成功
- **THEN** 响应 `modified` 与 `/api/state` 中同一笔记的 `modified` 处于同一量级且为安全整数
- **AND** 立即再次保存不会因浮点误差产生假 409

## MODIFIED Requirements

### Requirement: 画布围栏渲染
围栏渲染保留原有 SVG 输出与操作按钮，仅新增标题解析逻辑；空画布提示文案不变。

## REMOVED Requirements
无。

## Constraints
- 不运行应用、测试或打包（工作区规则），验证以静态检查为主。
- 不新增第三方依赖；Vue 模板使用 Tab 缩进。
- 不修改与本 Spec 无关的用户改动，不删除既有 spec 文档。

## Acceptance Criteria

### AC-1: 画板连线完整
- 导入含两条以上连线的 Lakeboard 后，`edges` 数量与可绑定边一致，所有 `nodeId` 均存在于 `nodes`。

### AC-2: 粘贴可用
- `<pre data-language>` 粘贴后语言正确；纯 Markdown 文本粘贴可生成标题、围栏代码块、列表等结构。

### AC-3: 字数合理
- 含画布源码的笔记字数只统计可见正文，三处展示一致。

### AC-4: 标题可读
- 阅读态画板卡片显示画布 `title`，空标题回退类型名。

### AC-5: 恢复稳定
- 失效路径不再触发 404 常驻错误，自动回退首篇。

### AC-6: 保存语义清晰
- 缺版本号返回 400，版本冲突返回 409，新建笔记不受影响。

### AC-7: 时间戳一致
- 前后端 `modified` 均为整数毫秒，比较带容差。
