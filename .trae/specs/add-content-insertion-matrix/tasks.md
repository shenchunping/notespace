# Tasks

## 阶段 0：方案验证与公共基础

- [x] Task 1: 验证图片样式与文本内联样式的 Markdown 往返（静态核对）
  - [x] SubTask 1.1: 静态核对 `@milkdown/preset-commonmark` 图片 schema 与 remark 序列化，确认 `![alt](url#ns-img=w-60p;align-c;border "图注")` 的片段与图注保留
  - [x] SubTask 1.2: 静态核对预览、分享页、历史版本与回收站预览共用 `MarkdownPreview`，`src` 与 `title` 传递一致
  - [x] SubTask 1.3: 静态核对 Crepe 对 `<u>`、`<span style="color:...">`、`<mark>`、`<sup>`、`<sub>` 的 html 节点解析与序列化行为
  - [x] SubTask 1.4: 将结论写入本 Spec 的“验证结论（静态）”，明确主方案与降级方案；不通过的能力不进入后续实现

- [x] Task 2: 新增图片展示参数解析与序列化工具
  - [x] SubTask 2.1: 新增 `frontend/src/utils/image-style.js`，实现 `parseImageStyle(src)`、`serializeImageStyle(style)`、`withImageStyle(src, patch)`、`resetImageStyle(src)`
  - [x] SubTask 2.2: 支持 `w`（像素或百分比）、`align`（l/c/r）、`border`、`shadow`、`ratio`（1x1/4x3/16x9/3x4）、`pos`（t/c/b/l/r）、`rot`（90/180/270）
  - [x] SubTask 2.3: 对非法值做兜底与范围校验，序列化结果保持稳定顺序，便于比较与测试
  - [x] SubTask 2.4: 更新 `frontend/src/utils/attachments.js`，让 `extractAttachments` 识别 `#ns-img=` 与 `#ns-file=` 片段，并保持无片段 URL 兼容

- [x] Task 3: 图片样式预览与消毒基础
  - [x] SubTask 3.1: 扩展 `frontend/src/utils/editor-extensions.js` 的图片插件，解析 `#ns-img=` 并输出受控的 `figure`/`img` class 与内联尺寸
  - [x] SubTask 3.2: 在 `frontend/src/utils/sanitize.js` 增加受控 class 与 style 白名单，仅允许宽度、高度、对齐、边框、阴影、比例、旋转、颜色、背景色等安全属性
  - [x] SubTask 3.3: 在 `frontend/src/styles/app.css` 增加 `.md-image-figure` 的对齐、描边、阴影、比例、焦点、旋转基础样式，并适配暗色主题

## 阶段 A：图片完整样式

- [x] Task 4: 预览图片完整样式渲染
  - [x] SubTask 4.1: 渲染宽度预设/自定义像素宽度，最大宽度不超过容器
  - [x] SubTask 4.2: 渲染左/中/右对齐
  - [x] SubTask 4.3: 渲染描边与阴影
  - [x] SubTask 4.4: 渲染展示比例与焦点位置，使用 `aspect-ratio`、`overflow`、`object-fit`、`object-position`
  - [x] SubTask 4.5: 渲染旋转 90°/180°/270°，处理容器溢出
  - [x] SubTask 4.6: 图注与图片同时存在时，`figure` 结构与 `figcaption` 正确；无图注时不生成空 `figcaption`

- [x] Task 5: 编辑器图片工具栏
  - [x] SubTask 5.1: 监听 ProseMirror 的 `NodeSelection`，选中图片时显示浮动工具栏，取消选中或滚动时隐藏
  - [x] SubTask 5.2: 宽度预设（25%、50%、75%、100%、原始）与自定义宽/高输入
  - [x] SubTask 5.3: 对齐、描边、阴影、展示比例、焦点、旋转、重置尺寸按钮
  - [x] SubTask 5.4: 替换图片、链接、Alt 描述、图注入口
  - [x] SubTask 5.5: 全屏按钮；所有操作通过 transaction 更新图片节点 `src` 或 `title`，不替换 Crepe 内置图片 node view

- [x] Task 6: 编辑态图片实时样式
  - [x] SubTask 6.1: 通过 ProseMirror `Decoration.node` 读取图片 `src` 中的 `#ns-img=`，实时应用宽度、对齐、描边、阴影、比例、焦点与旋转
  - [x] SubTask 6.2: 装饰在文档变更、选区变化与撤销/重做后正确重建
  - [x] SubTask 6.3: 图片工具栏操作后无需重新加载即可看到变化

- [x] Task 7: 四角拖拽缩放
  - [x] SubTask 7.1: 在选中图片时渲染四个角手柄，使用 pointer 事件计算宽度
  - [x] SubTask 7.2: 按编辑器内容宽度换算百分比，限制最小宽度与最大 100%
  - [x] SubTask 7.3: 拖拽结束后写入 `#ns-img=w-...`，过程中节流更新
  - [x] SubTask 7.4: 点击“重置尺寸”移除宽度、比例、旋转等展示参数，保留图注与 alt

