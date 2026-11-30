# Tasks

- [x] Task 1: 修复替换图片并补齐上传反馈
  - [x] SubTask 1.1: 统一 `uploadImage` 返回值为字符串 URL 的处理，移除错误的 `.url` 读取
  - [x] SubTask 1.2: 替换期间显示「正在替换图片」浮层并避免重复点击，失败时提示且保留原图
  - [x] SubTask 1.3: 替换成功后保留全部 `#ns-img` 样式与图注，并维持选中状态

- [x] Task 2: 支持粘贴与拖拽图片上传
  - [x] SubTask 2.1: 在 `handlePaste` 中识别 `image/*` 文件，阻止默认粘贴并记录光标位置
  - [x] SubTask 2.2: 在 `handleDrop` 中识别 `image/*` 文件，阻止浏览器默认打开文件，记录释放位置
  - [x] SubTask 2.3: 多文件按顺序上传，上传期间在落点显示「正在上传图片 (1/3)」浮层，失败提示并继续后续文件
  - [x] SubTask 2.4: 上传完成后在记录位置插入图片块（位置失效时回落到当前光标），并支持直接编辑图注

- [x] Task 3: 增加四角拖拽缩放尺寸提示
  - [x] SubTask 3.1: 缩放状态记录当前百分比与像素宽度，新增跟随图片的尺寸提示浮层
  - [x] SubTask 3.2: 拖拽中随指针实时更新提示，松开、取消、滚动或窗口变化时清理
  - [x] SubTask 3.3: 限制宽度 1%–100%，缩放结束后尺寸面板数值与选中状态同步

- [x] Task 4: 增强图片操作条与键盘交互
  - [x] SubTask 4.1: 在「更多」面板增加「下载图片」，使用 `fetch` + Blob 下载，失败回退新窗口打开
  - [x] SubTask 4.2: 在「更多」面板展示文件名与原始尺寸，无法获取时隐藏对应项
  - [x] SubTask 4.3: 实现 Esc 取消图片选中并把光标放到图片后，保持「灯箱 → 弹层 → 选中」的关闭优先级
  - [x] SubTask 4.4: 验证选中图片后 Delete/Backspace 删除与撤销恢复，必要时补充处理

- [x] Task 5: 实现图片加载失败占位
  - [x] SubTask 5.1: 配置 `onImageLoadError`，为失败图片添加错误标记类，成功加载时不残留
  - [x] SubTask 5.2: 增加「图片加载失败」占位与提示样式，选中后仍可使用替换、重置、删除
  - [x] SubTask 5.3: 替换成功或重置后自动清除错误状态

- [x] Task 6: 样式、格式化与验证
  - [x] SubTask 6.1: 补齐浅色与深色主题下上传浮层、尺寸提示、错误占位、下载与信息行的样式
  - [x] SubTask 6.2: 运行 `npm run format:templates` 整理模板区域
  - [x] SubTask 6.3: 运行 `npm run build` 确认构建通过
  - [x] SubTask 6.4: 使用内置浏览器实测：粘贴、拖拽、替换、缩放提示、下载、图片信息、Esc、删除、失败占位、深色模式
  - [x] SubTask 6.5: 更新 `docs/editor-roadmap.md` 的图片能力与变更记录

# Task Dependencies

- Task 2 与 Task 1 相互独立，可并行
- Task 3 与 Task 4 相互独立，可并行
- Task 5 依赖 Task 1（替换能力）
- Task 6 依赖 Task 1–5 完成
