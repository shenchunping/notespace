# 画布三件套交互补齐 Spec

## Why

画板、流程图、思维导图的主体交互已对齐语雀，但仍有若干「代码存在但入口缺失」和「图形级操作缺失」的问题：橡皮擦不可达、形状库不可搜索、图片无法主动替换/翻转、多选不能统一尺寸、泳道不能切换方向、Alt 拖拽不复制；进阶的圆角手柄、快速建图形、路径节点编辑、文本下划线、连线避障、导图概要/关系线仍未实现。用户需要这些功能才能在日常绘图时不再回到语雀。

## What Changes

- **P0 入口与小交互**：补橡皮擦入口；形状库搜索 + 最近使用；图片替换与填充方式；多选统一尺寸；泳道横纵切换；Alt 拖拽复制。
- **P1 图形级交互**：圆角矩形拖拽调圆角；悬停图形「+」快速创建并连线；图片翻转与裁剪；文本下划线/删除线/字体；矢量路径创建后编辑节点。
- **P2 完整度**：连线自动避障与跳线；思维导图概要、关系线；UML/ER 分栏文本。
- 已在上一轮完成、本 spec 不重复实现：导图节点 `Shift+Enter` 换行、导图自动编号、导图边界、节点图片上传、图标库扩充。
- 不改变现有文档数据结构中的必填字段；新增字段均可缺省，旧文档正常打开。

## Impact

- Affected specs：画布编辑交互、图形渲染、导出与预览、快捷键、属性面板。
- Affected code：
  - `frontend/src/components/canvas/CanvasEditor.vue`
  - `frontend/src/components/canvas/CanvasStage.vue`
  - `frontend/src/components/canvas/CanvasToolbar.vue`
  - `frontend/src/components/canvas/CanvasSelectionToolbar.vue`
  - `frontend/src/components/canvas/CanvasPropertyPanel.vue`
  - `frontend/src/components/canvas/CanvasShapeLibrary.vue`
  - `frontend/src/utils/canvas/toolbar.js`
  - `frontend/src/utils/canvas/shortcuts.js`
  - `frontend/src/utils/canvas/shapes.js`
  - `frontend/src/utils/canvas/schema.js`
  - `frontend/src/utils/canvas/render.js`
  - `frontend/src/utils/canvas/layout.js`
  - `frontend/src/utils/canvas/route.js`
  - `frontend/src/utils/canvas/geometry.js`

## ADDED Requirements

### Requirement: 橡皮擦工具
系统 SHALL 在画板工具条与快捷键中提供橡皮擦，并支持撤销。

#### Scenario: 擦除画笔
- **WHEN** 用户选择橡皮擦后按住并划过画笔/路径
- **THEN** 命中的笔画被删除，松手后一次提交历史，撤销可恢复

### Requirement: 形状库搜索与最近使用
系统 SHALL 在形状库提供按名称/关键词过滤的搜索框，并记录最近使用的 8 个形状。

#### Scenario: 搜索形状
- **WHEN** 用户输入「数据库」
- **THEN** 列表只显示名称或关键词匹配的形状，清空后恢复分类列表

#### Scenario: 最近使用
- **WHEN** 用户插入一个形状后再次打开形状库
- **THEN** 「最近使用」分组出现该形状，且最多保留 8 个

### Requirement: 图片替换与填充方式
系统 SHALL 在选中图片时提供显式「替换图片」按钮和 `cover / contain / stretch` 填充方式选择。

#### Scenario: 替换图片
- **WHEN** 用户选中图片并点击「替换图片」后选择本地文件
- **THEN** 原图片节点位置和尺寸不变，只替换图片内容，并提交一次历史

### Requirement: 多选统一尺寸
系统 SHALL 在多选浮条提供统一宽度、统一高度、统一宽高三个操作。

#### Scenario: 统一尺寸
- **WHEN** 用户选中两个以上尺寸不同的图形并点击「统一宽度」
- **THEN** 所有选中图形宽度变为其中最大（或基准）宽度，左边界保持对齐，单次撤销可还原

### Requirement: 泳道方向切换
系统 SHALL 在泳道属性面板提供横向/纵向切换。

#### Scenario: 切换泳道方向
- **WHEN** 用户把一个横向泳道的方向改为纵向
- **THEN** 标题条从顶部移到左侧，泳道边界和内部节点保持不变，保存后方向保留

