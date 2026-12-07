# Tasks

- [x] Task 1: 后端按模型生效视觉与工具能力
  - [x] SubTask 1.1: `modelParams` 条目支持 `vision`、`tools` 布尔值
  - [x] SubTask 1.2: 新增按模型计算有效能力的逻辑，未配置时回退服务商旧值
  - [x] SubTask 1.3: 图片附加与工具注入改用当前模型的有效能力

- [x] Task 2: 重构 AI 设置页模型配置
  - [x] SubTask 2.1: 移除服务商表单的视觉/工具开关与模型文本框
  - [x] SubTask 2.2: 在服务商区域增加模型配置面板（下拉添加 + 手动输入 + 获取模型）
  - [x] SubTask 2.3: 模型列表每行启用开关，启用后可展开配置 vision/tools/n_ctx/max_tokens
  - [x] SubTask 2.4: 模型配置移到默认设置之前并独立保存
  - [x] SubTask 2.5: 参数标签改为「中文（英文）」并统一布局

- [x] Task 3: 默认设置与模型联动
  - [x] SubTask 3.1: 默认模型与任务模型下拉仅展示启用模型
  - [x] SubTask 3.2: 停用当前默认模型时给出可读提示

- [x] Task 4: 验证
  - [x] SubTask 4.1: `npm run verify:all` 与 SFC 编译检查
  - [x] SubTask 4.2: 浏览器验证添加/启用/禁用模型、能力开关、参数保存与默认模型下拉

# Task Dependencies
- Task 2 依赖 Task 1 的数据结构
- Task 3 依赖 Task 2
- Task 4 依赖 Task 1-3
