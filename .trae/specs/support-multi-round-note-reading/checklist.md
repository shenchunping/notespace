# Checklist

## A. read_note
- [x] 传入 heading 只返回该章节正文
- [x] 传入 offset/limit 返回正确区间、total 与 nextOffset
- [x] 默认返回仍包含大纲与 truncated 标记
- [x] 画布 JSON 仍被折叠，不进入返回正文
- [x] heading 不存在时返回可读错误

## B. summarize_note
- [x] 能按章节切分正文（无标题时按固定长度切分）
- [x] 每个章节独立调用模型生成摘要
- [x] 返回各节标题与摘要，供模型最终汇总
- [x] 画布 JSON 不进入摘要请求
- [x] 章节摘要失败时返回可读错误
- [x] 章节数量有上限，避免无限调用

## C. 回归
- [x] `npm run verify:all` 通过
- [x] 现有 read_note 默认行为与工具列表兼容
