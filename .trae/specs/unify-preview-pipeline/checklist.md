# Checklist

- [x] 正文、回收站、历史版本、分享页均使用 `MarkdownPreview.vue`，不再直接使用 MdPreview
- [x] 四处预览的消毒、代码主题、Mermaid/KaTeX 开关与 PlantUML 刷新行为一致
- [x] 历史版本预览中的 PlantUML 围栏能够触发渲染（代码路径已接入 `refreshPlantUml`）
- [x] 仅由 `<br />`/`<br>` 组成的行不会在预览中显示为字面标签
- [x] 围栏代码块内的 `<br />` 文本不被归一化修改
- [x] 自定义 slash 项与预览插件由 `editor-extensions.js` 统一提供，组件与入口不再各自硬编码
- [x] 未新增第三方依赖，未改变 Markdown 存储格式
- [x] `docs/editor-roadmap.md` 已记录评估结论与变更记录
- [x] 改动过的 Vue 文件通过 `@vue/compiler-sfc` 解析
