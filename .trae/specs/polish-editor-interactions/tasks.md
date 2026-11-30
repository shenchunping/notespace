# Tasks

- [x] Task 1: 修复阅读态图片双重放大
  - [x] SubTask 1.1: 给 `MarkdownPreview.vue` 的 `MdPreview` 增加 `no-img-zoom-in`，保留自定义灯箱与 Esc / 遮罩关闭逻辑
  - [x] SubTask 1.2: 确认图片链接、公式内图片不触发灯箱，阅读态与编辑器灯箱互不影响

- [x] Task 2: 对齐文本绘图头部与预览布局
  - [x] SubTask 2.1: 在 `MarkdownEditor.vue` 的 `decorateCodeBlocks` 中调整绘图头部：左侧「文本绘图」，右侧依次为语言下拉、分隔线、模板下拉、预览开关、全屏；头部固定 38px，高 28px 按钮，保留既有点击命令
  - [x] SubTask 2.2: 统一样式：卡片主体浅灰底，代码区与预览区白底、圆角不超过 4px；预览区 12px 内边距、水平垂直居中、内部滚动
  - [x] SubTask 2.3: 让编辑态预览与阅读态 `.ns-diagram` 共用边框、9px 圆角、`16px 20px` 内边距、`#fdfffe` 底色、SVG 尺寸与深色主题规则；仅预览模式使用同一套内边距
  - [x] SubTask 2.4: 统一加载 / 错误状态：编辑态与阅读态使用同文案层级与源码块样式，错误色在深色主题下同步

- [x] Task 3: 文本绘图分栏宽度、高度调整与持久化
  - [x] SubTask 3.1: 在 `utils/diagrams.js` 增加布局存储工具：按「语言 id + 规范化源码」生成指纹，读写 `{ width, height }`，提供 25%–75% 与 240px–`min(80vh, 1200px)` 的钳制方法，`localStorage` 不可用时静默降级
  - [x] SubTask 3.2: 双栏模式下注入 9px 命中区分隔手柄（可见 11×40px、圆角 5.5px、`col-resize`），指针拖拽实时更新预览宽度比例，两侧最小 160px，双击复位 50%，拖动时阻止文本选择与光标变化
  - [x] SubTask 3.3: 卡片底部居中注入 56×8px 高度手柄（圆角 4px、`row-resize`），拖拽固定高度，默认内容自适应且最小 336px，双击恢复自适应；代码区与预览区各自内部滚动，头部固定
  - [x] SubTask 3.4: 在拖动结束时写入 `localStorage`；卡片初始化、语言 / 源码变化、切回编辑态时按指纹恢复宽度与高度；仅预览模式隐藏分栏手柄并让预览全宽
  - [x] SubTask 3.5: 阅读态 `renderReadingBlock` 读取同一指纹的高度并应用，超限内部滚动；不应用宽度；Markdown 围栏不新增字段
  - [x] SubTask 3.6: 补齐手柄 hover / 聚焦 / 深色主题样式；在卸载、全屏切换、重渲染时清理监听与指针捕获，避免重复手柄

- [x] Task 4: 重设计图片操作条与「更多」面板
  - [x] SubTask 4.1: 操作条改为 30×30px 按钮、18px 图标、8px 圆角，按「对齐 3 项 | 尺寸 / 图注 / 替换 | 更多」分组，使用 1×16px 分隔线，保留 hover、激活态与 `title`
  - [x] SubTask 4.2: 将「更多」重构为 248–260px 分组菜单：信息行（文件名、尺寸）、文本（Alt 文本、链接）、外观（比例、焦点、描边、阴影、旋转）、操作（全屏查看、下载图片、重置、删除）
  - [x] SubTask 4.3: 行高 32px、图标 + 文案左对齐、右侧显示当前值或开关状态；删除使用危险色并与其它操作分隔；保留面板跟随、点击外部关闭与 Esc 行为
  - [x] SubTask 4.4: 保持四角手柄、尺寸提示、尺寸面板、替换、图注与 URL fragment 存储逻辑不变，校验切换图片时的状态重置

- [x] Task 5: 重构表格工具条并增加行列控制器
  - [x] SubTask 5.1: 重排 `TableToolbar.vue`：第一组为自适应宽度（文字 + 图标）、全屏、边框显示、表头下拉；第二组为底色、对齐、合并、拆分、更多；组间 1×16px 分隔线，按钮 28×28px，工具条高度不超过 40px
  - [x] SubTask 5.2: 底色改为弹层色板（无底色 + 5 个预设，当前项高亮，选择后关闭）；对齐下拉同时覆盖水平与垂直对齐并标记当前项
  - [x] SubTask 5.3: 新增「更多」菜单：配色、宽度、清除内容、清除表格样式、全屏 / 退出全屏、关闭；当前配色 / 宽度带勾选，无选中内容时清除内容置灰
  - [x] SubTask 5.4: 在 `MarkdownEditor.vue` 为表格注入行 / 列边缘 hover 控制器：行左侧提供在下方插入行、删除行；列顶部提供在右侧插入列、删除列；仅剩一行 / 一列时禁用删除；控制器绝对定位，不改变表格尺寸，移出隐藏
  - [x] SubTask 5.5: 边缘控制器点击时先定位到目标单元格再复用既有 `tableCommands`，不新增命令分支；保留右键菜单、合并 / 拆分、清除样式、全屏、列宽拖拽与 `data-ns-*` 存储
  - [x] SubTask 5.6: 校验工具条宽度测量、水平居中、上下翻转、全屏固定与关闭逻辑；空间不足时换行而非横向滚动

- [x] Task 6: 补充序列图模板与最终校验
  - [x] SubTask 6.1: 在 `utils/diagrams.js` 的 PlantUML 模板中新增「序列图 (Sequence)」，使用独立 id，保留既有模板 id 与源码不变
  - [x] SubTask 6.2: 静态复查全部场景：确认灯箱唯一、绘图头部 / 分栏 / 高度 / 持久化、图片面板、表格分组与边缘控制器均符合 spec，且未改动存储格式与既有命令
  - [x] SubTask 6.3: 运行 `npm run format:templates` 整理模板区域，仅保留模板缩进变化

- [x] Task 7: 修复绘图源码变化后复用旧布局
  - [x] SubTask 7.1: `MarkdownEditor.vue` 的 `applyDiagramLayout` 改用 `diagramLayoutKey(language, node.textContent)` 作为守卫，源码指纹变化时按新指纹重读宽度与高度；无记录则回到默认 50% 与自适应高度
  - [x] SubTask 7.2: `writeCardDiagramLayout` 写入后同步 `dataset.diagramLayoutKey`，`clearDiagramCardState` 清理该字段，避免重复应用或残留旧指纹

# Task Dependencies

- Task 2、Task 1、Task 4、Task 5 相互独立，可并行
- Task 3 依赖 Task 2（头部高度与预览容器确定后再接入宽度 / 高度手柄）
- Task 6 依赖 Task 1–5（模板可先行，最终校验与格式化需全部完成）
- Task 3 与 Task 5 都修改 `MarkdownEditor.vue`，实施时避免同时改同一区域
