# AI 服务商与模型配置重构 Spec

## Why
当前「支持视觉」「支持工具调用」配在服务商级别，但实际上同一服务商下不同模型能力不同；模型配置散落在默认设置里，与服务商信息割裂，标签中英文混用，添加模型依赖手填文本，整体缺乏层次、交互繁琐。

## What Changes
- 视觉与工具调用改为**按模型**配置；服务商级别的这两个开关从界面移除，旧值仅作为未配置模型的兜底默认。
- 将模型配置移入服务商区域，放在默认设置之前：服务商 → 模型 → 默认设置。
- 模型通过下拉选择添加：可拉取服务商模型列表选择加入，也支持手动输入。
- 已添加模型以列表呈现，每行可启停；启用后展开该模型的参数：视觉（vision）、工具（tools）、上下文长度（n_ctx）、最大输出（max_tokens）。
- 参数名称统一为「中文 + 英文」。
- 模型配置保存改为模型区域内的明确保存动作，减少与默认设置的耦合。

## Impact
- Affected specs: AI 设置、AI 对话工具注入
- Affected code:
  - `frontend/src/components/ai/AiSettingsDialog.vue`
  - `backend/ai/http.mjs`
  - `backend/ai/providers.mjs`（去掉界面字段的强制展示，保留兼容）
  - `backend/ai/agent.mjs`（按模型工具开关决定是否注入工具）

## ADDED Requirements

### Requirement: 按模型配置能力
系统 SHALL 允许为每个模型单独设置是否支持视觉与工具调用，并在请求时按所选模型生效。

#### Scenario: 同一服务商不同能力
- **WHEN** 服务商下模型 A 配置为支持工具、模型 B 不支持
- **THEN** 选择模型 A 时 AI 可调用工具，选择模型 B 时不注入任何工具

#### Scenario: 视觉能力
- **WHEN** 当前模型未开启视觉
- **THEN** 请求中不携带图片内容；开启后才附加图片

### Requirement: 服务商内聚的模型配置
系统 SHALL 将模型管理放在服务商配置区域，并在默认设置之前展示。

#### Scenario: 添加模型
- **WHEN** 用户打开某个服务商的模型配置
- **THEN** 可通过下拉选择接口返回的模型加入列表，也可手动输入模型名

#### Scenario: 模型列表
- **WHEN** 模型已添加
- **THEN** 以列表展示，每行可启用/停用，启用行可展开查看并编辑该模型参数

### Requirement: 参数命名统一
系统 SHALL 使用「中文 + 英文」展示参数名称。

#### Scenario: 参数标签
- **WHEN** 用户查看模型参数
- **THEN** 显示为「视觉（vision）」「工具（tools）」「上下文长度（n_ctx）」「最大输出（max_tokens）」

## MODIFIED Requirements

### Requirement: AI 服务商表单
服务商表单只保留名称、协议、Base URL、API Key、启用状态；移除服务商级「支持视觉」「支持工具调用」和手填模型文本框，模型改由模型配置区管理。

### Requirement: 模型配置存储
模型配置继续使用 `providerId::model` 键，条目扩展为 `{ enabled, vision, tools, nCtx, maxTokens }`；缺省字段按「启用、继承服务商旧值」处理，旧配置无需迁移。

### Requirement: 默认设置
默认模型与任务模型的下拉只展示启用模型；视觉/工具开关不再出现在默认设置中。

## REMOVED Requirements

### Requirement: 服务商级视觉/工具开关
**Reason**: 同一服务商下模型能力不一致，服务商级开关不准确。
**Migration**: 旧服务商开关值保留为对应模型的兜底默认；用户在模型配置中显式设置后以模型配置为准。
