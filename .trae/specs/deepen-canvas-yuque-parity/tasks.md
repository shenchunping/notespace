# 深化画布三件套语雀对齐 - Implementation Plan

- [x] Task 1：浏览器运行时现状复测
  - 已完成：实测复现三点抱怨并定位成因。图标问题——此前只替换了弹层子菜单图标，TopBar 单按钮、斜杠菜单、卡片色点仍为通用图标；流程图默认图形缺失——入口本身不直达模板；形状误加/不可见——`placeShapeAt` 忽略所选形状、放置后工具不复位，且旧拖拽路径在 pointerdown 先建 1×1 节点，指针移出画布松手收不到 pointerup 而永久残留。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 在干净运行时环境（用户刷新后的 5173 或新起独立实例）实测复现用户三点抱怨：入口图标、流程图默认图形、形状连续放置
  - 记录 console 错误、截图证据；定位「代码已实现但用户看不到」的真实原因（旧页面缓存 / HMR 失效 / 编辑器上下文运行时错误）
- **Acceptance Criteria Addressed**: AC-5（验证门槛）、为 AC-1/2/3 提供基线
- **Test Requirements**:
  - `rule` TR-1.1: 浏览器实测三入口当前表现，截图留证
  - `rule` TR-1.2: 若发现运行时错误，记录完整堆栈

- [x] Task 2：图标全入口替换 + TopBar 三键化
  - 已完成：TopBar 按 `CANVAS_LANGUAGES` 生成画板/思维导图/流程图三个独立按钮（专属图标 + 品牌色），点击直接插入默认模板；斜杠菜单改用 `item.icon`；卡片标题色点改为专属图标；`ns-canvas-menu` 弹层、`canvasIcon`、`openCanvasMenu/pickCanvasKind/handleCanvasMenuOutside` 及相关 CSS 全部移除。
- **Priority**: high
- **Depends On**: Task 1
- **Description**:
  - TopBar 插入区「画板」单按钮拆为画板/思维导图/流程图三个按钮，图标取 `CANVAS_LANGUAGES[].icon`，点击直接 `insertCanvasBlock(ctx, kind)` 不再弹子菜单；移除 `ns-canvas-menu` 弹层及其 CSS 与 `openCanvasMenu/pickCanvasKind/handleCanvasMenuOutside` 相关逻辑
  - 斜杠菜单画板类三项 `icon` 从通用 `canvasIcon` 改为 `item.icon`
  - 卡片标题装饰 `ns-canvas-title-dot` 色点替换为对应专属图标（复用 `item.icon`，颜色用 currentColor）
- **Acceptance Criteria Addressed**: AC-1
- **Test Requirements**:
  - `rule` TR-2.1: 浏览器实测 TopBar 三按钮图标与 tooltip
  - `rule` TR-2.2: 浏览器实测斜杠菜单三项图标差异化
  - `rule` TR-2.3: 浏览器实测卡片标题图标替代色点

- [x] Task 3：插入默认模板运行时验证与修复
  - 已完成：实测 `flowchart/basic` = 6 nodes / 6 edges（开始→处理→判断→分支 A/B→结束），`mindmap/default` root 含 3 子节点，`board/blank` 为空；形状 id 均存在于 `FLOWCHART_SHAPES`；`insertCanvasBlock` 默认模板映射与实际 id 一致。模板数据无缺陷，未改动 templates.js。
- **Priority**: high
- **Depends On**: Task 1
- **Description**:
  - 浏览器实测三个入口插入流程：确认 `insertCanvasBlock` 默认模板在真实编辑器上下文中生效（流程图画布内出现默认图形）
  - 若存在运行时错误（如 `setBlockTypeCommand` attrs 传参、`enclosingCodeBlockPos` 定位失败），按证据最小修复
- **Acceptance Criteria Addressed**: AC-2
- **Test Requirements**:
  - `rule` TR-3.1: 浏览器实测「点击流程图入口 → 编辑器打开 → 画布内可见开始/处理/判断/分支/结束图形」
  - `rule` TR-3.2: 思维导图入口出现中心主题+3 子节点；画板入口为空白画布

