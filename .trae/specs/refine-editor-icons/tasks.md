# Tasks

- [x] Task 1: 接入 Lucide 图标并建立统一封装
  - [x] SubTask 1.1: 在项目根目录安装 `lucide-vue-next`，确认依赖写入 `package.json` 与 `package-lock.json`
  - [x] SubTask 1.2: 新增 `frontend/src/utils/editor-icons.js`，用语义名称映射表格、图片、绘图所需 Lucide 图标，并保留 ISC 版权说明
  - [x] SubTask 1.3: 新增 `frontend/src/components/EditorIcon.vue`，支持 `name` 与 `size`，默认 `stroke-width: 1.6`、`currentColor`、`aria-hidden`
  - [x] SubTask 1.4: 在图标模块提供 `renderEditorIcon(container, name, size)`，供命令式 DOM 注入复用同一套图标

- [x] Task 2: 替换表格工具条图标
  - [x] SubTask 2.1: 将宽度、全屏/还原、边框、表头、下拉箭头、勾选、底色、对齐、合并、取消合并、更多替换为 `EditorIcon`
  - [x] SubTask 2.2: 保持 28×28 按钮、文字按钮、下拉箭头宽度、激活/禁用状态与 `title` 不变
  - [x] SubTask 2.3: 删除不再使用的 Element Plus 图标导入，确认无残留行内 SVG

- [x] Task 3: 替换图片工具条与「更多」面板图标
  - [x] SubTask 3.1: 一级工具条的左/中/右对齐、尺寸、图注、替换、更多改用 `EditorIcon`，尺寸 18px
  - [x] SubTask 3.2: 「更多」面板的 Alt 文本、链接、比例、焦点、描边、阴影、旋转、全屏查看、下载、重置、删除改用 `EditorIcon`，尺寸 16px
  - [x] SubTask 3.3: 删除被替换的 `imageAlign*Icon`、`imageSizeIcon`、`imageCaptionIcon`、`imageReplaceIcon`、`imageMoreIcon` 常量及不再使用的图标导入，保留未替换区域的导入

- [x] Task 4: 替换文本绘图头部图标
  - [x] SubTask 4.1: 全屏按钮改用 Lucide 最大化/还原图标，语言与模板的 `▾` 改为统一下拉箭头
  - [x] SubTask 4.2: 预览开关按双栏/仅预览状态显示眼睛/铅笔图标，不改变文案与点击行为
  - [x] SubTask 4.3: 确认普通代码块的全屏按钮图标同步更新，头部高度、间距与按钮尺寸不变

- [x] Task 5: 清理与验证
  - [x] SubTask 5.1: 全量搜索并清理本次替换后未使用的图标常量、导入与样式
  - [x] SubTask 5.2: 静态检查全部图标名称存在于语义映射、尺寸为 16/18px、描边为 1.6px、颜色继承 `currentColor`
  - [x] SubTask 5.3: 运行 `npm run format:templates` 并用 `@vue/compiler-sfc` 校验改动文件

# Task Dependencies

- Task 2、Task 3、Task 4 依赖 Task 1
- Task 5 依赖 Task 2、Task 3、Task 4
