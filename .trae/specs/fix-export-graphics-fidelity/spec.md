# 导出图形保真度修复 Spec

> 调研方式：用隔离复现页（Vite 直接 import 生产模块 `editor-extensions` / `diagrams` / `canvas/*` / `export-word` / `export-pdf`，无需登录）渲染真实笔记 `data/notes/01-测试笔记/test.md`，逐块测量 SVG 属性与 PNG 输出；并解压用户真实导出的 `~/Downloads/test.docx` 核对图片嵌入与尺寸。以下结论均来自运行时证据，不是凭经验推测。

## Overview
- **Summary**：修复导出为 Word / PDF 后图形显示效果差于预览的两个保真度问题——Word 中 mermaid 图形被压成薄条（看似「显示不出」），PDF 中所有图形未居中。
- **Purpose**：让导出文件的图形显示与预览一致，消除「导出后反而更难看」的体验落差。
- **Target Users**：使用笔记导出（Word / PDF）功能的用户。

## Goals
- Word 导出时，mermaid 等带「不可靠 width/height 属性」的 SVG 按 `viewBox` 真实尺寸栅格化，不再塌缩成薄条。
- PDF 导出时，所有画布与文本绘图图形在打印页内水平居中，与预览一致。
- 不引入对其它图形类型（plantuml / flowchart / graphviz / canvas / mindmap / board）的尺寸回归，不改变预览效果。

## Non-Goals
- 不改动预览渲染管线与图形在编辑器/阅读态的显示。
- 不新增导出格式、不重构导出 UI 与交互（已在 `align-note-interactions-yuque` 完成）。
- 不处理 `export-word.js` 中 `catch { return null }` 静默吞错导致「图形失败无提示」的健壮性问题（单列后续，非本次保真度诉求）。
- 不改 Markdown 存储格式、不引入新依赖。

## Background & Context

### 复现与证据
1. **隔离复现页**（`frontend/.repro.html`，临时文件，完成后删除）渲染 `test.md`：预览 DOM 中 12 个图形容器（3 plantuml、2 ns-flowchart、1 flowchart、2 graphviz、1 mermaid、2 ns-mindmap、1 ns-board）全部渲染成功。
2. **Word 逐块诊断**：12/12 块都能成功栅格化为 PNG（`canvas.toBlob` 非空），说明 SVG→PNG 管线本身可用。但 **#8 mermaid 的 PNG 为 720×54（薄条）**，其余 11 块尺寸正常。
3. **mermaid SVG 根标签实锤**：`<svg viewBox="4 4 360 432.5" width="100%" height="26.5">`。`viewBox` 的真实高度是 432.5，但 `height="26.5"` 这个属性覆盖了它。
4. **用户真实导出核对**：解压 `~/Downloads/test.docx` → `word/media` 有 12 张图，`document.xml` 有 13 处 `<w:drawing>`、关系映射完整、drawing XML 结构合规；其中 `image7.png` 尺寸 720×54，正是被压薄的 mermaid；其余 11 张尺寸正确。Quick Look 渲染确认 11/12 正常、mermaid 被压扁。
5. **根因（Word）**：`frontend/src/utils/export-word.js` 的 `resolveSvgIntrinsicSizeFromString` 先读 `viewBox`，随后用 `width`/`height` **属性覆盖**（L587-588）。预览里 `.ns-diagram svg { max-width:100%; height:auto }` 让浏览器按 `viewBox` 比例显示所以正常，但导出时读了 mermaid 带的错误 `height=26.5`，画布就被定成 360×27。
6. **修复验证（隔离页内，非生产代码）**：改为「`viewBox` 存在时以它为准，仅缺 `viewBox` 时才回退 width/height 属性」后，mermaid PNG 从 720×54 恢复为 **720×866**，其余 11 块尺寸完全不变，12/12 成功。
7. **PDF 诊断**：打印克隆结构为 `body > .ns-print-container > .ns-print-body > [克隆的 .md-editor-preview]`，**没有 `.markdown-preview-host` 祖先**。测量克隆内 19 个图形，全部未居中（中心偏移 162–370px），计算样式为 `display:block / justify-content:normal / text-align:start`。
8. **根因（PDF）**：预览的居中靠 `.markdown-preview-host .ns-canvas-body { display:flex; justify-content:center }`（`app.css` L2696）与 `.ns-diagram { text-align:center }`（L2568）。前者因克隆脱离 `.markdown-preview-host` 而失效；后者在打印克隆中 `text-align` 被重置为 `start`，导致 inline-block 的 `.ns-diagram-figure` 不居中。`@media print` 段没有为图形补居中规则。

