# 语雀画布三件套功能差距分析

> 分析对象：`ns-board` / `ns-mindmap` / `ns-flowchart` 三类画布。
> 方法：只读源码逐项核对，标「有」的项均可定位到文件与函数；未在代码中确认的语雀能力标注「待确认」。
> 结论口径：**「有」= 可完整操作；「部分」= 可操作但能力受限；「无」= 代码中无入口或仅有数据结构。**

## 0. 结论摘要

- 三件套的**主干流程已经打通**：插入 → 全屏编辑 → 保存回写 → 卡片预览 → 阅读态 SVG，形状放置、默认模板、双击文本编辑、连线创建均已实现，不再是缺口。
- 真正的差距集中在**「画得精」和「改得动」**：连线几何不可编辑、长文本溢出节点、形状库规模小、多选无法整体缩放、模板入口缺失。
- 分级结果：**P0 2 项、P1 7 项、P2 6 项**。
- 已具备但容易误判为缺失的能力：撤销重做（80 步快照）、右键菜单、对齐/分布、智能参考线、编组、跨画布复制粘贴、导出 SVG/PNG、导图折叠与拖拽换父级。

## 1. 实现地图

| 层 | 关键文件 | 职责 |
| --- | --- | --- |
| 编辑器壳 | `frontend/src/components/canvas/CanvasEditor.vue` | 工具、选中、拖拽、缩放旋转、连线、文本、历史、导出、保存 |
| 工具条 | `frontend/src/components/canvas/CanvasToolbar.vue` | 按 `board/flowchart/mindmap` 输出 `TOOLBARS` |
| 舞台 | `frontend/src/components/canvas/CanvasStage.vue` | SVG 渲染、命中测试、选择框、参考线、旋转把手、文本浮层、折叠徽标 |
| 形状库 | `frontend/src/components/canvas/CanvasShapeLibrary.vue` + `utils/canvas/shapes.js` | 分组形状面板与尺寸定义 |
| 属性面板 | `frontend/src/components/canvas/CanvasPropertyPanel.vue` | 样式 / 页面 / 主题三页签 |
| 数据与渲染 | `utils/canvas/schema.js`、`scene.js`、`route.js`、`render.js`、`text.js` | 文档校验、场景变更、连线路由、SVG 生成、文本度量 |
| 模板 | `utils/canvas/templates.js`、`CanvasTemplatePicker.vue` | 每类 5 个模板 |
| 正文卡片 | `MarkdownEditor.vue` 的 `decorateCodeBlocks` / `openCanvasCard` | 卡片装饰、编辑入口、源码切换、删除 |
| 阅读态 | `utils/canvas/integration.js`、`MarkdownPreview.vue`、`CanvasPreview.vue` | 围栏渲染、适应/全屏、灯箱 |

## 2. 编辑器内交互对照

