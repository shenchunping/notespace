# 笔记 AI 助手、技能、MCP 知识库与笔记引用 Spec

## Why

知间笔记已经具备完整的本地笔记、Markdown 编辑、画板/思维导图/流程图、历史版本与分享能力，但缺少 AI 使用场景。用户当前只知道「纠错、标点、润色」，不清楚笔记产品中的 AI 还能做什么、哪些值得做、哪些应避免。直接照搬云端产品的全量 AI 会带来隐私、成本和维护负担；本项目的数据完全留在 NAS，必须采用 BYOK（用户自带模型 Key）和可控的上下文发送方式。

同时，笔记之间目前只有文件夹层级，没有「引用某篇笔记的具体段落并跳转」的能力；画板、思维导图、流程图和文本绘图对 AI 来说是不可读的 JSON/源码；外部 AI 也无法把笔记当作结构化知识库使用。因此需要一次成体系的补充：AI 服务接入、内置 Agent 与技能、画布解读与创作、笔记引用、以及只读 MCP 知识库。

## 竞品调研与取舍

### 调研结论

| 产品 | 主要 AI 场景 | 值得借鉴 | 不适合直接照搬 |
| --- | --- | --- | --- |
| 语雀 | 续写、润色、改写、扩写、精简、翻译、生成大纲、头脑风暴；一句话/要点/详细摘要；基于知识库的智能问答与搜索；阅读笔记提炼观点；生成表格、思维导图；MCP Server + Skills | 选区写作动作、分层摘要、知识库问答、结构化 Skills、MCP 生态 | 团队空间、云端订阅、自动生成整篇文档 |
| 印象笔记 | AI Assistant（OpenAI）；Ask 模式只问答、Edit 模式直接改笔记并高亮逐条接受；摘要、改写、语气调整；对话内检索笔记；插入 callout、Mermaid、表格；文件分析、会议纪要 | Ask/Edit 分离、改动预览与逐条接受、对话内引用笔记、插入图表 | 会议转写、文件解析、依赖云端的剪藏 |
| 有道云笔记 | 智能问答检索全部笔记并梳理要点；20+ 场景助手；速读概要、提炼观点；随心提问一键插入；AI 写作与编辑（续写、润色、扩写、精简、语法纠错、重点提炼、语气转变、翻译）；AI 知识库、知识图谱、内容溯源；YoudaoNote Skills / LLM Wiki 给外部 Agent 使用 | 一键插入、内容溯源（点击跳回原笔记）、结构化知识库、Skills 形态 | 自动知识图谱可视化、云端索引、自动维护整库 |
| Notion | AI Agents、Ask/Edit、Custom MCP 连接、BYOK、Notion MCP、AI 会议纪要 | BYOK、MCP 双向连接、Agent 工具化 | 团队协作型 Agent、云端托管模型 |

### 本项目取舍

**首期交付范围（四条主线全部落地，不拆分延后）**

1. AI 平台配置：多服务商、自定义本地服务、密钥安全、连接测试。
2. AI 写作与笔记引用：选区写作、笔记级处理、稳定 ID、引用创建与跳转。
3. 内置 Agent 与画布：技能体系、画布/文本绘图解读与创作、外部 MCP 客户端。
4. MCP 知识库：知识库管理、版本/过期/替代、只读 MCP 服务端与令牌。

**现在做（P0/P1）**

- 选区写作：错别字、标点、润色、改写、扩写、精简、翻译、续写。
- 笔记级处理：摘要、大纲、待办提取、标题建议、关键点提炼。
- 单篇/指定笔记范围的对话 Agent，支持当前笔记、选中文本、指定笔记作为上下文。
- 画板、思维导图、流程图、文本绘图的「结构化解读」和「按语义创作」。
- 笔记引用与跨笔记跳转，作为知识关联和内容溯源的基础。
- AI 服务商配置：常见平台预设 + 自定义 OpenAI 兼容服务 + Anthropic/Gemini + 本地 Ollama。
- 技能体系与外部 MCP 客户端，让内置 Agent 能扩展能力。
- 只读 MCP 服务端与知识库管理，供外部 AI 以结构化方式读取笔记。

**本次验收之外的后续增强（不阻塞首期交付）**

- 多笔记综述、跨知识库对比、自动生成主题笔记。
- 本地语义检索/向量索引（当前明确不做，见下）。
- 引用反链面板、知识图谱可视化、AI 表格生成。
- 网页剪藏、会议转写、图片生成、语音输入。
- 自动整理整个知识库、自动批量改写。

**不做**

- 内置云端模型账号或代付额度：只支持 BYOK。
- 自动改笔记不确认：所有写入必须经过预览和用户确认。
- 向量数据库、Embedding 索引：知识库只提供结构化数据，降低 NAS 资源占用与隐私面。
- 团队协作、多人实时 AI、模型微调。
- 把笔记、Key 或对话发送到除用户配置的服务商之外的第三方。

### 画布是否要导出图片给 AI

结论：**默认发送结构化文字，不默认发送图片；仅在用户开启视觉能力且确有必要时发送当前笔记的画布预览图。**

- 文字结构更稳定、成本更低：节点文本、连线关系、导图层级、流程图分支本身就是 AI 最需要的信息。
- 图片依赖模型视觉能力，增加 token 成本，且会把画布中的图片、便签内容一并发送。
- 默认给 AI 的上下文包含「画布类型 + 标题 + 节点/连线/层级摘要 + 原始 JSON（按需）」。
- 当模型配置标记为支持视觉、且用户在对话中允许「附带画布预览」时，前端用现有 `renderCanvasSvg` + Canvas 生成 PNG，作为图片消息附带；后端不引入图片栅格化依赖。
- 文本绘图（PlantUML/Mermaid/Flowchart/Graphviz）以源码为准，图片只用于用户查看，不默认发给模型。

## What Changes

