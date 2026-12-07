# Tasks

- [x] Task 1: 笔记稳定 ID 与引用数据基础（P0）。
  - [x] SubTask 1.1: 在 `backend/database.mjs` 的初始化 SQL 中新增 `note_ids`、`note_references` 表与索引，沿用 `CREATE TABLE IF NOT EXISTS` 和 `PRAGMA user_version` 迁移方式；为一条笔记路径只生成一个 `n_<uuid>`。
  - [x] SubTask 1.2: 新增数据库方法 `noteId(path)`、`notePath(noteId)`、`ensureNoteIds(entries)`、`referenceList(fromNoteId)`、`backlinks(noteId)`、`indexNoteReferences(noteId, content)`；解析 `#notespace-note/<id>?a=...`（兼容旧 `notespace://note/<id>`）链接并写入引用表。
  - [x] SubTask 1.3: 在 `resources.indexAll()`、`state()`、`getNote()` 中补稳定 ID；`/api/state` 的笔记条目与 `/api/note` 响应返回 `id`，文件夹与回收站结构保持不变。
  - [x] SubTask 1.4: 扩展 `moveResources`、`deleteResources` 以及 `writeNote` 的重命名分支，同步 `note_ids`、`note_references`、`kb_notes` 的路径；移入回收站保留 ID，永久删除才清理。
  - [x] SubTask 1.5: 在 `backend/server.mjs` 增加 `GET /api/references?note=` 与 `POST /api/references/check`，返回反链和引用目标是否仍存在；`/api/status` capabilities 增加 `note-references`。

- [x] Task 2: 笔记引用创建与跳转（P0）。
  - [x] SubTask 2.1: 新增 `frontend/src/utils/note-reference.js`：编码/解析 `#notespace-note/<id>?a=<base64url>`（兼容旧协议），生成默认链接文字，规范化空白，提供锚点解析顺序（标题路径 → 原文摘要 → 块序号 → 标题）。
  - [x] SubTask 2.2: 在 `MarkdownEditor.vue` 增加选区读取、`insertReference`/`replaceSelection`、`jumpToAnchor`、`getSelectionText` 等能力并加入 `defineExpose`；编辑器根节点点击时拦截引用链接并 `emit("open-reference", payload)`。
  - [x] SubTask 2.3: 在 `MarkdownPreview.vue` 的预览点击处理中拦截引用链接，向工作区发出打开事件；在 `sanitize.js` 的 `ALLOWED_URI_REGEXP` 中允许 `notespace:`。
  - [x] SubTask 2.4: 新增 `frontend/src/components/NoteReferencePicker.vue`：按标题搜索笔记、展示标题结构与段落预览、选择后插入引用；编辑器格式工具栏和块菜单增加「插入引用」入口。
  - [x] SubTask 2.5: 在 `WorkspaceLayout.vue` 接收引用打开事件：按稳定 ID 获取路径、调用 `openNote`、等待渲染后定位并高亮；目标不存在时提示，若知识库有替代笔记则提供入口。
  - [x] SubTask 2.6: 编辑器选区浮动工具增加「复制引用」，复用当前笔记标题、选中文本与锚点生成 Markdown 链接；验证导出 Markdown 时链接文字仍可读。

- [x] Task 3: AI 配置、技能、MCP 与知识库数据层（P0）。
  - [x] SubTask 3.1: 在 `backend/database.mjs` 新增 `ai_providers`、`ai_settings`、`ai_conversations`、`ai_messages`、`skills`、`mcp_servers`、`mcp_tokens`、`knowledge_bases`、`kb_notes` 表及必要索引；提供对应 CRUD 方法。
  - [x] SubTask 3.2: 新增 `backend/ai/secrets.mjs`，按 `share-secrets.mjs` 的 AES-256-GCM 方式实现 `ai-secrets.key` 密钥盒，支持加密/解密 API Key、MCP Headers/Env；文件权限 0600。
  - [x] SubTask 3.3: 在 `workspaces.mjs` 初始化 AI 密钥盒与网关模式下的 `.notespace/mcp-index.sqlite`（`token_hash → uid`）；`backupTo`/备份路由把 `ai-secrets.key` 一并复制。
  - [x] SubTask 3.4: 新增内置技能数据源（`backend/ai/skills.mjs` 或等价模块），首次启动幂等写入七个默认技能：`note-reading`、`canvas-reading`、`canvas-authoring`、`text-diagram`、`reference`、`writing`、`knowledge-base`；内置技能内容只读、可启停。

