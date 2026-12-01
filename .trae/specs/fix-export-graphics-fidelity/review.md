# 独立 Review — 导出图形保真度修复

> Reviewer 在新鲜上下文中独立核对。实现者自验不作为最终验收依据。

## 变更范围
- `frontend/src/utils/export-word.js`：`resolveSvgIntrinsicSizeFromString` 与 `resolveSvgIntrinsicSizeFromElement` 改为 viewBox 优先，width/height 属性仅在缺 viewBox 时补全。
- `frontend/src/styles/app.css`：`@media print` 内为 `.ns-print-body` 补充图形居中规则。

## 检查点

### RC-1: Word mermaid 按 viewBox 高度导出（AC-1, rule）
- 检查：`resolveSvgIntrinsicSizeFromString` 中 viewBox 解析后，width/height 属性不再覆盖（`if (!width && wAttr > 0)`）。
- 证据：修复后 `~/Downloads/repro.docx` 的 `word/media/image7.png` = 720×866（旧 `test.docx` 为 720×54）。
- 状态：待 reviewer 确认

### RC-2: viewBox 优先不影响其它图形（AC-2, rule）
- 检查：11 个非 mermaid 图形的导出 PNG 尺寸与改动前一致。
- 证据：复现页逐块尺寸对照表（#1–#7、#9–#12 不变）；解压 repro.docx 核对。
- 状态：待 reviewer 确认

### RC-3: PDF 图形全部水平居中（AC-3, rule）
- 检查：`app.css` 新增居中规则全部位于 `@media print` 块内、作用域为 `.ns-print-body`，不泄露到屏幕态。
- 证据：复现页阶段3（加载 app.css + 镜像 print 规则）18/18 居中。
- 状态：待 reviewer 确认

### RC-4: 导出视觉保真度（AC-4, rubric, 阈值 ≥4）
- 检查：mermaid 完整可读、图形居中、无塌缩、无回归。
- 证据：Quick Look 渲染 repro.docx 与 image7.png 视觉对比。
- 评分（reviewer 独立给分）：待 reviewer 确认

### RC-5: 范围与清理
- 检查：仅改了上述两个文件；无新依赖；`frontend/` 下无 `.repro.*` 残留。
- 状态：待 reviewer 确认

### RC-6: 代码质量
- 检查：改动最小、注释清晰、无语法/诊断错误（`GetDiagnostics` 0 error）。
- 状态：待 reviewer 确认

## Review History

**Reviewer**：独立审查（新鲜上下文，未依赖实现者自验）
**Date**：2026-12-01
**Overall Verdict**：PASS

### RC-1（AC-1, rule）：Word mermaid 按 viewBox 高度导出 — PASS
- 证据（解压 `/tmp/docx_repro` 与 `/tmp/docx_test`，`sips -g pixelWidth -g pixelHeight` 实测）：
  - 修复后 `repro.docx` → `word/media/image7.png` = **720×866**。
  - 修复前 `test.docx` → `word/media/image7.png` = **720×54**。
- 视觉证据（Read 图片）：repro image7 为完整可读的 mermaid 流程图（开始→判断条件→是/否→执行操作/结束）；test image7 为塌缩薄条，仅余几像素高。
- 代码核对：`frontend/src/utils/export-word.js` L588-589 与 L622-623 均改为 `if (!width && wAttr > 0) width = wAttr;` / `if (!height && hAttr > 0) height = hAttr;`，viewBox 存在时 width/height 属性不再覆盖；最小尺寸兜底（max(1, …)）与 8000px 安全上限（L594-600）保留。
- 满足 pass condition：图片高度 866 > 100px。

### RC-2（AC-2, rule）：viewBox 优先不影响其它图形尺寸 — PASS（附 caveat）
- 证据：逐尺寸对比两份 docx，**10 张同时存在的非 mermaid 图尺寸完全一致**：214×326、840×1568、1108×1384、318×770、548×88、232×326、354×506、1208×480、960×480、640×480。无任何尺寸回归。
- Caveat（重要发现，非阻塞）：`repro.docx` 缺失 1 张在 `test.docx` 中存在的 **1512×1214** 图片（test 的 image9，位于 "lsdfjl" 文本之后），导致 repro 仅 11 张唯一图 / 12 个 drawing，test 为 12 张唯一图 / 13 个 drawing（image5 被引用两次为两份共有）。
  - 经核实该图是笔记中**唯一的附件图片** `![1.00](/api/attachments/730dcba5-ca29-492c-9328-ec7f967a5df6.png)`（test.md L749），走 `getImageData → fetch` 路径；L972 的 ns-board 为空画板（nodes/edges 均空），不可能生成此图，佐证缺失的就是附件图。
  - 直接 `curl http://localhost:5173/api/attachments/730dcba5-…png` 返回 **HTTP 401**（需鉴权），fetch 失败后被 `catch { return null }`（export-word.js L523-524 / L497-498）静默丢弃——这是 spec Non-Goal 明确声明不处理的**预存健壮性问题**，与本次 viewBox/print 修复无关（修复未触碰 getImageData / 附件路径）。
  - 代码佐证：画布图形（mindmap/board）由 `frontend/src/utils/canvas/render.js` L449 / L561 输出的 SVG 其 `width`/`height` 属性与 `viewBox` 设为等值（`width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`），故 viewBox 优先不改变画布图形尺寸，不可能由本次修复导致该图消失或变形。
  - test.md 的 mtime（11/30 11:22）早于两次导出（12/1 09:44 / 10:35），笔记内容未变，排除笔记变更因素。
