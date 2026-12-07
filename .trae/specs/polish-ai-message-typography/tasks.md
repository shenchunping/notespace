# Tasks

- [x] Task 1: 统一 AI 面板字号
  - [x] SubTask 1.1: 在 `.ai-message-markdown` 局部覆盖 `--doc-*` 排版变量（字号 12px、行高、段落间距、h1–h4）
  - [x] SubTask 1.2: 修正 h5/h6 等全局 `!important` 字号在面板内的覆盖
  - [x] SubTask 1.3: 用户气泡正文与 AI 正文统一为 12px

- [x] Task 2: 思考中加载动画
  - [x] SubTask 2.1: 在「思考中」前加入 CSS 旋转指示器，流式结束自动消失

- [x] Task 3: 思考过程自动定位最新内容
  - [x] SubTask 3.1: 为展开的思考正文注册元素引用
  - [x] SubTask 3.2: 展开时滚动到底部
  - [x] SubTask 3.3: reasoning 增量到达且思考区展开时自动跟随到底部

- [x] Task 4: 验证
  - [x] SubTask 4.1: 运行改动 Vue 文件的 SFC 编译检查
  - [x] SubTask 4.2: 运行 `npm run verify:all` 确认无回归

# Task Dependencies
- Task 4 依赖 Task 1–3
