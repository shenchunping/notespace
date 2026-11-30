// 画布模板库：画板 / 流程图 / 思维导图。

import { DEFAULT_NODE_STYLE, STICKY_COLORS, createId } from './constants.js';
import { createBoardDoc, createFlowchartDoc, createMindmapDoc } from './schema.js';

function makeNode(overrides = {}) {
	const type = overrides.type || 'shape';
	const shape = overrides.shape || (type === 'sticky' ? 'sticky' : type === 'text' ? 'text' : 'roundRect');
	return {
		id: createId('n'),
		type,
		shape,
		x: 0,
		y: 0,
		w: 160,
		h: 80,
		rotation: 0,
		text: '',
		style: { ...DEFAULT_NODE_STYLE, ...(overrides.style || {}) },
		link: '',
		locked: false,
		hidden: false,
		z: 0,
		parentId: null,
		...overrides,
		style: { ...DEFAULT_NODE_STYLE, ...(overrides.style || {}) }
	};
}

function makeEdge(fromId, toId, overrides = {}) {
	return {
		id: createId('e'),
		from: { nodeId: fromId, anchor: overrides.fromAnchor || 'auto' },
		to: { nodeId: toId, anchor: overrides.toAnchor || 'auto' },
		type: overrides.type || 'elbow',
		arrowStart: overrides.arrowStart || 'none',
		arrowEnd: overrides.arrowEnd || 'arrow',
		waypoints: [],
		label: overrides.label || '',
		style: { stroke: '#646a73', strokeWidth: 1.5, strokeStyle: 'solid', ...(overrides.style || {}) }
	};
}

function mindNode(text, children = [], style = {}) {
	return {
		id: createId('m'),
		text,
		note: '',
		link: '',
		icons: [],
		image: null,
		collapsed: false,
		style: {
			fill: '',
			color: '',
			fontSize: 14,
			bold: false,
			italic: false,
			shape: 'roundRect',
			...style
		},
		children
	};
}

function boardBrainstorm() {
	const center = makeNode({
		shape: 'roundRect',
		x: 460,
		y: 330,
		w: 280,
		h: 140,
		text: '核心主题',
		z: 10,
		style: { fill: '#eef2ff', stroke: '#7b61ff', fontSize: 18, fontWeight: 600 }
	});
	const spots = [
		{ x: 100, y: 100, text: '想法一' },
		{ x: 920, y: 100, text: '想法二' },
		{ x: 100, y: 560, text: '想法三' },
		{ x: 920, y: 560, text: '想法四' }
	];
	const stickies = spots.map((spot, index) =>
		makeNode({
			type: 'sticky',
			shape: 'sticky',
			x: spot.x,
			y: spot.y,
			w: 180,
			h: 120,
			text: spot.text,
			z: index + 1,
			style: { fill: STICKY_COLORS[index % STICKY_COLORS.length], stroke: '#e8d9a8' }
		})
	);
	const edges = stickies.map((sticky, index) =>
		makeEdge(center.id, sticky.id, {
			type: 'elbow',
			style: { stroke: '#7b61ff', strokeWidth: 1.5 }
		})
	);
	return createBoardDoc({
		title: '头脑风暴',
		nodes: [center, ...stickies],
		edges
	});
}

function boardQuadrant() {
	const items = [
		{ x: 20, y: 20, text: '重要且紧急', fill: '#ffece8', stroke: '#f54a45' },
		{ x: 620, y: 20, text: '重要不紧急', fill: '#e8f3ff', stroke: '#3370ff' },
		{ x: 20, y: 420, text: '紧急不重要', fill: '#fff7e8', stroke: '#ff7d00' },
		{ x: 620, y: 420, text: '不重要不紧急', fill: '#eef2f0', stroke: '#00a870' }
	];
	const nodes = items.map((item, index) =>
		makeNode({
			shape: 'roundRect',
			x: item.x,
			y: item.y,
			w: 560,
			h: 360,
			text: item.text,
			z: index,
			style: { fill: item.fill, stroke: item.stroke, fontSize: 18, fontWeight: 600, valign: 'top' }
		})
	);
	return createBoardDoc({ title: '四象限', nodes, edges: [] });
}

function boardJourney() {
	const stages = ['了解', '试用', '上手', '熟练', '推荐'];
	const nodes = stages.map((text, index) =>
		makeNode({
			x: 30 + index * 235,
			y: 340,
			w: 200,
			h: 110,
			text: `${index + 1}. ${text}`,
			z: index,
			style: { fill: index % 2 ? '#eef7ff' : '#eefbf3', stroke: index % 2 ? '#3370ff' : '#00a870' }
		})
	);
	const edges = nodes.slice(0, -1).map((node, index) => makeEdge(node.id, nodes[index + 1].id, { type: 'straight' }));
	return createBoardDoc({ title: '用户旅程', nodes, edges });
}

