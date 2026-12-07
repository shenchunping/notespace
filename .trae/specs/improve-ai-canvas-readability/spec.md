# AI 绘图可读性与工具卡修复 Spec

## Why
当前 AI 生成的泳道图是 9 条 280px 宽的细长竖条，必须靠滚动条逐条看，不适合人阅读；工具调用返回提案后，历史消息里还残留一张永远「运行中」的重复工具卡；插入类提案又把整段 Mermaid 源码直接铺在聊天里，看起来像乱码。

## What Changes
- 修复工具卡重复：工具完成事件即使被提案片段隔开，也合并回最近的同名「运行中」卡片。
- 历史消息加载时清理残留「运行中」工具卡（存在同名完成卡片时丢弃）。
- 泳道布局：4 条及以上泳道改为 3 列网格排布，并适当放大泳道/卡片尺寸。
- 插入/替换提案卡片默认渲染 Markdown 预览（含 Mermaid、表格），源码折叠在「查看源码」中。
- 技能与工具说明补充可读性约束：节点文本简短、长示例不入图、工具返回后不重复解释。

## Impact
- Affected specs: AI 对话消息渲染、AI 画布创作
- Affected code:
  - `backend/ai/http.mjs`（消息片段收集器）
  - `frontend/src/components/ai/AiAssistantPanel.vue`（历史消息整理、提案预览）
  - `frontend/src/utils/ai-canvas-proposal.js`（泳道布局）
  - `backend/ai/skills.mjs`、`backend/ai/tools.mjs`（创作与阅读约束）
  - `tests/ai/message-parts.test.mjs`、`tests/canvas/proposal.test.mjs`

## ADDED Requirements

### Requirement: 工具卡片唯一且状态收敛
同一次工具调用在消息中 SHALL 只对应一张工具卡片；即使工具结果前插入了提案、计划等片段，完成事件也应更新原卡片而非新增。

#### Scenario: 工具返回提案
- **WHEN** 工具执行过程中先发出「运行中」，随后发出提案片段，再发出完成
- **THEN** 消息中只有一张该工具卡片，状态为完成
- **AND** 历史加载后不再出现永远「运行中」的卡片

### Requirement: 泳道图布局可读
画板泳道提案 SHALL 根据泳道数量选择布局：1–3 条竖向堆叠，4 条及以上按 3 列网格排布，整体横向铺开而不是拉成一条细长竖条。

#### Scenario: 9 条泳道
- **WHEN** 提案包含 9 条水平泳道且每条 1 张卡
- **THEN** 生成约 3 列 × 3 行的网格布局
- **AND** 相邻泳道不重叠，卡片完整落在泳道内

### Requirement: 插入提案 Markdown 预览
`insert` 与 `replace_selection` 提案卡片 SHALL 默认展示渲染后的 Markdown（含 Mermaid 图与表格），原始源码默认收起。

#### Scenario: Mermaid 插入提案
- **WHEN** AI 提交包含 Mermaid 代码块的插入提案
- **THEN** 卡片中直接看到渲染后的图
- **AND** 点击「查看源码」才展开原始代码

### Requirement: 绘图可读性约束
画布创作技能与工具说明 SHALL 要求：单节点文本简短（约 40 字以内）、不把长 SQL 或大段说明塞进节点、泳道每条 1–6 张卡、并列条目过多时优先分组或思维导图；工具返回后不重复上一轮解释。

#### Scenario: 内容较多
- **WHEN** 用户要求把 9 种 MySQL Type 的说明与示例画成图
- **THEN** AI 生成简短卡片标题，不把完整 SQL 塞进节点
- **AND** 不在工具完成后重复上一轮的道歉或说明
