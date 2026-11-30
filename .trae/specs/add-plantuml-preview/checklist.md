# Checklist

- [x] `package.json` 已加入 `@plantuml/core`，版本以 `^` 跟随官方发布
- [x] PlantUML 引擎通过动态 `import()` 按需加载，未出现在首屏主分块中
- [x] `globalThis.PLANTUML_VIZ` 在首次渲染前完成注入，未依赖外部 CDN
- [x] `plantuml` / `puml` 代码块输出占位容器，其它语言渲染结果与改动前一致
- [x] 源码通过 base64 存放在 data 属性中，不含未转义 HTML
- [x] 渲染出的 SVG 经 DOMPurify（`sanitizeMarkdown`）清洗后才写入 DOM
- [x] 同一源码与主题命中缓存，不重复渲染
- [x] 深色模式输出深色图形，切换主题后图形重新渲染
- [x] 渲染失败时展示失败原因与原始源码，页面其余内容不受影响
- [x] 编辑与预览、阅读模式、回收站预览、分享页四个入口均能显示图形
- [x] 图块在窄屏可横向滚动，不撑破编辑区
- [x] 正文 Markdown 未被改写，仅影响展示
- [x] 后端 `/assets/` 返回长期缓存头，`index.html`、附件与 API 仍为 `no-store`
- [x] 未新增独立语言包，新增文件位于约定的 `utils` 目录
