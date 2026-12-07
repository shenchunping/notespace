# Tasks

- [x] Task 1: 修复工具卡片重复与残留
  - [x] SubTask 1.1: `createPartsCollector` 的完成事件改为回查最近的同名 running 工具片段并合并，而不是只看最后一个片段
  - [x] SubTask 1.2: 前端历史消息加载时，若已有同名完成卡片则丢弃残留的 running 卡片
  - [x] SubTask 1.3: 新增「工具 → 提案 → 完成」顺序的持久化用例，断言只有一张工具卡且状态完成

- [x] Task 2: 泳道布局可读性
  - [x] SubTask 2.1: 泳道数量 ≥4 时按 3 列网格排布，1–3 条保持竖向堆叠
  - [x] SubTask 2.2: 放大泳道卡片尺寸（泳道最小宽 300、卡片 260×160），保证文字换行空间
  - [x] SubTask 2.3: 补充 9 条泳道的网格布局用例

- [x] Task 3: 插入/替换提案预览
  - [x] SubTask 3.1: 提案卡片引入 `MarkdownPreview` 渲染 markdown（含 Mermaid）
  - [x] SubTask 3.2: 原始源码改为「查看源码」折叠展示，限制预览高度可滚动

- [x] Task 4: 绘图可读性约束
  - [x] SubTask 4.1: canvas-authoring 技能补充节点文本长度、泳道卡片数、图表类型选择与不重复叙述规则
  - [x] SubTask 4.2: `propose_create_canvas` 工具说明补充文本长度建议

- [x] Task 5: 验证
  - [x] SubTask 5.1: 运行 `npm run verify:all`
  - [x] SubTask 5.2: 运行改动 Vue 文件的 SFC 编译检查
  - [x] SubTask 5.3: 浏览器打开 MySQL 笔记的现有会话，确认重复工具卡消失、泳道图为网格布局

# Task Dependencies
- Task 3 与 Task 4 可并行
- Task 5 依赖 Task 1–4
