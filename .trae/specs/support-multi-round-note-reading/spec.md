# 笔记多轮完整读取 Spec

## Why
当前笔记上下文与 `read_note` 都有截断，正文较长的笔记会让 AI 只读到一部分，导致理解偏差。需要提供“先看大纲、再按章节读取”和“通读全文并汇总”的能力，同时避免把全部原文堆进上下文再次超限。

## What Changes
- `read_note` 支持按章节（heading）与字符分页（offset/limit）读取，返回 `total`、`nextOffset` 与大纲，保留画布 JSON 折叠。
- 新增 `summarize_note` 工具：按章节切块，逐段调用当前模型提炼要点，返回各节摘要与汇总输入，不把全部原文一次性注入上下文。
- 通读过程中遇到失败的章节立即返回可读错误；摘要按章节保留，便于模型最终回答。
- 默认行为不变：普通提问仍按需读取；只有模型主动调用通读工具时才进行多轮。

## Impact
- Affected specs: AI 工具调用、笔记阅读
- Affected code:
  - `backend/ai/tools.mjs`
  - `backend/ai/http.mjs`
  - `tests/ai/`（新增或扩展工具测试）

## ADDED Requirements

### Requirement: 按章节读取笔记
系统 SHALL 支持只读取指定章节的正文。

#### Scenario: 按标题读取
- **WHEN** 调用 `read_note` 并传入 `heading`
- **THEN** 返回该标题下的正文与章节信息，不返回整篇内容

#### Scenario: 分页读取
- **WHEN** 调用 `read_note` 并传入 `offset`/`limit`
- **THEN** 返回对应区间内容、总长度与 `nextOffset`，便于继续读取

### Requirement: 通读全文并提炼
系统 SHALL 提供 `summarize_note` 工具，逐段读取并提炼要点。

#### Scenario: 通读成功
- **WHEN** 模型调用 `summarize_note`
- **THEN** 按章节调用当前模型生成摘要，返回各节标题与摘要，供后续汇总回答

#### Scenario: 画布内容
- **WHEN** 笔记包含 `ns-*` 画布块
- **THEN** 通读使用折叠后的正文，不把画布 JSON 送入摘要请求

#### Scenario: 分段失败
- **WHEN** 某一章节摘要请求失败
- **THEN** 工具返回可读错误，不输出不完整且看似成功的全文摘要

## MODIFIED Requirements

### Requirement: read_note
`read_note` 默认返回大纲与正文开头，并保留 `truncated` 标记；新增 `heading`、`offset`、`limit` 参数用于精确读取，画布块仍折叠为占位说明。

## REMOVED Requirements
无。
