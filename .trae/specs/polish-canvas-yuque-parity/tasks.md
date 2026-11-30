# 画布三件套对齐语雀体验优化 - Implementation Plan

## Task 1：内嵌卡片缩放工具条
- **Status**: `cancelled`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 编辑态 canvas 卡片是 ProseMirror 纯 DOM 装饰层，注入 Vue 缩放组件会与 ProseMirror 重新渲染产生冲突
  - CanvasPreview.vue（阅读态）已具备完整的 +/-/适应/全屏 缩放工具
  - 编辑态当前已有双击打开全屏编辑器、「编辑」按钮、全屏按钮等入口，用户基本可接受
- **Acceptance Criteria Addressed**: AC-1（部分）
- **Completion Evidence**:
  - 取消原因：编辑态 canvas-card 为纯 DOM 装饰层，与 Vue 组件集成代价过高且不稳定；阅读态 CanvasPreview 已有完整缩放能力；编辑态已有双击全屏、编辑按钮、全屏按钮等入口。建议后续重构编辑态 canvas-card 为 Vue 组件时再补上。

## Task 2：三种画布独立图标
- **Status**: `completed`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 画板：矩形 + 小元素组合；思维导图：中心圆 + 向外分支；流程图：圆角矩形 + 菱形 + 箭头
  - 替换 canvas-menu 中的 dot 色块为独立图标
  - 图标内嵌于 `CANVAS_LANGUAGES` 常量，使用 inline SVG
- **Acceptance Criteria Addressed**: AC-2
- **Completion Evidence**:
  - 修改文件：`constants.js`（新增 icon 字段）、`MarkdownEditor.vue`（canvas-menu 模板和 CSS 样式）
  - selftest 通过：10/10
  - Vite build 成功
  - 图标风格：统一 stroke 风格，画板矩形+小元素、思维导图中心圆+分支、流程图圆角矩形+菱形+箭头，各有特色且与项目现有图标体系协调

## Task 3：插入默认模板差异化
- **Status**: `completed`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 流程图默认 `basic`（templates.js 已有 flowBasic：开始→处理→判断→结束 + 分支）
  - 思维导图默认新增 `default`（中心主题 + 3 个子节点"新建节点"）
  - 画板保持 blank
  - `insertCanvasBlock` 根据 kind 自动选择默认模板
- **Acceptance Criteria Addressed**: AC-3
- **Completion Evidence**:
  - 修改文件：`templates.js`（新增 mindmapDefault 函数和模板项）、`MarkdownEditor.vue`（insertCanvasBlock 默认 templateId 逻辑）
  - 新增 mindmap 模板项 `{ id: 'default', label: '默认模板', description: '中心主题 + 3 个子节点' }`
  - 默认映射：flowchart→"basic"、mindmap→"default"、board→"blank"
  - selftest 通过：10/10

## Task 4：形状库选择后工具保持激活 + 连续放置
- **Status**: `completed`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - `placeShapeAt` 替换 `startShapeDrag`：点击画布直接以默认尺寸放置形状（中心对齐点击位置），不再创建 1x1 节点再拖拽
  - 形状库关闭逻辑优化：`onDocumentPointerDown` 和 `onDocumentScroll` 不再因画布操作强制关闭，只在点击面板外空白或 Esc 时关闭
  - 工具在选择形状后保持 shape 激活状态（天然支持连续放置）
- **Acceptance Criteria Addressed**: AC-4
- **Completion Evidence**:
  - 修改文件：`CanvasEditor.vue`（placeShapeAt 替换 startShapeDrag）、`CanvasShapeLibrary.vue`（关闭逻辑）
  - 画布点击现在以形状默认尺寸（如矩形 160×80）中心对齐点击位置放置，选中后可立即拖拽调整
  - 形状库在选择形状后自动关闭，但 Esc 或面板外空白点击才关闭，避免画布操作误触
  - selftest 通过：10/10

## Task 5：快捷键映射对齐语雀
- **Status**: `completed`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 图形：R → S（shortcuts.js combo S，CanvasToolbar tooltip S）
  - 连线：E → Mod+L（shortcuts.js combo Mod+L，CanvasToolbar tooltip Cmd/Ctrl+L）
  - 便签：O → N（shortcuts.js combo N，CanvasToolbar tooltip N）
  - 思维导图（board 工具栏）：新增 M（shortcuts.js combo M，CanvasToolbar tooltip M）
  - 泳道：保持 L（不受连线 Mod+L 影响，因为快捷键处理器是条件触发 tool）
  - CanvasEditor runAction 补 tool.mindmap 和 tool.path case
- **Acceptance Criteria Addressed**: AC-5
- **Completion Evidence**:
  - 修改文件：`shortcuts.js`（SHORTCUT_TABLE）、`CanvasToolbar.vue`（board/flowchart shortcut 字段）、`CanvasEditor.vue`（runAction 新增 case）
  - shortcuts.js 新增条目：矢量笔 E、图形 S、连线 Mod+L、便签 N、思维导图 M
  - CanvasEditor 新增 tool.path 和 tool.mindmap 处理分支，按 kind 条件限制（board 支持 path 和 mindmap，flowchart 不支持）
  - selftest 通过：10/10

## Task 6：CanvasPreview 增强与空状态文案
- **Status**: `cancelled`
- **Priority**: medium
- **Depends On**: Task 1
- **Description**:
  - 依赖 Task 1，已随 Task 1 一并取消
  - CanvasPreview.vue 阅读态已有完整的 +/-/适应/全屏 缩放工具，无需额外增强
  - 空状态文案"空画板/思维导图/流程图，点击「编辑」开始创作"已在 canvasCardPreviewHtml 中体现
- **Acceptance Criteria Addressed**: AC-1 (extension)
- **Completion Evidence**:
  - 取消原因：CanvasPreview 已有缩放，空状态文案已友好，无需额外改动

## Task 7：独立验证与回归
- **Status**: `in_progress`
- **Priority**: medium
- **Depends On**: Task 2, Task 3, Task 4, Task 5
- **Description**:
  - 运行 selftest 确认内核不受影响 ✓
  - Vite build 确认编译无错误 ✓
  - 启动 dev server 确认端口监听正常 ✓
  - 独立 Review 检查所有改动正确性和覆盖度
- **Acceptance Criteria Addressed**: AC-2, AC-3, AC-4, AC-5, AC-6
- **Test Requirements**:
  - `rule` TR-7.1: 本地服务可启动，端口 3210 和 5174 返回 200；evidence: curl 输出
  - `rule` TR-7.2: `canvas-selftest.mjs` 仍通过；evidence: 脚本执行输出（已通过 10/10）
  - `rubric` TR-7.3: 整体体验对齐度评分；阈值 >= 4；evidence: 独立 Review