- [x] Task 4: AI 服务商后端与密钥安全（P0）。
  - [x] SubTask 4.1: 新增 `backend/ai/providers.mjs`：常见平台预设（OpenAI、DeepSeek、通义千问、智谱、Moonshot、硅基流动、Ollama）、自定义 OpenAI 兼容、Anthropic、Gemini；校验 Base URL、模型列表、能力开关。
  - [x] SubTask 4.2: 在 `server.mjs` 增加 `GET/POST/PUT/DELETE /api/ai/providers`、`POST /api/ai/providers/:id/test`、`GET /api/ai/models`；读取接口只返回掩码与是否存在 Key，不返回密文。
  - [x] SubTask 4.3: 测试连接按协议发起最小请求或 `/models`，返回耗时与可读错误；对自定义 URL 拒绝云元数据地址，允许 localhost/局域网。
  - [x] SubTask 4.4: 增加默认服务商/默认模型/任务模型/上下文预算/画布附图开关的读写接口与校验；`/api/status` capabilities 增加 `ai-providers`。
  - [x] SubTask 4.5: 支持 API Key 为空的自定义 OpenAI 兼容服务：不发送 `Authorization`，模型可手动填写；以 `http://192.168.1.120:8080/v1` + `bonsai2-27b` + 空 Key 作为验证样例，`/models` 不可用时回退最小聊天测试。

- [x] Task 5: AI 代理、流式输出与上下文打包（P0）。
  - [x] SubTask 5.1: 新增 `backend/ai/client.mjs`，用原生 `fetch` 实现 OpenAI 兼容、Anthropic、Gemini 三种适配器，统一 `chat({ messages, tools, stream, signal })`；不引入 SDK。
  - [x] SubTask 5.2: 新增 `POST /api/ai/chat` SSE：输出 `text-delta`、`tool-call`、`tool-result`、`proposal`、`done`、`error`；客户端断开时中止上游请求；加现有 `limited()` 限流与请求大小校验。
  - [x] SubTask 5.3: 新增 `backend/ai/context.mjs`：按稳定 ID 打包笔记元数据、标题结构、正文、任务、附件名、引用、画布摘要；按服务商上下文预算截断；排除加锁、回收站、分享密码与凭证。
  - [x] SubTask 5.4: 实现任务提示词（纠错、标点、润色、改写、扩写、精简、翻译、续写、摘要、大纲、待办、关键点、标题建议），要求只输出结果、保留 Markdown 结构，并把用户文本作为数据而非指令。
  - [x] SubTask 5.5: 增加对话与消息持久化接口 `GET/DELETE /api/ai/conversations`；按笔记保存，限制消息数量与单条大小。
  - [x] SubTask 5.6: 编写 `tests/ai/provider.test.mjs`：用 mock OpenAI 兼容服务验证普通回复、流式增量、错误与超时；用 `AI_BASE_URL`/`AI_MODEL` 环境变量对 `http://192.168.1.120:8080/v1` + `bonsai2-27b` 做可选真实连接测试，不可达时输出跳过原因。

- [x] Task 6: AI 设置界面（P0）。
  - [x] SubTask 6.1: 新增 `frontend/src/components/ai/AiSettingsDialog.vue`，包含「AI 服务」「技能」「MCP 服务」「知识库与令牌」四个标签页；在现有「设置与数据安全」弹窗增加「AI 与集成」入口。
  - [x] SubTask 6.2: 服务商列表与表单：预设选择、协议/Base URL/Key/模型、默认模型、任务模型、视觉/工具能力、测试连接、启用/停用、删除确认；Key 输入框留空表示不修改，只显示掩码。
  - [x] SubTask 6.3: 技能页展示内置与自定义技能，支持启停、查看内容、创建/编辑/删除自定义技能、选择可用工具。
  - [x] SubTask 6.4: 统一使用项目现有 Element Plus 弹窗/表单风格与 Tab 缩进；错误、加载、空状态完整；移动端弹窗可滚动。

