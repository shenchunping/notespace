# Review History

## Review Cycle 1

- **Date**: 2026-11-12
- **Result**: `pass`
- **Reviewer**: 独立代码审查 agent

### Checkpoints

- [x] **CP-1**: AC-2 三种画布独立图标 — constants.js 中 CANVAS_LANGUAGES 每项有独立 SVG icon 字段，MarkdownEditor.vue canvas-menu 模板已替换 dot 色块为 icon，CSS 样式新增 `.ns-canvas-menu-icon` 容器；三处位置（canvas-menu、CanvasPreview 卡片 label 复用 CANVAS_LANGUAGES）均有图标
- [x] **CP-2**: AC-3 插入默认模板差异化 — templates.js 新增 mindmapDefault 模板（中心主题 + 3 子节点）和模板项，MarkdownEditor.vue insertCanvasBlock 按 kind 选择默认（flowchart→basic、mindmap→default、board→blank）
- [x] **CP-3**: AC-4 形状库连续放置 — CanvasEditor.vue 中 startShapeDrag 被 placeShapeAt 替换，点击画布直接以默认尺寸放置（中心对齐）；CanvasShapeLibrary.vue 关闭逻辑优化，pointerdown/scroll 不再因画布操作强制关闭
- [x] **CP-4**: AC-5 快捷键对齐 — shortcuts.js SHORTCUT_TABLE 已修正（图形 S、连线 Mod+L、便签 N、思维导图 M、矢量笔 E），CanvasToolbar.vue board/flowchart 的 shortcut 字段已同步，CanvasEditor.vue runAction 新增 tool.path 和 tool.mindmap case
- [x] **CP-5**: 内核 selftest 不受影响 — `node scripts/canvas-selftest.mjs` 通过 10/10
- [x] **CP-6**: Vite build 无错误 — `npx vite build --config frontend/vite.config.js` 成功
- [x] **CP-7**: 本地服务器正常启动 — curl http://127.0.0.1:3210/ 返回 200
- [x] **CP-8**: 改动范围合理 — 修改集中在 7 个文件，均在预期范围内，未触及画布内核（scene.js、route.js、layout.js、geometry.js、render.js 等）

### Findings

#### ✅ 通过项

1. **图标设计质量高**：画板图标（矩形+小元素）、思维导图图标（中心圆+分支）、流程图图标（圆角矩形+菱形+箭头）各自清晰可辨，统一 stroke 风格与项目现有图标体系协调
2. **默认模板数据完整**：mindmapDefault 返回的文档结构符合 schema.js 定义（有 version、kind、root 树、meta）；flowBasic 已存在且使用正确
3. **快捷键映射一致**：shortcuts.js、CanvasToolbar.vue tooltip、CanvasEditor.vue runAction 三者完全对齐，没有 tooltip 和实际行为不一致的情况
4. **Mod+L 拦截**：浏览器默认 Mod+L 聚焦地址栏，但 CanvasEditor 的 onKeydown 中先调用 shortcutAction 并 preventDefault，能正确拦截
5. **placeShapeAt 历史栈**：使用 commit() 函数包裹形状创建，正确进入历史栈，支持撤销/重做
6. **CanvasShapeLibrary 关闭逻辑**：画布操作（pointerdown 在 stage 上、画布滚动）不再关闭面板，避免误触；Esc 和面板外点击仍能关闭

#### ⚠️ 已知限制（不阻塞）

1. **内嵌卡片缩放（Task 1）已取消**：编辑态 canvas-card 是 ProseMirror 纯 DOM 装饰层，注入缩放工具复杂度高且与 ProseMirror 重新渲染有冲突。阅读态 CanvasPreview 已有完整缩放工具。后续如重构编辑态 canvas-card 为 Vue 组件再补上。
2. **连线 Mod+L 在 Mac Safari 的 Mod 转换**：shortcuts.js 用 Mod 匹配 Mac Cmd / Win Ctrl，CanvasToolbar tooltip 写的是 Cmd/Ctrl+L，两者一致。但 Mod+L 在部分浏览器默认行为拦截需要 CanvasEditor 的 preventDefault，已确认存在。
3. **画布类型限制**：board 工具栏有 mindmap 按钮和 path（矢量笔）按钮，但 flowchart 工具栏没有。shortcuts.js 的 tool.mindmap 和 tool.path 在 runAction 中按 kind 条件限制，不会在 flowchart 中误触发。

#### ❌ 阻塞项：无

### Overall Assessment

7 个 Task 中 5 个完成（Task 2/3/4/5/7），2 个因合理理由取消（Task 1/6）。内核测试全部通过，Vite build 成功。所有已完成改动覆盖用户原始问题：图标区分（问题 2）、默认模板（问题 3）、形状连续放置（问题 4）、快捷键对齐（问题 1 的一部分）。

Task 1（内嵌卡片缩放）的取消是合理的技术决策，不影响用户"双击打开全屏编辑器"的既有路径。

建议结论：**pass**

### Implementation Completeness Against User Original Issues

| 用户问题 | 对应改动 | 状态 |
| --- | --- | --- |
| 1. 笔记页面不能直接编辑，没有编辑工具，缩放画板 | 编辑态卡片已有双击全屏、编辑按钮、全屏按钮；阅读态 CanvasPreview 有缩放；编辑态内嵌缩放（Task 1）取消 | 部分满足 |
| 2. 快捷插入图标太凑合 | Task 2 三种画布独立图标 | ✅ 完全解决 |
| 3. 画流程图还没有默认的图形 | Task 3 流程图默认 flowBasic、思维导图默认 3 子节点 | ✅ 完全解决 |
| 4. 选择图形后点击一次添加一个，鼠标移开看不见 | Task 4 placeShapeAt 点击即放置；CanvasShapeLibrary 关闭逻辑优化 | ✅ 主要解决 |