function boardKanban() {
	const lanes = ['待办', '进行中', '已完成'].map((text, index) =>
		makeNode({
			type: 'lane',
			shape: 'laneH',
			x: 30 + index * 400,
			y: 60,
			w: 360,
			h: 640,
			text,
			z: index * 10,
			style: { fill: index % 2 ? '#f7f8fa' : '#fafbfc', stroke: '#dde1e6', radius: 6 }
		})
	);
	const cards = [
		{ lane: 0, text: '需求梳理', x: 60, y: 140 },
		{ lane: 0, text: '竞品调研', x: 60, y: 300 },
		{ lane: 1, text: '画布内核', x: 460, y: 140 },
		{ lane: 2, text: '基础框架', x: 860, y: 140 }
	].map((card, index) =>
		makeNode({
			shape: 'roundRect',
			x: card.x,
			y: card.y,
			w: 300,
			h: 90,
			text: card.text,
			z: 100 + index,
			parentId: lanes[card.lane].id,
			style: { fill: '#ffffff', stroke: '#dde1e6' }
		})
	);
	return createBoardDoc({ title: '看板', nodes: [...lanes, ...cards], edges: [] });
}

function flowBasic() {
	const start = makeNode({
		type: 'shape',
		shape: 'start',
		x: 240,
		y: 40,
		w: 140,
		h: 48,
		text: '开始',
		style: { fill: '#eefbf3', stroke: '#00a870', fontWeight: 600 }
	});
	const process = makeNode({ shape: 'process', x: 240, y: 148, w: 140, h: 64, text: '处理步骤' });
	const decision = makeNode({
		shape: 'decision',
		x: 230,
		y: 272,
		w: 160,
		h: 110,
		text: '条件判断'
	});
	const branchA = makeNode({ shape: 'process', x: 60, y: 460, w: 140, h: 64, text: '分支 A' });
	const branchB = makeNode({ shape: 'process', x: 410, y: 460, w: 140, h: 64, text: '分支 B' });
	const end = makeNode({
		type: 'shape',
		shape: 'end',
		x: 240,
		y: 620,
		w: 140,
		h: 48,
		text: '结束',
		style: { fill: '#eefbf3', stroke: '#00a870', fontWeight: 600 }
	});
	const edges = [
		makeEdge(start.id, process.id),
		makeEdge(process.id, decision.id),
		makeEdge(decision.id, branchA.id, { label: '否' }),
		makeEdge(decision.id, branchB.id, { label: '是' }),
		makeEdge(branchA.id, end.id),
		makeEdge(branchB.id, end.id)
	];
	return createFlowchartDoc({
		title: '基础流程',
		nodes: [start, process, decision, branchA, branchB, end],
		edges
	});
}

function flowApproval() {
	const nodes = [];
	const submit = makeNode({ shape: 'start', x: 220, y: 40, w: 160, h: 48, text: '提交申请', style: { fill: '#eefbf3', stroke: '#00a870', fontWeight: 600 } });
	const manager = makeNode({ shape: 'process', x: 220, y: 140, w: 160, h: 64, text: '主管审批' });
	const decision = makeNode({ shape: 'decision', x: 220, y: 260, w: 160, h: 110, text: '是否通过' });
	const finance = makeNode({ shape: 'process', x: 220, y: 430, w: 160, h: 64, text: '财务审批' });
	const done = makeNode({ shape: 'end', x: 220, y: 550, w: 160, h: 48, text: '流程结束', style: { fill: '#eefbf3', stroke: '#00a870', fontWeight: 600 } });
	const reject = makeNode({ shape: 'process', x: 500, y: 260, w: 160, h: 64, text: '修改申请' });
	nodes.push(submit, manager, decision, finance, done, reject);
	const edges = [
		makeEdge(submit.id, manager.id),
		makeEdge(manager.id, decision.id),
		makeEdge(decision.id, finance.id, { label: '通过' }),
		makeEdge(decision.id, reject.id, { label: '驳回' }),
		makeEdge(finance.id, done.id),
		makeEdge(reject.id, manager.id, { label: '重新提交', type: 'elbow' })
	];
	return createFlowchartDoc({ title: '审批流程', nodes, edges });
}

function flowArchitecture() {
	const client = makeNode({ shape: 'roundRect', x: 40, y: 180, w: 200, h: 80, text: 'Web 客户端', style: { fill: '#e8f3ff', stroke: '#3370ff' } });
	const gateway = makeNode({ shape: 'roundRect', x: 330, y: 180, w: 200, h: 80, text: 'API 网关', style: { fill: '#eef2ff', stroke: '#7b61ff' } });
	const note = makeNode({ shape: 'roundRect', x: 620, y: 70, w: 200, h: 80, text: '笔记服务', style: { fill: '#eefbf3', stroke: '#00a870' } });
	const search = makeNode({ shape: 'roundRect', x: 620, y: 290, w: 200, h: 80, text: '搜索服务', style: { fill: '#eefbf3', stroke: '#00a870' } });
	const db = makeNode({ shape: 'cylinder', x: 930, y: 150, w: 160, h: 140, text: '数据库', style: { fill: '#fff7e8', stroke: '#ff7d00' } });
	const edges = [
		makeEdge(client.id, gateway.id, { type: 'straight' }),
		makeEdge(gateway.id, note.id, { type: 'elbow' }),
		makeEdge(gateway.id, search.id, { type: 'elbow' }),
		makeEdge(note.id, db.id, { type: 'elbow' }),
		makeEdge(search.id, db.id, { type: 'elbow' })
	];
	return createFlowchartDoc({
		title: '系统架构',
		nodes: [client, gateway, note, search, db],
		edges
	});
}