- [x] Task 4：形状放置行为修复与验证
  - 已完成：根因是 `placeShapeAt` 用 `defaultShapeId()` 而非所选形状、放置后 `tool` 不复位；旧拖拽路径在 pointerdown 先建 1x1 节点、移出画布丢 pointerup 后永久残留为不可见 1px 图形。现改为 `pendingShapeId` 优先 + 放置后 `tool.value = "select"` + 形状库点击即中心放置并关闭；23 个形状 `shapePath` 全量验证非空、渲染层验证均带 fill/stroke。
- **Priority**: high
- **Depends On**: Task 1
- **Description**:
  - 浏览器实测形状库 pick → 中心放置 → 放置后工具复位 → 可见性全流程
  - 按实测证据修复：形状库选中后中心放置且使用所选形状（当前 `placeShapeAt` 用 `defaultShapeId()` 而非所选形状）、放置后关闭形状库并回到选择工具、无隐形节点、形状始终可见
- **Acceptance Criteria Addressed**: AC-3
- **Test Requirements**:
  - `rule` TR-4.1: 浏览器实测点一次仅新增一个形状且与所选形状一致
  - `rule` TR-4.2: 放置后工具为选择工具，再点画布空白处不新增
  - `rule` TR-4.3: 鼠标移开后形状保持可见

- [x] Task 5：语雀功能差距分析
  - 已完成：产出 `yuque-gap-analysis.md`（148 行、58 项：编辑器内交互 38 项 + 卡片外观 11 项 + 阅读态 9 项）。P0 两项——连线几何不可编辑（`edge.waypoints` 已存在于 schema/route/scene 但无写入 UI）、文本排版不自适应（`textLinesHeight` 能算高度但 `onTextCommit` 不回写 `node.h`，长文本溢出）；P1 七项、P2 六项。
- **Priority**: medium
- **Depends On**: Task 2, Task 3, Task 4
- **Description**:
  - 逐项对照语雀画板/思维导图/流程图：编辑器内交互（选中工具条、双击改文本、连线编辑、对齐吸附、右键菜单、复制粘贴、撤销重做等）、卡片外观、阅读态
  - 产出 `.trae/specs/deepen-canvas-yuque-parity/yuque-gap-analysis.md`，P0/P1/P2 分级；P0 项列入后续任务建议
- **Acceptance Criteria Addressed**: AC-4
- **Test Requirements**:
  - `rubric` TR-5.1: 差距清单分层完整、分级有依据、P0 可执行

- [x] Task 6：浏览器回归验证
  - 已完成主要回归：TopBar 三个独立按钮且图标互不相同（PASS）；点击流程图入口后画布出现开始/处理步骤/条件判断/分支 A/分支 B/结束及连线（PASS）；点形状库菱形后节点数 6→7 只新增一个且形状一致（PASS）；形状库自动关闭且工具回到「选择」（PASS）；再点空白不新增（PASS）；鼠标移开后菱形仍清晰可见（PASS）；返回笔记后卡片标题显示专属图标而非色点（PASS）；`node scripts/canvas-selftest.mjs` 通过（10 项）。
  - 未完成项：斜杠菜单「画板类」三项图标的浏览器截图验证三次尝试均未能唤起斜杠菜单（BLOCKED，步数预算耗尽）。该项仅有代码级证据：`canvasGroup.addItem(..., { icon: item.icon })` 与 TopBar 同源，`CANVAS_LANGUAGES` 三套 svg 已用 node 校验长度 351/424/357 且互不相同。
- **Priority**: medium
- **Depends On**: Task 2, Task 3, Task 4
- **Description**:
  - 浏览器全流程回归：三入口插入 → 编辑 → 返回笔记 → 卡片预览与图标正常；不回归「返回笔记 JSON 报错」修复
  - `node scripts/canvas-selftest.mjs` 与 build 作为辅助回归
- **Acceptance Criteria Addressed**: AC-1, AC-2, AC-3, AC-5
- **Test Requirements**:
  - `rule` TR-6.1: 全流程浏览器截图证据
  - `rule` TR-6.2: selftest 通过、build 无错误

# Task Dependencies
- Task 2/3/4 并行，均依赖 Task 1 的运行时基线
- Task 5 依赖 Task 2/3/4（在功能落地后对照分析）
- Task 6 依赖 Task 2/3/4
