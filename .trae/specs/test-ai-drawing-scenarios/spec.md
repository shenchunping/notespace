# AI 绘图全场景测试 Spec

## Why
最近在 MySQL 笔记上发现了泳道图不适合阅读、工具卡片重复、插入提案直接铺源码等问题。需要系统验证文本绘图、流程图、思维导图是否存在同类问题，并沉淀可重复执行的场景测试。

## What Changes
- 建立「图表类型 × 场景」测试矩阵，覆盖正常、边界、异常与近期缺陷回归。
- 新增自动化测试 `tests/canvas/ai-draw-scenarios.test.mjs`，覆盖提案归一化、布局、文档校验与工具透传。
- 用真实 AI 在浏览器跑 3 个代表性绘图提示（文本绘图 / 流程图 / 思维导图），验证提案卡片、预览、插入与历史刷新。
- 修复测试暴露的问题（如有）。
- 输出测试报告，记录通过项、失败项与证据。

## Impact
- Affected specs: AI 画布创作、AI 对话消息渲染
- Affected code:
  - `tests/canvas/ai-draw-scenarios.test.mjs`（新增）
  - 视测试结果可能涉及 `frontend/src/utils/ai-canvas-proposal.js`、`frontend/src/components/ai/AiAssistantPanel.vue`、`backend/ai/*`

## ADDED Requirements

### Requirement: 三类图与文本绘图场景覆盖
测试 SHALL 覆盖画板（基础/分组/泳道/连线/边界）、流程图（形状/分支/环/孤立节点）、思维导图（root 树/nodes+parentId/floating/summaries/relationships）与文本绘图（mermaid/plantuml/graphviz/flowchartjs）的正常与异常输入。

#### Scenario: 场景矩阵全部执行
- **WHEN** 运行新增的场景测试
- **THEN** 每类图至少覆盖基础、边界与异常三种情况
- **AND** 生成文档均通过 `validateDocument`

### Requirement: 近期缺陷回归
测试 SHALL 回归验证：工具卡片唯一、泳道 ≥4 条网格布局、插入提案 Markdown 预览、历史无残留「运行中」卡片。

#### Scenario: 回归检查
- **WHEN** 执行回归用例与浏览器检查
- **THEN** 不出现重复工具卡、细长竖排泳道或默认铺开的源码

### Requirement: 真实 AI 绘图验收
使用真实 AI 模型 SHALL 至少验证三条提示：Mermaid 文本绘图、流程图、思维导图；提案可预览、可插入，插入后笔记中正常渲染。

#### Scenario: 三种图各生成一次
- **WHEN** 在 MySQL 笔记中分别请求三种图
- **THEN** 每次返回对应类型的提案卡片
- **AND** 预览为渲染后的图形而非源码
- **AND** 插入到临时测试笔记后正常显示
