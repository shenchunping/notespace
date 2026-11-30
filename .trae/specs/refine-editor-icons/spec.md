# 编辑器操作图标统一 Spec

## Why

表格工具条、图片工具条与文本绘图头部的图标来源混杂：既有 Element Plus 的实心/语义不准确的图标，也有手写的粗路径 SVG 和 `▾` 文本箭头，描边、尺寸、视觉重量不一致，看起来「凑合」。本次改用从网上下载的开源线性图标库 Lucide，通过 npm 按需引入，统一到接近语雀的细线风格，同时避免直接复制语雀的私有 SVG 资源。

## What Changes

- 新增依赖 `lucide-vue-next`（Lucide，ISC License），按需引入所需图标，不引入全量图标或运行时 CDN。
- 新增 `frontend/src/utils/editor-icons.js`：以语义名称映射 Lucide 图标组件，并保留 Lucide 的 ISC 版权说明。
- 新增 `frontend/src/components/EditorIcon.vue`：统一设置默认 `stroke-width: 1.6`、`currentColor`、`aria-hidden`，通过 `size` 控制显示尺寸。
- 新增命令式渲染助手 `renderEditorIcon(container, name, size)`，供文本绘图头部动态按钮复用同一套图标。
- 表格工具条全部图标替换：宽度、全屏/还原、边框、表头、下拉箭头、勾选、底色、对齐、合并、取消合并、更多。
- 图片工具条与「更多」面板全部图标替换：左/中/右对齐、尺寸、图注、替换、更多；Alt 文本、链接、比例、焦点、描边、阴影、旋转、全屏查看、下载、重置、删除。
- 文本绘图头部替换：全屏/还原、语言与模板下拉箭头；预览开关按当前模式显示眼睛/铅笔。
- 删除被替换的手写 SVG 常量和不再使用的 Element Plus 图标导入；保留未纳入本次范围（编辑顶部工具条、右键菜单、行列边缘控制器）的既有图标。
- 不改变任何按钮尺寸、命令、`title`、禁用/激活状态与交互逻辑。

## Impact

- Affected specs: 编辑顶部工具条、表格编辑、图片编辑、文本绘图。
- Affected code:
  - `package.json`、`package-lock.json`（项目根目录，新增 `lucide-vue-next`）
  - `frontend/src/components/EditorIcon.vue`（新增）
  - `frontend/src/utils/editor-icons.js`（新增）
  - `frontend/src/components/TableToolbar.vue`
  - `frontend/src/components/MarkdownEditor.vue`

## ADDED Requirements

### Requirement: 统一图标来源与渲染

系统 SHALL 使用从网上下载的开源 Lucide 图标库，并通过统一封装渲染。

#### Scenario: 依赖与授权
- **WHEN** 项目安装依赖
- **THEN** `lucide-vue-next` 出现在 `package.json` 与锁文件中
- **THEN** `editor-icons.js` 保留 Lucide 的 ISC 版权说明
- **THEN** 不引入语雀私有 SVG，不使用 Iconfont 运行时链接或全量图标包

#### Scenario: 图标视觉规格
- **WHEN** 任意范围内的操作按钮渲染图标
- **THEN** 使用 Lucide 的 24×24 viewBox，并将 `stroke-width` 统一设为 1.6
- **THEN** 颜色继承 `currentColor`，自动适配常态、激活与深色主题
- **THEN** 图标使用圆角端点与连接，不额外添加内联颜色或固定宽高

#### Scenario: 尺寸与状态
- **WHEN** 图标出现在表格工具条或绘图头部
- **THEN** 显示尺寸为 16px
- **WHEN** 图标出现在图片工具条
- **THEN** 显示尺寸为 18px
- **WHEN** 图标出现在图片「更多」面板行
- **THEN** 显示尺寸为 16px
- **THEN** 禁用态透明度与按钮一致，激活态使用主色，不额外加粗描边

#### Scenario: 单一来源
- **WHEN** 新增或修改上述区域的操作图标
- **THEN** 只通过 `editor-icons.js` 的语义映射取用
- **THEN** Vue 模板使用 `EditorIcon`，命令式 DOM 注入使用 `renderEditorIcon`
- **THEN** 组件内不再出现重复的行内 SVG 图标

## MODIFIED Requirements

### Requirement: 表格工具条图标

表格工具条 SHALL 使用 Lucide 图标表达现有命令，按钮布局与尺寸不变。

#### Scenario: 表格级操作
- **WHEN** 工具条渲染宽度、全屏、边框、表头按钮
- **THEN** 分别显示双向箭头、最大化/还原、网格、表头行图标
- **THEN** 全屏时显示还原图标，非全屏时显示最大化图标
- **THEN** 下拉按钮显示统一下拉箭头，表头与配色当前项显示统一勾选图标

#### Scenario: 单元格级操作
- **WHEN** 工具条渲染底色、对齐、合并、更多按钮
- **THEN** 分别显示填充、对齐、合并、更多图标
- **THEN** 存在合并单元格时显示「取消合并」文字按钮，并使用拆分图标

### Requirement: 图片工具条与「更多」面板图标

图片工具条与面板 SHALL 使用与表格一致的 Lucide 图标，保留现有分组与行结构。

#### Scenario: 一级工具条
- **WHEN** 图片被选中
- **THEN** 左/中/右对齐、尺寸、图注、替换、更多按钮使用 18px 图标
- **THEN** 对齐与面板激活态颜色保持现有逻辑

#### Scenario: 更多面板
- **WHEN** 展开「更多」
- **THEN** Alt 文本、链接、比例、焦点、描边、阴影、旋转、全屏查看、下载、重置、删除行使用 16px 图标
- **THEN** 删除仍为危险色，行高、分组、分隔线与信息行不变

### Requirement: 文本绘图头部图标

文本绘图头部 SHALL 使用统一图标替换文本箭头与手写全屏图标。

#### Scenario: 下拉与全屏
- **WHEN** 绘图卡片头部渲染语言、模板与全屏按钮
- **THEN** 语言和模板使用统一下拉箭头图标，替代 `▾` 文本
- **THEN** 全屏按钮使用最大化/还原图标，并与普通代码块共用同一图标

#### Scenario: 预览开关
- **WHEN** 卡片处于双栏编辑态
- **THEN** 预览开关显示眼睛图标与「预览」文案
- **WHEN** 卡片切换到仅预览态
- **THEN** 预览开关显示铅笔图标与「编辑」文案
- **THEN** 点击行为、文案切换与布局保持不变

## REMOVED Requirements

### Requirement: 行内手写操作图标

**Reason**: 手写 SVG 的路径粗细、圆角和视觉重心不统一，且与 Element Plus 图标风格冲突。

**Migration**: 被移除的图片对齐/尺寸/图注/替换/更多、绘图全屏等行内 SVG 改为 Lucide 语义图标；未纳入范围的顶部工具条与右键菜单图标保留原状。