| 能力项 | 语雀表现 | 当前实现 | 差距说明 |
| --- | --- | --- | --- |
| 工具条与工具切换 | 浮动工具条，按画板/流程图/导图切换工具组 | **有**：`CanvasToolbar.vue` 的 `TOOLBARS`，`CanvasEditor.setTool` | 工具数量精简，无「更多工具」折叠与自定义 |
| 形状库规模 | 基础图形、流程图、Smart、UML、ER 五页签 | **已对齐**：直接采用语雀原版目录与图标，基础图形 22 / 流程图 28 / Smart 4 / UML 30 / ER 9，共 93 个图形；图标取自语雀 32×32 原版路径，节点轮廓也按语雀 outline/scene 数据绘制 | 组织架构、云与网络图标在语雀中同样位于这五个页签之外，暂不额外扩展 |
| 形状放置 | 单击或拖拽放置，可连续放置 | **有**：`placeShapeAt`，放置一次后自动回到选择工具 | 不支持连续放置，批量画图需反复选形状 |
| 拖拽移动 | 自由拖动、多选整体移动 | **有**：`applyMove`，锁定节点跳过 | 无 |
| 单节点缩放 | 八向把手、Shift 等比 | **有**：`startResize`、`CanvasStage` 把手 | 仅单选节点出现把手，多选无整体缩放 |
| 旋转 | 旋转把手、角度吸附/输入 | **有**：`startRotate`、`CanvasStage.rotateHandle` | 无 15° 角度吸附，精确角度需靠手感 |
| 多选与框选 | Shift 点选、空白拖框选 | **有**：`startMarquee` 的 `additive`、Shift 点选 | 无「同类型批量选择」等进阶选择 |
| 多选整体缩放 | 可拖角整体放大缩小 | **无**：`startResize` 只取 `selection[0]` | 多选只能移动/对齐/分布，无法整体缩放 |
| 对齐与分布 | 左/中/右、上/中/下、水平/垂直分布 | **有**：`alignSelection`、`distributeSelection`、`matchSelectionSize` | 无「等间距数值化」提示 |
| 智能参考线与吸附 | 对齐辅助线、网格吸附 | **有**：`geometry.computeSnap`、`CanvasStage.guideLines`、`GRID_SIZE=8` | 仅节点边缘/中心对齐，无等间距提示线 |
| 连线创建 | 从锚点拖出，落到目标节点 | **有**：`startConnect`/`finishConnect`，8 向锚点 `NODE_ANCHORS` | 目标锚点固定为 `auto` |
| 连线锚点重连 | 拖动端点换节点或换锚点 | **无**：创建后无端点拖拽逻辑 | 改错只能删除重建 |
| 连线拐点编辑 | 拖动折点调整走线 | **无**：`schema.js`/`route.js` 支持 `waypoints`，但全仓库无写入口 | 复杂回环/避让无法手工调整，流程图尤受影响 |
| 连线样式 | 直线/折线/曲线、箭头、线宽、虚线、标签 | **有**：属性面板连线页、右键 `edge-type-*`、`route.js` | 无「连线动画/流向标记」 |
| 连线标签就地编辑 | 双击连线直接输入 | **无**：仅属性面板输入框 | 加标签需切到右侧面板，打断画图节奏 |
| 文本放置与编辑 | 单击建文本、双击改文本 | **有**：`createTextAt`、`onDblClick`、`startTextEdit`、`CanvasStage` 文本浮层 | 无 |
| 文本样式 | 字体、字号、颜色、加粗、斜体、对齐 | **部分**：面板支持 `fontSize`/`fontWeight`/`fontStyle`/`color`/`align`/`valign` | 无字体族、行高、字间距、局部富文本、项目符号 |
| 文本换行 | 按节点宽度自动换行 | **有**：`text.js` 的 `splitTextLines`（CJK 与英文分词） | 换行宽度为估算值，与真实字体渲染有偏差 |
| 文本自适应尺寸 | 节点随内容增高/收缩 | **无**：`textLinesHeight` 只算高度，无回写 `node.h` 的逻辑 | 多行文本会溢出形状并压住相邻元素（P0） |
| 图层顺序 | 置顶/置底/上移/下移、图层面板 | **有**：`bringToFront`/`sendToBack`、属性面板图层页 | 图层列表不支持拖拽排序 |
| 编组/解组 | 多选编组、整体移动缩放 | **部分**：`groupSelection`/`ungroup`，组内节点随组移动 | 组不可整体缩放，组内编辑需先解组 |
| 复制/剪切/粘贴 | 画布内与跨画布 | **有**：`clipboard.js`，系统剪贴板 JSON 兜底，`Cmd+D` 副本 | 跨画布依赖系统剪贴板权限，失败时仅提示 |
| 撤销/重做 | 全操作可撤销 | **有**：`history.js` 快照（上限 80），顶部按钮与 `Cmd+Z` | 连续调色/拖滑块会生成多步快照，粒度偏细 |
| 快捷键 | 完整键位表 | **有**：`shortcuts.js` 33 条 + 空格平移 + Cmd 滚轮缩放 + 导图专用键 | 无自定义键位 |
| 右键菜单 | 画布/节点/连线分场景菜单 | **有**：`CanvasContextMenu`，`buildMenuItems`/`buildMindMenuItems` | 菜单项少于语雀（无「替换形状」「批量连线样式」） |
| 网格与背景 | 网格、背景色、主题 | **部分**：属性面板「页面」可切点阵网格与背景色 | 画板/流程图无主题切换，`BOARD_THEME` 仅按明暗自动取色 |
| 缩放与适应 | 缩放百分比、适应画布、快捷键 | **有**：`fit`/`zoomIn`/`zoomOut`/`zoomReset`，未手动缩放时自动适应 | 视口（`doc.viewport`）未持久化，重开回到自适应 |
| 导出 | 图片、SVG、复制图片 | **有**：`export.js` 的 SVG、PNG 1x/2x/3x、复制 PNG、复制 JSON | 无 PDF/带背景透明选项 |
| 自动布局/一键整理 | 流程图/画板可自动排布 | **部分**：导图有 `layout` 方向与紧凑度；画板/流程图无整理 | 手绘后布局凌乱只能手工挪 |
| 泳道 | 插入泳道、节点归属、泳道标题 | **部分**：`addLane` + `assignLaneMembership`，移动/缩放后自动归属 | 无泳道标题编辑、无横纵嵌套 |
| 便签/贴纸/图片 | 便签、图标素材、上传图片 | **有**：`sticky` 节点、20 个 emoji 贴纸、上传/拖放/粘贴图片 | 贴纸仅 emoji，无矢量图标库 |
| 手绘与橡皮 | 自由画笔、矢量笔、橡皮擦 | **部分**：画板有 `pen`/`path`；`eraseAt` 仅删手绘且无工具栏入口 | 橡皮擦实际不可达，且不能擦除形状/连线 |
| 模板库 | 多套模板、随时更换 | **部分**：`templates.js` 每类 5 个；入口仅画板工具条 `templates` | 流程图/思维导图编辑器内无法打开模板库 |
| 导图节点操作 | Tab 子节点、Enter 同级、拖拽换父级、折叠 | **有**：`onMindKeyDown`、`moveMindNode`、折叠徽标、大纲/搜索/导入大纲 | 导图节点只能单选，无节点多选 |
| 导图节点自由定位 | 可拖到任意位置/浮动主题 | **无**：`layout.js` 自动布局，节点坐标不落库 | 不适合做自由排布的导图 |
| 导图关联线/概要/边界 | 关联线、概要、边界（具体形态待确认） | **无** | 复杂知识结构表达受限 |
| 内嵌思维导图 | 画板内嵌导图节点 | **有**：画板 `mindmap` 工具，`openMindEditor` 编辑子树 | 无 |
| 导出大纲 | 导图转 Markdown 大纲 | **有**：`mindmapToOutline`、`handleExport('copy-markdown')` | 无 |

