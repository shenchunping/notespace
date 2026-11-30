# Tasks

- [x] Task 1: 建立高级表格数据模型与 Markdown 往返（`frontend/src/utils/rich-table.js`）
  - [x] SubTask 1.1: 扩展表格 schema：单元格内容改为 `block+`，补充 `background`、`textAlign`、`verticalAlign` 属性；表格补充 `headerColumn`、`colorScheme`、`borderless`、`widthMode` 属性，保留 `colspan`/`rowspan`/`colwidth`
  - [x] SubTask 1.2: 实现高级属性判定：合并、底色、单元格级对齐、标题列、配色、无边框、固定宽度、自定义列宽任一存在即视为高级表格
  - [x] SubTask 1.3: 实现表格到 HTML 的序列化（`thead`/`tbody`/`colgroup`/`col`、`colspan`/`rowspan`、受限内联样式、`data-*`），无高级属性时保持原 GFM 序列化
  - [x] SubTask 1.4: 实现 HTML 表格到 mdast 的解析插件与 `parseMarkdown` 映射，使保存后重新打开仍可可视化编辑
  - [x] SubTask 1.5: 补单元格 `toDOM`，让复制、选区与 ProseMirror 内部结构带上合并、底色、对齐属性

- [x] Task 2: 表格命令层（在 `rich-table.js` 中提供，供菜单与工具条调用）
  - [x] SubTask 2.1: 行列插入/删除/末尾追加，复用 ProseMirror Tables 命令
  - [x] SubTask 2.2: 合并/拆分单元格命令，含单一单元格与非法选区保护
  - [x] SubTask 2.3: 标题行/标题列/标题行+列/无标题切换
  - [x] SubTask 2.4: 单元格底色、水平/垂直对齐、边框开关、配色方案、宽度模式命令
  - [x] SubTask 2.5: 清除内容与删除表格命令

- [x] Task 3: 表格右键菜单（`MarkdownEditor.vue` + 复用 `ContextMenu.vue`）
  - [x] SubTask 3.1: 监听单元格 `contextmenu`，计算并保留当前单元格/范围选区
  - [x] SubTask 3.2: 组装菜单项与禁用态：插入行列、删除行列/表格、合并/拆分、底色、对齐、清除内容、全屏
  - [x] SubTask 3.3: 点击菜单执行命令并恢复编辑器焦点；点击外部、Esc、滚动时关闭

- [x] Task 4: 表格悬浮工具条（新增 `frontend/src/components/TableToolbar.vue`）
  - [x] SubTask 4.1: 光标进入表格时在表格上方显示，离开或点击外部时隐藏，滚动与窗口尺寸变化时重新定位
  - [x] SubTask 4.2: 提供表头下拉（标题行/标题列/标题行+列/无）、配色、边框、合并/拆分、底色、对齐与全屏入口
  - [x] SubTask 4.3: 实现表格全屏状态与 Esc 退出，复用代码块全屏的交互约定

- [x] Task 5: 行列手柄、列宽与宽度模式
  - [x] SubTask 5.1: 保留行列手柄增删与拖拽移动，校验合并单元格下的移动结果
  - [x] SubTask 5.2: 列宽拖拽结果写入 `colwidth` 并进入 HTML 序列化，重新打开后恢复
  - [x] SubTask 5.3: 自适应/固定宽度模式在编辑态与预览态生效

- [x] Task 6: 单元格交互
  - [x] SubTask 6.1: 跨单元格拖拽范围选择（CellSelection），支持 Shift 扩展
  - [x] SubTask 6.2: Tab/Shift+Tab 跳转单元格，末格 Tab 追加一行；Enter 在单元格内新建段落
  - [x] SubTask 6.3: Delete/Backspace 两次行为：先清空内容，再删除选中单元格（含整行/整列）
  - [x] SubTask 6.4: 单元格内块级内容可用（多段落、列表、代码块、引用），斜杠菜单与工具栏在该上下文正常插入
  - [x] SubTask 6.5: 复制合并单元格保留结构与内容
  - [x] SubTask 6.6: 粘贴 HTML 表格或制表符文本时按当前单元格填充，必要时追加行；表格外插入新表格

- [x] Task 7: 预览、清洗与样式
  - [x] SubTask 7.1: `sanitize.js` 放行 `colspan`、`rowspan`、表格 `data-*` 与 `vertical-align`，保持脚本、事件与外部资源拦截
  - [x] SubTask 7.2: 编辑态与预览态补表格样式：合并单元格、底色、标题列、无边框、配色、固定宽度、`colgroup` 列宽、空单元格高度、深色模式
  - [x] SubTask 7.3: 窄屏下表格横向滚动且不撑破纸面；分享页与历史版本复用同一套样式
  - [x] SubTask 7.4: 校验 Markdown 导出保留 HTML 表格，普通表格仍导出管道表格
  - [x] SubTask 7.5: 同篇笔记并排验证普通表格与高级表格，统一内边距、边框、表头、行高与空单元格高度，确认格式转换前后无视觉跳变

- [x] Task 8: 文档同步
  - [x] SubTask 8.1: 更新 `docs/editor-roadmap.md` 表格能力行、P2 可行性结论与变更记录
  - [x] SubTask 8.2: 更新 `README.md` 的编辑器能力说明

- [x] Task 9: 验证
  - [x] SubTask 9.1: 执行 `npm run format:templates`，模板缩进符合项目约定
  - [x] SubTask 9.2: 执行 `npm run build` 并修复编译问题
  - [x] SubTask 9.3: 在本地浏览器实测普通表格往返、高级表格往返、右键菜单、合并/拆分、底色、标题行/列、列宽持久化、Tab/Delete、粘贴表格与预览一致性（其中需要真实鼠标/键盘输入的项受自动化限制，由 9.4 的代码核验覆盖）
  - [x] SubTask 9.4: 本地浏览器实测：三张表格编辑态渲染标记与 colgroup 完整、重新打开后属性不丢失、预览态表头内联底色与深色文字正确、控制台无报错（右键菜单/合并/Tab/粘贴受自动化无法聚焦正文限制，改为代码核验）

- [x] Task 10: 核验缺陷修复（checklist 复核发现）
  - [x] SubTask 10.1: 预览态表头背景不再覆盖单元格内联底色（浅色与深色两条规则都加 `:not([style*="background"])`）
  - [x] SubTask 10.2: 标题列写入存储属性 `data-header-column`，解析与清洗白名单同步放行，避免重开时按首列推断丢失
  - [x] SubTask 10.3: 新增「清除表格样式」命令并在悬浮工具条与右键菜单提供入口：拆合并、清底色/水平与垂直对齐/标题行列/配色/边框/宽度/列宽，使表格可回落为 GFM 管道表格
  - [x] SubTask 10.4: 深色模式下带内联底色的单元格使用深色文字，保证对比度；编辑态窄屏不撑破页面
  - [x] SubTask 10.5: 右键菜单补齐垂直对齐，与悬浮工具条能力一致

# Task Dependencies

- Task 2 依赖 Task 1（schema 与属性先落地）
- Task 3、Task 4 依赖 Task 2（菜单与工具条只调用命令）
- Task 5 依赖 Task 1（列宽进入序列化）
- Task 6 依赖 Task 1、Task 2
- Task 7 依赖 Task 1（HTML 输出格式确定后补清洗与样式）
- Task 8、Task 9 依赖 Task 1–Task 7
