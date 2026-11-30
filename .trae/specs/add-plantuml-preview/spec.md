# PlantUML 代码块预览 Spec

## Why

当前笔记中的 ` ```plantuml ` 代码块只会按普通代码高亮展示，无法看到图形。用户需要在编辑、阅读、回收站预览和分享页都直接看到渲染后的 UML 图，并希望跟随 PlantUML 官方最新版本，同时保持数据完全本地、不把正文发给外部服务。

## What Changes

- 新增依赖 `@plantuml/core`（PlantUML 官方基于 TeaVM 的浏览器端编译产物，版本号跟随 PlantUML 发布，当前最新 `1.2026.9`，MIT 协议），在浏览器内本地渲染，无需 Java、无需服务端、无需联网。
- 新增 `frontend/src/utils/plantuml.js`，负责：
  - 按需（首次遇到 PlantUML 代码块时）动态加载引擎与 Graphviz 布局脚本，未使用的笔记不产生加载与开销。
  - 将代码块源码渲染为 SVG，按「源码 + 浅色/深色」缓存结果。
  - 渲染前用现有 `sanitizeMarkdown`（DOMPurify，含 svg profile）清洗 SVG。
  - 处理深色模式（切换主题后重新渲染）、加载中与失败状态。
  - 源码含 `!theme` 时按需加载官方主题包；主题包与引擎同样本地打包。
- 在 `frontend/src/main.ts` 的 `config()` 中通过 `markdownItPlugins` 追加 fence 渲染插件：识别 `plantuml`、`puml` 代码块，输出带源码的占位容器；其它语言完全走原有逻辑（含代码复制、折叠、行号）。
- 在四个 Markdown 渲染入口（编辑器/编辑与预览、阅读模式、回收站预览、分享页）通过 `onHtmlChanged` 触发占位容器渲染。
- `frontend/src/styles/app.css` 增加图块样式（居中、横向滚动、边框、深色适配、错误与加载态）。
- 后端 `backend/server.mjs` 对 `/assets/` 下的构建产物改为长缓存（内容带 hash），避免每次打开页面重复下载数 MB 的引擎分块；附件与接口仍保持 `no-store`。
- 未渲染成功的图块展示失败原因与原始源码，不丢失内容；笔记 Markdown 正文本身不做任何改写。

## Impact

- Affected specs: Markdown 渲染能力、编辑器预览
- Affected code:
  - `package.json`（新增依赖）
  - `frontend/src/utils/plantuml.js`（新增）
  - `frontend/src/main.ts`（markdown-it 扩展注册）
  - `frontend/src/layouts/WorkspaceLayout.vue`（三个渲染入口的渲染触发）
  - `frontend/src/views/ShareView.vue`（分享页渲染触发）
  - `frontend/src/styles/app.css`（图块样式）
  - `backend/server.mjs`（构建产物缓存头）

## ADDED Requirements

### Requirement: PlantUML 代码块图形化渲染

系统 SHALL 将 ```plantuml 与 ```puml 代码块渲染为 PlantUML 图形；未加语言的普通代码块行为保持不变。

#### Scenario: 编辑器内预览
- **WHEN** 用户在「编辑与预览」模式输入包含 ` ```plantuml ` 的正文
- **THEN** 预览区在该位置显示渲染后的图形，而非代码

#### Scenario: 阅读模式与分享页
- **WHEN** 用户切换到「阅读」模式，或通过只读分享链接访问含 PlantUML 的笔记
- **THEN** 同样显示渲染后的图形

#### Scenario: 其它语言不受影响
- **WHEN** 代码块语言为 `js`、`text` 等非 PlantUML 语言
- **THEN** 仍按原有代码块样式显示，复制、折叠、行号能力不变

### Requirement: 本地渲染与版本跟进

系统 SHALL 在浏览器本地完成渲染，不将笔记内容发送到任何外部服务；引擎版本通过 `@plantuml/core` 依赖跟进 PlantUML 官方发布。

#### Scenario: 离线可用
- **WHEN** 设备无外网
- **THEN** 常规图示（时序图、类图、用例图、活动图等）仍可正常渲染

#### Scenario: 引擎按需加载
- **WHEN** 当前笔记不含 PlantUML 代码块
- **THEN** 不加载 PlantUML 引擎与 Graphviz 资源

### Requirement: 深色模式与失败处理

系统 SHALL 在深色模式下输出深色配色的图形；渲染失败时提示原因并保留源码。

#### Scenario: 切换深色模式
- **WHEN** 用户切换浅色/深色外观
- **THEN** 已显示图形按当前主题重新渲染

#### Scenario: 语法错误
- **WHEN** PlantUML 源码存在错误导致渲染失败
- **THEN** 图块展示失败原因与原始源码，页面其它内容正常

## MODIFIED Requirements

### Requirement: 构建产物缓存

系统 SHALL 对 `/assets/` 下带内容 hash 的前端产物返回长期缓存头，对笔记、附件与接口保持 `no-store`。

#### Scenario: 重复打开页面
- **WHEN** 浏览器再次请求同一 hash 的 `/assets/*.js`
- **THEN** 命中本地缓存，不再完整重复下载

## REMOVED Requirements

无。
