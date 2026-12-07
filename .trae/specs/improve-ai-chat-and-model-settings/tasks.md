# Tasks

- [x] Task 1: 侧边栏关闭后保留会话状态
  - [x] SubTask 1.1: 去掉 AI 抽屉的 `destroy-on-close`，关闭时仅隐藏
  - [x] SubTask 1.2: 组件卸载时不再中断请求，仅保留清理计时器等资源
  - [x] SubTask 1.3: 确认重新打开时可继续看到进行中的消息与最终结果

- [x] Task 2: 中断时保存部分回复
  - [x] SubTask 2.1: 后端中断/连接关闭路径在存在正文、思考或工具片段时保存助手消息
  - [x] SubTask 2.2: 保存内容包含 reasoning 与 parts，重进会话渲染正常

- [x] Task 3: 后端模型列表返回元数据
  - [x] SubTask 3.1: 扩展 `listModels`，解析接口返回的上下文长度与最大输出元数据（如 `context_length`、`max_completion_tokens`）
  - [x] SubTask 3.2: `/ai/models` 返回模型项（名称 + 可选默认参数），兼容原有 `models` 数组
  - [x] SubTask 3.3: 为模型设置增加 `enabled` 字段并保持旧 `modelParams` 兼容

- [x] Task 4: 服务商模型自动获取与逐模型配置
  - [x] SubTask 4.1: 服务商编辑/列表增加「获取模型」操作，成功后合并更新模型列表
  - [x] SubTask 4.2: 模型参数区改为逐模型「启用 + n_ctx + 最大输出」，保存进设置
  - [x] SubTask 4.3: 默认模型与任务模型下拉只展示启用模型
  - [x] SubTask 4.4: 获取模型时用接口默认参数预填对应模型参数

- [x] Task 5: 验证
  - [x] SubTask 5.1: 运行 `npm run verify:all` 与 SFC 编译检查
  - [x] SubTask 5.2: 浏览器验证：思考中关闭/重开、自动获取模型、停用模型、参数保存

# Task Dependencies
- Task 4 依赖 Task 3
- Task 5 依赖 Task 1-4