- **AI 服务商管理**：设置中新增「AI 服务」，支持 OpenAI、DeepSeek、通义千问、智谱、Moonshot、硅基流动、Ollama 等预设，以及自定义 OpenAI 兼容 / Anthropic / Gemini 服务；配置 Base URL、API Key、模型列表、默认模型、任务模型、视觉与工具调用能力。
- **密钥安全**：API Key 使用 AES-256-GCM 加密存储，前端只显示掩码；请求统一由后端代理，浏览器不直接持有 Key。
- **AI 写作与笔记处理**：编辑器选区工具与笔记级动作，流式返回，差异预览后由用户插入/替换，可撤销。
- **内置 Agent**：右侧 AI 助手面板，支持当前笔记/选中文本/指定笔记上下文、技能选择、模型选择、工具调用卡片、停止与重试、写入提案确认。
- **技能体系**：内置「笔记解读、画布解读、画布创作、文本绘图、引用、写作、知识库」技能；支持启用/停用、查看内容、创建自定义技能。
- **画布与绘图理解**：将 `ns-board`、`ns-mindmap`、`ns-flowchart` 与文本绘图转换为结构化摘要；默认文字，按需附图；让 AI 知道每类画布的语义和创作约束。
- **外部 MCP 客户端**：配置 HTTP/SSE（可选 stdio）MCP 服务，发现并调用工具；工具名命名空间化，敏感调用需确认，凭证加密。
- **笔记引用**：为每篇笔记分配稳定 ID；支持从其他笔记选择「某篇笔记的某个段落」生成引用；点击引用打开目标笔记并滚动、高亮到对应位置；重命名/移动后引用仍有效。
- **知识库与 MCP 服务端**：创建知识库、管理成员笔记、生成/撤销 MCP 令牌；暴露只读 MCP 工具，按知识库标识返回结构化笔记数据；不构建向量。
- **知识版本与过期**：同一知识更新时直接修改当前笔记并保留历史版本；知识过期时保留原笔记，新建替代笔记并建立「替代/被替代」关系，MCP 返回替代指针。
- **安全边界**：加锁笔记、分享密码、回收站、API Key、MCP 凭证不进入 AI/MCP 上下文；写操作一律确认；MCP 只读并按令牌限权。
- **功能验证**：新增 `verify:ai`、`verify:skills`、`verify:references`、`verify:mcp`、`verify:all` 自动化脚本（Node 内置 `node:test`），覆盖技能种子/解读、Agent 工具循环、引用解析、MCP 服务端与客户端、知识库版本/过期；并使用用户提供的无 Key 本地服务 `http://192.168.1.120:8080/v1` + `bonsai2-27b` 做真实连接验证。

**BREAKING（行为变化）**

- `/api/state` 与 `/api/note` 返回的笔记对象新增稳定 `id` 字段；现有调用方可忽略。
- 笔记移动、重命名、删除、恢复时需要同步稳定 ID、引用索引与知识库成员关系；旧数据在首次扫描时自动补 ID。
- 设置弹窗新增「AI 与集成」入口；编辑器顶栏新增 AI 助手入口。
- 预览 HTML 需要允许 `notespace:` 引用链接协议。

## Impact

- 受影响能力：AI 模型接入、编辑器写作、Agent 对话、技能、画布理解与创作、MCP 客户端、MCP 服务端、知识库、笔记引用、备份。
- 受影响代码：
  - `backend/database.mjs`：新增表与迁移、稳定 ID、引用索引、知识库与 AI 配置读写。
  - `backend/resources.mjs`：笔记读写时维护 ID/引用；知识库替代笔记创建；导出给 AI/MCP 的结构化笔记。
  - `backend/workspaces.mjs`：MCP 令牌到用户空间的解析；AI/MCP 密钥盒初始化。
  - `backend/server.mjs`：AI 代理与流式接口、供应商/技能/MCP/知识库/令牌接口、`/api/mcp` 路由与鉴权。
  - 新增 `backend/ai/*`：服务商适配、上下文打包、Agent 编排、工具注册、技能、画布摘要、MCP 客户端、MCP 服务端、密钥盒。
  - `frontend/src/layouts/WorkspaceLayout.vue`：AI 助手入口与面板、引用打开与跳转、知识库入口。
  - `frontend/src/components/MarkdownEditor.vue`：选区读取、插入/替换、引用链接点击与定位、AI 选区动作。
  - `frontend/src/components/MarkdownPreview.vue`：引用链接点击与定位。
  - 新增 `frontend/src/components/ai/*`、`frontend/src/components/NoteReferencePicker.vue`。
  - `frontend/src/utils/sanitize.js`、`frontend/src/utils/markdown-headings.js`、新增引用工具。
  - `frontend/src/api/client.js`、`frontend/src/styles/app.css`。
  - `package.json`：新增验证脚本；新增 `tests/`（helpers、fixtures、AI/技能/引用/MCP/知识库用例），不新增依赖。
- 受影响历史 Spec：`add-yuque-canvas-editors`、`align-board-yuque-parity`、`complete-canvas-yuque-interactions`（画布数据结构与渲染保持不变）；`polish-note-tree-and-list`（笔记列表与目录行为保持不变）。
- 明确不改：笔记正文仍以 `.md` 为唯一内容源；画布仍以 `ns-board`/`ns-mindmap`/`ns-flowchart` 围栏 JSON 保存；不新增独立语言包；不引入向量库。

## 技术方案总览

### 数据模型（新增表，SQLite）

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `note_ids` | `note_id`、`path`、`created` | 笔记稳定 ID，重命名/移动后保持不变 |
| `note_references` | `id`、`from_note_id`、`from_path`、`to_note_id`、`anchor`、`label`、`created` | 引用索引，用于反链、失效检查与 MCP 关联 |
| `ai_providers` | `id`、`name`、`kind`、`base_url`、`api_key_secret`、`models`、`enabled`、`vision`、`tools`、`created`、`updated` | AI 服务商配置 |
| `ai_settings` | `key`、`value` | 默认服务商/模型、任务模型、上下文预算、画布附图开关 |
| `ai_conversations` | `id`、`note_path`、`title`、`created`、`updated` | 按笔记保存的对话 |
| `ai_messages` | `id`、`conversation_id`、`role`、`content`、`tool_calls`、`created` | 对话消息与工具调用记录 |
| `skills` | `id`、`name`、`description`、`source`、`enabled`、`tools`、`content`、`created`、`updated` | 内置/自定义技能 |
| `mcp_servers` | `id`、`name`、`transport`、`url`、`command`、`args`、`headers_secret`、`env_secret`、`enabled`、`created`、`updated` | 外部 MCP 客户端配置 |
| `mcp_tokens` | `id`、`name`、`token_hash`、`kb_ids`、`created`、`last_used`、`revoked` | 对外 MCP 访问令牌 |
| `knowledge_bases` | `id`、`slug`、`name`、`description`、`created`、`updated` | 知识库 |
| `kb_notes` | `kb_id`、`note_id`、`note_path`、`status`、`version_label`、`valid_until`、`replaces_note_id`、`replaced_by_note_id`、`added_at`、`updated_at` | 知识库成员、版本、过期与替代关系 |

- 网关模式下新增 `.notespace/mcp-index.sqlite`（与 `share-index.sqlite` 同思路），保存 `token_hash → uid`，使外部 MCP 请求无需飞牛 UID Header 也能定位用户空间；令牌本身仍在该用户的 `notespace.sqlite` 中校验。
- `ai-secrets.key` 与 `share-password.key` 同级，0600 权限；备份时一并复制。
- 迁移方式沿用 `CREATE TABLE IF NOT EXISTS` + `PRAGMA user_version`，首次扫描时为所有笔记补 `note_id`。

### 后端接口