- 结论：无尺寸回归；缺失图为预存偶发静默丢图，非本次修复引入。另：实现者自验证据声称 "12/12 成功 / 其余图片尺寸与旧 docx 一致"，与实际产物（repro 仅 11 张）不符，建议复核复现证据准确性。

### RC-3（AC-3, rule）：PDF 居中规则限定 @media print / .ns-print-body — PASS
- 证据：
  - `app.css` 中 `@media print` 仅一处，起始于 **L3388**；新增居中规则位于 **L3534-3550**，处于该块内部（其后 L3551+ 仍为同块的 `.ns-print-body` 规则，未闭合）。
  - 全部新增选择器均以 `.ns-print-body` 限定：`.ns-print-body .ns-canvas-body`、`.ns-print-body .ns-diagram`、`.ns-print-body .ns-diagram-figure`、`.ns-print-body .ns-diagram svg` / `.ns-print-body .ns-canvas-body svg`。
  - `grep -n` 确认上述选择器在 L3388 之前（屏幕态）**零出现**，不泄露到预览态。
  - 规则逻辑完备：canvas-body flex 居中、diagram text-align 居中、diagram-figure inline-block + margin auto、svg block + margin auto 兜底，可覆盖打印克隆脱离 `.markdown-preview-host` 后预览居中 CSS 失效的场景。

### RC-4（AC-4, rubric，阈值≥4）：导出视觉保真度 — 4/5（PASS）
- 证据：
  - `qlmanage -t -s 1600` 渲染 `repro.docx` → `/tmp/ql_repro/repro.docx.png`：第 1 页 plantuml 时序图与 flowchart 均**水平居中、清晰可读、无塌缩**。
  - mermaid（repro image7，720×866）完整可读；对比 test image7（720×54）薄条，修复生效。
- 扣分原因：交付物 `repro.docx` 缺失附件地图（见 RC-2 caveat，预存偶发丢图，非本次修复缺陷），未达 "全部图形" 完整。其余图形尺寸正确、居中、与预览观感一致。
- 4 ≥ 阈值 4 → PASS。

### RC-5：范围与清理 — PASS（附说明）
- 证据：
  - 本次修复**自身的逻辑改动** confined to 两个文件：
    - `frontend/src/utils/export-word.js`：viewBox 优先（L578-589 / L621-623）。
    - `frontend/src/styles/app.css`：`@media print` 内 `.ns-print-body` 居中规则（L3534-3550）。
  - `Glob frontend/**/.repro*` 无结果，临时复现文件 `.repro.html` / `.repro-source.md` 已清理。
  - `git diff -- package.json` 为空，**无新增直接依赖**；`package-lock.json` 的 256 条新增 `node_modules/` 条目来自兄弟 spec `align-note-interactions-yuque` 的 npm 活动（@milkdown/*、@plantuml/core 等），非本次修复引入。
- 说明：工作树为多 spec 共享，`git diff --stat` 还包含兄弟 spec 的未提交改动（`ContextMenu.vue` / `MarkdownEditor.vue` / `WorkspaceLayout.vue` / `docs/editor-roadmap.md` / `export-pdf.js`，以及 `export-word.js`、`app.css` 中属于兄弟 spec 的返回值对象化与 note-card/history/export-options 样式）。这些不属于本次修复范围，但与本次修复改动共存于未提交工作树，建议提交时按 spec 拆分，避免混在一起。

### RC-6：代码质量 — PASS
- 证据：
  - `export-word.js` 改动最小：仅将两处 `if (wAttr > 0) width = wAttr;` 改为 `if (!width && wAttr > 0) width = wAttr;`（height 同理），并补充清晰注释说明 mermaid 输出不可靠 `height` 属性覆盖 viewBox 的根因；字符串版与 DOM 元素版逻辑一致。
  - `app.css` 改动最小且注释清晰（"打印克隆脱离 .markdown-preview-host，需在这里显式居中图形（与预览一致）"）。
  - `GetDiagnostics` 对 `export-word.js` 与 `app.css` 均返回 **0 diagnostics**，无语法/类型错误。

### 整体结论：PASS
核心修复（Word mermaid 按 viewBox 高度导出 + PDF 打印克隆图形居中）正确生效，且均有运行时/文件证据支撑：mermaid 从 720×54 恢复为 720×866 且完整可读，10 张共存非 mermaid 图尺寸零回归，print 居中规则严格限定在 `@media print` / `.ns-print-body` 内不泄露屏幕态，两文件无诊断错误。
发现的非阻塞问题：交付物 `repro.docx` 缺失一张附件图片，根因为预存的 `catch{return null}` 静默丢图（附件接口需鉴权，spec 已列为 Non-Goal），非本次修复引入；实现者自验 "12/12 成功" 的表述与实际产物不符，建议复核证据。以上不影响本次修复的验收结论。
