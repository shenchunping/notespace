# Tasks

- [x] Task 1: 建立代码块独立语言列表
  - [x] SubTask 1.1: 新增 `frontend/src/utils/code-languages.js`，从 `@codemirror/language-data` 取约 40 种常用代码语言，导出可复用的语言描述列表与常用顺序
  - [x] SubTask 1.2: 将 Crepe CodeMirror 的 `languages` 从四种绘图语言替换为代码语言描述，移除 `diagramPlainSupport` 与绘图语言描述
  - [x] SubTask 1.3: 确认 `renderPreview` 对非绘图语言返回 `null`，代码块不出现预览面板与“预览/编辑”按钮

- [x] Task 2: 代码块交互对齐语雀
  - [x] SubTask 2.1: 为代码块注入“自动换行”切换按钮，使用 CodeMirror `Compartment` 与 `EditorView.findFromDOM` 按块切换，默认换行，按钮有激活态
  - [x] SubTask 2.2: 为代码块注入“全屏”按钮，复用现有代码块全屏状态与 Esc 退出逻辑
  - [x] SubTask 2.3: 复用 Crepe 的复制与行号能力，确认语言下拉文案为中文且可搜索

- [x] Task 3: 文本绘图头部与语言入口
  - [x] SubTask 3.1: 按语雀布局重构绘图卡片头部：左侧固定“文本绘图”标签，右侧依次为语言下拉、模板下拉、预览开关、全屏；隐藏 Crepe 语言选择器与弹出层
  - [x] SubTask 3.2: 新增绘图语言下拉，仅列出 PlantUML、Mermaid、Flowchart、Graphviz，带配色标识与当前项勾选，支持定位、外部点击关闭、Esc 关闭与键盘操作
  - [x] SubTask 3.3: 选择语言后更新 `code_block` 的 `language` 属性；内容为空时填该语言默认模板，非空保留内容并重新渲染
  - [x] SubTask 3.4: 保留并回归预览/编辑切换、全屏、空内容占位、加载态、错误态与深色主题

- [x] Task 4: 文本绘图模板能力
  - [x] SubTask 4.1: 在 `diagrams.js` 为四种语言补充模板数组（PlantUML 9 种、Mermaid 8 种、Flowchart 3 种、Graphviz 4 种），模板名采用“中文 (English)”形式，提供按语言取模板、取默认模板与按 id 查询的方法
  - [x] SubTask 4.2: 将“文本绘图”插入菜单改为两步：先选语言，再选该语言的图形模板，按所选模板插入代码块
  - [x] SubTask 4.3: 在绘图卡片头部增加“模板”下拉，按当前语言列出模板并标记当前模板；内容为空或与模板一致时直接应用，内容非空且已修改时二次确认后覆盖
  - [x] SubTask 4.4: 切换绘图语言时同步刷新模板列表，空内容自动填入默认模板，模板应用后刷新预览

- [x] Task 5: 插入入口、样式与文档
  - [x] SubTask 5.1: 确认斜杠菜单与工具栏的“代码块”“文本绘图”分别走独立插入逻辑，不清理无关文本
  - [x] SubTask 5.2: 补齐代码块与绘图卡片的工具条样式，包括“文本绘图”标签、语言按钮、模板下拉、按钮尺寸、hover/激活态、下拉定位与深色适配
  - [x] SubTask 5.3: 更新 `docs/editor-roadmap.md` 与 README，说明代码块语言列表、文本绘图语言与模板能力
  - [x] SubTask 5.4: 运行 `npm run format:templates` 与 `npm run build`，确认构建通过

- [x] Task 6: 内置浏览器实测
  - [x] SubTask 6.1: 实测代码块：插入、语言列表仅代码语言、高亮、复制、自动换行、全屏、无预览
  - [x] SubTask 6.2: 实测绘图块：头部布局、四种语言、切换语言、模板插入、卡片内切换模板、空内容模板、预览/编辑、全屏、深色模式
  - [x] SubTask 6.3: 实测阅读态、历史版本与分享页绘图渲染，确认控制台无相关报错

# Task Dependencies

- Task 2、Task 3 依赖 Task 1 的语言列表拆分
- Task 2 与 Task 3 相互独立，可并行
- Task 4 依赖 Task 3 的绘图卡片头部与语言切换
- Task 5 依赖 Task 1–Task 4 完成
- Task 6 依赖 Task 5 完成