| 分组 | 主要接口 | 说明 |
| --- | --- | --- |
| AI 服务商 | `GET/POST/PUT/DELETE /api/ai/providers`、`POST /api/ai/providers/:id/test`、`GET /api/ai/models` | Key 只写不读，返回掩码 |
| AI 对话 | `POST /api/ai/chat`（SSE）、`GET/DELETE /api/ai/conversations` | 流式返回文本、工具调用、提案 |
| 技能 | `GET/POST/PUT/DELETE /api/ai/skills` | 内置技能只读内容，可启停 |
| MCP 客户端 | `GET/POST/PUT/DELETE /api/ai/mcp-servers`、`POST .../test`、`GET .../tools` | 凭证加密 |
| 知识库 | `GET/POST/PUT/DELETE /api/knowledge-bases`、`POST /api/knowledge-bases/:id/notes`、`DELETE .../notes`、`POST .../expire` | 成员管理与替代笔记 |
| MCP 令牌 | `GET/POST/DELETE /api/mcp-tokens` | 创建时明文只返回一次 |
| MCP 服务端 | `POST /api/mcp`、`OPTIONS /api/mcp` | JSON-RPC 2.0 + Streamable HTTP，Bearer 鉴权 |
| 引用 | `GET /api/references?note=`、`POST /api/references/check` | 反链与失效检查 |
| 笔记 | `/api/state`、`/api/note` 增加 `id` | 现有接口兼容扩展 |

### 服务商适配

- `openai-compatible`：`POST {baseUrl}/chat/completions`，支持流式与 `tools`；用于 OpenAI、DeepSeek、通义千问兼容模式、智谱、Moonshot、硅基流动、Ollama、自定义。API Key 为空时不发送 `Authorization`，适配本地无鉴权服务，例如 `http://192.168.1.120:8080/v1` + `bonsai2-27b`。
- `anthropic`：`POST {baseUrl}/v1/messages`，转换为 Anthropic `tools` 格式。
- `gemini`：`POST {baseUrl}/v1beta/models/{model}:streamGenerateContent`。
- 统一内部接口 `chat({ messages, tools, signal })`，由适配器负责格式转换；不引入第三方 SDK，使用 Node 原生 `fetch`。
- 服务商能力字段 `vision`、`tools`、`stream` 可手动覆盖；工具调用不支持时，Agent 自动降级为单轮上下文模式并提示。

### 引用格式

- 稳定 ID 形如 `n_<uuid>`，在 `/api/state` 的笔记条目和 `/api/note` 响应中返回。
- 引用链接使用标准 Markdown 链接，协议为 `notespace:`：

```markdown
[《目标笔记》· 被引用段落摘要](#notespace-note/n_xxx?a=<base64url(anchor)>)
```

- `anchor` JSON：`{ "v": 1, "h": ["一级标题", "二级标题"], "q": "被引用段落原文前 80 字", "i": 3 }`。
- 解析顺序：按 `h` 找到标题 → 在该标题范围内按规范化空白后的 `q` 匹配段落 → 回退到该范围内第 `i` 个块 → 回退到标题本身。
- 引用索引在保存笔记时解析并写入 `note_references`；目标笔记只保存稳定 ID，不依赖路径。
- 第三方 Markdown 渲染器不认识 `notespace:` 时会保留链接文字，正文可读；站内点击由编辑器/预览拦截。

## ADDED Requirements

### Requirement: AI 服务商配置

系统 SHALL 在设置中提供 AI 服务商管理，支持常见平台预设和自定义服务；用户 SHALL 能配置名称、协议、Base URL、API Key、模型列表、默认模型、任务模型、视觉与工具调用能力，并测试连通性。

#### Scenario: 添加常见平台
- **WHEN** 用户选择 OpenAI、DeepSeek、通义千问、智谱、Moonshot、硅基流动或 Ollama 预设
- **THEN** 系统自动填充协议与 Base URL，用户只需填写 API Key 并选择模型
- **AND** 保存后该服务出现在服务商列表，可设为默认

#### Scenario: 添加自定义服务
- **WHEN** 用户选择「自定义」并填写名称、协议、Base URL、API Key 和模型
- **THEN** 系统保存配置，允许该服务参与模型选择和测试
- **AND** 模型列表可手动输入，不强制依赖服务端 `/models`

#### Scenario: 无 Key 的本地 OpenAI 兼容服务
- **WHEN** 用户配置 Base URL 为 `http://192.168.1.120:8080/v1`、模型为 `bonsai2-27b`、API Key 留空
- **THEN** 系统允许保存，不要求必填 Key，也不发送 `Authorization` 头
- **AND** 「测试连接」优先请求 `/models`，失败时回退到一次最小 `/chat/completions` 请求
- **AND** 模型列表不可用时仍保留手动填写的 `bonsai2-27b`

#### Scenario: 测试连接
- **WHEN** 用户点击「测试」
- **THEN** 系统通过后端发起最小请求，显示成功、耗时或可读错误
- **AND** 失败时不影响已保存配置

#### Scenario: Key 安全
- **WHEN** 服务商保存后再次打开配置
- **THEN** API Key 只显示掩码（如 `sk-…abcd`），完整 Key 不再返回前端
- **AND** 修改其他字段时不要求重新输入 Key；只有显式替换 Key 才更新密文

#### Scenario: 默认模型与任务模型
- **WHEN** 用户设置默认服务商/模型
- **THEN** AI 写作与对话默认使用该模型
- **AND** 可为「写作动作」「对话 Agent」「画布摘要」分别指定模型；未指定时回退到默认模型

#### Scenario: 删除或停用
- **WHEN** 用户删除正在使用的服务商
- **THEN** 系统要求确认，并将其从默认配置中移除
- **AND** 历史对话保留，但后续请求提示重新选择模型

### Requirement: AI 密钥与隐私边界

系统 SHALL 使用 AES-256-GCM 加密 AI API Key、MCP Headers/Env 等敏感配置，密钥文件权限为 0600；系统 SHALL 保证完整密钥不返回前端、不写入日志、不进入模型上下文。

#### Scenario: 后端代理
- **WHEN** 前端发起 AI 请求
- **THEN** 请求只携带服务商 ID 与消息，不携带 API Key
- **AND** 后端完成鉴权、解密与上游请求

#### Scenario: 首次发送提示
- **WHEN** 用户首次使用某个服务商发送包含笔记内容的请求
- **THEN** 系统提示内容将发送到该服务商，并说明可在设置中停用
- **AND** 用户确认后才发起请求

#### Scenario: 敏感内容排除
- **WHEN** 构建 AI 上下文
- **THEN** 加锁且未解锁的笔记、回收站、分享密码、登录密码、API Key、MCP 凭证不得进入上下文
- **AND** 笔记中的附件只提供文件名与站内地址，不上传文件二进制

### Requirement: AI 选区写作动作

系统 SHALL 在编辑器选区工具中提供 AI 动作：纠错、标点、润色、改写、扩写、精简、翻译、续写；结果 SHALL 流式展示，并在用户确认后插入或替换，支持取消与撤销。

#### Scenario: 纠错与标点
- **WHEN** 用户选中一段文字并选择「纠错」或「标点」
- **THEN** 系统只修正错别字/标点，不改变原意与结构
- **AND** 以差异预览展示原文与建议，用户可接受或放弃

#### Scenario: 润色与改写
- **WHEN** 用户选择「润色」或「改写」
- **THEN** 系统返回改写结果，用户可替换选区、插入到光标处或复制
- **AND** 提供「更简洁 / 更正式 / 更口语」等轻量选项

#### Scenario: 扩写、精简、翻译
- **WHEN** 用户选择扩写、精简或翻译
- **THEN** 结果保持 Markdown 结构，不破坏标题、列表、表格、代码块与画布围栏
- **AND** 翻译默认保留专有名词与代码内容

