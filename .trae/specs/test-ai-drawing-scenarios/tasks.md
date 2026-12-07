# Tasks

- [x] Task 1: 编写自动化场景测试
  - [x] SubTask 1.1: 画板场景：基础、分组、连线标签、泳道 2 条/9 条/vertical、泳道多卡片、note 合并
  - [x] SubTask 1.2: 画板异常：重复 key、悬空边、非法节点类型、泳道嵌套、超限
  - [x] SubTask 1.3: 流程图场景：各形状别名、key/文本连线、标签、环、孤立节点、未知形状
  - [x] SubTask 1.4: 思维导图场景：root 深层树、nodes+parentId、floating/summaries/relationships、非法 parentId
  - [x] SubTask 1.5: 文本绘图场景：mermaid/plantuml/graphviz/flowchartjs 围栏、未知语言、空源码
  - [x] SubTask 1.6: 工具透传：board/mindmap/flowchart payload 与非法 kind 报错

- [x] Task 2: 运行测试并修复暴露问题
  - [x] SubTask 2.1: 运行新增测试与 `npm run verify:all`
  - [x] SubTask 2.2: 若发现缺陷，修复后重跑相关用例

- [x] Task 3: 真实 AI 浏览器验收
  - [x] SubTask 3.1: Mermaid 文本绘图（MySQL 架构）提案、预览、插入
  - [x] SubTask 3.2: 流程图（InnoDB 写入流程）提案、预览、插入
  - [x] SubTask 3.3: 思维导图（MySQL 存储引擎）提案、预览、插入
  - [x] SubTask 3.4: 回归检查：无重复/运行中工具卡、历史刷新正常、源码默认折叠
  - [x] SubTask 3.5: 插入验证使用临时新笔记，验证后删除

- [x] Task 4: 输出测试报告
  - [x] SubTask 4.1: 在 `.trae/specs/test-ai-drawing-scenarios/test-report.md` 记录矩阵结果与证据
  - [x] SubTask 4.2: 汇总失败项与后续修复建议

- [x] Task 5: 修复测试暴露的读取类工具摘要问题
  - [x] SubTask 5.1: 截断结果不再展示非法 JSON，改为「结果较长，点击「详情」查看」
  - [x] SubTask 5.2: 普通 JSON 结果转为「已读取《标题》/共 N 项/已完成」摘要

- [x] Task 6: 修复上游请求超时
  - [x] SubTask 6.1: `backend/ai/client.mjs` 超时由 5 分钟提升到 30 分钟，支持 `AI_REQUEST_TIMEOUT_MS`
  - [x] SubTask 6.2: 重跑真实 AI 思维导图：约 40s 生成，渲染与插入通过

# Task Dependencies
- Task 2 依赖 Task 1
- Task 3 可与 Task 1/2 并行准备，但依赖前后端可运行
- Task 4 依赖 Task 1–3
