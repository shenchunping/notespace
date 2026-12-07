# Tasks

- [x] Task 1: 工具卡摘要可读化
  - [x] SubTask 1.1: `AiAssistantPanel` 新增工具结果摘要函数，`propose_*` 工具优先解析结果中的 `preview`，其余回退原文截断
  - [x] SubTask 1.2: 工具卡折叠态改用该摘要，展开态仍显示完整参数与结果

- [x] Task 2: 提案归一化兼容无 key 节点与文本连线
  - [x] SubTask 2.1: `ai-canvas-proposal.js` 增加节点键推导（key/id/文本，重复文本自动加后缀）
  - [x] SubTask 2.2: 连线解析支持 key、id 与节点文本别名，悬空引用仍报错
  - [x] SubTask 2.3: 画板与流程图共用上述逻辑，保持显式重复 key 报错

- [x] Task 3: 后端工具定义与透传修复
  - [x] SubTask 3.1: `proposeCreateCanvas` 在 mindmap 时透传 `nodes`
  - [x] SubTask 3.2: 补充 nodes/edges 的 item 结构说明与 key 可选提示

- [x] Task 4: 测试与验证
  - [x] SubTask 4.1: 新增用例：无 key 画板按文本连线、无 key 流程图、重复文本节点、显式重复 key 仍失败
  - [x] SubTask 4.2: 运行 `npm run verify:all` 与改动 Vue 文件的 SFC 编译检查

# Task Dependencies
- Task 2 与 Task 3 可并行
- Task 4 依赖 Task 1–3
