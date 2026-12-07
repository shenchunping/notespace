# Tasks

- [x] Task 1: 工具卡片参数默认折叠并压缩 Markdown 排版
  - [x] SubTask 1.1: 工具卡片收起状态隐藏参数，展开详情后展示参数、结果与错误
  - [x] SubTask 1.2: 将 AI 回复 Markdown 正文字号降至 12px，收紧标题、段落、列表、表格和代码块间距
  - [x] SubTask 1.3: 检查窄侧栏下表格与代码块不横向溢出

- [x] Task 2: 实现正文内嵌标签输入
  - [x] SubTask 2.1: 将输入区改为支持文字与不可编辑标签混排的编辑器
  - [x] SubTask 2.2: `#` 选择引用后，在光标位置插入可删除的引用标签并移除输入框外引用标签
  - [x] SubTask 2.3: `@` 选择 Spec 后在正文插入可删除的「Spec 自主执行」标签，并同步 Spec 模式
  - [x] SubTask 2.4: 支持标签删除、光标定位、粘贴纯文本、输入法组合输入和 Enter 发送/Shift+Enter 换行

- [x] Task 3: 画板引用与引用范围约束
  - [x] SubTask 3.1: 在引用笔记弹窗中识别画板/思维导图/流程图，提供显式「引用此画板」操作，忽略画布内文字拖选
  - [x] SubTask 3.2: 增加画板引用 payload（笔记、画板序号、标题路径、标签），由后端重新定位并生成结构化画板摘要
  - [x] SubTask 3.3: 当前消息存在文本范围或画板引用时，调整上下文顺序和提示词，要求优先围绕引用内容回答
  - [x] SubTask 3.4: 引用失效时明确提示，不降级为整篇笔记

- [x] Task 4: 持久化并统一展示用户消息标签
  - [x] SubTask 4.1: 用户消息保存有序片段（文字/引用/画板/Spec），保留现有 `content` 兼容旧消息
  - [x] SubTask 4.2: 前端用户消息按片段顺序渲染同样的内嵌标签，移除重复的引用摘要行
  - [x] SubTask 4.3: 历史会话重新加载后恢复标签位置、类型与样式

- [x] Task 5: AI 生成会话标题
  - [x] SubTask 5.1: 增加会话标题来源字段或等价机制，保护用户手动重命名
  - [x] SubTask 5.2: 首条消息发送后异步请求 AI 生成不超过 20 字的主题标题，失败保留临时标题
  - [x] SubTask 5.3: 标题生成后更新当前标题和历史列表，不阻塞主回复

- [x] Task 6: 知识库发布状态与 MCP 访问控制
  - [x] SubTask 6.1: 数据库迁移增加 `published` 字段，旧知识库默认保持可访问
  - [x] SubTask 6.2: 增加发布/取消发布接口并返回发布状态
  - [x] SubTask 6.3: MCP 列表和读取只暴露已发布知识库，取消发布立即失效
  - [x] SubTask 6.4: 补充发布、取消发布、未发布拒绝访问的测试

- [x] Task 7: 独立知识库与令牌对话框
  - [x] SubTask 7.1: 从 AI 设置移除知识库页签，增加打开独立对话框的入口
  - [x] SubTask 7.2: 精简知识库列表/详情，增加发布状态标签和发布/取消发布操作
  - [x] SubTask 7.3: 将 MCP 地址和访问令牌归入独立分区，简化低频说明
  - [x] SubTask 7.4: 在 AI 助手中保留「知识库与令牌」入口

- [x] Task 8: 回归验证与收尾
  - [x] SubTask 8.1: 增加工具参数折叠、用户消息片段持久化、画板引用、引用范围约束、标题生成和知识库发布的自动化测试
  - [x] SubTask 8.2: 运行 `npm run verify:all` 与 Vue SFC 编译检查
  - [x] SubTask 8.3: 浏览器验收内嵌标签发送/刷新、画板引用概括、标题更新、发布/取消发布和窄侧栏 Markdown 阅读

- [x] Task 9: 同笔记引用多选
  - [x] SubTask 9.1: NoteRangePicker 改为「已选列表 + 完成/取消」模型，单次添加后不关闭，可移除本次已选项
  - [x] SubTask 9.2: 传入已存在引用键，重复添加时提示且不重复加入本次已选
  - [x] SubTask 9.3: AiAssistantPanel 处理「完成」批量按序插入与「取消」丢弃，完成后焦点回到输入框

- [x] Task 10: 引用内容预览
  - [x] SubTask 10.1: 后端新增 `/api/ai/references/preview`，复用 `references.mjs` 解析返回 range / canvas / note 预览及失效原因
  - [x] SubTask 10.2: 前端新增引用预览 popover，按引用键缓存，处理加载态与失败提示
  - [x] SubTask 10.3: 输入框内嵌标签、已发送用户消息标签、历史会话标签均接入悬停/点击预览
  - [x] SubTask 10.4: 预览接口补充测试（range / canvas / note / 失效）

- [x] Task 11: 用户消息标签与文字排版对齐
  - [x] SubTask 11.1: 调整 `.ai-message-inline-tag` 与 `.ai-message-text-run` 的垂直对齐与行高，消除标签与文字混排错位

- [x] Task 12: 知识库与令牌入口迁移到侧栏
  - [x] SubTask 12.1: 从 AiAssistantPanel 头部移除知识库入口按钮及 `open-knowledge` 接线
  - [x] SubTask 12.2: 从 AiSettingsDialog 移除「打开管理」入口区块及 `open-knowledge` emit
  - [x] SubTask 12.3: WorkspaceLayout 左侧栏底部「NAS 本地存储」下方新增「知识库与令牌」入口并打开对话框
  - [x] SubTask 12.4: 清理 WorkspaceLayout 中不再使用的接线，保留对话框 `open-note` 行为

- [x] Task 13: 回归验证与收尾
  - [x] SubTask 13.1: 验证同笔记多选（文字+画板、多个画板、取消丢弃、完成批量插入）
  - [x] SubTask 13.2: 验证引用预览（range / canvas / note / 失效）在输入框与用户消息中行为一致
  - [x] SubTask 13.3: 验证标签与文字混排基线对齐
  - [x] SubTask 13.4: 验证入口迁移后侧栏入口可用，AI 对话页与 AI 设置无残留入口
  - [x] SubTask 13.5: 运行 `npm run verify:all` 与 Vue SFC 编译检查

# Task Dependencies
- Task 4 依赖 Task 2、Task 3
- Task 6 与 Task 7 可并行开发后端与前端
- Task 8 依赖 Task 1–7
- Task 10 前端（10.2 / 10.3）依赖 Task 10.1 后端接口
- Task 9、Task 11、Task 12 可并行开发
- Task 13 依赖 Task 9–12
