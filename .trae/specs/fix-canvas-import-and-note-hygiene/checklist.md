# 画板导入与笔记卫生修复 - 验收清单

## 画板导入
- [x] `convertLakeboardToCanvas` 不再用 `createId("n")` 生成连线端点 nodeId
- [x] Lakeboard `source`/`target` 支持对象与 JSON 字符串两种形态，解析失败时跳过该边
- [x] `connection` 正确映射为 `n/e/s/w` 锚点，箭头字段映射到 `arrowStart`/`arrowEnd`
- [x] 所有输出边的 `from.nodeId` / `to.nodeId` 均存在于 `nodes`
- [x] SVG `<line>` / `<path>` 连线通过端点坐标绑定真实节点，绑定失败即丢弃

## 粘贴管线
- [x] `paste-clean.js` 放行 `data-language`，其它 `data-*` 仍被剥离
- [x] `<pre data-language="x">` 粘贴后生成 language 为 `x` 的代码块
- [x] 无 `text/html` 且纯文本含块级 Markdown 标记时，经解析器插入内容
- [x] 空文档整篇粘贴走整篇替换，非空文档走插入
- [x] 普通纯文本粘贴行为不变
- [x] 代码块内粘贴行为不变

## 字数统计
- [x] `countNoteChars` 跳过 `ns-board` / `ns-flowchart` / `ns-mindmap` 围栏整段
- [x] 编辑器状态栏、预览标题区、导出元信息三处字数同源
- [x] 不再以裸 `content.length` 作为字数来源

## 阅读态画板标题
- [x] 卡片标题优先显示画布 `doc.title`
- [x] 标题为空时回退为类型名
- [x] `data-canvas-title` 与标题栏文本一致且已转义
- [x] 空画布提示与操作按钮结构未变

## 启动恢复
- [x] `restoreNavigation` 恢复笔记前校验路径存在
- [x] 失效路径清理导航缓存并回退当前分区首篇
- [x] 恢复过程 404 不再留下常驻错误提示
- [x] 有效路径恢复行为与原来一致

## 保存语义与版本号
- [x] 已存在笔记缺少 `modified` 返回 400 与明确文案
- [x] 版本不一致返回 409 冲突
- [x] 新建笔记（文件不存在）不因缺少版本号被拒绝
- [x] 服务端对外 `modified` 均为整数毫秒
- [x] 版本比较带容差，浮点误差不产生假冲突
- [x] 前端打开与保存后 `modified` 归一为整数毫秒

## 约束
- [x] 未新增第三方依赖
- [x] 未运行应用/测试/打包
- [x] 未修改与本 Spec 无关的用户改动
- [x] 未删除既有 spec 文档
- [x] Vue 模板保持 Tab 缩进与既有写法
