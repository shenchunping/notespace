# Checklist（AI 绘图全场景测试矩阵）

## A. 画板
- [x] 基础节点（shape/text/sticky）生成合法文档
- [x] 节点分组生成分组框，节点归属正确
- [x] 连线标签保留
- [x] 2 条泳道竖向堆叠
- [x] 9 条泳道按 3 列网格排布
- [x] vertical 泳道按水平方向排列
- [x] 单泳道多卡片自动换行且不越界
- [x] note 合并进卡片文本
- [x] 缺省 key 按节点文本连线
- [x] 重复 key 明确报错
- [x] 悬空连线明确报错
- [x] 非法节点类型明确报错
- [x] 泳道嵌套明确报错
- [x] 超出节点上限明确报错

## B. 流程图
- [x] 全部形状别名（start/end/process/decision/io/data 等）可生成
- [x] 连线支持 key 与节点文本引用
- [x] 连线标签保留
- [x] 环路不报错
- [x] 孤立节点保留
- [x] 未知形状明确报错
- [x] 空节点列表明确报错

## C. 思维导图
- [x] root 深层树生成正确层级
- [x] nodes + parentId 生成层级
- [x] summaries/relationships 保留
- [x] floating 明确报错（当前不支持）
- [x] 非法 parentId 明确报错
- [x] 空内容明确报错

## D. 文本绘图
- [x] mermaid 围栏闭合且源码一致
- [x] plantuml 围栏闭合
- [x] graphviz 使用 dot 围栏
- [x] flowchartjs 使用 flowchart 围栏
- [x] 未知语言明确报错
- [x] 空源码明确报错
- [x] 源码包含围栏时明确报错

## E. 工具与回归
- [x] `propose_create_canvas` 透传 board/mindmap/flowchart
- [x] 非法 kind 报错
- [x] 工具调用 running → proposal → done 只保留一张卡片
- [x] 历史消息无残留「运行中」卡片
- [x] 插入提案默认渲染 Markdown（含 Mermaid），源码折叠
- [x] 泳道图为网格布局，不再是细长竖条
- [x] 读取类工具截断结果不再显示 JSON 片段（改为友好摘要）
- [x] 上游请求超时延长至 30 分钟并支持环境变量覆盖

## F. 真实 AI 验收
- [x] Mermaid 文本绘图提案可渲染（复用真实会话）
- [x] 流程图提示返回可插入提案（真实模型，约 30–40s）
- [x] 思维导图提示返回可插入提案（真实模型，约 40s）
- [x] 三种图插入后正常显示，撤销后笔记恢复
- [x] 插入后删除临时测试内容不残留
- [x] `npm run verify:all` 通过，0 失败（141 tests / 139 pass / 2 skipped）
- [x] 测试报告已记录结果与证据