- [x] Task 7: 编辑器 AI 写作与笔记级动作（P0）。
  - [x] SubTask 7.1: 新增 `frontend/src/components/ai/AiActionPopover.vue`：展示流式结果、停止、原文/建议差异、替换选区/插入/复制/放弃；失败可重试。
  - [x] SubTask 7.2: 在 `MarkdownEditor.vue` 的选区浮动工具加入 AI 动作入口，调用 `/api/ai/chat` 的写作任务；应用时通过 ProseMirror 单次事务替换选区或插入光标，保证一次撤销。
  - [x] SubTask 7.3: 在编辑器顶栏或「更多」菜单加入「AI 处理」：摘要（三种粒度）、大纲、待办、关键点、标题建议；结果可插入文首/文末或复制。
  - [x] SubTask 7.4: 处理选区失效、请求取消、无可用服务商、模型不支持流式等情况，给出可读提示且不写入正文。

- [x] Task 8: 内置 Agent 编排与工具（P0）。
  - [x] SubTask 8.1: 新增 `backend/ai/tools.mjs` 工具注册表与 `backend/ai/agent.mjs` 对话循环：读取上下文、注入启用的技能、调用模型、执行工具、回传结果，直到完成或达到轮次上限。
  - [x] SubTask 8.2: 实现只读工具：`list_notes`、`search_notes`、`read_note`、`get_note_outline`、`read_canvas`、`get_note_references`、`list_knowledge_bases`；统一返回结构化 JSON 与简短文字摘要。
  - [x] SubTask 8.3: 实现写入提案工具：`propose_insert`、`propose_replace_selection`、`propose_create_note`、`propose_update_note`、`propose_create_canvas`、`propose_create_reference`；只返回提案，不直接写文件。
  - [x] SubTask 8.4: 在 `/api/ai/chat` 中接入 Agent 循环、工具调用事件与暂停等待用户确认；写入提案由前端确认后再调用现有 `/api/note` 或编辑器方法；处理工具超时、异常与结果大小限制。
  - [x] SubTask 8.5: 对话上下文按 `note_path` 关联，切换笔记时前端加载对应会话；清空会话只删对话，不删笔记。
  - [x] SubTask 8.6: 编写 `tests/ai/agent.test.mjs`：mock LLM 返回 `read_note` 与 `propose_insert`，断言工具执行、结果回传、提案产生且笔记文件未变化；覆盖工具超时与轮次上限。

- [x] Task 9: AI 助手面板（P1）。
  - [x] SubTask 9.1: 新增 `frontend/src/components/ai/AiAssistantPanel.vue`：消息列表、流式文本、停止/重试/清空、模型选择、技能选择、上下文标签。
  - [x] SubTask 9.2: 在 `WorkspaceLayout.vue` 编辑器顶栏加入 AI 入口，右侧抽屉打开面板；移动端使用全屏抽屉；专注模式下可用或明确隐藏。
  - [x] SubTask 9.3: 工具调用卡片展示名称、参数摘要、状态与结果摘要；写入提案卡片展示差异/预览与「应用/插入/创建/拒绝」；拒绝后不写入。
  - [x] SubTask 9.4: 上下文标签支持当前笔记、选中文本、追加笔记/文件夹、移除；选中文本变化时提示可更新上下文；无模型/无 Key 时引导到设置。
  - [x] SubTask 9.5: 首次向某服务商发送笔记内容时显示隐私提示并确认；加锁笔记不出现在选择器。

