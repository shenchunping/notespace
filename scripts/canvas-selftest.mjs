// 画布内核自测：node scripts/canvas-selftest.mjs

import { anchorPoint } from '../frontend/src/utils/canvas/geometry.js';
import {
	checkCanvasLimits,
	decodeCanvasDocument,
	encodeCanvasDocument
} from '../frontend/src/utils/canvas/codec.js';
import { createHistory } from '../frontend/src/utils/canvas/history.js';
import { layoutMindmap } from '../frontend/src/utils/canvas/layout.js';
import * as mindmap from '../frontend/src/utils/canvas/mindmap.js';
import { renderCanvasSvg } from '../frontend/src/utils/canvas/render.js';
import { buildEdgeGeometry, resolveEdgeEndpoints } from '../frontend/src/utils/canvas/route.js';
import * as scene from '../frontend/src/utils/canvas/scene.js';
import {
	createBoardDoc,
	createFlowchartDoc,
	createMindmapDoc
} from '../frontend/src/utils/canvas/schema.js';
import { canvasTemplates } from '../frontend/src/utils/canvas/templates.js';

let passed = 0;

function check(condition, message) {
	if (!condition) throw new Error(`断言失败：${message}`);
}

function equal(actual, expected, message) {
	if (actual !== expected) throw new Error(`断言失败：${message}（实际 ${actual}，期望 ${expected}）`);
}

function step(name, run) {
	run();
	passed += 1;
	console.log(`✓ ${name}`);
}

function buildBoardFixture() {
	return createBoardDoc({
		title: '往返画板',
		nodes: [
			{ id: 'b1', type: 'shape', shape: 'rect', x: 10, y: 20, w: 120, h: 60, text: '节点 A' },
			{ id: 'b2', type: 'sticky', x: 220, y: 20, w: 140, h: 100, text: '便签 B' }
		],
		edges: [
			{
				id: 'be1',
				from: { nodeId: 'b1', anchor: 'auto' },
				to: { nodeId: 'b2', anchor: 'auto' },
				type: 'curve',
				label: '关联'
			}
		]
	});
}

function buildFlowchartFixture() {
	return createFlowchartDoc({
		title: '往返流程图',
		nodes: [
			{ id: 'f1', type: 'shape', shape: 'start', x: 40, y: 40, w: 120, h: 48, text: '开始' },
			{ id: 'f2', type: 'shape', shape: 'decision', x: 30, y: 160, w: 140, h: 100, text: '判断' }
		],
		edges: [{ id: 'fe1', from: { nodeId: 'f1' }, to: { nodeId: 'f2' }, type: 'elbow' }]
	});
}

function buildMindmapFixture() {
	return createMindmapDoc({
		title: '往返导图',
		layout: 'right',
		theme: 'blue',
		lineStyle: 'curve',
		root: {
			id: 'm-root',
			text: '中心主题',
			note: '备注',
			children: [
				{ id: 'm-1', text: '分支一' },
				{ id: 'm-2', text: '分支二', children: [{ id: 'm-21', text: '叶子' }] }
			]
		}
	});
}

step('三种文档 encode → decode 字段一致', () => {
	const cases = [
		['board', buildBoardFixture()],
		['flowchart', buildFlowchartFixture()],
		['mindmap', buildMindmapFixture()]
	];
	for (const [kind, doc] of cases) {
		const encoded = encodeCanvasDocument(kind, doc);
		const decoded = decodeCanvasDocument(kind, encoded);
		check(decoded.ok, `${kind} 解码成功`);
		equal(decoded.doc.kind, kind, `${kind} kind 一致`);
		equal(decoded.doc.title, doc.title, `${kind} title 一致`);
		equal(encodeCanvasDocument(kind, decoded.doc), encoded, `${kind} 二次编码一致`);
		if (kind === 'mindmap') {
			equal(decoded.doc.root.children.length, 2, '导图子节点数量');
		} else {
			equal(decoded.doc.nodes.length, doc.nodes.length, `${kind} 节点数量`);
			equal(decoded.doc.edges.length, doc.edges.length, `${kind} 连线数量`);
		}
	}
});