- [x] Task 8: 图片链接、替换、Alt 与全屏
  - [x] SubTask 8.1: 图片链接优先使用标准 `[![alt](src)](href)`；若与图注插件冲突，在图片插件内部生成受控 `<a>`，并保证预览、分享页可点击
  - [x] SubTask 8.2: 替换图片时打开文件选择器，复用现有图片上传函数，上传完成后替换 `src`，保留展示参数与图注
  - [x] SubTask 8.3: Alt 描述写入 Markdown `alt`；图注写入 `title`
  - [x] SubTask 8.4: 编辑态与预览支持图片灯箱；点击图片打开，Esc 或点击遮罩关闭

- [x] Task 9: 图片样式全链路一致性
  - [x] SubTask 9.1: 验证编辑态、预览、分享页、历史版本、回收站预览的图片样式一致
  - [x] SubTask 9.2: 验证导出 Markdown 仍为标准图片语法，且包含 `#ns-img=` 与图注
  - [x] SubTask 9.3: 验证第三方渲染器忽略片段后仍显示原图
  - [x] SubTask 9.4: 验证暗色主题下描边、阴影、图注与灯箱的对比度

## 阶段 B：文件与媒体卡片

- [x] Task 10: 后端附件 `Range`、`HEAD` 与媒体 MIME
  - [x] SubTask 10.1: 将 `backend/server.mjs` 的附件响应改为流式读取，支持 `Range: bytes=start-end`、`206`、`Content-Range`、`Accept-Ranges`
  - [x] SubTask 10.2: 支持 `HEAD`，只返回响应头，不读取完整文件
  - [x] SubTask 10.3: 补充音频与视频 MIME（mp3、wav、ogg、m4a、mp4、webm、mov 等）
  - [x] SubTask 10.4: 保持现有鉴权、下载文件名、分享页附件校验与 `Cache-Control` 行为

- [x] Task 11: 文件卡片预览插件
  - [x] SubTask 11.1: 在 `frontend/src/utils/editor-extensions.js` 新增附件链接插件，识别 `/api/attachments/*` 且非图片扩展名的链接
  - [x] SubTask 11.2: 渲染文件图标、文件名、大小（可用时）与下载按钮；大小从链接片段 `#ns-file=size-...` 或附件元数据读取，缺失时不显示
  - [x] SubTask 11.3: 普通链接与其他外链不受影响
  - [x] SubTask 11.4: 下载按钮保持现有 `?download=1` 鉴权路径

- [x] Task 12: 音频与视频播放器插件
  - [x] SubTask 12.1: 识别音频扩展名，渲染原生 `<audio controls preload="metadata">` 与下载入口
  - [x] SubTask 12.2: 识别视频扩展名，渲染原生 `<video controls preload="metadata">`，支持全屏与下载
  - [x] SubTask 12.3: 不支持的格式回退为文件卡片
  - [x] SubTask 12.4: 播放器在亮/暗色主题下可读，移动端不溢出

- [x] Task 13: 文件与媒体上传入口
  - [x] SubTask 13.1: 斜杠菜单新增“本地文件”“本地音频”“本地视频”，复用 `uploadEditorFile`，上传后插入 Markdown 链接
  - [x] SubTask 13.2: 非图片附件链接追加 `#ns-file=size-...`，供文件卡片显示大小；图片仍走 `#ns-img=`
  - [x] SubTask 13.3: 上传过程显示进度与失败提示，避免重复插入
  - [x] SubTask 13.4: 编辑器内为非图片附件链接增加图标装饰，保持可编辑

- [x] Task 14: 文件与媒体全链路一致性
  - [x] SubTask 14.1: 验证预览、分享页、历史版本、回收站预览的文件卡片与播放器一致
  - [x] SubTask 14.2: 验证未登录、无权限、分享关闭时附件不可访问
  - [x] SubTask 14.3: 验证音视频拖动进度返回 `206`，普通文件下载仍返回 `200`
  - [x] SubTask 14.4: 验证导出 Markdown 仍是普通链接，第三方渲染器可读

## 阶段 C：文本内联样式

- [x] Task 15: 文本样式往返门禁
  - [x] SubTask 15.1: 基于 Task 1 的结论，列出可稳定往返的样式与不可往返的样式
  - [x] SubTask 15.2: 对不可往返样式给出替代方案或“不实现”结论，写入 `docs/editor-roadmap.md`
  - [x] SubTask 15.3: 只有通过门禁的样式才进入 Task 16–18

