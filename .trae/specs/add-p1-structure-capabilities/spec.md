# P1 结构能力 Spec

## Why

P0 已把编辑页的骨架、排版与基础交互对齐语雀，但用户仍需要手写 Markdown 语法才能完成长文结构：没有目录、块级操作、表格/代码块增强、排版设置与粘贴清洗。P1 的目标是让一篇包含多级标题、表格、图片、代码块的长文可以全程通过界面完成排版，并保持 `.md` 文件可迁移。

## What Changes

- 新增右侧目录（大纲）浮层，编辑与阅读共用，支持层级展示、点击定位与滚动高亮。
- 新增块级操作：保留 Crepe 拖拽手柄，补充块菜单（转为、复制、删除、上移、下移）。
- 表格增强：启用 Crepe 内置的增删行列、对齐、列宽拖拽，补充表头底色与单元格样式。
- 代码块增强：行号、自动换行、代码块全屏。
- 图片：图注中文化与样式统一；链接：独立链接段落渲染为链接卡片。
- 列表折叠与待办进度统计。
- 排版设置面板：字体、字号、行距、段距、页宽，支持全局或按笔记生效。
- Crepe 浮动工具条新增「清除格式」，为 P2 的下划线/高亮/评论入口打底。
- 纸面滚动范围延伸：滚轮在纸面两侧留白处也能滚动正文。
- 粘贴清洗：网页/Word 粘贴时去除字体、颜色、行内样式等脏样式，保留基础语义。
- 历史版本在编辑页顶栏直达；新增全屏切换。
- **范围调整**：合并单元格、图片对齐不在本轮实现（原因见「设计与取舍」），路线图同步记录；链接卡片以不改变 Markdown 的轻量方式实现。

## Impact

- 影响能力：P1 结构能力（目录、块操作、表格、代码块、图片、列表、排版设置、浮动工具条、滚动、粘贴、链接、历史版本、全屏）。
- 影响代码：
  - `frontend/src/layouts/WorkspaceLayout.vue`：顶栏入口、目录与设置面板挂载、按笔记设置的作用域、历史版本与全屏入口。
  - `frontend/src/components/MarkdownEditor.vue`：块菜单、滚动转发、清除格式、代码块全屏、粘贴清洗、Crepe 特性配置。
  - `frontend/src/components/MarkdownPreview.vue` 与 `frontend/src/main.ts`：预览侧链接卡片插件与图注样式。
  - 新增 `frontend/src/components/EditorOutline.vue`、`TypographySettings.vue`。
  - 新增 `frontend/src/stores/typography.js`，新增 `frontend/src/utils/markdown-headings.js`、`paste-clean.js`、`list-fold.js`、`link-card.js`。
  - `frontend/src/styles/app.css`：目录、块菜单、表格、代码块、图注、链接卡片、排版变量与折叠列表样式。
- 不改动后端接口与 `.md` 文件格式；设置仅保存在浏览器本地。

## 设计与取舍

- **只使用标准 Markdown 语义**：目录从标题文本推导；图片图注复用图片 `title`；链接卡片只改变独立链接段落的渲染，不改变链接语法；表格继续使用 GFM 表格。
- **合并单元格延后**：GFM 表格不支持 `colspan`/`rowspan`，实现需改为 HTML 表格，会让 Milkdown 无法继续所见即所得编辑，并破坏 Markdown 可迁移性。本轮在表格中保留行/列增删、对齐与列宽拖拽，合并单元格转入 P2 与图册/富内容一起评估。
- **图片对齐延后**：标准 Markdown 图片没有对齐语义，写入对齐属性需要私有约定或 HTML。本轮先完成图注中文化、宽度约束与居中展示；对齐在 P2 评估自定义节点属性时一并处理。
- **链接卡片不新增节点**：编辑器用 ProseMirror 装饰器给「独立链接段落」加类名，预览用 markdown-it 插件输出同样的卡片结构；Markdown 仍是普通链接，复制到其他渲染器不会丢内容。
- **排版设置按浏览器本地保存**：全局设置写入 `notespace:typography:global`，按笔记覆盖写入 `notespace:typography:note:<path>`；不写入正文，避免污染 Markdown。
- **代码块全屏用节点装饰**：不改 Crepe 代码块 node view，只用 ProseMirror 装饰器给目标 `code_block` 加类名，配合固定定位与 Esc 退出，避免与 Crepe 内部渲染耦合。
- **粘贴清洗在 ProseMirror 层完成**：拦截 `handlePaste`，对 HTML 做白名单清洗后按当前 schema 解析；纯文本粘贴回退为文本，不引入额外的粘贴状态。

## ADDED Requirements

### Requirement: 右侧目录浮层

系统 SHALL 在编辑与阅读模式提供按标题层级生成的大纲浮层，并支持点击定位。

#### Scenario: 点击目录跳转

- **WHEN** 用户打开目录并点击某个三级标题
- **THEN** 正文滚动到对应标题位置，且目录项显示为当前高亮项

#### Scenario: 空文档

- **WHEN** 正文没有任何标题
- **THEN** 目录显示空态提示，不出现无效的跳转项

#### Scenario: 移动端