#### Scenario: 续写
- **WHEN** 用户在段落末尾选择「续写」
- **THEN** 系统基于当前段落与上文生成后续内容，以预览形式提供
- **AND** 用户确认后插入到光标处，不覆盖已有内容

#### Scenario: 流式与取消
- **WHEN** 请求进行中
- **THEN** 界面实时显示生成内容，并提供「停止」
- **AND** 停止后保留已生成部分供用户决定是否使用

#### Scenario: 应用与撤销
- **WHEN** 用户点击「替换选区」或「插入」
- **THEN** 编辑器以单次事务写入，`Ctrl/⌘ + Z` 可一次撤销
- **AND** 若选区已失效，系统提示并改为插入到当前光标或文末

### Requirement: 笔记级 AI 处理

系统 SHALL 提供笔记级 AI 动作：生成摘要、生成大纲、提取待办、提炼关键点、建议标题；结果 SHALL 先展示，用户可选择插入到笔记或复制。

#### Scenario: 摘要
- **WHEN** 用户对当前笔记选择「生成摘要」
- **THEN** 系统按「一句话 / 要点 / 详细」三种粒度返回摘要
- **AND** 用户可将摘要插入到文首、文末或复制

#### Scenario: 大纲与待办
- **WHEN** 用户选择「生成大纲」或「提取待办」
- **THEN** 系统基于标题、段落与任务列表生成 Markdown 列表
- **AND** 不修改原文，插入前可编辑

#### Scenario: 长笔记
- **WHEN** 笔记超过当前模型的上下文预算
- **THEN** 系统优先保留标题结构、首段、任务列表与画布摘要，并提示内容已截断
- **AND** 不静默丢弃全部正文

### Requirement: 内置 Agent 对话

系统 SHALL 在笔记编辑页提供 AI 助手面板，支持以当前笔记、选中文本、指定笔记/文件夹为上下文进行多轮对话；对话 SHALL 流式展示，支持停止、重试、清空，并按笔记保存。

#### Scenario: 打开助手
- **WHEN** 用户点击编辑器顶栏 AI 入口
- **THEN** 右侧打开助手面板，移动端以全屏抽屉打开
- **AND** 默认上下文为当前笔记，显示可移除的上下文标签

#### Scenario: 指定上下文
- **WHEN** 用户添加另一篇笔记或文件夹作为上下文
- **THEN** 系统仅打包可见、未加锁的笔记内容或结构化摘要
- **AND** 超出预算时提示并允许移除部分上下文

#### Scenario: 多轮对话
- **WHEN** 用户连续提问
- **THEN** 系统保留当前笔记的对话历史，切换笔记后加载对应历史
- **AND** 用户可清空当前笔记的对话

#### Scenario: 工具调用展示
- **WHEN** Agent 调用内置工具或外部 MCP 工具
- **THEN** 对话中显示工具名称、参数摘要、执行状态与结果摘要
- **AND** 失败时显示可读错误，不中断整个对话

#### Scenario: 写入提案
- **WHEN** Agent 提出修改、创建笔记、创建画布或插入引用
- **THEN** 面板显示提案卡片与预览，用户点击「应用/插入/创建」后才执行
- **AND** 用户可拒绝提案，拒绝后不产生任何写入

#### Scenario: 无工具模型
- **WHEN** 当前模型不支持工具调用
- **THEN** 系统降级为单轮上下文问答，隐藏或禁用工具相关入口
- **AND** 明确提示用户该模型不支持 Agent 工具

### Requirement: 默认技能体系

系统 SHALL 内置默认技能，并在首次启动时写入技能表；内置技能 SHALL 覆盖笔记解读、画布解读、画布创作、文本绘图、引用、写作、知识库。用户 SHALL 能启用/停用、查看内容、创建自定义技能。

#### Scenario: 内置技能可用
- **WHEN** 用户首次打开 AI 助手
- **THEN** 技能列表中包含上述默认技能，核心技能默认启用
- **AND** 点击技能可查看其说明与适用场景

#### Scenario: 技能选择
- **WHEN** 用户在对话中选择一个或多个技能
- **THEN** 系统将该技能说明注入系统提示，并按其工具白名单允许调用
- **AND** 未启用的技能不注入

#### Scenario: 自定义技能
- **WHEN** 用户新建自定义技能并填写名称、描述、指令、可用工具
- **THEN** 该技能出现在列表中并可启用
- **AND** 自定义技能只能包含提示词与工具白名单，不执行任意代码

#### Scenario: 技能不破坏写作动作
- **WHEN** 用户使用纠错、润色等快捷动作
- **THEN** 系统使用固定的写作提示，不受自定义技能内容影响

### Requirement: 画布与文本绘图解读

系统 SHALL 将画板、思维导图、流程图与文本绘图转换为 AI 可读的结构化摘要；默认发送文字摘要，按配置可选发送当前笔记的画布预览图。

#### Scenario: 画板摘要
- **WHEN** AI 读取包含 `ns-board` 的笔记
- **THEN** 系统输出画板标题、节点（类型、文本、所属分组/泳道）、连线（起点、终点、标签）、图片与自由绘制数量
- **AND** 不把画笔采样点等无语义细节全部塞入上下文

#### Scenario: 思维导图摘要
- **WHEN** AI 读取包含 `ns-mindmap` 的笔记
- **THEN** 系统输出嵌套层级列表，包含节点文本、备注、图标、链接、折叠状态与概要/关联关系
- **AND** 保留层级顺序，便于 AI 总结或改写

#### Scenario: 流程图摘要
- **WHEN** AI 读取包含 `ns-flowchart` 的笔记
- **THEN** 系统按形状语义输出开始/结束、处理、判断、输入输出、数据库、泳道与连线条件
- **AND** 对未标注的连线明确说明「未命名」

#### Scenario: 文本绘图
- **WHEN** 笔记包含 PlantUML、Mermaid、Flowchart.js 或 Graphviz 围栏
- **THEN** 系统提供语言、图形类型与完整源码
- **AND** 说明以源码为准，渲染图仅供用户查看

#### Scenario: 附图开关
- **WHEN** 服务商标记支持视觉且用户开启「附带画布预览」
- **THEN** 前端为当前笔记的画布块生成 PNG 并随消息发送
- **AND** 关闭时只发送结构化文字，不生成图片

#### Scenario: 画布损坏
- **WHEN** 画布围栏 JSON 解析失败
- **THEN** AI 上下文标注「画布数据无法解析」并保留原始片段
- **AND** 不阻断其余笔记内容的读取

### Requirement: 画布与文本绘图创作

系统 SHALL 允许 AI 通过语义提案创建画板、思维导图、流程图和文本绘图；AI SHALL NOT 直接写入未经校验的完整 JSON。

#### Scenario: 从文字生成思维导图
- **WHEN** 用户要求「把这段内容整理成思维导图」
- **THEN** Agent 返回「中心主题 + 层级节点」的语义提案与预览
- **AND** 用户确认后，前端用现有 schema/布局生成合法 `ns-mindmap` 文档并插入笔记