## 3. 正文卡片外观

| 能力项 | 语雀表现 | 当前实现 | 差距说明 |
| --- | --- | --- | --- |
| 类型图标与名称 | 卡片头显示画布类型/名称 | **部分**：`MarkdownEditor.decorateCodeBlocks` 注入 `ns-canvas-title`，图标与颜色取 `CANVAS_LANGUAGES` | 只显示类型名，不显示 `doc.title` 自定义标题 |
| 卡片工具条 | hover 出现编辑/源码/全屏/删除 | **有**：编辑、源码、全屏、删除四个按钮；常驻标题栏而非 hover | 交互可用，但与语雀的悬浮式工具条观感不同 |
| 预览尺寸与留白 | 自适应高度、可调高度 | **部分**：卡片 `min-height:320px`，预览 `min-height:260px`、`max-height:520px`、内边距 16px | 高度不可拖拽调整，超长画布被压缩 |
| 预览清晰度 | 矢量、可读字号 | **部分**：`svg { width:100%; max-height:520px }` | 超宽画布整体缩小后文字不可读，卡片内无缩放 |
| 双击打开编辑器 | 双击进入编辑 | **有**：`preview-panel` 的 `dblclick` → `openCanvasCard` | 无 |
| 源码切换 | 展开/收起 JSON 源码 | **有**：`ns-canvas-show-source`，源码区 `max-height:320px` | 无只读/格式化视图 |
| 全屏查看 | 卡片全屏 | **有**：`decorateCodeBlocks` 注入 `ns-code-fullscreen` → `toggleCodeFullscreenAt` | 全屏是卡片放大，非编辑模式 |
| 删除 | 删除并确认 | **有**：`deleteCanvasCard` + `ElMessageBox.confirm`，可撤销 | 无 |
| 空/错误态 | 空画布提示、解析失败提示 | **有**：`ns-canvas-card-empty`、`ns-canvas-card-error` | 无 |
| 卡片内缩放 | 滚轮/按钮缩放预览 | **无** | 只能全屏后在 `CanvasPreview` 内缩放 |
| 卡片主题适配 | 深色模式跟随 | **有**：`html.dark` 下卡片、工具条、源码区均有覆盖样式 | 无 |

