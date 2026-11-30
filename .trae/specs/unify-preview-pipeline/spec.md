# 统一预览渲染与扩展清单 Spec

## Why

编辑态使用 Milkdown，阅读态使用 md-editor-v3，两者各自维护调用参数与扩展声明，已经产生可复现的不一致：历史版本预览缺少 `refreshPlantUml`，PlantUML 只显示代码块；回收站预览缺少 `no-mermaid/no-katex`；4 处调用点参数各不相同。自定义能力（slash 项、预览插件）分散在 5 个位置，P1/P2 每新增一个能力都需要多处同步修改。

本轮只收敛「调用点、参数与扩展声明」，不替换解析器。

## What Changes

- 新增 `frontend/src/components/MarkdownPreview.vue`，统一封装 MdPreview 的主题、消毒、PlantUML 刷新、代码主题与插件开关。
- 替换 4 处预览调用：正文预览、回收站预览、历史版本预览、分享页。
- 新增 `frontend/src/utils/preview-markdown.js` 作为预览归一化入口，首期只处理 Milkdown 的 `<br />` 空行占位。
- 新增 `frontend/src/utils/editor-extensions.js` 轻量清单，集中声明自定义 slash 项与预览插件。
- `MarkdownEditor.vue` 的 `buildMenu` 与 `main.ts` 的 `markdownItPlugins` 改为消费该清单。
- `docs/editor-roadmap.md` 记录渲染管线与扩展机制的评估结论及变更记录。
- 不替换解析器，不引入新依赖，不改变 Markdown 存储格式。

## Impact

- Affected specs: 语雀编辑器对标（已完成 P0）、编辑器阶段路线。
- Affected code:
  - `frontend/src/components/MarkdownPreview.vue`（新增）
  - `frontend/src/utils/preview-markdown.js`（新增）
  - `frontend/src/utils/editor-extensions.js`（新增）
  - `frontend/src/layouts/WorkspaceLayout.vue`
  - `frontend/src/views/ShareView.vue`
  - `frontend/src/components/MarkdownEditor.vue`
  - `frontend/src/main.ts`
  - `docs/editor-roadmap.md`

## ADDED Requirements

### Requirement: 统一预览组件

系统 SHALL 提供一个预览组件，供正文、回收站、历史版本与分享页共同使用，并保证四处参数一致。

#### Scenario: 历史版本中的 PlantUML

- **WHEN** 历史版本正文包含 `plantuml` 围栏代码块
- **THEN** 历史版本预览渲染为图形，与正文预览表现一致

#### Scenario: 参数一致

- **WHEN** 任一入口渲染正文
- **THEN** 均使用相同的消毒函数、代码主题、Mermaid/KaTeX 开关和 PlantUML 刷新逻辑

### Requirement: 预览归一化入口

系统 SHALL 在内容交给预览渲染器前执行归一化，首期处理 Milkdown 写入的 `<br />` 空行占位。

#### Scenario: 空行占位

- **WHEN** 正文包含仅由 `<br />` 或 `<br>` 组成的行
- **THEN** 预览不显示字面标签，也不额外产生 `<br>` 元素

### Requirement: 轻量扩展清单

系统 SHALL 用单一模块声明自定义 slash 项与预览插件，编辑器与预览管线共同消费。

#### Scenario: 新增围栏扩展

- **WHEN** 后续为某个 fenced 语言新增预览插件
- **THEN** 只需在清单登记一次，编辑器 slash 项与预览插件同步生效

## MODIFIED Requirements

### Requirement: 编辑器阶段路线

阶段路线文档 SHALL 记录渲染管线与扩展机制的评估结论：只读 Milkdown、服务端渲染、完整插件注册表暂不实施及原因。

#### Scenario: 后续会话接手

- **WHEN** 新会话规划 P1/P2
- **THEN** 可从路线文档直接看到为何暂不做只读预览、服务端渲染与完整注册表
