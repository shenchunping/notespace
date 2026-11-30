# Tasks

- [x] Task 1: 接入本地 PlantUML 渲染引擎
  - [x] SubTask 1.1: 在 `package.json` 增加依赖 `@plantuml/core`（`^1.2026.9`）
  - [x] SubTask 1.2: 新增 `frontend/src/utils/plantuml.js`：懒加载 `@plantuml/core` 的 `renderToString`，用 `?url` 注入 `viz-global.js` 并设置 `globalThis.PLANTUML_VIZ`，初始化完成后缓存 Promise
  - [x] SubTask 1.3: 实现源码规范化（无 `@startuml` 时自动包裹）、UTF-8 安全的源码编解码
  - [x] SubTask 1.4: 实现按「源码 + 深浅色」缓存、并发安全调用、`!theme` 时按需加载官方主题包
  - [x] SubTask 1.5: 渲染结果经 `sanitizeMarkdown` 清洗后写入占位容器；失败时以文本形式展示原因与源码

- [x] Task 2: 注册 Markdown-it fence 插件
  - [x] SubTask 2.1: 在 `frontend/src/main.ts` 的 `config()` 中增加 `markdownItPlugins`，追加 PlantUML 插件
  - [x] SubTask 2.2: 插件仅拦截 `plantuml` / `puml`，输出带 `data-plantuml-source`（base64）与加载文案的占位 `div`；其它语言委托原 fence 规则
  - [x] SubTask 2.3: 导出 `refreshPlantUml()`，在 `nextTick` 后扫描页面内未渲染占位并渲染；监听 `isDark` 变化后重置并重渲染

- [x] Task 3: 接入各 Markdown 渲染入口
  - [x] SubTask 3.1: `WorkspaceLayout.vue` 为编辑/编辑与预览、阅读模式、回收站预览三个 `MdEditor`/`MdPreview` 增加 `@on-html-changed` 触发 `refreshPlantUml()`
  - [x] SubTask 3.2: `ShareView.vue` 的 `MdPreview` 同样接入

- [x] Task 4: 图块样式
  - [x] SubTask 4.1: 在 `app.css` 增加 `.plantuml-block` 容器样式：居中、限宽、横向滚动、边框与圆角
  - [x] SubTask 4.2: 补充加载态、错误态与 `html.dark` 深色样式；移动端不溢出

- [x] Task 5: 构建产物缓存头
  - [x] SubTask 5.1: `backend/server.mjs` 静态文件响应支持按路径设置缓存策略，`/assets/` 返回 `public, max-age=31536000, immutable`
  - [x] SubTask 5.2: 确认 `index.html`、笔记、附件与 API 仍为 `no-store`

# Task Dependencies

- Task 2 依赖 Task 1
- Task 3 依赖 Task 2
- Task 4、Task 5 可与 Task 1-3 并行
- 全部完成后按 `checklist.md` 逐项静态核对（不运行应用、不打包）