## 4. 阅读态

| 能力项 | 语雀表现 | 当前实现 | 差距说明 |
| --- | --- | --- | --- |
| SVG 保真度 | 形状、连线、文本、图片一致 | **部分**：`render.js` 覆盖形状/连线/泳道/便签/图片/导图；文本用 `measureText` 估算 | 字体族、局部富文本、真实字形宽度与编辑器有细微差异 |
| 内联适应/全屏 | 卡片上直接适应、全屏 | **有**：`canvasFencePlugin` 输出 `data-canvas-action="fit/fullscreen"`，`MarkdownPreview` 处理 | 无 |
| 点击放大 | 点击画布开大图 | **有**：`openCanvasLightbox` + `CanvasPreview`（按钮/滚轮缩放、适应） | 灯箱无拖拽平移，仅滚动容器 |
| 深色模式 | 跟随主题重绘 | **有**：`refreshCanvasBlocks(document, isDark)`，`renderCanvasSvg({dark})` | 无 |
| 空画布提示 | 提示回编辑器创作 | **有**：`integration.js` 的 `is-empty` 分支 | 无 |
| 链接跳转 | 节点链接可点击 | **无**：`node.link` 只存储，`render.js` 不输出 `<a>` | 导图/节点链接在阅读态无效 |
| 图片交互 | 点击图片放大 | **无**：图片以 `<image>` 嵌入，无点击事件 | 大图不可查看原图 |
| 移动端 | 手势缩放、自适应 | **部分**：`CanvasPreview` 仅按钮/滚轮缩放，无捏合与拖拽平移 | 触屏体验受限 |
| 阅读态编辑入口 | 通常需回编辑器 | **无**（符合阅读态定位） | 不算差距 |

## 5. P0：核心创作流程受阻

### P0-1 连线几何不可编辑（拐点 / 端点重连 / 标签就地编辑）

- **现状**：`finishConnect` 只能新建连线；`route.js` 已支持 `edge.waypoints`，`schema.js` 也已校验 `waypoints`，但全仓库没有任何写入 UI；连线标签只能去属性面板输入。
- **影响**：流程图分支回环、跨泳道走线、避让节点都无法手工调整；画错一条线只能删除重画，明显打断创作。
- **建议实现要点**：
  1. 选中连线时在 `CanvasStage` 叠加拐点/端点把手，拖拽写回 `edge.waypoints` 与 `to.anchor`。
  2. 双击连线复用 `ns-canvas-text-editor` 浮层编辑标签，提交走 `onPatchEdge`。
  3. 拐点拖动时对相邻线段做正交约束，保持 90° 折线；曲线类型按 waypoints 分段生成。
  4. 复制粘贴、撤销、导出需完整携带 `waypoints`。
