# Checklist

- [x] `resolveSvgIntrinsicSizeFromString` 已改为 viewBox 优先：viewBox 存在且有效时不被 width/height 属性覆盖。
- [x] `resolveSvgIntrinsicSizeFromElement` 同步为相同逻辑（DOM 回退路径一致）。
- [x] 保留最小尺寸兜底与 8000px 安全上限，无极端值风险。
- [x] 隔离复现页 #8（mermaid）PNG 高度 ≥ 800px（旧值 54px），12/12 全部成功。
- [x] 隔离复现页 #1–#7、#9–#12 的 PNG 尺寸与基线一致，无回归。
- [x] `@media print` 内为 `.ns-print-body` 补充了 `.ns-canvas-body` flex 居中和 `.ns-diagram` / `.ns-diagram-figure` 居中规则。
- [x] 新增样式全部位于 `@media print` 块内，屏幕预览态不受影响。
- [x] 隔离复现页阶段3：打印克隆内 19 个图形全部居中（中心偏移 < 3px）。
- [x] 导出的 docx 解压后 mermaid 图片高度 > 100px，视觉上为完整图形而非薄条。
- [x] 临时文件 `frontend/.repro.html`、`frontend/.repro-source.md` 已删除。