- [x] Task 16: 下划线、文字颜色与背景色（门禁未通过，记录不实现）
  - [x] SubTask 16.1: 评估浮动工具条入口与实现成本
  - [x] SubTask 16.2: 结论：编辑态会把内联 HTML 当字面文本展示，不实现；保留现有行内标记
  - [x] SubTask 16.3: 将结论写入路线图，避免后续重复评估
  - [x] SubTask 16.4: 确认预览、分享页、历史版本与导出仍显示原有文本内容

- [x] Task 17: 上标与下标（门禁未通过，记录不实现）
  - [x] SubTask 17.1: 评估“更多标记”入口
  - [x] SubTask 17.2: 结论：`<sup>`/`<sub>` 与下划线同理不实现，避免编辑态露出标签
  - [x] SubTask 17.3: 预览与导出保持纯文本可读

- [x] Task 18: 段落与列表样式（不可迁移，记录结论）
  - [x] SubTask 18.1: 评估段落对齐：标准 Markdown 无对齐语义，不实现
  - [x] SubTask 18.2: 评估缩进：标准 Markdown 无逐段缩进语义，不实现
  - [x] SubTask 18.3: 评估逐段行高：不可迁移，保留全局排版设置
  - [x] SubTask 18.4: 评估有序列表 4 种编号样式：不可迁移，保留现有有序列表
  - [x] SubTask 18.5: 评估格式刷：仅能覆盖已支持标记，收益有限，本轮不实现

- [x] Task 19: 粘贴清洗与消毒同步
  - [x] SubTask 19.1: 确认未新增内联样式，`frontend/src/utils/paste-clean.js` 无需扩展；继续清除字体、危险 CSS、事件属性
  - [x] SubTask 19.2: 更新 `frontend/src/utils/sanitize.js` 的标签、class、style 白名单
  - [x] SubTask 19.3: 验证从网页、Word、其他笔记应用粘贴后的降级表现

## 阶段 D：轻量内容与高级评估

- [x] Task 20: Emoji 选择器
  - [x] SubTask 20.1: 斜杠菜单新增“表情”，提供分类、搜索与最近使用
  - [x] SubTask 20.2: 插入 Unicode Emoji，不依赖图片资源
  - [x] SubTask 20.3: 验证预览、分享页与导出显示

- [x] Task 21: 日期与状态轻量插入
  - [x] SubTask 21.1: 斜杠菜单新增“日期”，插入格式化日期文本；若 HTML 往返通过，可选 `<time datetime>`
  - [x] SubTask 21.2: 斜杠菜单新增“状态”，提供未开始/进行中/已完成/阻塞/取消等预设
  - [x] SubTask 21.3: 状态优先使用 Emoji + 文本；只有往返验证通过时才使用受控 `<span data-ns-status>`
  - [x] SubTask 21.4: 验证第三方渲染器可读

- [x] Task 22: 图册与高级内容评估
  - [x] SubTask 22.1: 评估图册的迁移安全表达；若无可行方案，明确记录“不实现”与“连续图片 + 图注”替代
  - [x] SubTask 22.2: 评估画板、思维导图、数据表、画册、看板、分栏、日历、投票、打卡、加密文本、提及、语雀内容、第三方嵌入与 AI 写作助手
  - [x] SubTask 22.3: 每项记录能力、技术门槛、可迁移性、替代方案与结论
  - [x] SubTask 22.4: 不引入未经验证的大型依赖

- [x] Task 23: 文档与收尾
  - [x] SubTask 23.1: 更新 `docs/editor-roadmap.md` 的能力地图、阶段状态与变更记录
  - [x] SubTask 23.2: 更新 `README.md` 的阶段说明
  - [x] SubTask 23.3: 对照 `checklist.md` 逐项验证并勾选
  - [x] SubTask 23.4: 回归检查斜杠菜单、预览、分享页、历史版本、回收站与导出

# Task Dependencies

- Task 2 依赖 Task 1 的存储方案结论
- Task 3 依赖 Task 2
- Task 4 依赖 Task 2、Task 3
- Task 5 依赖 Task 2
- Task 6 依赖 Task 2、Task 5
- Task 7 依赖 Task 6
- Task 8 依赖 Task 4、Task 5
- Task 9 依赖 Task 4–Task 8
- Task 10 可独立开始，与阶段 A 并行
- Task 11 依赖 Task 10 的附件访问能力
- Task 12 依赖 Task 10 的 `Range` 能力
- Task 13 依赖 Task 11、Task 12
- Task 14 依赖 Task 11–Task 13
- Task 15 可独立开始，与阶段 A/B 并行
- Task 16–Task 18 依赖 Task 15 的门禁结论
- Task 19 依赖 Task 16–Task 18
- Task 20 可独立开始
- Task 21 依赖 Task 1 的 HTML 往返结论
- Task 22 可独立开始，与 A–D 并行
- Task 23 依赖 Task 1–Task 22
