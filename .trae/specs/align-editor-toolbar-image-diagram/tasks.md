# Tasks

- [x] Task 1: 搭建多语言绘图渲染基础并保持旧文档兼容
  - [x] SubTask 1.1: 安装 `mermaid`、`@viz-js/viz`、`flowchart.js`（含 `raphael`）依赖，确认离线打包可解析
  - [x] SubTask 1.2: 新建 `frontend/src/utils/diagrams.js`，集中定义四种语言标记、展示名、示例模板、主题配置与渲染入口
  - [x] SubTask 1.3: 在 `frontend/src/utils/sanitize.js` 增加绘图专用 SVG 清洗函数，保留图形属性与内部样式，移除脚本、事件与外部引用
  - [x] SubTask 1.4: 将 `plantuml.js` 的 fence 渲染与 `refreshPlantUml` 迁移到 `diagrams.js`，覆盖 `plantuml`、`puml`、`mermaid`、`flowchart`、`flow`、`graphviz`、`dot`
  - [x] SubTask 1.5: 更新 `editor-extensions.js` 与 `MarkdownPreview.vue` 的引用，阅读态支持四种绘图并保持主题同步
  - [x] SubTask 1.6: 清理旧 `plantuml` 专用样式与引用，确认旧 `plantuml` 代码块不改内容即可渲染

- [x] Task 2: 实现语雀式文本绘图卡片交互
  - [x] SubTask 2.1: 为 Crepe 代码块配置自定义 `renderPreview`、`previewLabel`、`previewToggleButton` 与四种语言描述，保证语言选择器可切换
  - [x] SubTask 2.2: 为绘图代码块增加卡片样式：代码在左、预览在右，预览态占满卡片，空内容与加载/错误态各有占位
  - [x] SubTask 2.3: 斜杠菜单“文本绘图”改为先选语言再插入，插入内容使用对应语言模板
  - [x] SubTask 2.4: 增加语言切换监听：内容为空时自动填入目标语言模板，内容非空时保留
  - [x] SubTask 2.5: 为绘图卡片增加全屏入口，复用现有代码块全屏状态与 Esc 退出逻辑
  - [x] SubTask 2.6: 主题切换时重绘编辑态绘图卡片，避免预览保留旧配色

- [x] Task 3: 重构图片编辑为单行图标操作条
  - [x] SubTask 3.1: 将图片面板改为单行图标操作条，定位在图片上方，空间不足时下移，并随滚动/缩放更新
  - [x] SubTask 3.2: 实现对齐按钮组与尺寸弹出面板（25/50/75/100%、原始、自定义宽高与单位）
  - [x] SubTask 3.3: 图注、Alt、链接改为内联输入面板，移除全部 `window.prompt`，支持回车确认、Esc 取消
  - [x] SubTask 3.4: 将比例、焦点、旋转、描边、阴影、全屏、重置、删除收进弹出面板或更多菜单
  - [x] SubTask 3.5: 保留四角拖拽、灯箱与阅读态呈现，处理点击外部/Esc/删除后的选区与滚动行为
  - [x] SubTask 3.6: 统一操作条视觉：图标尺寸、圆角、阴影、hover/激活态与深色适配

- [x] Task 4: 对齐语雀格式工具栏
  - [x] SubTask 4.1: 在 `buildTopBar` 中补充清除格式、行内公式、附件、文本绘图、本地文件、表情入口，并按块类型/行内格式/列表/插入/块级/更多分组
  - [x] SubTask 4.2: 复用现有插入命令与图片、附件、文本绘图逻辑，保证新增按钮与斜杠菜单行为一致
  - [x] SubTask 4.3: 工具栏保持标题下方并吸顶，补齐分隔线、图标尺寸、hover/激活态与深色样式
  - [x] SubTask 4.4: 窄屏下工具栏单行横向滚动，不换行、不压缩
  - [x] SubTask 4.5: 确认不出现无法用标准 Markdown 表达的入口，避免半成品按钮

- [x] Task 5: 文档、格式与静态自检
  - [x] SubTask 5.1: 更新 `docs/editor-roadmap.md` 的能力地图、技术路线与变更记录
  - [x] SubTask 5.2: 更新 README 中编辑器能力与工具栏说明
  - [x] SubTask 5.3: 运行 `npm run format:templates` 整理模板区域
  - [x] SubTask 5.4: 静态检查：无 `window.prompt`、无 CDN 引用、无残留 `plantuml.js` 导入、四种语言与阅读态接线完整

- [x] Task 6: 启动本地服务并在内置浏览器实测
  - [x] SubTask 6.1: 启动前端开发服务，在内置浏览器打开应用并登录，新建测试笔记
  - [x] SubTask 6.2: 实测工具栏：吸顶、分组、新增入口、激活态、窄屏横向滚动、深色模式
  - [x] SubTask 6.3: 实测图片：插入并选中，验证操作条定位、尺寸、图注/Alt/链接、更多菜单、删除与撤销
  - [x] SubTask 6.4: 实测文本绘图：四种语言各插入一份，验证并排预览、预览切换、全屏、语言切换、错误态、深色模式与阅读态
  - [x] SubTask 6.5: 对照语雀截图记录差异并修复阻塞问题，复查控制台无报错

# Task Dependencies

- Task 2 依赖 Task 1 的渲染与清洗能力
- Task 3 与 Task 4 相互独立，可并行
- Task 4 的“文本绘图”入口依赖 Task 2 的语言选择与插入函数
- Task 5 依赖 Task 1–4 完成
- Task 6 依赖 Task 1–5 完成