step('反引号转义', () => {
	const doc = createBoardDoc({
		title: '转义',
		nodes: [{ id: 'n1', type: 'shape', x: 0, y: 0, w: 100, h: 60, text: 'a`b`c' }]
	});
	const encoded = encodeCanvasDocument('board', doc);
	check(encoded.includes('\\u0060'), '输出包含反引号转义');
	check(!encoded.includes('`'), '输出不含裸反引号');
	const decoded = decodeCanvasDocument('board', encoded);
	check(decoded.ok, '转义后仍可解码');
	equal(decoded.doc.nodes[0].text, 'a`b`c', '反引号原样还原');
});

step('非法 JSON 返回 ok:false', () => {
	const result = decodeCanvasDocument('board', '{ 这不是合法 JSON');
	equal(result.ok, false, '非法 JSON 被拒绝');
	check(typeof result.error === 'string' && result.error.length > 0, '错误信息为中文文案');
	const mismatch = decodeCanvasDocument('mindmap', JSON.stringify({ version: 1, kind: 'board', nodes: [] }));
	equal(mismatch.ok, false, 'kind 不匹配被拒绝');
	const empty = decodeCanvasDocument('flowchart', '');
	check(empty.ok && empty.doc.kind === 'flowchart', '空字符串返回默认文档');
});

