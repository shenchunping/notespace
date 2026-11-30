# Tasks

> 本轮只实施 P0（骨架与排版）。P1–P3 见 `spec.md` 的「阶段路线图」，并固化为 `docs/editor-roadmap.md`。

- [x] Task 1: 建立阶段目标文档
  - [x] SubTask 1.1: 新建 `docs/editor-roadmap.md`，写入语雀编辑器能力地图（能力域 / 语雀表现 / 当前实现 / 所属阶段）
  - [x] SubTask 1.2: 写入 P0–P3 各阶段的目标、范围、交付物、验收标准、依赖关系与暂不实现项
  - [x] SubTask 1.3: 加入「变更记录」表格，记录本次立项的时间与内容，供后续阶段追加
  - [x] SubTask 1.4: 在 `README.md` 的编辑相关章节增加指向该文档的入口

- [x] Task 2: 居中纸面与页宽
  - [x] SubTask 2.1: 在 `WorkspaceLayout.vue` 的编辑区增加纸张容器，标题、正文、元信息行统一放入同一纸面
  - [x] SubTask 2.2: `app.css` 增加页宽变量与纸面样式，正文最大宽度 780px，上下留白接近语雀
  - [x] SubTask 2.3: 在「更多」菜单增加宽屏开关，切换纸面最大宽度，状态在当前会话内保持
  - [x] SubTask 2.4: 深色主题下纸面与页面背景保持可辨识层次

- [x] Task 3: 标题与元信息行
  - [x] SubTask 3.1: 在标题下方新增只读元信息行，展示更新时间、字数与保存状态
  - [x] SubTask 3.2: 保存状态变化只更新元信息行，复用现有 `saveStatus`，不新增请求
  - [x] SubTask 3.3: 阅读模式在相同位置展示同款元信息行，编辑与只读视觉一致
  - [x] SubTask 3.4: 标题回车跳转正文首段并触发保存，空标题仍显示「未命名笔记」占位

- [x] Task 4: 语雀式顶栏
  - [x] SubTask 4.1: 顶栏改为左侧侧栏开关、右侧收藏 / 预览 / 分享 / 更多
  - [x] SubTask 4.2: 移除顶栏中的编辑 / 阅读分段控件、附件按钮、上传按钮与独立保存按钮
  - [x] SubTask 4.3: 新增右上角「预览」按钮，复用现有模式切换与保存同步逻辑，切换后按钮文案变为「编辑」
  - [x] SubTask 4.4: 在 `noteMenuItems` 增加「附件（数量）」与「上传文件」，行为与现有弹窗、上传流程一致
  - [x] SubTask 4.5: 清理移除按钮后残留的模板结构、样式与未使用的导入

- [x] Task 5: 统一正文排版
  - [x] SubTask 5.1: 在 `app.css` 定义统一排版变量：正文字号、行高、段距、标题各级字号与间距
  - [x] SubTask 5.2: 让 Crepe 编辑区通过 `:deep()` 覆盖消费同一组变量，代码块、引用、表格、分割线样式统一
  - [x] SubTask 5.3: 让阅读模式 `preview-doc` 的 `MdPreview` 消费同一组变量，去掉两套独立排版
  - [x] SubTask 5.4: 校验中文混排、多级标题、嵌套列表下的间距与首行缩进

- [x] Task 6: 斜杠菜单与空态
  - [x] SubTask 6.1: 在 `MarkdownEditor.vue` 把斜杠菜单分组调整为「基础」「列表」「插入」，文案贴近语雀
  - [x] SubTask 6.2: 保留附件与文本绘图入口，确认未实现的 AI、画板、思维导图、公式不出现
  - [x] SubTask 6.3: 更新正文占位文案，空文档明确提示输入 `/` 插入内容
  - [x] SubTask 6.4: 确认中文名、英文别名与拼音过滤仍可用

- [x] Task 7: 响应式与专注模式
  - [x] SubTask 7.1: 移动端纸面取消左右留白，顶栏单行不换行、不溢出
  - [x] SubTask 7.2: 专注模式隐藏新顶栏后保留悬浮退出入口，退出后恢复布局与滚动位置
  - [x] SubTask 7.3: 确认加锁、回收站、历史版本、分享弹窗等区域不受纸面与顶栏改动影响

- [x] Task 8: 文档与静态自检
  - [x] SubTask 8.1: 更新 `README.md` 中编辑页布局、顶栏入口、预览切换、状态栏与宽屏说明
  - [x] SubTask 8.2: 按 `AGENTS.md` 检查模板缩进与标签写法，可用 `npm run format:templates`
  - [x] SubTask 8.3: 确认无新增 CDN 资源与依赖，未运行应用调试、测试或打包

# Task Dependencies

- Task 1 无依赖，可最先完成
- Task 3 依赖 Task 2
- Task 4 依赖 Task 2
- Task 5 依赖 Task 2、Task 3
- Task 6 与 Task 2–Task 5 无强依赖，可并行
- Task 7 依赖 Task 2、Task 3、Task 4
- Task 8 依赖 Task 1 至 Task 7
