# AI 消息排版与思考过程优化 Spec

## Why
AI 对话面板里正文段落被全局 Markdown 样式强制成 16px，而思考过程是 12px，同一面板字号不统一；思考输出时只有「思考中」三个字，缺少进行中的视觉反馈；展开思考过程时默认停在顶部，看不到最新内容。

## What Changes
- 统一 AI 面板内文字字号：Markdown 正文、标题层级、用户气泡、思考正文使用一致的紧凑排版。
- 「思考中」增加旋转加载动画。
- 思考过程展开时自动滚动到底部；流式输出期间若思考区处于展开状态，持续跟随最新内容。

## Impact
- Affected specs: AI 助手对话体验
- Affected code: `frontend/src/components/ai/AiAssistantPanel.vue`

## ADDED Requirements

### Requirement: AI 面板字号统一
AI 助手对话面板内的 Markdown 正文、标题、列表、用户消息文字与思考过程 SHALL 使用统一且紧凑的字号体系，不得出现同一面板内正文大小明显不一致。

#### Scenario: 正文与思考字号一致
- **WHEN** 一条 AI 消息同时包含思考过程和 Markdown 正文
- **THEN** 两者正文字号一致（12px 级别），行高与间距协调
- **AND** Markdown 标题按层级缩小，不超出面板宽度

#### Scenario: 用户消息与 AI 正文一致
- **WHEN** 用户消息与 AI 正文相邻展示
- **THEN** 两侧正文基础字号一致

### Requirement: 思考中加载动画
思考过程正在流式输出时 SHALL 在「思考中」旁展示旋转动画，输出结束后动画消失。

#### Scenario: 流式思考
- **WHEN** 后端持续推送 reasoning 增量且消息仍在生成
- **THEN** 「思考中」旁出现循环旋转的加载指示
- **AND** 生成结束后该指示消失

### Requirement: 思考过程自动定位最新内容
思考过程区域展开时 SHALL 自动滚动到最新内容；流式输出期间保持跟随。

#### Scenario: 输出中展开
- **WHEN** 思考内容正在输出，用户点击「展开」
- **THEN** 展开后视口定位到最新一行思考内容

#### Scenario: 展开已完成的长思考
- **WHEN** 思考内容已较长且用户点击「展开」
- **THEN** 视口定位到底部最新内容

#### Scenario: 展开状态下继续输出
- **WHEN** 思考区展开且又有新的 reasoning 增量到达
- **THEN** 思考区自动滚动以保持最新内容可见