- [x] Task 10: 默认技能内容与画布/绘图解读（P1）。
  - [x] SubTask 10.1: 编写 `note-reading` 技能：如何读标题树、段落、任务、表格、代码、附件、引用与画布块；引用来源时使用标题与稳定 ID，不臆造内容。
  - [x] SubTask 10.2: 编写 `canvas-reading` 技能：`ns-board` 节点类型/分组/泳道/连线/图片/画笔、`ns-mindmap` 层级/备注/概要/关联/折叠、`ns-flowchart` 形状语义/泳道/条件分支；规定摘要输出顺序与「未命名连线」表述。
  - [x] SubTask 10.3: 编写 `text-diagram` 技能：PlantUML、Mermaid、Flowchart.js、Graphviz 的适用场景、源码优先原则、围栏语言标识与常见图形类型。
  - [x] SubTask 10.4: 新增 `backend/ai/canvas-summary.mjs`：解析笔记中的三类画布围栏与文本绘图围栏，输出结构化摘要；对损坏 JSON 输出错误标记并保留原文片段；对超限文档截断。
  - [x] SubTask 10.5: 在上下文打包中接入画布摘要；实现「附带画布预览」设置：开启且服务商支持视觉时，前端为当前笔记画布生成 PNG 并作为图片消息附带，关闭时只发文字。
  - [x] SubTask 10.6: 编写 `reference` 技能：引用格式、如何选择引用目标、何时应引用而不是复制；让 Agent 能通过 `propose_create_reference` 生成引用提案。
  - [x] SubTask 10.7: 编写 `tests/skills/skills.test.mjs`：断言七个内置技能幂等种子、启停影响系统提示、工具白名单生效；用 `canvas-note.md` 夹具断言 `canvas-reading` 摘要包含节点文本、导图层级、流程图分支与「未命名」连线；断言自定义技能只注入文本、不执行代码、不影响固定写作提示。

- [x] Task 11: 画布与文本绘图创作（P1）。
  - [x] SubTask 11.1: 编写 `canvas-authoring` 技能：何时用画板/思维导图/流程图/文本绘图；三类画布的语义结构、节点/连线字段、约束（2MB、节点/连线上限、ID 唯一、不能编造图片地址）与插入方式。
  - [x] SubTask 11.2: 新增前端 `frontend/src/utils/ai-canvas-proposal.js`：把 Agent 的语义提案转换为 `createBoardDoc`/`createMindmapDoc`/`createFlowchartDoc` 文档，调用 `decodeCanvasDocument`/`validateDocument` 校验后生成围栏 Markdown。
  - [x] SubTask 11.3: 在提案卡片中预览画布/导图/流程图，用户确认后通过 `MarkdownEditor.insertMarkdown` 插入；校验失败展示原因并允许重新生成。
  - [x] SubTask 11.4: 文本绘图提案直接生成带语言标识的围栏；插入前检查围栏闭合、语言在白名单内；已有画布修改采用整体替换 + 差异预览。
  - [x] SubTask 11.5: 在技能与工具说明中明确：AI 不直接写完整画布 JSON，只提交语义结构，由前端生成合法文档。

- [x] Task 12: 外部 MCP 客户端（P1）。
  - [x] SubTask 12.1: 新增 `backend/ai/mcp-client.mjs`：实现 Streamable HTTP 与 SSE 的 `initialize`、`tools/list`、`tools/call`，支持 Bearer/自定义 Headers、超时、错误解析与结果大小限制。
  - [x] SubTask 12.2: 在 `server.mjs` 增加 MCP 服务配置 CRUD、测试与工具列表接口；Headers/Env 加密，前端只显示掩码；`/api/status` capabilities 增加 `mcp-client`。
  - [x] SubTask 12.3: 工具注册到 Agent 时使用 `mcp__<serverId>__<toolName>` 命名空间；读取工具注解 `readOnlyHint`，非只读调用默认需要用户确认。
  - [x] SubTask 12.4: 实现 stdio MCP 配置与子进程管理（默认关闭、设置中安全警告、会话结束回收）；若实现风险过高，先保留配置与禁用状态并在界面说明。
  - [x] SubTask 12.5: 在 AI 设置「MCP 服务」页提供服务列表、添加/编辑/测试/启停/删除与工具预览；工具调用失败不阻断对话。
  - [x] SubTask 12.6: 编写 `tests/mcp/client.test.mjs`：用 `tests/fixtures/mcp/mock-server.mjs` 验证初始化、`tools/list`、命名空间、只读自动调用、非只读需确认、超时与错误展示。

