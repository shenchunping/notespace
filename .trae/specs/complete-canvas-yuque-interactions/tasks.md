# Tasks

## 阶段一：P0 入口与小交互

- [x] Task 1：补全橡皮擦入口
  - [x] SubTask 1.1：在 `toolbar.js` 的画板工具组加入 `eraser`，选择后光标与提示切换
  - [x] SubTask 1.2：在 `shortcuts.js` 与快捷键说明中加入 `E` 切换橡皮擦
  - [x] SubTask 1.3：确认 `eraseAt` 命中画笔/路径后删除，松手一次 `commit`，撤销可恢复
  - [x] 验证：画笔涂抹后擦除、切回选择工具、撤销恢复

- [x] Task 2：形状库搜索与最近使用
  - [x] SubTask 2.1：`CanvasShapeLibrary.vue` 增加搜索框，按名称与关键词过滤，空结果提示
  - [x] SubTask 2.2：插入形状时记录到 `localStorage` 最近使用（最多 8 个）
  - [x] SubTask 2.3：形状库顶部增加「最近使用」分组，去重并按最近顺序排列
  - [x] 验证：搜索「数据库」只显示匹配项；插入后最近分组出现该形状

- [x] Task 3：图片替换与填充方式
  - [x] SubTask 3.1：属性面板选中图片时增加「替换图片」按钮与隐藏文件输入
  - [x] SubTask 3.2：替换时复用 `requestInsertImage`/Data URL 流程，只更新图片内容，保持节点尺寸
  - [x] SubTask 3.3：增加 `imageFit` 选择（cover / contain / stretch），render 与导出同步
  - [x] 验证：替换后位置尺寸不变；切换填充方式画布与导出一致；单次撤销可还原

- [x] Task 4：多选统一尺寸
  - [x] SubTask 4.1：`CanvasSelectionToolbar.vue` 增加统一宽度、统一高度、统一宽高三键
  - [x] SubTask 4.2：复用 `CanvasEditor` 的 `match-size` 分支，补齐基准值与边界对齐逻辑
  - [x] SubTask 4.3：按钮仅在选中 ≥2 个可缩放图形时显示
  - [x] 验证：多选不同尺寸图形执行统一宽度，左边界对齐且一次撤销可还原

- [x] Task 5：泳道方向切换
  - [x] SubTask 5.1：泳道属性面板增加「方向：横向 / 纵向」选择
  - [x] SubTask 5.2：切换时更新 `orientation` 与 `shape`（laneH/laneV），保持 `x/y/w/h`
  - [x] SubTask 5.3：标题条命中区域与文本编辑浮框跟随方向
  - [x] 验证：横向切纵向后标题条移到左侧，内部节点位置不变，保存刷新后保持

- [x] Task 6：Alt 拖拽复制
  - [x] SubTask 6.1：`onSelectDown` 检测 `altKey`，复制选中节点/连线为临时副本并进入拖动
  - [x] SubTask 6.2：拖动结束提交一次历史，副本保持选中，原对象留在原位
  - [x] SubTask 6.3：连线复制时同步复制 `waypoints` 与 `label`
  - [x] 验证：Alt 拖拽图形生成副本；撤销后副本消失

## 阶段二：P1 图形级交互

- [x] Task 7：圆角拖拽手柄
  - [x] SubTask 7.1：`CanvasStage` 对支持圆角的矩形在左上角内侧绘制手柄
  - [x] SubTask 7.2：命中手柄进入 `radius` 拖拽，半径限制在 `0 ~ min(w,h)/2`
  - [x] SubTask 7.3：松手一次提交历史，属性面板数值同步
  - [x] 验证：拖动圆角手柄，形状与面板数值实时变化，撤销可还原

- [x] Task 8：悬停快速创建并连线
  - [x] SubTask 8.1：悬停/选中图形时在右侧显示「+」按钮，避开连接锚点
  - [x] SubTask 8.2：点击后按默认尺寸在右侧偏移位置创建默认图形
  - [x] SubTask 8.3：自动创建从原图形到新图形的连线并选中新图形，单次历史可撤销
  - [x] 验证：点击「+」新增图形与连线；原图形位置不变

