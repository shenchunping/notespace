# AI 会话保持与模型管理优化 Spec

## Why
1. AI 正在思考/回答时关闭侧边栏，重新打开后看不到刚发的消息、思考过程与结果——因为抽屉 `destroy-on-close` 销毁了面板，卸载时又主动中断了请求，且后端中断时只在已产生正文时才落库。
2. 模型配置仍偏全局：模型只能手填、不能逐模型启停；参数配置不直观，也无法从服务商接口获取模型默认参数。

## What Changes
- 关闭 AI 侧边栏不再销毁面板、不再中断正在进行的生成；重新打开后可直接看到进行中或已完成的消息。
- 后端在被中断/连接关闭时，只要有正文、思考或工具片段，就保存部分回复，重进会话可回看。
- 服务商支持一键自动获取模型列表（复用现有模型接口），并支持手动补充。
- 每个模型支持启用/停用与独立参数（n_ctx、最大输出），停用模型不出现在默认模型/任务模型选择中。
- 获取模型时若接口返回上下文长度、最大输出等元数据，自动作为该模型参数的初始值。

## Impact
- Affected specs: AI 对话、AI 设置
- Affected code:
  - `frontend/src/layouts/WorkspaceLayout.vue`
  - `frontend/src/components/ai/AiAssistantPanel.vue`
  - `frontend/src/components/ai/AiSettingsDialog.vue`
  - `backend/ai/http.mjs`
  - `backend/ai/client.mjs`

## ADDED Requirements

### Requirement: 侧边栏关闭后保留会话状态
系统 SHALL 在关闭 AI 侧边栏时保留当前会话的流式状态与生成任务，重新打开后继续展示。

#### Scenario: 思考中关闭再打开
- **WHEN** AI 正在思考或输出时用户关闭侧边栏，随后重新打开
- **THEN** 仍能看到刚发送的用户消息、思考过程、工具调用与已生成内容

#### Scenario: 生成完成后关闭再打开
- **WHEN** 生成完成后关闭并重新打开侧边栏
- **THEN** 从历史加载完整助手消息，不出现空白或重复

### Requirement: 中断时保存部分回复
系统 SHALL 在生成被中断或连接关闭时保存已产生的正文、思考与工具片段。

#### Scenario: 仅有思考与工具时中断
- **WHEN** 模型只输出了思考或调用了工具、尚未输出正文时连接中断
- **THEN** 该助手消息仍被保存，重进会话可见思考与工具卡片

### Requirement: 自动获取模型列表
系统 SHALL 支持通过服务商接口自动获取可用模型，并允许手动补充。

#### Scenario: 获取成功
- **WHEN** 用户点击「获取模型」
- **THEN** 模型列表更新为接口返回结果，并保留手动补充的模型

#### Scenario: 获取失败
- **WHEN** 服务商接口不可用或不支持
- **THEN** 提示可读错误，原有模型列表不变

### Requirement: 按模型启停与参数配置
系统 SHALL 为每个模型提供启用状态与独立参数配置。

#### Scenario: 停用模型
- **WHEN** 用户停用某个模型
- **THEN** 默认模型、写作/Agent/画布任务模型的下拉中不再出现该模型

#### Scenario: 配置参数
- **WHEN** 用户为模型填写 n_ctx 或最大输出并保存
- **THEN** 该模型的请求携带对应参数，其他模型不受影响

#### Scenario: 使用接口默认参数
- **WHEN** 获取模型时接口返回上下文长度或最大输出
- **THEN** 对应模型的参数输入框预填该值，用户可修改后保存

## MODIFIED Requirements

### Requirement: AI 侧边栏
侧边栏关闭仅隐藏界面，不销毁组件、不中断生成；仅用户主动「停止」或切换笔记时中断。

### Requirement: 模型设置
模型配置从「全局参数列表」调整为「按服务商 + 模型的启用与参数配置」，配置键为 `providerId::model`，旧数据保持兼容。

## REMOVED Requirements
无。