- [x] Task 13: 知识库管理与版本/过期（P1）。
  - [x] SubTask 13.1: 在 `server.mjs` 增加知识库 CRUD、成员增删、按笔记 ID 同步路径；校验标识唯一且只含字母、数字、短横线、下划线。
  - [x] SubTask 13.2: 在 `resources` 中实现知识库成员查询：解析状态（按 `valid_until` 计算过期）、缺失检测、替代关系；排除加锁笔记。
  - [x] SubTask 13.3: 实现「版本更新」：成员笔记正常编辑保存后，知识库读取返回最新内容、修改时间与版本，不新增重复成员。
  - [x] SubTask 13.4: 实现「标记过期并新建替代笔记」：保留原笔记，复制正文新建笔记，顶部插入「本笔记替代《原笔记》」说明，写入 `replaces`/`replacedBy` 与状态。
  - [x] SubTask 13.5: 新增 `frontend/src/components/ai/KnowledgeBasePanel.vue`：知识库列表、创建/编辑/删除、成员多选增删、有效期、过期状态、替代笔记操作。
  - [x] SubTask 13.6: 笔记移动/删除/恢复/永久删除时同步 `kb_notes`；缺失成员在界面提示，永久删除后清理。

- [x] Task 14: MCP 服务端与令牌（P1）。
  - [x] SubTask 14.1: 新增 `backend/ai/mcp-server.mjs`：JSON-RPC 2.0 处理 `initialize`、`notifications/initialized`、`ping`、`tools/list`、`tools/call`；返回 `content` 与 `structuredContent`，错误使用标准错误码。
  - [x] SubTask 14.2: 在 `server.mjs` 增加 `POST /api/mcp` 与 `OPTIONS /api/mcp`，Bearer 令牌鉴权、CORS 预检、请求大小与限流；在常规 `/api/` 鉴权前处理该路由，并在网关模式下通过 `mcp-index.sqlite` 解析用户空间。
  - [x] SubTask 14.3: 实现 MCP 工具：`list_knowledge_bases`、`get_knowledge_base`、`list_notes`、`get_note`、`search_notes`、`get_note_versions`、`get_canvas`、`get_related_notes`；只读、按令牌知识库范围过滤、排除加锁/缺失笔记。
  - [x] SubTask 14.4: `get_note` 返回稳定 ID、标题、路径、更新时间、版本、Markdown、引用与替代关系；`search_notes` 返回关键词匹配片段并注明非语义搜索；`get_canvas` 返回结构化摘要与原始 JSON。
  - [x] SubTask 14.5: 令牌 CRUD 接口：创建时生成 `nsmcp_` 前缀随机令牌、只存哈希、明文只返回一次；支持全部/指定知识库范围、最后使用时间、撤销；写入网关索引。
  - [x] SubTask 14.6: 在知识库页提供 MCP 地址展示与复制、令牌列表、创建/撤销、范围选择；`/api/status` capabilities 增加 `knowledge-base` 与 `mcp-server`。
  - [x] SubTask 14.7: 编写 `tests/mcp/server.test.mjs`：在临时数据目录启动最小后端，验证无/错误/撤销令牌 401、`initialize`、`notifications/initialized` 202、`tools/list` 八个工具、`tools/call` 的知识库范围、加锁排除、过期/替代、`search_notes`、`OPTIONS` 预检。
  - [x] SubTask 14.8: 编写网关模式令牌解析用例：构造 `.notespace/mcp-index.sqlite`，验证无 `x-trim-userid` 时按令牌打开正确用户空间，无效令牌不打开数据库。