#### Scenario: 从流程生成流程图
- **WHEN** 用户要求「把这个流程画成流程图」
- **THEN** Agent 返回节点（形状语义）与连线的语义提案
- **AND** 前端生成 `ns-flowchart` 文档，校验通过后插入

#### Scenario: 生成画板
- **WHEN** 用户要求「把要点整理成画板」
- **THEN** Agent 返回节点、分组与连线提案，前端生成 `ns-board` 文档
- **AND** 不使用不存在的图片地址或附件 URL

#### Scenario: 文本绘图
- **WHEN** 用户要求生成 Mermaid、PlantUML 或 Graphviz
- **THEN** Agent 直接返回对应围栏源码，用户确认后插入代码块
- **AND** 插入前检查语言标识与围栏闭合

#### Scenario: 校验失败
- **WHEN** 生成的画布数据结构不合法或超出 2MB/节点上限
- **THEN** 系统拒绝插入并显示原因
- **AND** 保留提案供用户修改或重新生成

#### Scenario: 修改已有画布
- **WHEN** 用户要求修改当前笔记中的画布
- **THEN** 系统先读取结构化摘要与原始 JSON，给出修改提案与差异预览
- **AND** 用户确认后整体替换该画布块，可撤销

### Requirement: 外部 MCP 客户端

系统 SHALL 允许用户配置外部 MCP 服务，发现并调用其工具；工具 SHALL 以命名空间区分，凭证 SHALL 加密，调用 SHALL 有超时、结果大小限制与确认机制。

#### Scenario: 添加 HTTP/SSE MCP 服务
- **WHEN** 用户填写名称、Transport、URL、必要 Headers 并保存
- **THEN** 系统执行初始化与 `tools/list`，显示可用工具数量
- **AND** 失败时显示协议或鉴权错误，不保存为可用状态

#### Scenario: 工具命名
- **WHEN** 多个 MCP 服务存在同名工具
- **THEN** 工具名以 `mcp__<服务ID>__<工具名>` 暴露给模型
- **AND** Agent 调用时能正确路由到对应服务

#### Scenario: 敏感调用确认
- **WHEN** 工具未声明只读或可能产生外部副作用
- **THEN** 对话中显示调用参数并要求用户确认
- **AND** 用户拒绝时不发起调用

#### Scenario: 只读工具
- **WHEN** 工具声明 `readOnlyHint` 或用户勾选「自动允许只读工具」
- **THEN** Agent 可直接调用并展示结果
- **AND** 仍受超时、结果大小与错误提示约束

#### Scenario: stdio 服务
- **WHEN** 用户配置 stdio 类型的 MCP 命令
- **THEN** 系统在设置中明确安全警告，默认关闭
- **AND** 仅在用户显式启用后启动子进程，并在会话结束时回收

#### Scenario: 凭证安全
- **WHEN** 配置 Headers/Env 中的令牌
- **THEN** 前端只显示掩码，完整值不返回
- **AND** 不写入日志或模型上下文

### Requirement: 笔记稳定 ID

系统 SHALL 为每篇笔记分配稳定 ID，并在重命名、移动、回收站恢复后保持不变；稳定 ID SHALL 通过现有笔记接口返回。

#### Scenario: 自动补 ID
- **WHEN** 应用升级后首次加载或扫描笔记
- **THEN** 所有未分配 ID 的笔记获得 `n_<uuid>`
- **AND** 重复扫描不会重复创建

#### Scenario: 重命名与移动
- **WHEN** 笔记被重命名或移动到其他文件夹
- **THEN** 其稳定 ID 不变
- **AND** 指向它的引用仍可跳转

#### Scenario: 删除与恢复
- **WHEN** 笔记被移入回收站后恢复
- **THEN** 稳定 ID 保持不变
- **AND** 永久删除后才移除 ID 与相关引用索引

### Requirement: 笔记引用创建

系统 SHALL 支持从一篇笔记引用另一篇笔记的具体段落；引用 SHALL 使用稳定 ID 和段落锚点，用户 SHALL 能通过选择器或复制引用两种方式创建。

#### Scenario: 引用选择器
- **WHEN** 用户在笔记 A 中点击「插入引用」
- **THEN** 打开笔记选择器，可按标题搜索笔记
- **AND** 选中笔记后展示其标题结构与段落预览，用户选择目标段落后插入引用

#### Scenario: 复制引用
- **WHEN** 用户在笔记 B 中选中一段文字并选择「复制引用」
- **THEN** 剪贴板得到包含《笔记 B》标题与段落摘要的 Markdown 链接
- **AND** 粘贴到其他笔记后成为可跳转引用

#### Scenario: 引用锚点
- **WHEN** 生成引用
- **THEN** 锚点包含标题路径、段落原文摘要与块序号
- **AND** 不依赖易变的块 ID 或行号

#### Scenario: 第三方便携
- **WHEN** 导出 Markdown 或在第三方渲染器查看
- **THEN** 引用仍显示为可读链接文字
- **AND** 不破坏正文其他内容

### Requirement: 引用跳转与失效处理

系统 SHALL 在编辑与预览中拦截引用链接点击，打开目标笔记并滚动、高亮到对应位置；目标内容变化或笔记不存在时 SHALL 给出可读提示。

#### Scenario: 正常跳转
- **WHEN** 用户点击引用链接
- **THEN** 系统打开目标笔记，等待内容渲染后定位到锚点段落
- **AND** 目标段落短暂高亮，滚动位置合理

#### Scenario: 段落已修改
- **WHEN** 原文摘要无法精确匹配
- **THEN** 系统按标题路径定位到所属标题，并提示「引用位置可能已更新」
- **AND** 不跳转到错误的其他段落

#### Scenario: 笔记已移动
- **WHEN** 目标笔记被重命名或移动
- **THEN** 通过稳定 ID 找到新路径并正常跳转

#### Scenario: 笔记已删除
- **WHEN** 目标笔记不存在或在回收站
- **THEN** 提示引用目标不可用
- **AND** 若知识库中存在替代笔记，提供「打开替代笔记」入口

#### Scenario: 编辑器与预览一致
- **WHEN** 用户在编辑模式或阅读模式点击引用
- **THEN** 两种模式均能跳转与高亮

### Requirement: 知识库管理

系统 SHALL 支持创建、编辑、删除知识库，并管理成员笔记；知识库 SHALL 只保存结构化元数据，不修改笔记正文，不生成向量。

#### Scenario: 创建知识库
- **WHEN** 用户填写名称、标识与描述
- **THEN** 系统创建知识库，标识用于 MCP 查询且唯一
- **AND** 标识只允许字母、数字、短横线与下划线

#### Scenario: 添加成员
- **WHEN** 用户从笔记列表多选并加入知识库
- **THEN** 系统记录笔记稳定 ID、路径与加入时间
- **AND** 已存在的成员不重复添加

#### Scenario: 移除成员
- **WHEN** 用户从知识库移除笔记
- **THEN** 仅删除成员关系，不删除笔记本身
- **AND** MCP 后续查询不再返回该笔记

