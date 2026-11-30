# Tasks

- [x] Task 1: 接入公式（行内 + 块级），编辑与预览一致。
  - [x] SubTask 1.1: 在 `frontend/src/main.ts` 引入 `katex/dist/katex.min.css`，避免公式在编辑态与预览态无样式。
  - [x] SubTask 1.2: 在 `frontend/src/components/MarkdownPreview.vue` 去掉 `no-katex`，确认 `sanitizeMarkdown` 仍对最终 HTML 生效。
  - [x] SubTask 1.3: 在 `frontend/src/components/MarkdownEditor.vue` 启用 Crepe Latex；「公式」入口并入图标网格（`advancedGroup.math` 保持 `null`，避免进入卡片区破坏 7×2 网格），确认 `getMarkdown()` 输出 `$…$` / `$$…$$`。
  - [x] SubTask 1.4: 调整斜杠菜单图标网格为 14 项（正文、H1–H6、引用、分割线、代码块、无序、有序、任务、公式），保持 7 列两行。

- [x] Task 2: 实现高亮块预览渲染。
  - [x] SubTask 2.1: 在 `frontend/src/utils/editor-extensions.js` 新增 markdown-it blockquote 插件：识别首行 `[!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`，转换为带 `md-alert md-alert-<type>` 的容器，并移除标记行。
  - [x] SubTask 2.2: 未命中标记的引用块保持原样，不影响现有引用样式。
  - [x] SubTask 2.3: 确认 DOMPurify 默认白名单放行结果 HTML，必要时在 `frontend/src/utils/sanitize.js` 仅补充必要标签，不放宽事件属性。

- [x] Task 3: 实现折叠块预览渲染。
  - [x] SubTask 3.1: 在 `frontend/src/utils/editor-extensions.js` 新增插件：识别首行 `[!COLLAPSE] 标题`，输出 `<details open class="md-collapse"><summary>标题</summary><div class="md-collapse-body">…</div></details>`。
  - [x] SubTask 3.2: 折叠块内的段落、列表、代码块正常渲染；嵌套引用不被误判。

- [x] Task 4: 编辑器斜杠入口与编辑态表现。
  - [x] SubTask 4.1: 在 `frontend/src/components/MarkdownEditor.vue` 的自定义 slash 项中新增「高亮块」与「折叠块」，插入带首行标记的引用块；高亮块光标落在标记下方的新段落，折叠块光标停在标记之后等待输入标题。
  - [x] SubTask 4.2: 用 ProseMirror 装饰为编辑态的引用块首行加类型标识（不新增节点 schema，不改变 Markdown）。
  - [x] SubTask 4.3: 调整「基础」卡片区为 6 项（图片、表格、高亮块、折叠块、附件、文本绘图），保持 2 列三行。

- [x] Task 5: 样式与主题。
  - [x] SubTask 5.1: 在 `frontend/src/styles/app.css` 增加高亮块 5 种类型的色条、图标、浅色底与排版，亮色与暗色主题分别适配。
  - [x] SubTask 5.2: 增加折叠块卡片样式（标题行、箭头、展开态内容、编辑态提示），并确保分享页与阅读模式一致。
  - [x] SubTask 5.3: 检查打印/导出 Markdown 时不输出样式相关冗余内容。

- [x] Task 6: 可行性验证并产出结论（只写结论，不实现）。
  - [x] SubTask 6.1: 合并单元格：确认 GFM 表格无 colspan/rowspan 语义，给出「不实现」结论与替代方案。
  - [x] SubTask 6.2: 图片对齐：评估 `title` 扩展、内联 HTML `<img align>` 与自定义属性的降级表现，给出是否实现的结论。
  - [x] SubTask 6.3: 分栏：评估 remark-directive / HTML 表格 / CSS 容器三种方案，给出结论。
  - [x] SubTask 6.4: 图册、视频、本地文件卡片：评估上传与播放依赖，给出结论。
  - [x] SubTask 6.5: PDF 与长图导出：评估浏览器打印样式与 canvas 方案的依赖体积、字体与分页风险，给出结论。
  - [x] SubTask 6.6: 画板、思维导图、流程图：评估第三方库体积与离线打包约束，给出结论。
  - [x] SubTask 6.7: 把 6.1–6.6 的结论写入 `docs/editor-roadmap.md` 的 P2 章节与能力地图。

- [x] Task 7: 文档与路线同步。
  - [x] SubTask 7.1: 更新 `docs/editor-roadmap.md` 的 P2 范围、能力地图对应行、变更记录。
  - [x] SubTask 7.2: 更新 `README.md` 中与 P2 相关的阶段说明与功能清单。

- [x] Task 8: 静态校验（不启动应用）。
  - [x] SubTask 8.1: 用 `@vue/compiler-sfc` 校验 `MarkdownEditor.vue`、`MarkdownPreview.vue` 模板与样式可编译。
  - [x] SubTask 8.2: 用 `postcss.parse` 校验 `app.css`，确认无语法错误。
  - [x] SubTask 8.3: 用 Node 直接调用新增的 markdown-it 插件，对 5 种高亮块与折叠块样例做输入输出断言。

# Task Dependencies

- Task 2 与 Task 3 依赖 Task 1.1 之外的代码互不阻塞，可并行。
- Task 4 依赖 Task 2、Task 3 的插件命名与类型约定。
- Task 5 依赖 Task 2、Task 3 的输出结构。
- Task 6、Task 7 可与 Task 1–5 并行推进，但需在实现完成后回填能力地图状态。
- Task 8 依赖 Task 1–5 完成。