- [x] Task 9：图片翻转与裁剪（依赖 Task 3）
  - [x] SubTask 9.1：样式增加 `flipH/flipV`，render 与导出应用镜像变换
  - [x] SubTask 9.2：属性面板增加水平/垂直翻转按钮
  - [x] SubTask 9.3：实现裁剪浮层：拖拽裁剪框、确认/取消，`crop` 参数持久化并在渲染中生效
  - [x] 验证：翻转后导出方向一致；裁剪后重新打开可继续调整

- [x] Task 10：文本样式扩展
  - [x] SubTask 10.1：schema 增加 `underline`、`strikethrough`、`fontFamily` 默认值
  - [x] SubTask 10.2：属性面板增加下划线、删除线、字体选择
  - [x] SubTask 10.3：`render.js` 输出 `text-decoration` 与 `font-family`，`text.js` 测量使用同一字体
  - [x] 验证：画布、预览、导出三处样式一致，保存刷新后保留

- [x] Task 11：路径节点编辑
  - [x] SubTask 11.1：选中 `pen/path` 节点时显示所有顶点手柄
  - [x] SubTask 11.2：拖拽顶点更新路径点并实时重绘，松手一次提交
  - [x] SubTask 11.3：双击顶点删除，双击线段新增顶点（保持最小点数）
  - [x] 验证：拖动顶点、删除/新增后撤销均正常

## 阶段三：P2 完整度

- [x] Task 12：连线自动避障与跳线
  - [x] SubTask 12.1：`route.js` 折线路由避让中间图形包围盒（含安全间距）
  - [x] SubTask 12.2：交叉线段渲染跳线弧，导出保持
  - [x] SubTask 12.3：避障失败时回退现有路径，不影响已有文档
  - [x] 验证：三图形场景连线绕行；交叉处出现跳线；旧文档打开正常

- [x] Task 13：思维导图概要与关系线
  - [x] SubTask 13.1：schema 增加 `summaries`、`relationships` 并向后兼容
  - [x] SubTask 13.2：选中同级主题添加概要，布局为概要预留空间，渲染括号 + 概要节点，支持编辑/删除
  - [x] SubTask 13.3：选中两个主题添加关系线，渲染带箭头虚线 + 标签，支持编辑/删除
  - [x] SubTask 13.4：删除节点时同步清理关联概要/关系线，导出包含新元素
  - [x] 验证：概要随布局移动；关系线连接正确；保存刷新后保留

- [x] Task 14：UML/ER 分栏文本
  - [x] SubTask 14.1：识别 `---` 分隔的多段文本，按形状分栏区域分配行高
  - [x] SubTask 14.2：类/接口/实体形状内绘制分栏线与各段文字，高度随内容增长
  - [x] SubTask 14.3：编辑框保留原始 `---` 文本，避免保存时丢失分隔
  - [x] 验证：输入三段文本后分栏显示，保存刷新与导出一致

## 阶段四：验证

- [x] Task 15：静态检查与回归
  - [x] SubTask 15.1：用 `@vue/compiler-sfc` 校验改动过的 `.vue` 文件
  - [x] SubTask 15.2：用 `node --check` 校验改动过的 JS 工具文件
  - [x] SubTask 15.3：按 `checklist.md` 逐项核对，补齐遗漏
  - [x] 验证：新增功能均可撤销；旧文档打开不报错；画布、预览、导出一致

# Task Dependencies

- Task 1、2、4、5、6 相互独立，可并行；Task 3 与 Task 5 无依赖，也可并行。
- Task 9 依赖 Task 3 的图片替换与 `imageFit`。
- Task 8 依赖 Task 7 的手柄命中机制（可复用屏幕坐标判定）。
- Task 12 独立于 P0/P1，但建议在 Task 15 前完成。
- Task 13 依赖 `layout.js`/`render.js` 现有导图结构。
- Task 14 依赖 `render.js` 的形状文本渲染。
- Task 15 依赖 Task 1–14 完成。