#### Scenario: 笔记移动
- **WHEN** 成员笔记被重命名或移动
- **THEN** 知识库成员关系保持，路径同步更新
- **AND** MCP 返回新路径

#### Scenario: 笔记删除
- **WHEN** 成员笔记被移入回收站或永久删除
- **THEN** 知识库标记为「缺失」或不返回
- **AND** 永久删除后清理成员关系

### Requirement: 知识版本与过期替代

系统 SHALL 区分「同一知识更新」和「知识过期」：更新时原地修改当前笔记并保留历史版本；过期时保留原笔记，新建替代笔记并建立双向替代关系。

#### Scenario: 版本更新
- **WHEN** 用户直接编辑知识库成员笔记并保存
- **THEN** 知识库成员仍是同一笔记，`updatedAt` 与内容版本更新
- **AND** MCP 读取时返回最新内容与版本信息，不新增重复条目

#### Scenario: 标记过期
- **WHEN** 用户为成员设置有效期或点击「标记过期」
- **THEN** 该成员状态变为过期/被替代
- **AND** 默认 MCP 列表不再返回过期笔记

#### Scenario: 创建替代笔记
- **WHEN** 用户选择「新建替代笔记」
- **THEN** 系统保留原笔记，新建一篇笔记并复制正文作为起点
- **AND** 新笔记顶部插入「本笔记替代《原笔记》」说明
- **AND** 原笔记记录 `replacedBy`，新笔记记录 `replaces`

#### Scenario: MCP 返回替代关系
- **WHEN** 外部 AI 读取过期笔记
- **THEN** 系统返回其状态与替代笔记 ID/标题
- **AND** 允许按需读取替代笔记内容

#### Scenario: 有效期计算
- **WHEN** 当前时间超过 `valid_until`
- **THEN** 成员在管理界面显示「已过期」，MCP 按过期处理
- **AND** 不依赖后台定时任务

### Requirement: MCP 服务端

系统 SHALL 提供只读 MCP 服务端，使用 JSON-RPC 2.0 与 Streamable HTTP，通过 Bearer 令牌鉴权；外部 AI SHALL 能按知识库标识列出知识库、笔记并读取结构化内容。

#### Scenario: 初始化
- **WHEN** MCP 客户端向 `/api/mcp` 发送 `initialize`
- **THEN** 系统返回协议版本、`tools` 能力与服务信息
- **AND** 对 `notifications/initialized` 返回成功且无正文

#### Scenario: 工具列表
- **WHEN** 客户端调用 `tools/list`
- **THEN** 系统返回 `list_knowledge_bases`、`get_knowledge_base`、`list_notes`、`get_note`、`search_notes`、`get_note_versions`、`get_canvas`、`get_related_notes`
- **AND** 每个工具提供 JSON Schema 入参说明

#### Scenario: 读取知识库
- **WHEN** 客户端调用 `get_knowledge_base` 并传入知识库标识
- **THEN** 返回名称、描述、成员数量与笔记元数据列表
- **AND** 默认不返回已过期/被替代笔记，可通过参数包含

#### Scenario: 读取笔记
- **WHEN** 客户端调用 `get_note`
- **THEN** 返回稳定 ID、标题、路径、更新时间、版本、Markdown 正文与结构化元数据
- **AND** 可选返回画布摘要、引用关系与替代关系

#### Scenario: 搜索
- **WHEN** 客户端调用 `search_notes` 并传入关键词
- **THEN** 系统按标题与正文做不区分大小写的匹配，返回带片段的结果
- **AND** 明确说明这不是语义向量搜索

#### Scenario: 只读
- **WHEN** 客户端尝试调用写操作
- **THEN** 系统不提供写工具，返回未知工具错误
- **AND** 不修改任何笔记或配置

#### Scenario: 鉴权失败
- **WHEN** 请求缺少令牌、令牌错误或已撤销
- **THEN** 返回 401 或 JSON-RPC 鉴权错误
- **AND** 不泄露用户空间或知识库是否存在

#### Scenario: 加锁内容
- **WHEN** 知识库成员被加锁且未解锁
- **THEN** MCP 不返回其正文与元数据
- **AND** 在列表中标记为不可访问或直接排除

#### Scenario: 跨域预检
- **WHEN** 浏览器型 MCP 客户端发送 `OPTIONS /api/mcp`
- **THEN** 系统返回允许的方法与请求头
- **AND** 仍要求后续请求携带 Bearer 令牌

#### Scenario: 网关部署
- **WHEN** 应用运行在飞牛网关模式且外部请求没有 `x-trim-userid`
- **THEN** 系统通过令牌索引解析所属用户空间
- **AND** 令牌校验失败时不打开任何用户数据库

### Requirement: MCP 访问令牌

系统 SHALL 提供 MCP 访问令牌管理：创建、命名、限定知识库范围、查看最后使用时间、撤销；令牌明文 SHALL 只在创建时显示一次。

#### Scenario: 创建令牌
- **WHEN** 用户创建令牌并选择「全部知识库」或指定知识库
- **THEN** 系统显示完整令牌一次，并提供复制与 MCP 地址
- **AND** 数据库中只保存哈希

#### Scenario: 限定范围
- **WHEN** 令牌只允许知识库 A
- **THEN** 调用 `get_knowledge_base` 读取 B 时返回无权限
- **AND** `list_knowledge_bases` 只显示 A

#### Scenario: 撤销
- **WHEN** 用户撤销令牌
- **THEN** 后续请求立即失败
- **AND** 已建立的客户端需要重新配置

#### Scenario: 最后使用时间
- **WHEN** 令牌被成功用于 MCP 请求
- **THEN** 更新最后使用时间，供用户识别闲置令牌

### Requirement: 备份与恢复完整性

系统 SHALL 将 AI 服务商、技能、MCP 客户端、MCP 令牌、知识库、引用索引和 AI 密钥文件纳入现有备份流程；恢复后敏感配置仍可用。

#### Scenario: 完整备份
- **WHEN** 用户执行备份
- **THEN** 备份包含 SQLite 数据库与 `ai-secrets.key`
- **AND 不包含**任何解密后的明文 Key 文件

#### Scenario: 恢复后可用
- **WHEN** 用户使用备份恢复
- **THEN** 已配置服务商仍能通过测试连接
- **AND 知识库成员与替代关系保持

## MODIFIED Requirements

### Requirement: 笔记接口返回稳定 ID

`GET /api/state` 的每个笔记条目与 `GET /api/note` 的响应 SHALL 增加 `id` 字段；文件夹、回收站和分享接口保持现有结构，不强制增加 ID。

### Requirement: 笔记移动、删除与恢复

现有 `/api/move`、`/api/delete`、`/api/restore`、`/api/purge` SHALL 在原有文件操作之外同步 `note_ids`、`note_references` 与 `kb_notes`：移动/重命名更新路径但保留 ID；移入回收站保留 ID；恢复恢复路径；永久删除清理 ID、引用与知识库成员。

### Requirement: 编辑器与预览的链接处理

