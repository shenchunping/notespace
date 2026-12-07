# 画布验收笔记

本笔记用于验证画布解读与创作，包含三类画布和文本绘图。

## 需求评审

```ns-board
{
  "version": 1,
  "kind": "board",
  "title": "需求评审画板",
  "nodes": [
    { "id": "n1", "type": "group", "text": "需求分析组", "x": 0, "y": 0, "w": 420, "h": 220 },
    { "id": "n2", "type": "shape", "text": "需求分析", "x": 20, "y": 40, "w": 160, "h": 80, "parentId": "n1" },
    { "id": "n3", "type": "sticky", "text": "审批通过", "x": 220, "y": 40, "w": 160, "h": 120, "parentId": "n1" },
    { "id": "n4", "type": "lane", "text": "泳道 A", "x": 0, "y": 260, "w": 420, "h": 180 },
    { "id": "n5", "type": "text", "text": "补充说明", "x": 20, "y": 300, "w": 160, "h": 64, "parentId": "n4" },
    { "id": "n6", "type": "image", "text": "", "src": "/api/attachments/demo.png", "x": 500, "y": 0, "w": 120, "h": 80 },
    { "id": "n7", "type": "pen", "text": "", "x": 500, "y": 120, "w": 80, "h": 60, "points": [[0, 0], [12, 12]] }
  ],
  "edges": [
    { "id": "e1", "from": { "nodeId": "n2" }, "to": { "nodeId": "n3" }, "label": "提交评审" },
    { "id": "e2", "from": { "nodeId": "n3" }, "to": { "nodeId": "n5" }, "label": "" }
  ]
}
```

## 需求导图

```ns-mindmap
{
  "version": 1,
  "kind": "mindmap",
  "title": "需求分析导图",
  "layout": "both",
  "root": {
    "id": "m1",
    "text": "需求分析",
    "children": [
      { "id": "m2", "text": "审批通过", "note": "需要两天" },
      { "id": "m3", "text": "开始", "icons": ["⭐"], "collapsed": true }
    ]
  },
  "summaries": [{ "id": "s1", "nodeIds": ["m2", "m3"], "text": "关键阶段" }],
  "relationships": [{ "id": "r1", "fromId": "m2", "toId": "m3", "label": "依赖" }]
}
```

## 审批流程

```ns-flowchart
{
  "version": 1,
  "kind": "flowchart",
  "title": "审批流程图",
  "nodes": [
    { "id": "f1", "type": "shape", "shape": "start-end", "text": "开始", "x": 0, "y": 0, "w": 150, "h": 56 },
    { "id": "f2", "type": "shape", "shape": "process", "text": "提交申请", "x": 0, "y": 100, "w": 170, "h": 72 },
    { "id": "f3", "type": "shape", "shape": "decision", "text": "审批通过", "x": 0, "y": 210, "w": 170, "h": 110 },
    { "id": "f4", "type": "shape", "shape": "start-end", "text": "结束", "x": 0, "y": 360, "w": 150, "h": 56 }
  ],
  "edges": [
    { "id": "fe1", "from": { "nodeId": "f1" }, "to": { "nodeId": "f2" }, "label": "发起" },
    { "id": "fe2", "from": { "nodeId": "f2" }, "to": { "nodeId": "f3" }, "label": "" },
    { "id": "fe3", "from": { "nodeId": "f3" }, "to": { "nodeId": "f4" }, "label": "通过" }
  ]
}
```

## 时序图

```mermaid
sequenceDiagram
  participant A as 用户
  participant B as 审批系统
  A->>B: 提交需求分析
  B-->>A: 审批通过
```

## 活动图

```plantuml
@startuml
start
:需求分析;
:审批通过;
stop
@enduml
```
