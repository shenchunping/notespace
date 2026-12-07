# Checklist

- [x] 工具卡折叠态显示 preview 文案，不再直接展示原始 JSON 结果
- [x] 工具卡展开态仍能看到完整参数、结果或错误
- [x] 节点缺少 `key` 的画板提案可生成并插入画布
- [x] 节点缺少 `key` 的流程图提案可生成并插入画布
- [x] 连线 `from`/`to` 使用节点文本时可正确解析
- [x] 节点文本重复时自动生成不冲突的键，画布仍可生成
- [x] 显式重复 `key` 仍报「key 重复」
- [x] 连线引用不存在的节点仍报「起点/终点不存在」
- [x] `kind: mindmap` 且使用 `nodes` 时 payload 保留 nodes
- [x] 工具定义包含 nodes/edges 字段说明与 key 可选提示
- [x] `npm run verify:all` 通过，0 失败
- [x] 修改的 Vue SFC 编译检查通过