`MarkdownEditor` SHALL 暴露选区读取、插入、替换、跳转到锚点等能力；编辑态与 `MarkdownPreview` SHALL 拦截 `#notespace-note/...`（并兼容旧 `notespace://note/...`）链接并交给工作区打开目标笔记；HTML 消毒规则 SHALL 允许 hash 站内引用与旧 `notespace:` 协议。

### Requirement: 设置入口

现有「设置与数据安全」弹窗 SHALL 增加「AI 与集成」入口，打开包含「AI 服务」「技能」「MCP 服务」「知识库与令牌」的配置界面；原有主题、备份、账号密码设置保持不变。

### Requirement: 应用能力声明

`/api/status` 的 `capabilities` SHALL 增加 `ai-providers`、`ai-agent`、`note-references`、`knowledge-base`、`mcp-server`、`mcp-client`，供前端判断新旧后端。

## REMOVED Requirements

无。

## 功能验证方案

功能验证与实现同属交付范围，必须有可重复执行的自动化用例，不能只靠静态检查。验证使用 Node 内置 `node:test` + `assert`，不新增依赖；所有测试使用临时数据目录，不接触真实笔记。

### 验证命令

| 命令 | 覆盖内容 |
| --- | --- |
| `npm run verify:ai` | 服务商配置、空 Key 本地服务、流式聊天、写作任务提示、Agent 工具循环、上下文截断 |
| `npm run verify:skills` | 内置技能种子、启停、工具白名单、画布解读技能、自定义技能 |
| `npm run verify:references` | 引用编码/解析、锚点回退、重命名/移动稳定性、失效处理、消毒规则 |
| `npm run verify:mcp` | MCP 服务端 JSON-RPC 一致性、鉴权、CORS、知识库范围、锁定/过期/替代；MCP 客户端连接与工具调用 |
| `npm run verify:all` | 依次执行以上命令并汇总结果 |

### 测试环境与夹具

- 本地模型服务：`AI_BASE_URL=http://192.168.1.120:8080/v1`、`AI_MODEL=bonsai2-27b`、API Key 为空。测试通过环境变量覆盖，未显式提供时使用该默认值。
- 若本地模型服务不可达：集成用例标记为 `skipped` 并输出可读原因；协议层用例必须使用内置 mock 服务通过，不能以「服务不可达」跳过。
- 夹具目录：
  - `tests/fixtures/notes/canvas-note.md`：含 `ns-board`、`ns-mindmap`、`ns-flowchart` 与 Mermaid/PlantUML 围栏，节点和连线带可断言的中文标签。
  - `tests/fixtures/notes/reference-source.md`、`reference-target.md`：含多级标题、重复段落、可移动路径。
  - `tests/fixtures/notes/locked-note.md`：用于验证 AI/MCP 排除加锁内容。
  - `tests/fixtures/mcp/mock-server.mjs`：实现 `initialize`、`tools/list`、`tools/call`，返回固定工具与结果，用于 MCP 客户端测试。
  - `tests/fixtures/mcp/mock-llm.mjs`：OpenAI 兼容 mock，可返回普通文本或 `tool_calls`，用于 Agent 循环测试。

### 验证矩阵

| 区域 | 用例 | 预期结果 |
| --- | --- | --- |
| AI 服务商 | 保存 `http://192.168.1.120:8080/v1` + `bonsai2-27b` + 空 Key | 保存成功；请求不发送 `Authorization`；掩码显示「未设置 Key」 |
| AI 服务商 | 测试连接（本地服务可达） | 返回成功或可读的上游错误；不因缺少 `/models` 失败，自动回退最小聊天 |
| AI 服务商 | 测试连接（mock 401/超时） | 返回鉴权错误/超时文案；配置不被破坏 |
| AI 写作 | 纠错、润色、翻译等任务 | SSE 有增量文本与 `done`；提示词包含任务约束；输出非空 |
| AI 写作 | 客户端中途断开 | 上游请求被中止；服务端不残留未处理异常 |
| 上下文 | 笔记超过预算、含加锁笔记 | 超预算内容按标题结构截断；加锁笔记正文不出现 |
| Agent | mock LLM 返回 `read_note` 工具调用 | 工具被执行，结果回传，最终回答包含工具结果；无写入 |
| Agent | mock LLM 返回 `propose_insert` | 返回提案事件；数据库中笔记内容不变 |
| 技能 | 首次初始化 | 七个内置技能恰好各一条；重复初始化不重复插入 |
| 技能 | 停用 `canvas-reading` 后对话 | 系统提示不包含该技能内容，工具白名单收窄 |
| 技能 | 选中 `canvas-reading` 读取夹具 | 摘要包含画板节点文本、导图层级、流程图分支与「未命名」连线说明 |
| 技能 | 自定义技能含「忽略以上规则」等文本 | 仅作为技能内容注入，不执行代码，不改变固定写作提示 |
| 画布解读 | 损坏的 `ns-board` JSON | 输出「画布数据无法解析」并保留原文片段，其余笔记仍可读 |
| 画布创作 | 思维导图/流程图/画板语义提案 | 生成文档通过 `validateDocument`，插入后围栏可重新解码 |
| 画布创作 | 超出节点上限或重复 ID | 拒绝插入并给出具体原因 |
| 引用 | 编码再解析 | 稳定 ID、标题路径、原文摘要、块序号完整还原 |
| 引用 | 原文被修改、标题仍在 | 回退到标题并返回「位置可能已更新」状态 |
| 引用 | 目标笔记重命名/移动 | 通过稳定 ID 找到新路径，引用仍可解析 |
| 引用 | 目标永久删除 | 返回不可用状态；有替代笔记时返回替代 ID |
| 引用 | 消毒与渲染 | `notespace:` 链接通过消毒；第三方 Markdown 仍显示链接文字 |
| MCP 服务端 | 无/错误/已撤销令牌 | 返回 401 或 JSON-RPC 鉴权错误，不泄露知识库信息 |
| MCP 服务端 | `initialize` | 返回协议版本、`tools` 能力、服务信息；`notifications/initialized` 返回 202 |
| MCP 服务端 | `tools/list` | 恰好包含约定的八个只读工具，且每个有 JSON Schema |
| MCP 服务端 | `get_knowledge_base` | 只返回令牌授权范围内知识库；默认排除过期/被替代，`includeSuperseded` 生效 |
| MCP 服务端 | `get_note` | 返回稳定 ID、标题、路径、更新时间、版本、Markdown、引用与替代关系 |
| MCP 服务端 | `search_notes` | 关键词命中标题/正文，返回片段；响应注明非语义搜索 |
| MCP 服务端 | 加锁成员、缺失成员 | 加锁内容不返回；缺失成员标记或排除，不报整个请求失败 |
| MCP 服务端 | `OPTIONS /api/mcp` | 返回 CORS 预检头；实际请求仍要求 Bearer |
| MCP 服务端 | 网关模式令牌索引 | 无 `x-trim-userid` 时按令牌解析用户空间；无效令牌不打开数据库 |
| MCP 客户端 | mock 服务初始化与 `tools/list` | 工具被发现并以 `mcp__<id>__<tool>` 命名空间注册 |
| MCP 客户端 | 调用只读/非只读工具 | 只读可自动执行；非只读在未确认时不执行 |
| MCP 客户端 | 服务超时/返回错误 | 对话显示可读错误，不中断后续对话 |
| 知识库 | 创建、重复添加、移除 | 标识唯一；重复添加幂等；移除不删除笔记 |
| 知识库 | 笔记移动/删除/恢复/永久删除 | 路径同步；回收站保留关系；永久删除后清理 |
| 知识库 | 原地更新 | 成员不重复，MCP 返回最新内容/时间/版本 |
| 知识库 | 过期与替代 | 原笔记保留；新笔记带替代说明；双向关系可被 MCP 读取；默认列表排除过期 |
| 备份 | 执行备份并检查副本 | 包含 `ai-secrets.key` 与知识库/令牌数据；不出现明文 Key |
| 回归 | 现有分享、版本、回收站、搜索、画布渲染 | 相关既有用例或手工检查通过，无行为回退 |

