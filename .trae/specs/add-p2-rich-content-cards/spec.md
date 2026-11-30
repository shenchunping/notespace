# P2 卡片与富内容 Spec

## Why

P1 完成后，编辑器已能通过界面完成多级标题、表格、代码块、图片与目录等结构化写作，但语雀里最高频的「卡片」与「公式」仍缺失：没有高亮块、折叠块，也不能写行内/块级公式。P2 的目标是补齐这些富内容表达，并对下划线/颜色、图片对齐、合并单元格、PDF 导出等超出标准 Markdown 的能力给出明确的可行性结论，避免后续反复讨论。

## What Changes

- 新增**公式**：行内 `$...$` 与块级 `$$...$$`。
  - 编辑器启用 Crepe 内置 Latex（当前被 `advancedGroup.math: null` 隐藏），并在斜杠菜单图标网格中提供「公式」入口。
  - 预览统一入口启用 KaTeX（`MarkdownPreview.vue` 当前显式传了 `no-katex`），并引入 `katex/dist/katex.min.css`。
- 新增**高亮块**：采用 GitHub Alerts 语法，把语雀的 5 种提示类型映射为可被第三方渲染器降级为引用的标准写法。
  - 语法：`> [!NOTE]`、`> [!TIP]`、`> [!IMPORTANT]`、`> [!WARNING]`、`> [!CAUTION]`。
  - 编辑态：仍是可编辑的引用块，通过装饰（decoration）按首行标记加类型色条与图标；斜杠菜单「基础」卡片区提供「高亮块」入口，默认插入 NOTE。
  - 阅读态：渲染为带类型色条、图标与浅色底的高亮块，亮/暗色主题各自适配。
- 新增**折叠块**：同样使用引用语法 `> [!COLLAPSE] 标题`，正文为后续引用段落。
  - 阅读态渲染为 `<details><summary>标题</summary>…</details>`，默认展开，点击标题收起。
  - 编辑态保持普通引用块，可自由编辑标题与正文；斜杠菜单「基础」卡片区提供「折叠块」入口。
- 斜杠菜单重排：图标网格扩充为 14 项（正文、H1–H6、引用、分割线、代码块、无序、有序、任务、公式），「基础」卡片区扩充为 6 项（图片、表格、高亮块、折叠块、附件、文本绘图），保持 7 列 / 2 列网格整齐排满。
- 预览插件统一登记在 `utils/editor-extensions.js`，样式集中在 `frontend/src/styles/app.css`，**不新增私有节点 schema**，保证 Markdown 仍可被主流渲染器打开。
- 完成并写入路线文档的**可行性结论**（本轮只给结论，不实现）：合并单元格、图片对齐、分栏、图册/视频/本地文件卡片、PDF 与长图导出、画板/思维导图/流程图。
- 更新 `docs/editor-roadmap.md` 能力地图、P2 范围与变更记录，`README.md` 阶段说明保持同步。

## Impact

- 受影响能力：编辑器斜杠菜单、编辑态块样式、统一预览管线、分享页/历史版本/回收站预览、Markdown 导出内容。
- 受影响代码：
  - `frontend/src/components/MarkdownEditor.vue`（斜杠菜单配置、Latex 开关、高亮块装饰）
  - `frontend/src/components/MarkdownPreview.vue`（启用 KaTeX）
  - `frontend/src/utils/editor-extensions.js`（alert / collapse 预览插件）
  - `frontend/src/utils/preview-markdown.js`（如出现新的 Milkdown / markdown-it 差异）
  - `frontend/src/styles/app.css`（高亮块与折叠块样式、亮/暗色）
  - `frontend/src/main.ts`（KaTeX 样式）
  - `docs/editor-roadmap.md`、`README.md`
- 受影响历史 Spec：`add-p1-structure-capabilities`、`plan-yuque-editor-parity`（P2 范围以其路线章节为准，本 Spec 只细化 P2 第一批交付）。
- **可迁移性**：两项卡片均落在引用语法或内联 HTML 的范围内，第三方渲染器最差降级为普通引用或可读 HTML，不引入私有解析器。