step('超限拦截（节点 / 连线 / 笔画点）', () => {
	const base = {
		version: 1,
		kind: 'board',
		title: '超限',
		viewport: { x: 0, y: 0, zoom: 1 },
		background: { grid: true, color: '#ffffff' },
		meta: { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
	};
	const manyNodes = {
		...base,
		nodes: Array.from({ length: 2001 }, (_, index) => ({ id: `n${index}`, type: 'shape' })),
		edges: []
	};
	const nodeResult = decodeCanvasDocument('board', JSON.stringify(manyNodes));
	equal(nodeResult.ok, false, '2001 个节点被拦截');
	check(checkCanvasLimits(manyNodes).length > 0, '节点限制检查有错误');

	const manyEdges = {
		...base,
		nodes: [{ id: 'a', type: 'shape' }, { id: 'b', type: 'shape' }],
		edges: Array.from({ length: 4001 }, (_, index) => ({
			id: `e${index}`,
			from: { nodeId: 'a' },
			to: { nodeId: 'b' }
		}))
	};
	const edgeResult = decodeCanvasDocument('board', JSON.stringify(manyEdges));
	equal(edgeResult.ok, false, '4001 条连线被拦截');

	const manyPoints = {
		...base,
		nodes: [
			{
				id: 'p1',
				type: 'pen',
				points: Array.from({ length: 20001 }, () => [0, 0])
			}
		],
		edges: []
	};
	const pointResult = decodeCanvasDocument('board', JSON.stringify(manyPoints));
	equal(pointResult.ok, false, '20001 个笔画点被拦截');
});

step('思维导图增删改、拖拽换父、outline 往返', () => {
	const doc = buildMindmapFixture();
	const root = doc.root;
	const child = mindmap.addMindChild(root, root.id, '新增子节点');
	check(!!child, '新增子节点');
	const sibling = mindmap.addMindSibling(root, child.id, '同级节点');
	check(!!sibling, '新增同级节点');
	equal(mindmap.findMindParent(root, sibling.id), root, '同级节点父级正确');
	check(mindmap.moveMindNode(root, child.id, sibling.id, 'child'), '拖拽换父成功');
	equal(mindmap.findMindParent(root, child.id), sibling, '换父后父级正确');
	equal(mindmap.moveMindNode(root, sibling.id, child.id, 'child'), false, '禁止移动到自身子树');
	equal(mindmap.countDescendants(root), 5, '根节点后代数量');
	const outline = mindmap.mindmapToOutline(root);
	const restored = mindmap.outlineToMindmap(outline);
	const sourceTexts = mindmap.flattenMindmap(root).map(item => item.text);
	const restoredTexts = mindmap.flattenMindmap(restored.root).map(item => item.text);
	equal(JSON.stringify(restoredTexts), JSON.stringify(sourceTexts), 'outline 往返文本一致');
	equal(mindmap.removeMindNode(root, root.id), false, '根节点不可删除');
	equal(mindmap.removeMindNode(root, sibling.id), true, '普通节点可删除');
});

step('layoutMindmap 产生位置与连线', () => {
	for (const layout of ['both', 'right', 'left', 'org', 'tree']) {
		const doc = createMindmapDoc({
			layout,
			root: {
				id: 'r',
				text: '根节点',
				children: [
					{ id: 'c1', text: '子节点一', children: [{ id: 'c11', text: '孙节点' }] },
					{ id: 'c2', text: '子节点二' },
					{ id: 'c3', text: '子节点三' }
				]
			}
		});
		const result = layoutMindmap(doc);
		equal(result.nodes.length, 5, `${layout} 节点数`);
		equal(result.edges.length, 4, `${layout} 连线数`);
		check(
			result.nodes.every(item => Number.isFinite(item.x) && Number.isFinite(item.y) && item.w > 0 && item.h > 0),
			`${layout} 坐标有限`
		);
		check(result.bounds.w > 0 && result.bounds.h > 0, `${layout} 包围盒有效`);
	}
	const collapsedDoc = createMindmapDoc({
		root: { id: 'r', text: '根', collapsed: true, children: [{ id: 'c1', text: '子' }] }
	});
	equal(layoutMindmap(collapsedDoc).nodes.length, 1, '折叠节点隐藏子树');
});

step('route 生成路径且端点贴合锚点', () => {
	const doc = createBoardDoc({
		nodes: [
			{ id: 'a', type: 'shape', x: 0, y: 0, w: 100, h: 80 },
			{ id: 'b', type: 'shape', x: 420, y: 220, w: 100, h: 80 }
		]
	});
	for (const type of ['straight', 'elbow', 'curve']) {
		const edge = {
			id: 'e1',
			from: { nodeId: 'a', anchor: 'auto' },
			to: { nodeId: 'b', anchor: 'auto' },
			type,
			arrowStart: 'none',
			arrowEnd: 'arrow',
			waypoints: [],
			label: '',
			style: { stroke: '#646a73', strokeWidth: 1.5, strokeStyle: 'solid' }
		};
		const endpoints = resolveEdgeEndpoints(doc, edge);
		const geometry = buildEdgeGeometry(doc, edge);
		check(geometry.d.startsWith('M'), `${type} 路径以 M 开头`);
		check(geometry.points.length >= 2, `${type} 至少两个端点`);
		const expectedStart = anchorPoint(doc.nodes[0], endpoints.from.anchor);
		const expectedEnd = anchorPoint(doc.nodes[1], endpoints.to.anchor);
		check(
			Math.abs(geometry.points[0].x - expectedStart.x) < 0.01 &&
				Math.abs(geometry.points[0].y - expectedStart.y) < 0.01,
			`${type} 起点贴合锚点`
		);
		const last = geometry.points[geometry.points.length - 1];
		check(
			Math.abs(last.x - expectedEnd.x) < 0.01 && Math.abs(last.y - expectedEnd.y) < 0.01,
			`${type} 终点贴合锚点`
		);
	}
});

step('scene 分组、对齐、复制、删除级联', () => {
	const doc = createBoardDoc({
		nodes: [
			{ id: 'a', type: 'shape', x: 0, y: 0, w: 100, h: 100 },
			{ id: 'b', type: 'shape', x: 220, y: 40, w: 120, h: 80 },
			{ id: 'c', type: 'shape', x: 460, y: 120, w: 140, h: 60 },
			{ id: 'child', type: 'shape', x: 10, y: 10, w: 50, h: 50, parentId: 'a' }
		],
		edges: [
			{ id: 'ab', from: { nodeId: 'a' }, to: { nodeId: 'b' } },
			{ id: 'bc', from: { nodeId: 'b' }, to: { nodeId: 'c' } }
		]
	});
	const duplicated = scene.duplicateSelection(doc, ['a', 'b'], ['ab'], 24);
	equal(duplicated.nodeIds.length, 3, '复制包含子节点');
	equal(duplicated.edgeIds.length, 1, '复制内部连线');
	const copyNode = scene.findNode(doc, duplicated.nodeIds[0]);
	check(!!copyNode && copyNode.x === 24, '复制偏移生效');

	const groupId = scene.groupSelection(doc, ['b', 'c']);
	check(!!groupId, '分组返回 groupId');
	equal(scene.findNode(doc, 'b').parentId, groupId, '子节点指向分组');
	equal(scene.ungroup(doc, groupId), true, '解组成功');
	equal(scene.findNode(doc, 'b').parentId, null, '解组后父级清空');

	scene.alignSelection(doc, ['a', 'b', 'c'], 'top');
	check(scene.findNode(doc, 'a').y === scene.findNode(doc, 'b').y, '顶部对齐一致');
	scene.alignSelection(doc, ['a', 'b', 'c'], 'left');
	check(scene.findNode(doc, 'a').x === scene.findNode(doc, 'c').x, '左对齐一致');

	const removed = scene.removeSelection(doc, ['a'], []);
	check(!scene.findNode(doc, 'a'), '节点已删除');
	check(!scene.findNode(doc, 'child'), '子节点级联删除');
	check(removed.edgeIds.includes('ab'), '关联连线级联删除');
	check(scene.findNode(doc, 'b'), '无关节点保留');
});

step('history 随机 100 次 push/undo/redo 后状态一致', () => {
	const history = createHistory({ value: 0 }, { limit: 80 });
	const states = [{ value: 0 }];
	let value = 0;
	for (let index = 0; index < 100; index += 1) {
		value += Math.floor(Math.random() * 5) + 1;
		const state = { value, step: index };
		states.push(state);
		history.push(state, `步骤 ${index}`);
	}
	const last = states[states.length - 1];
	equal(JSON.stringify(history.current()), JSON.stringify(last), '最终状态正确');
	check(history.size() <= 80, '历史长度受 limit 限制');
	check(history.canUndo(), '可以撤销');
	while (history.canUndo()) history.undo();
	check(!history.canRedo() === false, '撤销到底后仍可重做');
	while (history.canRedo()) history.redo();
	equal(JSON.stringify(history.current()), JSON.stringify(last), '重做后回到最新状态');
});

step('模板与渲染冒烟', () => {
	for (const kind of ['board', 'flowchart', 'mindmap']) {
		const templates = canvasTemplates(kind);
		check(templates.length >= 4, `${kind} 模板数量`);
		for (const template of templates) {
			const doc = template.create();
			equal(doc.kind, kind, `${kind}/${template.id} 类型正确`);
			const second = template.create();
			const firstId = kind === 'mindmap' ? doc.root.id : doc.nodes[0]?.id || '';
			const secondId = kind === 'mindmap' ? second.root.id : second.nodes[0]?.id || '';
			if (firstId && secondId) check(firstId !== secondId, `${template.id} 每次生成新 id`);
			const rendered = renderCanvasSvg(kind, doc);
			check(rendered.svg.startsWith('<svg'), `${kind}/${template.id} 渲染成功`);
			check(rendered.width >= 320 && rendered.height >= 240, `${kind}/${template.id} 画布尺寸`);
		}
	}
});

console.log(`canvas selftest passed（${passed} 项）`);
