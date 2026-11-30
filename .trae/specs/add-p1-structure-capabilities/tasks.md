# Tasks

- [x] Task 1: 右侧目录（大纲）浮层
  - [x] SubTask 1.1: 新增 `utils/markdown-headings.js`，从正文提取 ATX 标题（跳过围栏代码块），返回层级、文本与序号
  - [x] SubTask 1.2: 新增 `components/EditorOutline.vue`，按层级缩进展示目录、空态提示、点击滚动到对应标题
  - [x] SubTask 1.3: 为目录增加滚动高亮；编辑模式监听 `.milkdown .editor`，阅读模式监听 `.preview-doc`
  - [x] SubTask 1.4: 编辑页顶栏新增「目录」开关并本地持久化，移动端隐藏；阅读模式复用同一组件

- [x] Task 2: 顶栏直达能力
  - [x] SubTask 2.1: 编辑页顶栏新增历史版本按钮，复用现有 `openHistory()`
  - [x] SubTask 2.2: 新增全屏切换（浏览器 Fullscreen API），同步 `fullscreenchange` 状态，Esc 退出后布局恢复

- [x] Task 3: 纸面滚动范围延伸
  - [x] SubTask 3.1: 在 `MarkdownEditor.vue` 根节点监听滚轮，命中纸面外留白时把滚动量转发给 `.milkdown .editor`
  - [x] SubTask 3.2: 避免与代码块、表格内部滚动冲突

- [x] Task 4: 排版设置面板
  - [x] SubTask 4.1: 新增 `stores/typography.js`，提供全局设置、按笔记覆盖、重置与 CSS 变量输出，键为 `notespace:typography:global` 与 `notespace:typography:note:<path>`
  - [x] SubTask 4.2: 新增 `components/TypographySettings.vue`，包含字体、字号、行距、段距、页宽与作用域选择
  - [x] SubTask 4.3: 在编辑页「更多」菜单增加「排版设置」入口，并将设置以 CSS 变量应用到编辑与阅读

- [x] Task 5: 浮动工具条「清除格式」
  - [x] SubTask 5.1: 通过 `buildToolbar` 在 `function` 组追加「清除格式」按钮与图标
  - [x] SubTask 5.2: 实现清除选区全部 marks 与 stored marks 的命令；无选区时清空当前输入标记

- [x] Task 6: 块手柄与块菜单
  - [x] SubTask 6.1: 在 `MarkdownEditor.vue` 跟踪鼠标所在顶层块，显示块手柄按钮，保留 Crepe 原有拖拽手柄
  - [x] SubTask 6.2: 复用 `ContextMenu` 展示「转为（正文、H1–H6、引用）/ 复制 / 删除 / 上移 / 下移」
  - [x] SubTask 6.3: 处理首块/末块禁用、列表与代码块等非文本块的转换限制、操作后焦点与滚动位置

- [x] Task 7: 列表折叠与待办进度
  - [x] SubTask 7.1: 新增 `utils/list-fold.js` 装饰器插件，为含子列表的列表项提供折叠按钮与折叠态样式
  - [x] SubTask 7.2: 在元信息行展示「待办 n/m」，从正文任务列表统计并随内容更新

- [x] Task 8: 表格与代码块增强
  - [x] SubTask 8.1: 确认表格内置增删行列、对齐、列宽拖拽可用（Crepe 表格控件仅提供图标，无文案配置），补充表头底色与单元格样式
  - [x] SubTask 8.2: 通过 CodeMirror 扩展为代码块开启行号与自动换行
  - [x] SubTask 8.3: 实现代码块全屏（装饰器加类名 + 固定定位 + Esc/按钮退出），光标不在代码块时给出提示

- [x] Task 9: 图片图注与链接卡片
  - [x] SubTask 9.1: 将 Crepe 图片上传、图注占位与确认按钮文案改为中文，限制显示宽高并统一图注样式
  - [x] SubTask 9.2: 新增独立链接段落识别：编辑器装饰器加 `link-card` 类，预览通过 markdown-it 插件输出相同卡片结构
  - [x] SubTask 9.3: 卡片展示域名与链接文本，新窗口打开，不改变 Markdown 链接语法

- [x] Task 10: 粘贴清洗
  - [x] SubTask 10.1: 新增 `utils/paste-clean.js` 与 ProseMirror `handlePaste` 插件，按白名单清洗 HTML（去 style/class/font/颜色/背景）
  - [x] SubTask 10.2: 保留标题、段落、列表、加粗、斜体、删除线、行内代码、链接、图片、表格、引用；纯文本粘贴回退为文本

- [x] Task 11: 文档与静态自检
  - [x] SubTask 11.1: 更新 `docs/editor-roadmap.md`：P1 标记完成、记录范围调整与变更记录
  - [x] SubTask 11.2: 更新 `README.md` 的 P1 能力说明
  - [x] SubTask 11.3: 用 `@vue/compiler-sfc` 校验改动过的 `.vue` 文件，并用 Node 直接测试标题提取、粘贴清洗、链接卡片等纯函数
  - [x] SubTask 11.4: 按 `checklist.md` 逐项自检并修正

# Task Dependencies

- Task 1、Task 2、Task 3、Task 4、Task 5、Task 6、Task 7、Task 10 相互独立，可并行。
- Task 8 的代码块全屏依赖 Task 5 中已扩展的工具栏/命令组织方式，但可独立实现。
- Task 9 的预览侧改动依赖 `components/MarkdownPreview.vue` 与 `utils/editor-extensions.js` 的现有结构。
- Task 11 依赖 Task 1–10 全部完成。
