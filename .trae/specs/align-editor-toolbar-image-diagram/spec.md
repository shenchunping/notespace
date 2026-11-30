# 编辑器工具栏、图片与文本绘图对齐语雀 Spec

## Why

对标语雀后，当前编辑器存在三处明显差距：标题下方工具栏缺少插入类入口与清除格式；图片选中后是多行文字按钮面板，图注/Alt/链接仍依赖系统 `prompt`，观感与效率都落后；文本绘图只有 PlantUML 一种语言，且只有“渲染结果”而没有语雀那种语言切换、代码与预览并排、预览/编辑切换、卡片全屏的编辑体验。

本次在不破坏 Markdown 可迁移性的前提下，按语雀的交互补齐这三块。参考截图见 [yuque-toolbar.png](../../../docs/screenshots/yuque-toolbar.png) 与 [yuque-diagram.png](../../../docs/screenshots/yuque-diagram.png)。

## What Changes

- 格式工具栏保留在标题下方，按语雀可用功能重排并吸顶常驻：补充撤销/重做后的清除格式，补充附件、文本绘图、本地文件、表情、行内公式等入口，统一图标、分组分隔线与深色样式。
- 图片操作条改为语雀式单行图标条 + 弹出面板：对齐、尺寸、图注、替换、更多；图注/Alt/链接改为内联输入，移除全部 `window.prompt`；保留四角拖拽与灯箱。
- 文本绘图扩展为 PlantUML、Mermaid、Flowchart、Graphviz 四种语言：斜杠菜单先选语言再插入模板，卡片内语言切换、代码与预览左右分栏、预览/编辑切换、全屏、加载与错误态。
- 新增 `mermaid`、`@viz-js/viz`、`flowchart.js`（含 `raphael`）依赖，全部按需动态加载，不使用 CDN。
- 新增绘图专用 SVG 清洗，避免放开正文的内联样式白名单。
- 绘图渲染统一到单一工具模块，编辑态、阅读态、分享页、历史对比共用同一渲染器。
- 更新 `docs/editor-roadmap.md` 的能力地图与变更记录。
- 存储格式不变：文本绘图仍是带语言标记的围栏代码块，图片仍是 Markdown 图片语法。

## Impact

- 影响能力：格式工具栏、图片编辑、文本绘图、阅读态渲染、主题切换、内容安全清洗
- 影响代码：
  - `frontend/src/components/MarkdownEditor.vue`
  - `frontend/src/components/MarkdownPreview.vue`
  - `frontend/src/utils/plantuml.js` → `frontend/src/utils/diagrams.js`
  - `frontend/src/utils/editor-extensions.js`
  - `frontend/src/utils/sanitize.js`
  - `frontend/src/styles/app.css`
  - `frontend/package.json`
  - `docs/editor-roadmap.md`

## ADDED Requirements

### Requirement: 语雀式格式工具栏

系统 SHALL 在文档标题下方提供一条常驻格式工具栏，按语雀中可用且能用标准 Markdown 表达的功能重排。

#### Scenario: 滚动时保持可见
- **WHEN** 用户向下滚动正文
- **THEN** 工具栏固定在编辑区顶部继续可见，文档标题可滚出视野
- **AND** 工具栏有自己的占位高度，不遮挡正文内容

#### Scenario: 工具栏条目
- **WHEN** 用户查看工具栏
- **THEN** 从左到右依次为：块类型选择、撤销、重做、清除格式、加粗、斜体、删除线、行内代码、行内公式、无序列表、有序列表、任务列表、链接、图片、表格、附件、文本绘图、本地文件、表情、代码块、块级公式、引用、分割线
- **AND** 不出现下划线、文字颜色、背景色、字号、对齐、格式刷等无法用标准 Markdown 表达或不具备实现条件的入口

#### Scenario: 清除格式
- **WHEN** 用户选中带格式文本并点击清除格式
- **THEN** 选区内的加粗、斜体、删除线、行内代码、链接等标记被移除
- **AND** 光标处不再保留待输入的格式

#### Scenario: 激活态
- **WHEN** 光标位于加粗文本、链接、列表项、引用或代码块内
- **THEN** 对应按钮显示激活态

#### Scenario: 窄屏
- **WHEN** 编辑区宽度不足以放下全部按钮
- **THEN** 工具栏保持单行横向滚动，不换行、不压缩按钮尺寸

#### Scenario: 深色模式
- **WHEN** 切换到深色主题
- **THEN** 工具栏底色、图标、分隔线与纸面一致，激活态对比度足够

### Requirement: 图片单行操作条

系统 SHALL 在选中图片时显示语雀式单行图标操作条，替代现有多行文字按钮面板。

#### Scenario: 操作条定位
- **WHEN** 用户点击图片
- **THEN** 图片上方出现单行图标操作条；上方空间不足时显示在图片下方
- **AND** 滚动、窗口缩放、编辑区布局变化时操作条跟随图片重新定位并保持在可视区域内

#### Scenario: 操作条内容
- **WHEN** 操作条出现
- **THEN** 依次显示：左对齐、居中、右对齐、尺寸、图注、替换、更多
- **AND** 每个图标都有中文 tooltip，当前对齐方式显示激活态

#### Scenario: 尺寸面板
- **WHEN** 用户点击尺寸
- **THEN** 弹出面板提供 25%、50%、75%、100%、原始尺寸与自定义宽高（含单位选择）
- **AND** 选择后立即生效，且图片四角拖拽仍可调整宽度

#### Scenario: 文本属性内联输入
- **WHEN** 用户点击图注、Alt 或链接
- **THEN** 弹出带输入框与确定/取消的内联面板，回车确认、Esc 取消
- **AND** 编辑期间不再出现系统 `window.prompt`

