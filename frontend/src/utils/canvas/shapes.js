// 形状库：面板分组与统一几何路径。

function fmt(value) {
	const num = Number(value);
	if (!Number.isFinite(num)) return '0';
	return String(Math.round(num * 10) / 10);
}

function sizeOf(w, h) {
	return { w: Math.max(1, Number(w) || 1), h: Math.max(1, Number(h) || 1) };
}

export const BOARD_SHAPES = [
	{
		group: '基础',
		items: [
			{ id: 'rect', label: '矩形', w: 160, h: 80 },
			{ id: 'roundRect', label: '圆角矩形', w: 160, h: 80 },
			{ id: 'ellipse', label: '椭圆', w: 160, h: 100 },
			{ id: 'circle', label: '圆形', w: 100, h: 100 }
		]
	},
	{
		group: '流程',
		items: [
			{ id: 'diamond', label: '菱形', w: 140, h: 100 },
			{ id: 'triangle', label: '三角形', w: 140, h: 110 },
			{ id: 'hexagon', label: '六边形', w: 160, h: 90 },
			{ id: 'parallelogram', label: '平行四边形', w: 170, h: 80 }
		]
	},
	{
		group: '特殊',
		items: [
			{ id: 'cylinder', label: '圆柱', w: 120, h: 120 },
			{ id: 'document', label: '文档', w: 150, h: 110 },
			{ id: 'cloud', label: '云', w: 160, h: 100 },
			{ id: 'arrow', label: '箭头', w: 160, h: 80 },
			{ id: 'sticky', label: '便签', w: 140, h: 120 }
		]
	}
];

export const FLOWCHART_SHAPES = [
	{
		group: '流程',
		items: [
			{ id: 'start', label: '开始', w: 120, h: 48 },
			{ id: 'end', label: '结束', w: 120, h: 48 },
			{ id: 'process', label: '处理', w: 140, h: 64 },
			{ id: 'decision', label: '判断', w: 140, h: 100 },
			{ id: 'data', label: '数据', w: 160, h: 72 },
			{ id: 'subprocess', label: '子流程', w: 150, h: 70 }
		]
	},
	{
		group: '其他',
		items: [
			{ id: 'manual', label: '人工', w: 150, h: 70 },
			{ id: 'note', label: '注释', w: 150, h: 90 }
		]
	},
	{
		group: '泳道',
		items: [
			{ id: 'laneH', label: '泳道水平', w: 480, h: 180 },
			{ id: 'laneV', label: '泳道垂直', w: 220, h: 480 }
		]
	}
];

function roundRectPath(w, h, radius) {
	const r = Math.min(radius, w / 2, h / 2);
	return `M ${fmt(r)} 0 H ${fmt(w - r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w)} ${fmt(r)} V ${fmt(h - r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w - r)} ${fmt(h)} H ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 0 ${fmt(h - r)} V ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(r)} 0 Z`;
}

function polygonPath(points) {
	return `${points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${fmt(point[0])} ${fmt(point[1])}`).join(' ')} Z`;
}

export function shapePath(shape, w, h) {
	const { w: width, h: height } = sizeOf(w, h);
	const name = String(shape || 'rect');
	switch (name) {
		case 'roundRect':
			return { kind: 'path', d: roundRectPath(width, height, 12) };
		case 'ellipse':
			return { kind: 'ellipse', cx: width / 2, cy: height / 2, rx: width / 2, ry: height / 2 };
		case 'circle': {
			const r = Math.min(width, height) / 2;
			return { kind: 'ellipse', cx: width / 2, cy: height / 2, rx: r, ry: r };
		}
		case 'diamond':
			return {
				kind: 'path',
				d: polygonPath([
					[width / 2, 0],
					[width, height / 2],
					[width / 2, height],
					[0, height / 2]
				])
			};
		case 'triangle':
			return {
				kind: 'path',
				d: polygonPath([
					[width / 2, 0],
					[width, height],
					[0, height]
				])
			};
		case 'hexagon':
			return {
				kind: 'path',
				d: polygonPath([
					[width * 0.25, 0],
					[width * 0.75, 0],
					[width, height / 2],
					[width * 0.75, height],
					[width * 0.25, height],
					[0, height / 2]
				])
			};
		case 'parallelogram':
			return {
				kind: 'path',
				d: polygonPath([
					[width * 0.2, 0],
					[width, 0],
					[width * 0.8, height],
					[0, height]
				])
			};
		case 'cylinder': {
			const rx = width / 2;
			const ry = Math.min(height * 0.16, height / 3);
			return {
				kind: 'path',
				d: `M 0 ${fmt(ry)} A ${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(width)} ${fmt(ry)} V ${fmt(height - ry)} A ${fmt(rx)} ${fmt(ry)} 0 0 1 0 ${fmt(height - ry)} Z`
			};
		}
		case 'document':
			return {
				kind: 'path',
				d: `M 0 0 H ${fmt(width)} V ${fmt(height * 0.84)} Q ${fmt(width * 0.76)} ${fmt(height)} ${fmt(width * 0.5)} ${fmt(height * 0.9)} Q ${fmt(width * 0.24)} ${fmt(height * 0.8)} 0 ${fmt(height * 0.96)} Z`
			};
		case 'cloud':
			return {
				kind: 'path',
				d: `M ${fmt(width * 0.28)} ${fmt(height * 0.82)} C ${fmt(width * 0.05)} ${fmt(height * 0.82)} ${fmt(width * 0.02)} ${fmt(height * 0.48)} ${fmt(width * 0.22)} ${fmt(height * 0.42)} C ${fmt(width * 0.2)} ${fmt(height * 0.16)} ${fmt(width * 0.48)} ${fmt(height * 0.04)} ${fmt(width * 0.62)} ${fmt(height * 0.2)} C ${fmt(width * 0.78)} ${fmt(height * 0.04)} ${fmt(width * 0.98)} ${fmt(height * 0.18)} ${fmt(width * 0.9)} ${fmt(height * 0.44)} C ${fmt(width * 1)} ${fmt(height * 0.58)} ${fmt(width * 0.94)} ${fmt(height * 0.82)} ${fmt(width * 0.74)} ${fmt(height * 0.82)} Z`
			};
		case 'arrow':
			return {
				kind: 'path',
				d: polygonPath([
					[0, height * 0.3],
					[width * 0.6, height * 0.3],
					[width * 0.6, 0],
					[width, height / 2],
					[width * 0.6, height],
					[width * 0.6, height * 0.7],
					[0, height * 0.7]
				])
			};
		case 'start':
		case 'end':
		case 'capsule':
			return { kind: 'path', d: roundRectPath(width, height, height / 2) };
		case 'manual':
			return {
				kind: 'path',
				d: polygonPath([
					[width * 0.12, 0],
					[width * 0.88, 0],
					[width, height],
					[0, height]
				])
			};
		case 'note':
			return {
				kind: 'path',
				d: `M 0 0 H ${fmt(width * 0.82)} L ${fmt(width)} ${fmt(height * 0.18)} V ${fmt(height)} H 0 Z`
			};
		case 'sticky':
		case 'rect':
		case 'process':
		case 'decision':
		case 'data':
		case 'subprocess':
		case 'laneH':
		case 'laneV':
		case 'group':
		case 'text':
		case 'mindmap':
		default:
			return { kind: 'path', d: `M 0 0 H ${fmt(width)} V ${fmt(height)} H 0 Z` };
	}
}