- **涉及文件**：`CanvasEditor.vue`（pointer 处理、`selectedEdges`、`onPatchEdge`）、`CanvasStage.vue`（把手层）、`route.js`、`scene.js`、`CanvasPropertyPanel.vue`（标签同步）。

### P0-2 文本排版不自适应，长文本溢出节点

- **现状**：`text.js` 的 `splitTextLines` 按宽度换行，`textLinesHeight` 能算总高，但 `onTextCommit` 只写 `node.text`，不回写高度；`render.js` 仍按原 `node.h` 垂直居中排布。
- **影响**：输入两到三行就会超出形状边界，压住相邻节点或泳道，导出与阅读态同样错位，文本创作结果不可信。
- **建议实现要点**：
  1. 提交文本后按「行数 × 字号 × 1.4 + 内边距」计算最小高度并写回 `node.h`（形状保留最小尺寸）。
  2. 超出最大高度时提供「缩小字号 / 省略号 / 允许溢出」策略，避免无限拉高。
  3. 编辑浮层尺寸与节点同步，输入时实时预览高度。
  4. 导图节点已有自动尺寸，仅需复用同一套度量函数。
- **涉及文件**：`text.js`、`render.js`、`CanvasEditor.vue`（`onTextCommit`、`startTextEdit`）、`CanvasPropertyPanel.vue`（尺寸输入联动）。

## 6. P1：效率与观感

1. **形状库扩容与检索**：补充 UML/BPMN、组织架构、云/网络图标，形状面板加分组折叠、搜索、最近使用（`shapes.js`、`CanvasShapeLibrary.vue`）。
2. **多选整体缩放**：`startResize` 支持多选包围盒，Shift 等比，并联动属性面板宽高（`CanvasEditor.vue`、`geometry.js`）。
3. **模板入口补齐**：流程图/思维导图工具条增加「素材模板」，卡片工具条也可换模板（`CanvasToolbar.vue`、`CanvasEditor.onTemplateAction`、`MarkdownEditor.decorateCodeBlocks`）。
4. **卡片显示自定义标题 + 内联缩放**：卡片头读取 `doc.title`，预览区加缩放/适应控件（`MarkdownEditor.vue`、`CanvasPreview.vue`）。
5. **画板/流程图一键整理**：复用 `layout.js` 思路做网格/层次排布，对选中节点或全画布生效（新增布局函数 + 右键菜单入口）。
6. **文本内联格式**：字体族、局部加粗、项目符号，编辑浮层加浮动格式条（`text.js`、`render.js`、`CanvasStage.vue`）。
7. **阅读态可点击元素**：节点链接输出 `<a>`，图片支持点击查看原图（`render.js`、`MarkdownPreview.vue`、`CanvasPreview.vue`）。

## 7. P2：锦上添花

1. 橡皮擦入口与对象擦除（当前 `eraseAt` 只删手绘且无按钮）。
2. 画板/流程图主题切换（`BOARD_THEME` 已有明暗两套，可扩展为用户可选）。
3. 图层拖拽排序与画布内搜索定位。
4. 视口持久化（`doc.viewport` 已存在但编辑器未读写）。
5. 移动端手势：捏合缩放、双指平移、长按菜单。
6. 模板市场/自定义模板保存，PDF 导出与透明背景选项。

## 8. 待确认项

- 语雀导图的「关联线 / 概要 / 边界」具体形态与是否属于基础能力。
- 语雀画板是否提供「节点右键快速添加相连形状」；当前实现无此入口。
- 语雀连线的自动避让与「正交吸附」细节，需以实际产品验证后再对齐。