- **WHEN** 视口宽度小于 800px
- **THEN** 目录入口隐藏，不遮挡正文

### Requirement: 块级操作

系统 SHALL 提供块菜单，支持把当前块转为正文/一级至六级标题/引用，以及复制、删除、上移、下移。

#### Scenario: 块菜单操作

- **WHEN** 用户把鼠标移到某个段落的左侧手柄并打开块菜单
- **THEN** 菜单展示「转为 / 复制 / 删除 / 上移 / 下移」，执行后正文立即更新并可保存

#### Scenario: 边界禁用

- **WHEN** 当前块是文档第一个块或最后一个块
- **THEN** 对应的「上移」或「下移」不可用

### Requirement: 表格增强

系统 SHALL 支持在界面中对表格增删行列、设置对齐、拖拽列宽，并统一表头样式。

#### Scenario: 表格操作

- **WHEN** 用户把光标放入表格并使用表格控制项
- **THEN** 可以新增/删除行列、切换左中右对齐、拖拽调整列宽，表头有统一底色

### Requirement: 代码块增强

系统 SHALL 为代码块提供行号、自动换行与全屏查看。

#### Scenario: 代码块全屏

- **WHEN** 光标位于代码块内且用户触发代码块全屏
- **THEN** 代码块铺满可视区域，按 Esc 或点击退出可恢复原布局

### Requirement: 图片图注

系统 SHALL 支持为图片添加图注，并把图注保存为 Markdown 图片的 `title`。

#### Scenario: 图注往返

- **WHEN** 用户为图片填写图注并切换到阅读模式
- **THEN** 图片下方显示同一图注，Markdown 文件中仍为 `![alt](url "图注")`

### Requirement: 链接卡片

系统 SHALL 把仅包含一个链接的独立段落渲染为链接卡片，且不改变 Markdown 链接语法。

#### Scenario: 独立链接

- **WHEN** 正文中存在独占一段的 `https://` 链接
- **THEN** 编辑与阅读模式都显示带域名与链接文本的卡片，点击可在新窗口打开

### Requirement: 列表折叠与待办进度

系统 SHALL 支持折叠含子列表的列表项，并在存在待办时展示完成进度。

#### Scenario: 折叠列表

- **WHEN** 用户点击列表项左侧的折叠按钮
- **THEN** 其子列表收起，再次点击恢复展开

#### Scenario: 待办进度

- **WHEN** 正文包含任务列表
- **THEN** 元信息行显示「待办 n/m」，完成数量随勾选更新

### Requirement: 排版设置面板

系统 SHALL 提供字体、字号、行距、段距、页宽的设置面板，并支持全局或按笔记生效。

#### Scenario: 全局与按笔记

- **WHEN** 用户把字号从 16px 调整为 18px 并选择「当前笔记」
- **THEN** 当前笔记的编辑与阅读立即使用 18px，其他笔记保持全局设置

### Requirement: 清除格式

系统 SHALL 在浮动工具条提供「清除格式」，移除选区内的加粗、斜体、删除线、行内代码与链接等标记。

#### Scenario: 清除选中文本格式

- **WHEN** 用户选中一段同时含加粗与链接的文本并点击「清除格式」
- **THEN** 文本保留纯文本内容，所有行内标记被移除

### Requirement: 纸面滚动范围延伸

系统 SHALL 允许滚轮在纸面两侧留白区域滚动正文。

#### Scenario: 在留白处滚动

- **WHEN** 鼠标位于编辑区左右留白并使用滚轮
- **THEN** 正文滚动容器按滚轮方向滚动，而不是页面静止

### Requirement: 粘贴清洗

系统 SHALL 在粘贴网页或 Word 内容时移除字体、颜色、背景与行内样式等脏样式，保留标题、段落、列表、加粗、斜体、链接、图片与表格等基础语义。

#### Scenario: 粘贴网页段落

- **WHEN** 用户从网页复制一段带内联样式的文字并粘贴
- **THEN** 内容以当前正文样式插入，Markdown 中不出现 `style`、`font`、`color` 等属性

### Requirement: 顶栏直达与全屏

系统 SHALL 在编辑页顶栏提供历史版本入口，并提供全屏切换。

#### Scenario: 历史版本直达

- **WHEN** 用户点击顶栏历史版本按钮
- **THEN** 直接打开现有「正文版本」对话框，无需进入更多菜单

#### Scenario: 全屏切换

- **WHEN** 用户触发全屏
- **THEN** 应用进入浏览器全屏；再次触发或按 Esc 退出后布局恢复

## MODIFIED Requirements

### Requirement: 编辑页顶栏

顶栏保持左侧侧栏开关、右侧收藏/预览/分享/更多，并新增目录开关、历史版本与全屏入口；移动端继续使用合并后的单行顶栏。

### Requirement: 浮动工具条

沿用 Crepe 内置浮动工具条，通过其 `buildToolbar` 扩展「清除格式」；不另建 DOM 浮动层。

### Requirement: 渲染管线

预览继续由 `components/MarkdownPreview.vue` 统一提供；新增的链接卡片、图注与代码块样式只在预览归一化入口与全局样式中扩展，不分散到各页面。

## REMOVED Requirements

无。
