# Tasks

## 阶段一：画板结构

- [x] Task 1：分区容器
  - [x] SubTask 1.1：`schema.js` 增加 `section` 节点类型与规范化（`title/color/parentId`），旧文档兼容
  - [x] SubTask 1.2：画板工具条与 `toolbar.js` 增加「分区」，支持点击放置与拖拽尺寸
  - [x] SubTask 1.3：`render.js` 绘制置底分区：浅色底、边框、左上角标题；导出可隐藏边框
  - [x] SubTask 1.4：拖动分区时按 `parentId` 同步移动子节点；缩放不改变子节点尺寸
  - [x] SubTask 1.5：选中分区时属性面板可修改标题、颜色；双击标题进入文本编辑
  - [x] 验证：创建两个分区、放入图形、拖动分区子节点跟随、保存刷新后保留

- [x] Task 2：图层树管理
  - [x] SubTask 2.1：新增/改造图层列表为树形，按 `parentId` 组织分组、分区与普通节点，支持展开折叠
  - [x] SubTask 2.2：拖拽排序与换父级：拖到节点上放入容器，拖到间隙调整同级 `z` 顺序
  - [x] SubTask 2.3：Shift 多选图层，批量显隐、锁定、删除
  - [x] SubTask 2.4：双击图层名称重命名，写入节点 `name` 或回退 `text`，单次提交历史
  - [x] 验证：分组/分区嵌套展示、拖拽换层、批量隐藏、重命名、撤销均正常

- [x] Task 3：背景与吸附设置（可与 Task 1/2 并行）
  - [x] SubTask 3.1：`schema.js` 扩展 `background = { grid: 'dot'|'line'|'none', color, gridColor, snap }`，兼容旧 `grid: boolean`
  - [x] SubTask 3.2：`CanvasStage`/`render.js` 按 grid 类型绘制点阵、线格或不绘制；`gridColor` 生效
  - [x] SubTask 3.3：页面设置面板增加网格样式、网格颜色、背景预设、吸附开关
  - [x] SubTask 3.4：拖动/缩放读取 `background.snap`，关闭吸附后仍保留对象间对齐参考线
  - [x] 验证：三种网格切换、颜色与背景预设、吸附开关、导出结果一致

## 阶段二：内容与导出

- [x] Task 4：形状分类扩充（可与 Task 3 并行）
  - [x] SubTask 4.1：`yuque-shapes.js` 增加 `container`、`uml-sequence`、`uml-state`、`dfd`、`other` 分组与缩略图
  - [x] SubTask 4.2：补充每类核心形状：容器/分区框、生命线/激活条/消息、起始/结束/状态/分支、外部实体/处理/数据存储、备注/云
  - [x] SubTask 4.3：形状库分类 Tab 自动读取新分组；搜索与最近使用覆盖新形状
  - [x] SubTask 4.4：确认新形状可缩放、旋转、连线、导出，不破坏现有 stencil 渲染
  - [x] 验证：五个新分类可见，每类至少插入一个形状并连线导出

- [x] Task 5：便签预设与文本细节（可与 Task 4 并行）
  - [x] SubTask 5.1：便签选中时显示 6~8 个预设色块，点击写入 `style.fill` 并提交
  - [x] SubTask 5.2：便签 S/M/L 尺寸预设，更新 `w/h` 并保持中心点不变
  - [x] SubTask 5.3：schema 增加 `highlight`、`lineHeight`（默认透明/1.4），文本与导图节点兼容
  - [x] SubTask 5.4：属性面板增加高亮色与行高控件；`render.js` 绘制文字底色并按行高排版
  - [x] SubTask 5.5：`text.js`/`layout.js` 使用行高计算节点高度，编辑与提交后尺寸一致
  - [x] 验证：便签换色/改尺寸、文本行高与高亮在画布、预览、导出中一致

- [x] Task 6：PDF 导出（可与 Task 5 并行）
  - [x] SubTask 6.1：导出菜单增加「PDF（整块）」「PDF（选中）」
  - [x] SubTask 6.2：复用 SVG 渲染结果，在隐藏 iframe/新窗口打印为 PDF，不新增依赖
  - [x] SubTask 6.3：打印页尺寸按内容比例设置，包含背景、网格、分区与字体
  - [x] 验证：整块与选中导出均生成可打开 PDF，内容不裁切、矢量清晰

## 阶段三：演示

- [x] Task 7：演示模式（依赖 Task 1）
  - [x] SubTask 7.1：新增全屏演示容器，隐藏工具栏与属性面板，Esc 退出
  - [x] SubTask 7.2：按分区顺序生成演示页；无分区时按当前视口作为单页
  - [x] SubTask 7.3：方向键/点击左右区域翻页，显示页码与进度
  - [x] SubTask 7.4：激光笔轨迹层（数秒淡出）与计时器（开始/暂停/重置）
  - [x] SubTask 7.5：画板工具条增加「演示」入口，默认从第一个分区开始
  - [x] 验证：两个分区可前后翻页，激光笔与计时器可用，Esc 恢复正常编辑

## 阶段四：验证

- [x] Task 8：静态检查与回归
  - [x] SubTask 8.1：用 `@vue/compiler-sfc` 校验改动过的 `.vue`
  - [x] SubTask 8.2：用 `node --check` 校验改动过的 JS 工具文件
  - [x] SubTask 8.3：旧画板文档打开、编辑、保存正常；分区/图层/背景新字段缺省兼容
  - [x] SubTask 8.4：按 `checklist.md` 逐项核对并补齐遗漏
  - [x] 验证：画布、预览、SVG/PNG/PDF 导出一致；新增操作均可撤销

# Task Dependencies

- Task 1 是 Task 2 与 Task 7 的前置。
- Task 2 依赖 Task 1 的 `section` 与 `parentId` 归属规则。
- Task 3、Task 4、Task 5、Task 6 相互独立，可与 Task 1/2 并行。
- Task 7 依赖 Task 1 的分区作为演示页来源。
- Task 8 依赖 Task 1–7 完成。
