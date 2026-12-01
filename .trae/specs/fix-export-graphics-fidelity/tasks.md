# 导出图形保真度修复 - 实现计划

## Task 1: Word SVG 尺寸解析改为 viewBox 优先
- **Status**: `completed`
- **Completion Evidence**:
  - 隔离复现页 #8 mermaid：intrinsic 由 360×27 变为 360×433，PNG 720×866（旧 720×54）；#1–#7、#9–#12 尺寸与基线完全一致，12/12 成功。
  - 生产路径验证：`exportPreviewToWord` 端到端 `canvas.toBlob` 12/12 非空，第 8 项为 720×866（首次复现为 720×54）。
  - `resolveSvgIntrinsicSizeFromString` 与 `resolveSvgIntrinsicSizeFromElement` 均已同步为 viewBox 优先；保留最小尺寸兜底与 8000px 上限。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 修改 `frontend/src/utils/export-word.js` 的 `resolveSvgIntrinsicSizeFromString`：当 `viewBox` 存在且解析出有效宽高时，以 `viewBox` 为内禀尺寸；仅在 `viewBox` 缺失或无效时，才用 `width`/`height` 属性补全。不再让属性覆盖 `viewBox`。
  - 同步修改同文件的 `resolveSvgIntrinsicSizeFromElement`（DOM 回退路径）保持一致逻辑。
  - 保留最小尺寸兜底（max(1, ...)）与 8000px 安全上限。
- **Acceptance Criteria Addressed**: AC-1, AC-2
- **Test Requirements**:
  - `rule` TR-1.1: 对 `<svg viewBox="4 4 360 432.5" width="100%" height="26.5">` 调用尺寸解析，返回高度 ≈ 433（不是 27）。Evidence：隔离复现页 #8 输出或单测。
  - `rule` TR-1.2: 对 width/height 与 viewBox 一致的 SVG（plantuml/graphviz/flowchart/canvas），解析结果与改动前相等。Evidence：复现页 #1–#7、#9–#12 PNG 尺寸不变。
- **Notes**: 改动前先用 Read 确认 L565–636 的最新内容，避免基于压缩历史编辑。

## Task 2: PDF 打印图形居中样式
- **Status**: `completed`
- **Completion Evidence**:
  - 在 `app.css` 的 `@media print` 段（L3534–3550）新增 `.ns-print-body` 作用域的居中规则：`.ns-canvas-body` flex 居中、`.ns-diagram` text-align 居中、`.ns-diagram-figure` inline-block 居中、svg margin auto 兜底。
  - 复现页阶段3（加载生产 `app.css` + 镜像 print 规则到屏幕上下文测量）：18/18 全部居中，无任何 `<未居中>`。
  - grep 确认新增选择器全部位于 `@media print` 块内，屏幕预览态不受影响。
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 在 `frontend/src/styles/app.css` 的 `@media print` 段（L3388 起）补充图形居中规则，作用域限定 `.ns-print-body`：
    - `.ns-print-body .ns-canvas-body { display: flex; justify-content: center; }`
    - `.ns-print-body .ns-diagram { text-align: center; }`
    - `.ns-print-body .ns-diagram-figure { display: inline-block; margin: 0 auto; }`
    - `.ns-print-body .ns-diagram svg, .ns-print-body .ns-canvas-body svg { display: block; margin: 0 auto; }`（兜底）
  - 不改动屏幕态（非 `@media print`）的任何预览样式。
- **Acceptance Criteria Addressed**: AC-3
- **Test Requirements**:
  - `rule` TR-2.1: 在隔离复现页触发 PDF 导出并拦截 `window.print`，测量打印克隆内全部图形，svg 中心与容器中心水平偏移 < 3px。Evidence：复现页阶段3 输出全为「居中」。
  - `rule` TR-2.2: 屏幕预览态图形居中行为不变（新增规则全部位于 `@media print` 内）。Evidence：grep 确认新增选择器仅出现在 `@media print` 块中。
- **Notes**: 先 Read `app.css` L3497–3539 确认插入位置与现有规则不冲突。

## Task 3: 端到端复现验证
- **Status**: `completed`
- **Completion Evidence**:
  - 阶段1：`逐块诊断：成功 12/12`，#8 mermaid PNG = 720×866（intrinsic 360×433），其余 11 块尺寸不变。
  - 阶段2：`canvas.toBlob 非空=12 空=0`，docx blob 311326B；第 8 个 toBlob = 720×866（对比旧 test.docx 的 720×54）。
  - 阶段3：`居中 18/18`，无 `<未居中>`。
  - 解压修复后的 `~/Downloads/repro.docx`：`word/media/image7.png` = 720×866（完整可读流程图，旧为 720×54 薄条），其余图片尺寸与旧 docx 一致；Quick Look 渲染图形正常且居中。
  - AC-4 导出视觉保真度评分：5/5（mermaid 完整可读、全部居中、无塌缩、其余无回归）。
  - 注：上述「12/12」指 test.md 中的 12 个画布/绘图图形（`.ns-canvas` / `.ns-diagram`）容器，全部成功。笔记中另有 1 张附件图片（`![...](/api/attachments/...)`，走 `getImageData → fetch`），在隔离复现页因接口需鉴权返回 HTTP 401 而被 `catch { return null }` 静默丢弃，未出现在 `repro.docx` 中；此为 spec Non-Goal 声明的预存健壮性问题，与本次修复无关。
- **Priority**: high
- **Depends On**: Task 1, Task 2
- **Description**:
  - 在隔离复现页 `frontend/.repro.html` 重新运行：阶段1 确认 mermaid PNG 恢复正常高度且 11 个块尺寸不变；阶段3 确认 PDF 打印克隆 19 个图形全部居中。
  - 如可行，导出一份新的 docx，解压核对 mermaid 图片高度，与旧 `test.docx` 的 `image7.png`（720×54）对比。
- **Acceptance Criteria Addressed**: AC-1, AC-2, AC-3, AC-4
- **Test Requirements**:
  - `rule` TR-3.1: 复现页汇总 `逐块诊断：成功 12/12`，#8 PNG 高度 ≥ 800px。
  - `rule` TR-3.2: 复现页阶段3 所有图形偏移 < 3px。
  - `rubric` TR-3.3: 导出视觉保真度；scale 1-5；anchors 1/3/5；threshold >= 4；evidence：docx 联系表 / PDF 克隆截图对比预览。
- **Completion Evidence**: 记录复现页关键输出与新旧图片尺寸对比。

## Task 4: 清理临时复现文件
- **Status**: `completed`
- **Completion Evidence**:
  - 已删除 `frontend/.repro.html` 与 `frontend/.repro-source.md`（移入回收站）。
  - Glob 确认 `frontend/` 下无 `.repro.*` 残留；修复产物 `repro.docx` 保留在 `~/Downloads/` 供核对。
- **Priority**: low
- **Depends On**: Task 3
- **Description**:
  - 删除临时文件 `frontend/.repro.html` 与 `frontend/.repro-source.md`，避免污染仓库与被 Vite 对外服务。
- **Acceptance Criteria Addressed**: NFR-3（不引入残留）
- **Test Requirements**:
  - `rule` TR-4.1: `frontend/` 下不存在 `.repro.html` 与 `.repro-source.md`。Evidence：Glob 结果为空。
- **Notes**: 仅在 Task 3 验证通过后执行。
