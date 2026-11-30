# Tasks

- [x] Task 1: 安装并接入 Milkdown Crepe 编辑器
  - [x] SubTask 1.1: 在 `package.json` 安装 `@milkdown/crepe`（7.x），保留 `md-editor-v3` 供只读预览使用
  - [x] SubTask 1.2: 新建 `frontend/src/components/MarkdownEditor.vue`，初始化 Crepe，导入 `@milkdown/crepe/theme/common/style.css` 与 `frame.css`
  - [x] SubTask 1.3: 通过 `crepe.on(listener => listener.markdownUpdated(...))` 向外触发 `update:modelValue`，并通过 `defaultValue` 加载正文
  - [x] SubTask 1.4: 暴露 `getMarkdown()`、`insertMarkdown(markdown)`、`undo()`、`redo()`、`focus()`，并在卸载时调用 `crepe.destroy()`
  - [x] SubTask 1.5: 处理外部内容同步与防循环：记录最近一次 Markdown，外部值变化时用 `replaceAll` 更新且不触发保存

- [x] Task 2: 配置编辑器基础界面
  - [x] SubTask 2.1: 启用 TopBar、Toolbar、Placeholder、Table、CodeMirror、ImageBlock、ListItem、LinkTooltip、Cursor、BlockEdit，关闭 Latex 与 AI
  - [x] SubTask 2.2: TopBar 标题选择器改为「正文、一级标题 … 六级标题」，并配置中文占位提示
  - [x] SubTask 2.3: 配置 Toolbar 的中文无障碍名称（加粗、斜体、删除线、行内代码、链接）
  - [x] SubTask 2.4: 在 TopBar 起始位置补充撤销、重做按钮，调用 Milkdown history 命令

- [x] Task 3: 定制斜杠插入菜单
  - [x] SubTask 3.1: 通过 `featureConfigs[Crepe.Feature.BlockEdit].textGroup/listGroup/advancedGroup` 改写中文名称，并在 label 中附带别名：`/h1`～`/h6`、`/p`、`/quote`、`/hr`、`/ul`、`/ol`、`/task`、`/tp`、`/dm`、`/bg`
  - [x] SubTask 3.2: 通过 `buildMenu` 新增「更多」分组：附件 `/fj`、文本绘图 `/uml`
  - [x] SubTask 3.3: 附件条目点击后清除 `/fj` 并通知父组件打开现有附件弹窗；文本绘图条目清除 `/uml` 后插入 `plantuml` 围栏代码块模板
  - [x] SubTask 3.4: 确认过滤基于 label，输入 `/h1`、`/bg`、`/fj` 均可命中唯一或少量条目；不添加未实现条目

- [x] Task 4: 接入图片与文件上传
  - [x] SubTask 4.1: 为 ImageBlock 配置 `onUpload`，复用父组件现有上传流程并返回附件 URL
  - [x] SubTask 4.2: 在编辑器内处理图片粘贴与文件拖拽，图片插入图片节点，非图片文件插入链接
  - [x] SubTask 4.3: 斜杠「附件」与工具栏附件入口复用现有附件弹窗，上传完成后通过 `insertMarkdown` 插入
  - [x] SubTask 4.4: 上传期间沿用 `uploading`、任务列表和错误提示，不做重复上传

- [x] Task 5: 集成到工作区布局
  - [x] SubTask 5.1: 在 `WorkspaceLayout.vue` 的编辑模式用 `MarkdownEditor` 替换 `MdEditor`，阅读模式继续使用 `MdPreview`
  - [x] SubTask 5.2: 模式精简为 `edit` / `preview`，默认 `edit`；删除「编辑与预览」选项、`split` 判断和移动端 `split` 回退逻辑
  - [x] SubTask 5.3: `insertMarkdown` 转发到编辑器组件；阅读模式下上传完成后先切回编辑再插入
  - [x] SubTask 5.4: 保存、切换笔记、进入阅读模式前调用编辑器 `getMarkdown()` 同步最新正文，避免防抖延迟丢字
  - [x] SubTask 5.5: 移除外层 `.markdown-area` 的文件拖拽处理，避免与编辑器内拖拽上传重复
  - [x] SubTask 5.6: 移除编辑器的 `on-html-changed="refreshPlantUml"` 等 md-editor 专属监听，保留阅读模式 PlantUML 渲染

- [x] Task 6: 编辑器样式与主题
  - [x] SubTask 6.1: 为 `.markdown-area` 内的新编辑器补齐单栏布局、滚动、最大宽度和编辑区留白
  - [x] SubTask 6.2: 用现有字体与配色覆盖 Crepe 的 `--crepe-*` 变量，统一标题、正文、代码块、表格、引用和菜单样式
  - [x] SubTask 6.3: 在 `html.dark` 下覆盖 Crepe 颜色变量，检查代码块、表格、菜单、占位符无白底
  - [x] SubTask 6.4: 移动端下保持单栏，TopBar 与斜杠菜单可滚动且不超出视口

- [x] Task 7: 文档与静态检查
  - [x] SubTask 7.1: 更新 `README.md`：技术栈加入 Milkdown Crepe，编辑模式改为「编辑 / 阅读」，补充斜杠命令说明
  - [x] SubTask 7.2: 静态检查模板缩进与标签写法符合 `AGENTS.md`，新文件放入 `components` 目录
  - [x] SubTask 7.3: 确认未引入 CDN 资源、未运行应用调试/测试/打包（按项目约定）

# Task Dependencies

- Task 2 依赖 Task 1
- Task 3 依赖 Task 1、Task 2
- Task 4 依赖 Task 1
- Task 5 依赖 Task 1、Task 2、Task 3、Task 4
- Task 6 依赖 Task 5
- Task 7 依赖 Task 1 至 Task 6