## Functional Requirements
- **FR-1**：Word 导出的 SVG 内禀尺寸解析 SHALL 以 `viewBox` 为权威坐标空间；`width`/`height` 属性仅在 `viewBox` 缺失时用于补全尺寸，不得覆盖 `viewBox`。
- **FR-2**：`@media print` 下 `.ns-print-body` 内的画布（`.ns-canvas-body`）与文本绘图（`.ns-diagram` / `.ns-diagram-figure`）图形 SHALL 水平居中。
- **FR-3**：本次改动 SHALL 仅影响导出路径，不改变预览态与编辑态的图形显示。

## Non-Functional Requirements
- **NFR-1**：SVG 尺寸解析保留最小尺寸兜底与 8000px 安全上限，避免极端值导致画布异常。
- **NFR-2**：PDF 居中规则必须限定在 `@media print` / `.ns-print-body` 作用域内，不得泄露到屏幕预览。
- **NFR-3**：不引入新的第三方依赖。

## Constraints
- **Technical**：改动文件限 `frontend/src/utils/export-word.js`、`frontend/src/styles/app.css`。
- **Business**：用户当前只要求改代码，不主动跑应用调试/测试/打包（复现所需的隔离页验证除外）。
- **Dependencies**：复现验证依赖已在运行的 Vite（:5173）；验证用临时文件 `frontend/.repro.html`、`frontend/.repro-source.md` 完成后删除。

## Assumptions
- 所有当前渲染器（plantuml / mermaid / flowchart / graphviz / canvas / mindmap / board）输出的 SVG 都带正确的 `viewBox`，且对 plantuml/flowchart/graphviz/canvas 而言 `viewBox` 与 width/height 属性一致——已由复现实证（11/12 两者相等）。
- mermaid 的 `height` 属性为不可靠展示提示（headless 渲染产物），不应作为导出尺寸依据——已由 `<svg ... height="26.5">` 实锤。

## Acceptance Criteria

### AC-1: Word mermaid 按 viewBox 高度导出
- **Type**: `rule`
- **Given**: 一个 mermaid 图形，其 SVG 为 `viewBox="4 4 360 432.5" width="100%" height="26.5"`
- **When**: 调用 `exportPreviewToWord` 导出
- **Then**: 嵌入 docx 的 mermaid 图片高度由 viewBox 推导（约 866px @2x），不再是 54px
- **Pass Condition**: 解压导出的 docx，mermaid 对应图片高度 > 100px；隔离复现页中 #8 PNG 高度 ≥ 800px
- **Evidence**: 复现页 #8 PNG 尺寸 + 解压 docx 的 `word/media/image*.png` 尺寸

### AC-2: viewBox 优先不影响其它图形
- **Type**: `rule`
- **Given**: plantuml / flowchart / graphviz / canvas / mindmap / board 的 SVG（其 width/height 属性与 viewBox 一致）
- **When**: 应用「viewBox 优先」后导出 Word
- **Then**: 这 11 类图形的导出 PNG 尺寸与改动前完全一致，不出现塌缩或异常放大
- **Pass Condition**: 隔离复现页中 #1–#7、#9–#12 的 PNG 尺寸与基线一致；12/12 全部成功
- **Evidence**: 复现页逐块 PNG 尺寸对照表

### AC-3: PDF 图形全部水平居中
- **Type**: `rule`
- **Given**: 打印克隆 `.ns-print-container` 内的所有 `.ns-canvas` / `.ns-diagram` 图形
- **When**: 触发 PDF 导出（`exportPreviewToPdf`，拦截 `window.print`）后测量打印克隆
- **Then**: 每个图形的 svg 中心与容器中心水平偏移 < 3px
- **Pass Condition**: 隔离复现页阶段3 中 19 个图形全部「居中」（偏移 < 3px）
- **Evidence**: 复现页阶段3 居中测量输出

### AC-4: 导出视觉保真度
- **Type**: `rubric`
- **Dimension**: 导出文件图形显示与预览的一致程度（mermaid 可读、图形居中、无塌缩）
- **Scale**: 1-5
- **Anchors**: 1 = mermaid 塌缩薄条 / 图形全部左对齐；3 = mermaid 正常但部分未居中或尺寸偏差；5 = 全部图形尺寸正确且居中，与预览观感一致
- **Pass Threshold**: >= 4
- **Evidence**: 复现生成的 docx 联系表与 PDF 打印克隆截图对比预览

## Open Questions
- 无。根因与修复方向均已由运行时证据确认。