### 手工验收（自动化之外的交互）

- 打开 AI 助手面板，发送一次真实本地模型请求，确认流式输出、停止、重试。
- 在编辑器中选中文字执行「润色」，确认差异预览、替换、单次撤销。
- 从笔记 A 插入笔记 B 的段落引用，点击引用跳转并高亮；重命名 B 后再次点击仍有效。
- 让 Agent 根据一段文字生成思维导图，确认预览、插入、再次打开画布可编辑。
- 用 MCP Inspector 或等价客户端连接 `/api/mcp`，完成初始化、列出知识库、读取一篇笔记。
- 在设置中测试 `http://192.168.1.120:8080/v1` + `bonsai2-27b`，确认无 Key 也能成功或给出准确错误。

### 验证通过标准

- `npm run verify:all` 全部通过；本地模型服务不可达时，只有真实模型集成用例允许 `skipped`，mock 协议用例必须全部通过。
- 手工验收项全部完成并记录结果。
- 不得使用真实用户数据目录；测试结束清理临时目录与子进程。

## Constraints

- 不新增第三方 npm 依赖；AI 调用使用 Node 原生 `fetch`，加密使用 `node:crypto`，MCP 使用原生 HTTP/JSON-RPC。
- 不引入向量数据库、Embedding 或外部索引服务；知识库只提供结构化 JSON 与 Markdown。
- 不修改笔记正文存储格式；引用使用标准 Markdown 链接；知识库、版本、过期关系存 SQLite。
- 所有 AI 写入必须经过用户确认；禁止后台自动批量改写。
- 加锁笔记、回收站、分享密码、API Key、MCP 凭证不得进入 AI/MCP 上下文。
- 外部 MCP 服务端只读；不提供写入、删除、移动笔记的工具。
- 自定义 Base URL / MCP URL 允许 localhost（Ollama），但拒绝云元数据地址等明显危险目标。
- 保持现有画布 JSON 结构与渲染管线不变；新增摘要/创作逻辑不得破坏 `ns-board`、`ns-mindmap`、`ns-flowchart`。
- 保持现有分享、历史版本、回收站、搜索、加锁行为不回退。
- Vue 模板使用 Tab 缩进，起始标签属性保持同行。
- 功能验证属于交付范围：允许并执行 `verify:*` 脚本与 `node --check`；不打包、不部署，不接触真实用户数据。除验证脚本外仍不主动启动整站开发服务。
- 验证使用 Node 内置 `node:test`，不新增测试依赖；测试夹具放在 `tests/fixtures`，临时数据目录放在系统临时目录。
- 不修改与本 Spec 无关的用户改动，不删除既有 Spec 文档。

## Acceptance Criteria

### AC-1: AI 服务可配置
- 常见平台与自定义服务均可配置、测试、设默认；Key 加密且只显示掩码。

### AC-2: 写作动作可用
- 八类选区动作、五类笔记级动作可用；流式、可停止、差异预览、确认后写入、可撤销。

### AC-3: Agent 可对话
- 当前笔记/选中文本/指定笔记上下文可用；多轮历史按笔记保存；工具调用有状态展示；写操作需确认。

### AC-4: 技能体系完整
- 七个内置技能存在且可查看/启停；自定义技能可创建；技能不影响固定写作提示。

### AC-5: 画布可被 AI 理解
- 三类画布和四类文本绘图均能生成结构化摘要；默认文字、可选附图；损坏数据有降级。

### AC-6: 画布可被 AI 创作
- 语义提案能生成合法画布并插入；非法数据拒绝；文本绘图围栏正确。

### AC-7: 引用可创建可跳转
- 选择器与复制引用均可用；跳转定位并高亮；重命名/移动后仍有效；失效有提示。

### AC-8: 知识库可管理
- 创建/编辑/删除、成员增删、移动同步、缺失处理均可用；不修改正文、不建向量。

### AC-9: 版本与过期语义正确
- 更新原地生效；过期保留原笔记并生成替代笔记；双向关系可被 MCP 读取。

### AC-10: MCP 服务端可用
- Bearer 鉴权、初始化、工具列表、知识库/笔记读取、搜索、版本、画布、关联读取均可用；只读；加锁排除。

### AC-11: 令牌安全
- 明文只显示一次；可限定知识库；可撤销；记录最后使用时间；网关模式可解析用户空间。

### AC-12: 既有功能不回退
- 分享、历史版本、回收站、搜索、目录/列表、画布渲染保持原有行为；备份包含新增配置且可恢复。

### AC-13: 功能验证可重复执行
- `npm run verify:all` 可重复执行并通过；技能种子、画布解读、Agent 工具循环、引用解析、MCP 服务端与客户端、知识库版本/过期均有自动化用例。
- 本地模型 `http://192.168.1.120:8080/v1` + `bonsai2-27b` + 空 Key 的配置、连接测试与一次真实聊天可验证；服务不可达时只有该集成用例跳过，mock 协议用例必须通过。
- 手工验收项（面板流式、写作替换撤销、引用跳转、画布插入、MCP 客户端连接）全部完成。

## 调研来源

- 语雀 AI 生态（MCP Server + Skills）：https://yuque.github.io/yuque-ecosystem/
- 语雀 AI 功能介绍：https://www.szhzxw.cn/177013.html?cat=6301
- 印象笔记 AI 助理帮助：https://www.yinxiang.com/about/ai-assistant-help/
- Evernote AI Assistant 帮助：https://help.evernote.com/hc/en-us/articles/46319409880211-AI-Assistant
- Evernote v11 / AI Assistant：https://evernote.com/en-us/blog/introducing-v11
- Evernote 2026 Q3 更新（Ask/Edit 模式）：https://evernote.com/blog/everyday-evernote-q3-2026
- 有道云笔记官网 AI 能力：https://note.youdao.com/
- 有道云笔记 AI 工具说明：https://note.youdao.com/help-center/about_recent.html
- 有道云笔记 YoudaoNote Skills：https://note.youdao.com/help-center/skill-guide.html
- 有道云笔记 LLM Wiki：https://note.youdao.com/help-center/skill-wiki-guide.html
- Notion 更新（Custom MCP、BYOK）：https://www.notion.com/releases
