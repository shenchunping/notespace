# AI 画布提案修复 Spec

## Why
AI 调用「创建画布提案」时，工具卡默认直接铺开一大段原始 JSON 结果，看起来像参数泄露；同时提案卡片提示「画布结构无法解析，不能插入」，实际是模型给出的节点未带 `key`、连线用节点文本引用，归一化逻辑直接拒绝，导致画布无法插入。

## What Changes
- 工具卡折叠态摘要改为可读文本：`propose_*` 工具有 `preview` 时展示 preview，不再展示原始 JSON 片段。
- 画板/流程图提案归一化放宽：节点 `key` 可选（缺省用 `id` 或文本生成唯一键），连线 `from`/`to` 可通过节点文本解析到对应节点。
- 显式重复 `key`、悬空连线等真正错误仍明确报错。
- 修复思维导图提案经后端工具时 `nodes` 被丢弃的问题。
- 工具定义补充节点/连线字段说明，降低模型产出不符合结构的概率。

## Impact
- Affected specs: AI 助手对话体验、画布提案生成
- Affected code:
  - `frontend/src/utils/ai-canvas-proposal.js`（归一化与边解析）
  - `frontend/src/components/ai/AiAssistantPanel.vue`（工具卡摘要）
  - `backend/ai/tools.mjs`（工具定义与 payload 透传）
  - `tests/canvas/proposal.test.mjs`（新增用例）

## ADDED Requirements

### Requirement: 画布提案工具卡摘要
工具调用卡片在折叠状态下 SHALL 展示人类可读的结果摘要；对 `propose_*` 工具优先展示提案的 `preview` 文案，不得直接铺开原始 JSON。

#### Scenario: 创建画布提案折叠展示
- **WHEN** AI 调用 `propose_create_canvas` 并返回 `{ proposal: { preview } }`
- **THEN** 工具卡折叠态显示 preview 文案（如「创建画板《…》：节点 21 个、连线 9 条」）
- **AND** 展开后才显示完整参数与结果

### Requirement: 画板与流程图提案的节点键兼容
画板与流程图提案 SHALL 允许节点省略 `key`，并允许连线 `from`/`to` 使用节点文本引用。

#### Scenario: 节点无 key、连线按文本引用
- **WHEN** 提案 nodes 只提供 `text` 与 `type`，edges 的 `from`/`to` 填节点文本
- **THEN** 仍能生成合法画布文档并插入
- **AND** 节点文本重复时自动生成互不冲突的键
- **AND** 显式重复 `key` 或引用不存在的节点仍报错

### Requirement: 思维导图 nodes 透传
`propose_create_canvas` 在 `kind` 为 `mindmap` 时 SHALL 把 `nodes` 一并透传给前端，与 `root` 二选一。

#### Scenario: 用 nodes 描述思维导图
- **WHEN** 模型以 `nodes`（含 `parentId`）描述思维导图
- **THEN** 提案 payload 保留 `nodes`，前端可据此生成层级文档
