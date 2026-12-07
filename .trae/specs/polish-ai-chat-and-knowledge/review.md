# Review

## 第二轮（引用多选 / 预览 / 对齐 / 入口迁移）

- **Reviewer**：独立只读评审（fresh context，未参与实现，未修改任何文件）
- **日期**：2026-12-07
- **结论**：**PASS**（无阻塞项）

## 证据
- `npm run verify:all`：119 tests / 117 pass / 0 fail / 2 skipped（2 skip 为既有 stdio MCP 与 DOM 高亮，与本轮无关）。其中新增 `reference-preview.test.mjs` 6 条全部通过。
- `npm run verify:references`（评审者复跑）：29 pass / 1 skip / 0 fail。
- 5 个改动 .vue 文件通过 `vue/compiler-sfc` parse + compileTemplate + compileScript。
- 全前端 grep：`confirmWhole|confirmRange|confirmCanvas|openKnowledge|openAiKnowledge|open-knowledge` 0 匹配，无残留废弃符号。

## 逐项核对
1. **同笔记多选**：PASS。`NoteRangePicker` 单次添加不关闭，`pushPick` 按 `referenceKey` 去重、`MAX_PICKED=20` 上限，已选列表可逐个移除；`finishPicking` 按顺序 emit confirm 并关闭，`cancelPicking` emit cancel；挂载 watcher 用 `wasOpen` 避免误触 cancel，X/遮罩关闭走 cancel；`AiAssistantPanel.handleRangeConfirm` 逐个 `addReference` 后 `focusComposer`。
2. **引用预览**：PASS。后端 `previewReference` 复用 `resolveTextRange`/`summarizeNoteCanvas`/`resolveReferenceBlock`，与发送上下文同一解析，失效返回 `reason`；前端三处接入（composer 标签 mouseenter、已发送与历史用户消息标签 `v-ref-preview` 指令），浮层有 loading / 按 `referenceKey` 缓存 / 错误提示。
3. **标签对齐**：PASS。`.ai-message-inline-tag` 改为 `inline-flex + vertical-align:middle`，与 `.ai-message-text-run` 混排中线对齐。
4. **入口迁移**：PASS。`AiAssistantPanel` 头部与 `AiSettingsDialog` 均已移除入口、emit、import 与失效 CSS；`WorkspaceLayout` 侧栏「NAS 本地存储」下新增入口并打开对话框，`@open-note` 行为保留。

## 发现与处理（非阻塞，均已修复）
1. `spec.md` REMOVED 区过时文案「并在 AI 设置和 AI 助手保留入口」与 MODIFIED 矛盾 → 已改为「入口统一放到左侧栏底部『NAS 本地存储』下方」。
2. `AiAssistantPanel` 卸载/切换会话时预览浮层可能残留 → 已在 `onBeforeUnmount` 与 `switchConversation` 增加 `hideReferencePreviewNow()` 兜底，并从 `utils/reference-preview.js` 导入。

## 待用户肉眼确认
以下项逻辑/接线/样式已由代码评审与单测覆盖，但最终视觉效果建议你启动应用后快速确认一次：标签与文字混排是否真正对齐、预览浮层在输入框/消息/历史中的显示与定位、侧栏入口位置。
