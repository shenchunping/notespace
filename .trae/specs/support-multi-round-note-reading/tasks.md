# Tasks

- [x] Task 1: read_note 支持章节与分页读取
  - [x] SubTask 1.1: 解析 heading/offset/limit 参数并更新工具 schema
  - [x] SubTask 1.2: 按标题提取章节正文，保留画布折叠
  - [x] SubTask 1.3: 返回 total/nextOffset/truncated 与大纲

- [x] Task 2: summarize_note 通读工具
  - [x] SubTask 2.1: 按章节（无标题时按固定长度）切分折叠后的正文
  - [x] SubTask 2.2: 通过上下文注入的模型调用逐段生成摘要
  - [x] SubTask 2.3: 注册工具、限制章节数量并处理失败
  - [x] SubTask 2.4: 在主对话构建工具时注入当前模型调用能力

- [x] Task 3: 测试与验证
  - [x] SubTask 3.1: 增加章节/分页/通读工具测试
  - [x] SubTask 3.2: 运行 `npm run verify:all`

# Task Dependencies
- Task 2 依赖 Task 1 的章节提取逻辑
- Task 3 依赖 Task 1-2
