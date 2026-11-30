# Tasks

- [x] Task 1: 顶部单行紧凑动作条
  - [x] SubTask 1.1: 在 `WorkspaceLayout.vue` 将 `editor-header` 改为单行紧凑动作条，移除面包屑与修改时间
  - [x] SubTask 1.2: 把编辑/阅读切换、保存状态、收藏、分享、保存、附件、更多合并到该动作条
  - [x] SubTask 1.3: 删除独立的 `note-title-row` 与 `view-toolbar` 两行，移除对应残留状态与样式引用
  - [x] SubTask 1.4: 移动端保持单行，低频按钮折入「更多」，保留返回与抽屉入口

- [x] Task 2: 内联大标题
  - [x] SubTask 2.1: `MarkdownEditor.vue` 新增 `title`、`titlePlaceholder` 属性与 `update:title` 事件，并暴露 `focusTitle()`
  - [x] SubTask 2.2: Crepe 初始化后把标题输入节点插入格式工具栏之后、正文之前
  - [x] SubTask 2.3: 标题回车与失焦触发保存（复用 `updateTitle` 与 `flush`）
  - [x] SubTask 2.4: 阅读模式在相同位置以只读大标题展示，空标题显示「未命名笔记」

- [x] Task 3: 免命名新建与空标题回退
  - [x] SubTask 3.1: `newItem('note')` 不再打开命名弹窗，直接生成「未命名笔记」名称并创建、打开、聚焦标题
  - [x] SubTask 3.2: 同目录重名时按「未命名笔记 2」「未命名笔记 3」递增
  - [x] SubTask 3.3: 新建文件夹、重命名与移动仍走现有弹窗和名称校验
  - [x] SubTask 3.4: `backend/resources.mjs` 的 `writeNote` 在标题为空时回退为「未命名笔记」，并保证目标文件名唯一，其余非法字符校验保留

- [x] Task 4: 样式与响应式
  - [x] SubTask 4.1: `app.css` 清理由 `note-title-row`、`view-toolbar`、面包屑带来的旧规则，补充动作条与内联标题样式
  - [x] SubTask 4.2: 标题输入无边框、大字号、占位提示，浅色与深色主题均正常
  - [x] SubTask 4.3: 压缩页脚高度，仅保留自动保存状态与字数等必要信息
  - [x] SubTask 4.4: 移动端动作条不换行、不溢出，标题与正文仍为单栏滚动

- [x] Task 5: 文档与静态检查
  - [x] SubTask 5.1: 更新 `README.md` 中编辑页排版、新建笔记与标题规则说明
  - [x] SubTask 5.2: 静态检查模板缩进与标签写法符合 `AGENTS.md`，无遗留的旧行/旧样式引用
  - [x] SubTask 5.3: 确认未引入 CDN 资源、未运行应用调试/测试/打包（按项目约定）

# Task Dependencies

- Task 2 依赖 Task 1
- Task 3 依赖 Task 1、Task 2
- Task 4 依赖 Task 1、Task 2
- Task 5 依赖 Task 1 至 Task 4
