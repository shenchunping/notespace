# 画板单机能力对齐 Spec

## Why

画板的绘图、连线、图片、文本、形状库搜索等基础能力已经对齐语雀，但组织与展示层仍有明显缺口：没有分区容器、图层面板是扁平列表、背景/网格/吸附设置过少、形状分类不全、便签与文本细节不足、不能导出 PDF、没有演示模式。这些都属于单机能力，不依赖多人协作即可补齐。

## What Changes

- **分区容器**：新增 `section` 节点，支持标题、边框色、子节点归属、整体移动、图层树展示。
- **图层树**：图层面板支持嵌套展开/折叠、拖拽排序与换父级、多选批量显隐/锁定/删除、双击重命名。
- **背景与吸附**：扩展 `doc.background`，支持点阵/线格/无网格、网格颜色、背景预设、吸附开关。
- **形状分类**：扩充形状库分类与核心 stencil：容器、UML 时序图、UML 状态图、数据流图、其他。
- **内容细节**：便签增加预设色板与 S/M/L 尺寸；文本增加高亮与行高。
- **PDF 导出**：支持整块画板与选中区域导出 PDF，优先使用浏览器打印，避免新增依赖。
- **演示模式**：基于分区生成演示页；支持全屏、方向键翻页、激光笔、计时器与 Esc 退出。
- 不改变现有文档必填字段；新增字段均可缺省，旧文档正常打开。
- **不在本 spec 范围**：多人实时协作、评论/@提及、图片批注、文档层多画板集成、模板/贴纸内容库扩充、连线箭头微调。

## Impact

- Affected specs：画板结构、图层管理、画布设置、形状库、导出、演示。
- Affected code：
  - `frontend/src/components/canvas/CanvasEditor.vue`
  - `frontend/src/components/canvas/CanvasStage.vue`
  - `frontend/src/components/canvas/CanvasPropertyPanel.vue`
  - `frontend/src/components/canvas/CanvasToolbar.vue`
  - `frontend/src/components/canvas/CanvasShapeLibrary.vue`
  - `frontend/src/utils/canvas/schema.js`
  - `frontend/src/utils/canvas/scene.js`
  - `frontend/src/utils/canvas/render.js`
  - `frontend/src/utils/canvas/shapes.js`
  - `frontend/src/utils/canvas/yuque-shapes.js`
  - `frontend/src/utils/canvas/toolbar.js`
  - `frontend/src/utils/canvas/text.js`
  - 新增可能出现：`CanvasLayerPanel.vue`、`CanvasPresentation.vue`

## ADDED Requirements

### Requirement: 分区容器
系统 SHALL 提供带标题的分区节点，用于把画板划分为多个区域。

#### Scenario: 创建并命名分区
- **WHEN** 用户选择「分区」工具并在画布上拖拽或点击
- **THEN** 创建一个置底的分区，标题可双击编辑，边框颜色可修改

#### Scenario: 分区移动
- **WHEN** 用户拖动分区
- **THEN** 归属该分区的子节点随分区一起移动；缩放分区不改变子节点尺寸

### Requirement: 图层树管理
系统 SHALL 在图层 Tab 中以树形展示分组、分区和普通节点，并支持拖拽与多选。

#### Scenario: 拖拽换层
- **WHEN** 用户把图层 A 拖到分组/分区 B 上
- **THEN** A 的 `parentId` 更新为 B，画布层级与图层面板同步

#### Scenario: 多选图层
- **WHEN** 用户按住 Shift 选择多个图层并点击隐藏
- **THEN** 所有选中图层隐藏，单次撤销可恢复

#### Scenario: 重命名
- **WHEN** 用户双击图层名称并输入新名称
- **THEN** 节点名称更新，保存刷新后保留

### Requirement: 画布背景与吸附设置
系统 SHALL 支持点阵、线格、无网格三种背景，并可配置网格颜色与吸附开关。

#### Scenario: 切换网格
- **WHEN** 用户在页面设置中把网格从点阵切换为线格
- **THEN** 画布与导出都显示线格，背景色不变

#### Scenario: 关闭吸附
- **WHEN** 用户关闭「吸附到网格」后拖动节点
- **THEN** 节点不再吸附到网格，但仍保留对象间对齐参考线

### Requirement: 形状分类扩充
系统 SHALL 在形状库中增加容器、UML 时序图、UML 状态图、数据流图、其他分类，并至少提供每类核心形状。

#### Scenario: 插入时序图形状
- **WHEN** 用户打开形状库并切换到「UML 时序图」
- **THEN** 可插入生命线、激活条、消息等核心形状，且能正常缩放、连线、导出

### Requirement: 便签预设
系统 SHALL 为便签提供预设色板与 S/M/L 尺寸。

#### Scenario: 一键换色
- **WHEN** 用户选中便签并点击预设色块
- **THEN** 便签填充色立即变化并提交一次历史

### Requirement: 文本高亮与行高
系统 SHALL 为文本和图形内文字提供高亮色与行高设置。

#### Scenario: 设置行高
- **WHEN** 用户把文本行高从 1.4 调为 1.8
- **THEN** 画布、预览、导出中的行距一致变化，节点高度按需增长

### Requirement: PDF 导出
系统 SHALL 支持把整块画板或选中区域导出为 PDF。

#### Scenario: 导出整个画板
- **WHEN** 用户选择「导出 PDF（整块）」
- **THEN** 浏览器生成包含全部内容的 PDF，矢量图形不糊、背景与网格按当前设置输出

### Requirement: 演示模式
系统 SHALL 提供单机演示模式，优先按分区顺序播放。

#### Scenario: 分区演示
- **WHEN** 用户点击「演示」并选择从第一个分区开始
- **THEN** 进入全屏，方向键切换分区，显示激光笔与计时器，Esc 退出

## MODIFIED Requirements

### Requirement: 节点与文档数据
节点类型 SHALL 新增 `section`；节点 SHALL 复用 `parentId` 表示分区/分组归属；`doc.background` SHALL 扩展为 `{ grid: 'dot' | 'line' | 'none', color, gridColor, snap }`。旧文档缺少字段时使用默认值。

### Requirement: 图层面板
图层 Tab SHALL 从扁平列表升级为树形列表，并保持现有显隐、锁定、层级调整能力。

### Requirement: 渲染与导出
画布、预览、SVG/PNG/PDF 导出 SHALL 使用同一套分区、背景、网格、文本行高与高亮渲染结果。

### Requirement: 工具条与快捷键
画板工具条 SHALL 增加「分区」与「演示」入口；现有工具 id、快捷键行为保持不变。

## REMOVED Requirements

无。
