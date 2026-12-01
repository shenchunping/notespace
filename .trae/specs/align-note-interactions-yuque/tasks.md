# Tasks

- [x] Task 1: 编辑态顶栏与「更多」菜单分层。
  - [x] SubTask 1.1: 顶栏常驻保留「收藏」「分享」「编辑/预览」「目录」，历史版本移入「更多」，移除顶栏与文件操作无关的重复入口。
  - [x] SubTask 1.2: 「更多」菜单分组：`保存与附件`（保存笔记、附件、上传文件）| `文件操作`（重命名、移动到、创建副本、分享、导出、历史版本、加锁、移入回收站）| `视图与排版`（排版设置、全屏显示、代码块全屏），组间加分隔线。
  - [x] SubTask 1.3: 列表右键、目录树「更多」、空白右键复用同一份文件操作菜单，文案统一为「重命名」「移动到」「创建副本」。

- [x] Task 2: 工具栏块类型下拉。
  - [x] SubTask 2.1: 在格式工具栏首位增加下拉，显示当前块类型（正文 / 标题1–6）。
  - [x] SubTask 2.2: 下拉项为正文、标题 1–6，右侧展示 `⌥⌘0–6`（Windows 显示 `Ctrl+Alt+0–6`）提示，当前项高亮。
  - [x] SubTask 2.3: 选择后调用 `setBlockTypeCommand`，仅对段落/标题生效，光标保持；不适用块类型时下拉禁用。

- [x] Task 3: 格式工具栏分组与溢出。
  - [x] SubTask 3.1: 按语雀顺序整理 Crepe 工具栏分组：块类型（含撤销/重做/清除格式）→ 行内格式 → 插入 → 代码块 → 列表 → 更多。Crepe 未提供字号、对齐、缩进、行高控件，未新增。
  - [x] SubTask 3.2: 单行不换行，窄窗口横向滚动；「更多」沿用 Crepe 自带分组收纳引用/分割线等低频项。

- [x] Task 4: `ContextMenu` 二级菜单 + 块菜单「转为」。
  - [x] SubTask 4.1: 菜单项支持 `children`（hover 展开二级菜单，超出右/下边界自动翻转）与 `label` 分组标签（不可点击）。
  - [x] SubTask 4.2: 键盘支持 `↑↓` 移动、`→` 进入二级、`←` 返回、`Enter` 执行、`Esc` 关闭。
  - [x] SubTask 4.3: `buildBlockMenuItems` 改为「转为 ▸」+ 复制块 / 上移 / 下移 / 删除块；二级含正文、标题 1–6、引用、无序列表、有序列表、任务列表、代码块、分割线，不适用项置灰。
  - [x] SubTask 4.4: 块转换使用 commonmark 的 `setBlockTypeCommand` / `wrapInBlockTypeCommand`，转换后光标留在块内且可撤销。

- [x] Task 5: 笔记列表悬停「…」与键盘操作。
  - [x] SubTask 5.1: 卡片悬停/focus-within 显示「…」，点击打开与右键相同的菜单，`@click.stop` 不触发打开笔记。
  - [x] SubTask 5.2: `↑↓` 切换选中并滚动可视区，`Enter` 打开，`F2` 重命名，`Delete` 移入回收站，`Esc` 回到列表；搜索框内不拦截 `↑↓`。
  - [x] SubTask 5.3: 选中态与悬停态视觉可区分，避免 hover 时布局跳动。

- [x] Task 6: 搜索快捷键。
  - [x] SubTask 6.1: 全局 `keydown` 增加 `Cmd/Ctrl+J`：聚焦搜索框并 `select()`，移动端先切到列表面板。
  - [x] SubTask 6.2: 搜索框 `Esc` 清空并失焦回到列表；占位文案提示 `⌘J`，保留 `Ctrl+Shift+F`。

- [x] Task 7: 历史记录全屏页。
  - [x] SubTask 7.1: 将历史版本 `el-dialog` 改为全屏面板：`‹ 历史记录`、右侧 `保存为版本`（次）/`恢复此记录`（主）。
  - [x] SubTask 7.2: 增加 `全部记录 / 版本 / 本地缓存` 标签与「仅显示已发布」筛选；本地缓存标签展示空状态（当前无前端缓存数据源）。
  - [x] SubTask 7.3: 版本列表项显示时间、作者、「离线缓存备份」徽标（有标记时）；顶部时间下拉 + `对比` 按钮，当前无 diff 能力时禁用并显示原因。
  - [x] SubTask 7.4: 右侧整篇预览，选择版本后即时刷新；恢复前二次确认，恢复后刷新笔记并关闭面板。

- [x] Task 8: 导出统一入口。
  - [x] SubTask 8.1: 菜单只保留一个 `export` 项，打开「导出为」面板（Markdown / PDF / Word + 说明 + loading）。
  - [x] SubTask 8.2: 面板内部调用现有 `downloadMarkdown` / `exportPreviewToPdf` / `exportPreviewToWord`，导出中禁用重复点击。
  - [x] SubTask 8.3: 记录导出前 `mode`，导出结束后恢复（含 PDF 成功路径）。
  - [x] SubTask 8.4: `export-pdf.js` / `export-word.js` 去掉 `alert`，返回 `{ ok, error }`；调用方统一 `ElMessage` 成功/失败提示。

- [x] Task 9: 静态验证与文档同步。
  - [x] SubTask 9.1: 全局检索确认菜单无第二份定义、无残留 `alert`、无孤立旧 command。
  - [x] SubTask 9.2: 更新 `docs/editor-roadmap.md`（补 PDF/Word 导出与本次交互收敛范围）。
  - [x] SubTask 9.3: 逐项核对 `checklist.md`。

# Task Dependencies

- Task 1 依赖 Task 8（导出入口先收敛，再做顶栏分组）。
- Task 4 依赖无（`ContextMenu` 独立改造），但需在 Task 3 之后联调工具栏。
- Task 3 依赖 Task 2（块类型下拉作为首项）。
- Task 7、Task 5、Task 6 相互独立，可并行。
- Task 9 依赖 Task 1–8 全部完成。