### Requirement: Alt 拖拽复制
系统 SHALL 支持按住 Alt 拖拽节点或连线进行复制。

#### Scenario: 复制并拖动
- **WHEN** 用户按住 Alt 拖动一个图形
- **THEN** 原图形留在原位，拖出一个副本；松手后副本落在目标位置并选中，单次撤销可移除副本

### Requirement: 圆角拖拽手柄
系统 SHALL 对支持圆角的矩形类图形显示圆角手柄，并允许拖拽调整。

#### Scenario: 拖拽圆角
- **WHEN** 用户拖动矩形左上角内侧的圆角手柄
- **THEN** 圆角半径随拖动变化并限制在合理范围，松手后一次提交历史

### Requirement: 悬停快速创建
系统 SHALL 在悬停/选中图形时提供「+」快捷入口，点击后创建默认图形并用连线连接。

#### Scenario: 快速创建并连线
- **WHEN** 用户点击图形右侧的「+」
- **THEN** 在右侧偏移位置创建一个默认图形，并自动生成一条从原图形到新图形的连线，新图形处于选中态

### Requirement: 图片翻转与裁剪
系统 SHALL 支持图片水平/垂直翻转，并提供可视化裁剪。

#### Scenario: 翻转图片
- **WHEN** 用户点击「水平翻转」
- **THEN** 图片按水平镜像显示，节点位置和尺寸不变，导出结果一致

#### Scenario: 裁剪图片
- **WHEN** 用户打开裁剪并调整裁剪框后确认
- **THEN** 图片按裁剪框显示，裁剪参数保存在节点上，重新打开可继续调整

### Requirement: 文本样式扩展
系统 SHALL 为文本和图形内文字提供下划线、删除线、字体族设置。

#### Scenario: 设置下划线
- **WHEN** 用户选中文本节点并开启下划线
- **THEN** 画布、预览和导出中的文字都显示下划线，保存后保留

### Requirement: 路径节点编辑
系统 SHALL 允许选中已创建的画笔/路径后编辑其节点。

#### Scenario: 拖动路径节点
- **WHEN** 用户选中路径并拖动某个顶点
- **THEN** 路径形状随之更新，松手后一次提交历史；双击顶点可删除该点

### Requirement: 连线自动避障与跳线
系统 SHALL 让折线连线绕开图形包围盒，并在连线交叉处绘制跳线。

#### Scenario: 绕过图形
- **WHEN** 两个图形之间的直线路径会穿过第三个图形
- **THEN** 折线自动绕行，不覆盖第三个图形；交叉处显示跳线弧

### Requirement: 思维导图概要与关系线
系统 SHALL 支持为一段同级主题添加概要，并支持任意两个主题之间的关系线。

#### Scenario: 添加概要
- **WHEN** 用户选中多个同级主题并执行「添加概要」并输入文字
- **THEN** 这些主题右侧出现概要括号和概要节点，布局为概要预留空间，可编辑和删除

#### Scenario: 添加关系线
- **WHEN** 用户选中两个主题并执行「添加关系线」并输入标签
- **THEN** 两个主题之间出现带箭头的虚线关系线，标签可编辑，删除节点时关系线同步移除

### Requirement: UML/ER 分栏文本
系统 SHALL 支持在类图、接口、实体等分栏形状中按 `---` 分隔编辑多段文本，并按分栏区域渲染。

#### Scenario: 分栏显示
- **WHEN** 用户在 UML 类形状中输入 `类名\n---\n属性\n---\n方法`
- **THEN** 形状内按三个分栏区域显示文本，行高与分栏线随内容增长

## MODIFIED Requirements

### Requirement: 工具条与快捷键
工具条配置与快捷键表 SHALL 包含橡皮擦、快速创建、图片操作等新增入口，并保持现有工具 id 与行为不变。

### Requirement: 图形样式数据
节点样式 SHALL 新增可缺省字段：`imageFit`、`flipH`、`flipV`、`crop`、`underline`、`strikethrough`、`fontFamily`；思维导图文档 SHALL 新增 `summaries`、`relationships`。旧文档缺少这些字段时使用默认值，保存后不丢失。

### Requirement: 渲染与导出
SVG 渲染、画布预览、PNG/SVG 导出 SHALL 使用同一套新增样式与连线避障结果，不得出现画布与导出不一致。

## REMOVED Requirements

无。