## ADDED Requirements

### Requirement: 公式

编辑器与预览 SHALL 支持行内公式与块级公式，并在编辑态、阅读态、分享页、历史版本中呈现一致。

#### Scenario: 插入行内公式
- **WHEN** 用户在正文输入 `$E=mc^2$`
- **THEN** 编辑态以公式样式渲染，切换预览后仍为同一公式
- **AND** 分享页与历史版本预览显示相同结果

#### Scenario: 插入块级公式
- **WHEN** 用户通过斜杠菜单「公式」插入块级公式并填写 LaTeX
- **THEN** 该块在编辑态与阅读态都以居中公式块呈现
- **AND** 保存后的 Markdown 为 `$$…$$`

#### Scenario: 公式降级
- **WHEN** 文档被第三方 Markdown 渲染器读取
- **THEN** 未启用数学扩展时仍能看到原始 `$…$` / `$$…$$` 文本，不出现乱码或内容丢失

### Requirement: 高亮块

系统 SHALL 支持 5 种高亮块，并在编辑态与阅读态保持一致的类型识别。

#### Scenario: 插入高亮块
- **WHEN** 用户在斜杠菜单「基础」中点击「高亮块」
- **THEN** 插入一个 `> [!NOTE]` 引用块，光标位于标记下方正文
- **AND** 该块带类型色条与图标

#### Scenario: 类型识别
- **WHEN** 引用块首行是 `[!TIP]`、`[!IMPORTANT]`、`[!WARNING]` 或 `[!CAUTION]`
- **THEN** 预览分别呈现为成功、提示、警告、危险样式
- **AND** 首行标记不会被当作正文内容显示

#### Scenario: 其他渲染器降级
- **WHEN** 文档在不支持 Alerts 的渲染器中打开
- **THEN** 内容仍以普通引用块可读，`[!NOTE]` 等标记保留为文本

### Requirement: 折叠块

系统 SHALL 支持可折叠的内容块，编辑态可编辑，阅读态可展开/收起。

#### Scenario: 插入折叠块
- **WHEN** 用户在斜杠菜单「基础」中点击「折叠块」
- **THEN** 插入 `> [!COLLAPSE] 标题` 的引用块，正文为后续引用段落

#### Scenario: 阅读态折叠
- **WHEN** 用户阅读包含折叠块的文档
- **THEN** 渲染为 `<details>` 卡片，标题可点击收起/展开，默认展开
- **AND** 折叠块内的标题、列表、代码等块正常渲染

#### Scenario: 编辑态编辑
- **WHEN** 用户在编辑态修改标题或正文
- **THEN** 保存后的 Markdown 仍是引用语法，重新打开后折叠块结构不丢失

### Requirement: 斜杠菜单入口

斜杠菜单 SHALL 在保持现有图标网格与卡片布局的前提下提供公式、高亮块、折叠块入口。

#### Scenario: 菜单排布
- **WHEN** 用户打开斜杠菜单
- **THEN** 图标网格为 14 项并按 7 列排成两行
- **AND** 「基础」卡片区为 6 项并按 2 列排成三行

### Requirement: 迁移与降级

新增能力 SHALL 不改变 `.md` 文件结构，并保证在不支持这些能力的渲染环境中内容可读。

#### Scenario: 导出 Markdown
- **WHEN** 用户导出或直接打开笔记文件
- **THEN** 公式、高亮块、折叠块均以标准 Markdown/HTML 文本存在
- **AND** 不依赖项目私有节点或私有解析器

## MODIFIED Requirements

### Requirement: 斜杠菜单分组
斜杠菜单的图标网格与卡片区分组 SHALL 扩展为包含公式与两类卡片，其余文本块入口保持不变。

### Requirement: 统一预览管线
预览管线 SHALL 在现有 `MarkdownPreview.vue` 单一入口内启用 KaTeX 与新增预览插件，正文、回收站、历史版本与分享页继续共用同一套参数与消毒策略。

## REMOVED Requirements

无。
