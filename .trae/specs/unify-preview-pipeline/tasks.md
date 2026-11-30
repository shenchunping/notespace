# Tasks

- [x] Task 1: 新增统一预览组件 `frontend/src/components/MarkdownPreview.vue`
  - [x] SubTask 1.1: 封装 MdPreview，统一 `theme`、`sanitize`、`code-theme`、`no-mermaid/no-katex`、`editor-id` 与 `on-html-changed` 的 PlantUML 刷新
  - [x] SubTask 1.2: 渲染前调用归一化函数，内容变化时保持原有刷新行为
- [x] Task 2: 替换 4 处预览调用
  - [x] SubTask 2.1: 正文预览（`WorkspaceLayout.vue`）
  - [x] SubTask 2.2: 回收站预览（`WorkspaceLayout.vue`）
  - [x] SubTask 2.3: 历史版本预览（`WorkspaceLayout.vue`）
  - [x] SubTask 2.4: 分享页（`ShareView.vue`）
- [x] Task 3: 新增 `frontend/src/utils/preview-markdown.js`
  - [x] SubTask 3.1: 实现 `<br />`/`<br>` 占位行转空行，忽略围栏代码块内的内容
- [x] Task 4: 新增 `frontend/src/utils/editor-extensions.js`
  - [x] SubTask 4.1: 声明自定义 slash 项（附件、文本绘图）的标签、别名、图标与分组
  - [x] SubTask 4.2: 声明预览插件（PlantUML）
- [x] Task 5: 消费扩展清单
  - [x] SubTask 5.1: `MarkdownEditor.vue` 的 `buildMenu` 按清单添加自定义项
  - [x] SubTask 5.2: `main.ts` 的 `markdownItPlugins` 按清单注入插件
- [x] Task 6: 更新 `docs/editor-roadmap.md`
  - [x] SubTask 6.1: 补充只读 Milkdown、服务端渲染、完整注册表的评估结论与暂不实施原因
  - [x] SubTask 6.2: 追加变更记录
- [x] Task 7: 静态自检
  - [x] SubTask 7.1: 用 `@vue/compiler-sfc` 解析改动过的 Vue 文件
  - [x] SubTask 7.2: 核对 4 处预览入口参数一致、无残留旧调用

# Task Dependencies

- Task 2 依赖 Task 1
- Task 5 依赖 Task 4
- Task 7 依赖 Task 1–6
- Task 3 与 Task 4 可并行