function flowUsecase() {
	const actor = makeNode({
		type: 'text',
		shape: 'text',
		x: 40,
		y: 250,
		w: 120,
		h: 60,
		text: '用户',
		style: { fontSize: 18, fontWeight: 600, color: '#1f2329' }
	});
	const usecases = ['创建笔记', '搜索笔记', '分享笔记'].map((text, index) =>
		makeNode({
			shape: 'ellipse',
			x: 300,
			y: 60 + index * 180,
			w: 200,
			h: 90,
			text,
			style: { fill: '#e8f3ff', stroke: '#3370ff' }
		})
	);
	const edges = usecases.map(usecase => makeEdge(actor.id, usecase.id, { type: 'straight', arrowEnd: 'openArrow' }));
	return createFlowchartDoc({ title: 'UML 用例', nodes: [actor, ...usecases], edges });
}

function mindmapDefault() {
	const root = mindNode(
		'思维导图',
		[mindNode('新建节点'), mindNode('新建节点'), mindNode('新建节点')],
		{ fontSize: 18, bold: true }
	);
	return createMindmapDoc({ title: '思维导图', layout: 'both', theme: 'default', root });
}

function mindmapProject() {
	const root = mindNode(
		'项目计划',
		[
			mindNode('需求分析', [mindNode('用户访谈'), mindNode('竞品调研')]),
			mindNode('设计', [mindNode('交互稿'), mindNode('视觉稿')]),
			mindNode('开发', [mindNode('前端'), mindNode('后端')]),
			mindNode('测试', [mindNode('功能测试'), mindNode('回归测试')])
		],
		{ fontSize: 18, bold: true }
	);
	return createMindmapDoc({ title: '项目计划', layout: 'both', theme: 'default', root });
}

function mindmapMeeting() {
	const root = mindNode(
		'会议纪要',
		[mindNode('议题', [mindNode('进度同步'), mindNode('风险讨论')]), mindNode('结论', [mindNode('方案 A 通过')]), mindNode('待办', [mindNode('补充文档'), mindNode('下周评审')])],
		{ fontSize: 18, bold: true }
	);
	return createMindmapDoc({ title: '会议纪要', layout: 'right', theme: 'blue', root });
}

function mindmapLearning() {
	const root = mindNode(
		'学习笔记',
		[
			mindNode('基础概念', [mindNode('核心术语'), mindNode('基础原理')]),
			mindNode('进阶技巧', [mindNode('性能优化'), mindNode('常见陷阱')]),
			mindNode('实践案例', [mindNode('案例拆解')])
		],
		{ fontSize: 18, bold: true }
	);
	return createMindmapDoc({ title: '学习笔记', layout: 'right', theme: 'green', root });
}

export function canvasTemplates(kind) {
	if (kind === 'flowchart') {
		return [
			{ id: 'blank', label: '空白', description: '从零开始绘制流程图', create: () => createFlowchartDoc({ title: '未命名流程图' }) },
			{ id: 'basic', label: '基础流程', description: '开始、处理、判断与分支', create: flowBasic },
			{ id: 'approval', label: '审批流', description: '带驳回分支的审批流程', create: flowApproval },
			{ id: 'architecture', label: '系统架构', description: '客户端、网关、服务与存储', create: flowArchitecture },
			{ id: 'usecase', label: 'UML 用例', description: '参与者与用例关系', create: flowUsecase }
		];
	}
	if (kind === 'mindmap') {
		return [
			{ id: 'default', label: '默认模板', description: '中心主题 + 3 个子节点', create: mindmapDefault },
			{ id: 'blank', label: '空白', description: '只有一个中心主题', create: () => createMindmapDoc({ title: '未命名导图' }) },
			{ id: 'project', label: '项目计划', description: '阶段拆解与任务分支', create: mindmapProject },
			{ id: 'meeting', label: '会议纪要', description: '议题、结论与待办', create: mindmapMeeting },
			{ id: 'learning', label: '学习笔记', description: '概念、技巧与案例', create: mindmapLearning }
		];
	}
	return [
		{ id: 'blank', label: '空白', description: '自由的空白画布', create: () => createBoardDoc({ title: '未命名画板' }) },
		{ id: 'brainstorm', label: '头脑风暴', description: '中心主题与发散便签', create: boardBrainstorm },
		{ id: 'quadrant', label: '四象限', description: '按重要与紧急划分', create: boardQuadrant },
		{ id: 'journey', label: '用户旅程', description: '串联用户关键阶段', create: boardJourney },
		{ id: 'kanban', label: '看板', description: '三列泳道与卡片', create: boardKanban }
	];
}