#### Scenario: 更多菜单
- **WHEN** 用户点击更多
- **THEN** 菜单包含比例、焦点、旋转、描边开关、阴影开关、全屏预览、重置样式、删除图片
- **AND** 删除图片后光标落到相邻块，不产生空段落残留

#### Scenario: 关闭行为
- **WHEN** 用户点击操作条以外区域或按 Esc
- **THEN** 操作条与弹出面板关闭，图片取消选中

#### Scenario: 阅读态
- **WHEN** 图片带图注、链接、描边或阴影
- **THEN** 阅读态、分享页、历史对比中的呈现与编辑态一致，灯箱仍不可用时点击图片打开大图

### Requirement: 文本绘图多语言卡片

系统 SHALL 支持 PlantUML、Mermaid、Flowchart、Graphviz 四种文本绘图语言，并提供语雀式卡片交互。

#### Scenario: 语言与语法
- **WHEN** 代码块语言为 `plantuml`、`puml`、`mermaid`、`flowchart`、`flow`、`graphviz`、`dot` 之一
- **THEN** 分别用 PlantUML、Mermaid、flowchart.js、Graphviz 渲染
- **AND** 文件仍保存为围栏代码块，不引入私有语法

#### Scenario: 插入流程
- **WHEN** 用户在斜杠菜单选择“文本绘图”
- **THEN** 先展示 PlantUML、Mermaid、Flowchart、Graphviz 四个选项
- **AND** 选择后插入对应语言的代码块并填入该语言示例模板

#### Scenario: 卡片布局
- **WHEN** 文本绘图代码块处于编辑态
- **THEN** 卡片内代码编辑器在左、实时预览在右，预览随输入更新
- **AND** 卡片顶部可见语言选择、复制、预览切换、全屏

#### Scenario: 预览切换
- **WHEN** 用户点击“预览”
- **THEN** 代码区隐藏，预览占满卡片，按钮变为“编辑”
- **AND** 再次点击恢复代码与预览并排

#### Scenario: 切换语言
- **WHEN** 用户通过卡片语言选择切换绘图语言
- **THEN** 语言标记与渲染器同步切换
- **AND** 内容为空时自动填入目标语言模板；内容非空时保留原内容

#### Scenario: 空内容与错误
- **WHEN** 内容为空
- **THEN** 预览区显示占位提示，不显示报错
- **WHEN** 语法错误或渲染失败
- **THEN** 预览区显示简短错误信息并保留代码可编辑，不弹出阻塞对话框

#### Scenario: 全屏
- **WHEN** 用户点击卡片全屏按钮或更多菜单中的代码块全屏
- **THEN** 卡片进入全屏，Esc 退出，退出后滚动位置不跳变

#### Scenario: 阅读态一致性
- **WHEN** 同一篇文档在阅读态、分享页、历史对比中打开
- **THEN** 四种绘图使用与编辑态相同的渲染器与主题样式

#### Scenario: 主题切换
- **WHEN** 切换深色/浅色主题
- **THEN** 编辑态卡片与阅读态绘图都重新渲染，背景透明、文字与线条颜色适配当前主题

#### Scenario: 安全清洗
- **WHEN** 绘图输出包含 `<script>`、事件属性、`javascript:` 链接或外部资源引用
- **THEN** 这些内容被移除
- **AND** SVG 的图形属性、内部 `<style>` 与 marker 等渲染数据保留

## MODIFIED Requirements

### Requirement: PlantUML 预览（原）

PlantUML 不再是独立能力，改为文本绘图统一管线中的一种语言；`plantuml`、`puml` 语言标记保持兼容，旧文档无需迁移即可按新卡片与阅读态渲染。

## REMOVED Requirements

### Requirement: 单一 PlantUML 文本绘图

**Reason**: 语雀支持四种文本绘图语言，单一 PlantUML 无法满足对照需求，且编辑/预览交互分离、缺少语言切换。

**Migration**: 已有 ```` ```plantuml ```` 代码块自动进入新管线渲染；不修改文件内容，不要求用户重新插入。

## 非目标

- 不实现下划线、文字颜色、背景色、字号、段落对齐、格式刷。
- 不引入语雀的画板、思维导图、语雀表格等非文本绘图能力。
- 不实现绘图导出为图片。
- 不改变 Markdown 存储格式与既有分享链接。

## 风险与约束

- `mermaid` 体积较大，`@viz-js/viz` 依赖 WASM，`flowchart.js` 依赖 `raphael`（CJS）：三者都必须动态导入并在离线打包环境中可用。
- 正文清洗规则不能为绘图放开内联样式白名单，需独立清洗函数。
- 编辑态绘图依赖 Crepe 代码块的自定义预览配置；升级 Crepe 时需回归本 Spec 的卡片场景。
- 用户已明确要求最后在内置浏览器实测，因此实现完成后需启动本地开发服务，在内置浏览器中对照语雀逐项验收；问题当场修复后再结束。

## 验证方式

实现完成后 SHALL 在内置浏览器中启动本地开发服务进行实测，对照语雀验收。

#### Scenario: 工具栏实测
- **WHEN** 在内置浏览器打开本地应用并进入笔记编辑态
- **THEN** 滚动正文验证工具栏吸顶，逐个点击新增入口确认行为与斜杠菜单一致

#### Scenario: 图片实测
- **WHEN** 在笔记中插入图片并选中
- **THEN** 验证单行操作条定位、尺寸面板、图注/Alt/链接输入、更多菜单、删除与撤销

#### Scenario: 文本绘图实测
- **WHEN** 分别插入 PlantUML、Mermaid、Flowchart、Graphviz 示例
- **THEN** 四种语言均能渲染，代码与预览并排，预览切换、全屏、语言切换、错误态、深色模式符合预期
- **AND** 阅读态与编辑态显示一致