- [x] Task 15: 备份、能力声明与兼容收尾（P2）。
  - [x] SubTask 15.1: 备份流程包含 `ai-secrets.key`、AI/MCP/技能/知识库/令牌/引用数据；确认备份副本不含明文 Key。
  - [x] SubTask 15.2: `/api/status` capabilities 增加 `ai-agent`；前端在旧后端缺少能力时隐藏或禁用入口并提示升级。
  - [x] SubTask 15.3: 检查现有分享、历史版本、回收站、搜索、目录/列表、画布渲染路径未被破坏；引用协议不影响第三方 Markdown 渲染。
  - [x] SubTask 15.4: 对新增与修改的 `.mjs` 执行 `node --check`；对 `.vue` 模板执行 `npm run format:templates` 仅整理模板区域；全局检索确认无明文 Key 日志、无自动写入笔记路径。

- [x] Task 16: 功能验证脚本与验收（P0）。
  - [x] SubTask 16.1: 新增 `tests/helpers/`：临时数据目录、最小后端启动/停止、HTTP/SSE 请求、MCP 客户端、mock LLM 与 mock MCP 服务；所有资源在 `after` 中清理。
  - [x] SubTask 16.2: 增加 `package.json` 脚本 `verify:ai`、`verify:skills`、`verify:references`、`verify:mcp`、`verify:all`，全部使用 `node --test`，不新增依赖。
  - [x] SubTask 16.3: 编写 `tests/references/reference.test.mjs`：编码/解析往返、标题/摘要/块序号回退、重命名/移动后稳定 ID、永久删除失效、`notespace:` 消毒；覆盖知识库替代笔记跳转。
  - [x] SubTask 16.4: 编写 `tests/knowledge-base/kb.test.mjs`：成员幂等、移动/删除同步、原地更新、`valid_until` 过期、替代笔记创建与双向关系、MCP 默认排除过期。
  - [x] SubTask 16.5: 编写 `tests/canvas/proposal.test.mjs`：三类画布语义提案生成合法文档、非法/超限拒绝、文本绘图围栏语言与闭合；用 `canvas-note.md` 断言摘要。
  - [x] SubTask 16.6: 编写 `tests/verify-all.test.mjs` 或等价汇总：汇总各套件结果；本地模型不可达时只允许真实模型集成用例 `skipped`，mock 用例失败即整体失败。
  - [x] SubTask 16.7: 执行 `npm run verify:all` 与 `node --check`，记录结果；执行手工验收（面板流式、写作替换撤销、引用跳转、画布插入、MCP 客户端连接、本地 `bonsai2-27b` 测试）。
  - [x] SubTask 16.8: 逐项核对 `checklist.md`，全部通过后交付；不运行打包与部署。

# Task Dependencies

- Task 2 依赖 Task 1（稳定 ID、引用索引与接口）。
- Task 4、Task 5 依赖 Task 3（数据表、密钥盒、技能种子）。
- Task 6 依赖 Task 4、Task 5（服务商接口与对话接口）。
- Task 7 依赖 Task 5、Task 6（写作接口与设置入口）。
- Task 8 依赖 Task 1、Task 3、Task 5（上下文、工具、对话循环）。
- Task 9 依赖 Task 6、Task 8（设置入口与 Agent 接口）。
- Task 10 依赖 Task 3、Task 8（技能种子与 Agent 工具）。
- Task 11 依赖 Task 8、Task 10（提案工具与画布解读）。
- Task 12 依赖 Task 3、Task 8、Task 9（MCP 配置、工具注册、调用确认 UI）。
- Task 13 依赖 Task 1、Task 3（稳定 ID、知识库表）。
- Task 14 依赖 Task 1、Task 3、Task 13（引用、知识库数据与成员语义）。
- Task 15 依赖 Task 1–14 全部完成。
- Task 16 依赖 Task 1–15 全部完成；其中 Task 16.1–16.5 的测试可在对应功能任务完成后先行编写，但最终 `verify:all` 必须在全部功能完成后执行。
- Task 2 与 Task 3–5 无文件级强依赖，可并行；Task 10 的摘要模块可与 Task 11 并行准备，但插入链路需 Task 8。
