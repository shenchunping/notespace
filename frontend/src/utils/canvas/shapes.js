// 形状库：直接搬用画板「基础图形 / 流程图 / Smart / UML / ER」五组原版图形与图标。

import { YUQUE_CATALOG, YUQUE_STENCILS } from './yuque-shapes.js';

function fmt(value) {
	const num = Number(value);
	if (!Number.isFinite(num)) return '0';
	return String(Math.round(num * 100) / 100);
}

function sizeOf(w, h) {
	return { w: Math.max(1, Number(w) || 1), h: Math.max(1, Number(h) || 1) };
}

function rectPath(w, h) {
	return `M 0 0 H ${fmt(w)} V ${fmt(h)} H 0 Z`;
}

function roundRectPath(w, h, radius) {
	const r = Math.min(radius, w / 2, h / 2);
	return `M ${fmt(r)} 0 H ${fmt(w - r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w)} ${fmt(r)} V ${fmt(h - r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w - r)} ${fmt(h)} H ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 0 ${fmt(h - r)} V ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(r)} 0 Z`;
}

function polygonPath(points) {
	return `${points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${fmt(point[0])} ${fmt(point[1])}`).join(' ')} Z`;
}

function line(x1, y1, x2, y2) {
	return `M ${fmt(x1)} ${fmt(y1)} L ${fmt(x2)} ${fmt(y2)}`;
}

function diamondPath(w, h) {
	return polygonPath([
		[w / 2, 0],
		[w, h / 2],
		[w / 2, h],
		[0, h / 2]
	]);
}

function trianglePath(w, h) {
	return polygonPath([
		[w / 2, 0],
		[w, h],
		[0, h]
	]);
}

function invertedTrianglePath(w, h) {
	return polygonPath([
		[0, 0],
		[w, 0],
		[w / 2, h]
	]);
}

function hexagonPath(w, h) {
	return polygonPath([
		[w * 0.25, 0],
		[w * 0.75, 0],
		[w, h / 2],
		[w * 0.75, h],
		[w * 0.25, h],
		[0, h / 2]
	]);
}

function parallelogramPath(w, h) {
	return polygonPath([
		[w * 0.2, 0],
		[w, 0],
		[w * 0.8, h],
		[0, h]
	]);
}

function documentD(w, h, dx = 0, dy = 0) {
	const right = dx + w;
	const bottom = dy + h;
	return `M ${fmt(dx)} ${fmt(dy)} H ${fmt(right)} V ${fmt(dy + h * 0.86)} C ${fmt(dx + w * 0.72)} ${fmt(bottom)} ${fmt(dx + w * 0.7)} ${fmt(dy + h * 0.78)} ${fmt(dx + w * 0.5)} ${fmt(dy + h * 0.88)} C ${fmt(dx + w * 0.3)} ${fmt(dy + h * 0.98)} ${fmt(dx + w * 0.28)} ${fmt(dy + h * 0.8)} ${fmt(dx)} ${fmt(dy + h * 0.96)} Z`;
}

function cylinderGeometry(w, h) {
	const rx = w / 2;
	const ry = Math.min(h * 0.18, h / 3);
	return {
		kind: 'path',
		d: `M 0 ${fmt(ry)} A ${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(w)} ${fmt(ry)} V ${fmt(h - ry)} A ${fmt(rx)} ${fmt(ry)} 0 0 1 0 ${fmt(h - ry)} Z`,
		lines: [`M 0 ${fmt(ry)} A ${fmt(rx)} ${fmt(ry)} 0 0 0 ${fmt(w)} ${fmt(ry)}`]
	};
}

function displayD(w, h) {
	return `M 0 ${fmt(h * 0.16)} C ${fmt(w * 0.25)} 0 ${fmt(w * 0.5)} ${fmt(h * 0.32)} ${fmt(w * 0.75)} ${fmt(h * 0.16)} C ${fmt(w * 0.88)} ${fmt(h * 0.06)} ${fmt(w * 0.95)} ${fmt(h * 0.1)} ${fmt(w)} ${fmt(h * 0.12)} V ${fmt(h * 0.84)} C ${fmt(w * 0.75)} ${fmt(h)} ${fmt(w * 0.5)} ${fmt(h * 0.68)} ${fmt(w * 0.25)} ${fmt(h * 0.84)} C ${fmt(w * 0.12)} ${fmt(h * 0.92)} ${fmt(w * 0.05)} ${fmt(h * 0.88)} 0 ${fmt(h * 0.88)} Z`;
}

function delayD(w, h) {
	const r = h / 2;
	return `M 0 ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(r)} 0 H ${fmt(w)} V ${fmt(h)} H ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 0 ${fmt(r)} Z`;
}

function domedD(w, h) {
	return `M 0 ${fmt(h * 0.5)} A ${fmt(w / 2)} ${fmt(h * 0.5)} 0 0 1 ${fmt(w)} ${fmt(h * 0.5)} V ${fmt(h)} H 0 Z`;
}

function speechPath(width, height) {
	const r = Math.min(14, width * 0.12, height * 0.24);
	const tailH = Math.min(14, height * 0.16);
	const tailW = Math.min(16, width * 0.14);
	const tailX = Math.min(Math.max(width * 0.3, r + tailW + 2), width * 0.6);
	const baseY = height - tailH;
	return `M ${fmt(r)} 0 H ${fmt(width - r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(width)} ${fmt(r)} V ${fmt(baseY - r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(width - r)} ${fmt(baseY)} H ${fmt(tailX + tailW)} L ${fmt(tailX)} ${fmt(height)} L ${fmt(tailX - tailW)} ${fmt(baseY)} H ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 0 ${fmt(baseY - r)} V ${fmt(r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(r)} 0 Z`;
}

function speechSquarePath(width, height) {
	const tailH = Math.min(14, height * 0.16);
	const tailW = Math.min(16, width * 0.14);
	const tailX = Math.min(Math.max(width * 0.28, tailW + 6), width * 0.6);
	const baseY = height - tailH;
	return `M 0 0 H ${fmt(width)} V ${fmt(baseY)} H ${fmt(tailX + tailW)} L ${fmt(tailX)} ${fmt(height)} L ${fmt(tailX - tailW)} ${fmt(baseY)} H 0 Z`;
}

function tableLines(width, height, header) {
	if (header) {
		return [
			`M 0 ${fmt(height * 0.28)} H ${fmt(width)}`,
			`M 0 ${fmt(height * 0.64)} H ${fmt(width)}`,
			`M ${fmt(width / 2)} ${fmt(height * 0.28)} V ${fmt(height)}`
		];
	}
	return [
		`M ${fmt(width / 3)} 0 V ${fmt(height)}`,
		`M ${fmt((width * 2) / 3)} 0 V ${fmt(height)}`,
		`M 0 ${fmt(height / 3)} H ${fmt(width)}`,
		`M 0 ${fmt((height * 2) / 3)} H ${fmt(width)}`
	];
}

function arrowPath(w, h) {
	return polygonPath([
		[0, h * 0.3],
		[w * 0.6, h * 0.3],
		[w * 0.6, 0],
		[w, h / 2],
		[w * 0.6, h],
		[w * 0.6, h * 0.7],
		[0, h * 0.7]
	]);
}

function starPath(w, h) {
	const cx = w / 2;
	const cy = h / 2;
	const rx = w / 2;
	const ry = h / 2;
	const points = [];
	for (let index = 0; index < 10; index += 1) {
		const angle = -Math.PI / 2 + (Math.PI / 5) * index;
		const scale = index % 2 === 0 ? 1 : 0.42;
		points.push([cx + Math.cos(angle) * rx * scale, cy + Math.sin(angle) * ry * scale]);
	}
	return polygonPath(points);
}

function crossPath(w, h) {
	return polygonPath([
		[w / 3, 0],
		[(w * 2) / 3, 0],
		[(w * 2) / 3, h / 3],
		[w, h / 3],
		[w, (h * 2) / 3],
		[(w * 2) / 3, (h * 2) / 3],
		[(w * 2) / 3, h],
		[w / 3, h],
		[w / 3, (h * 2) / 3],
		[0, (h * 2) / 3],
		[0, h / 3],
		[w / 3, h / 3]
	]);
}

// ---------- 基础图形 ----------
const GEOMETRY = {
	rect: (w, h) => ({ kind: 'path', d: rectPath(w, h) }),
	roundRect: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, 12) }),
	ellipse: (w, h) => ({ kind: 'ellipse', cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 }),
	circle: (w, h) => {
		const r = Math.min(w, h) / 2;
		return { kind: 'ellipse', cx: w / 2, cy: h / 2, rx: r, ry: r };
	},
	triangle: (w, h) => ({ kind: 'path', d: trianglePath(w, h) }),
	diamond: (w, h) => ({ kind: 'path', d: diamondPath(w, h) }),
	parallelogram: (w, h) => ({ kind: 'path', d: parallelogramPath(w, h) }),
	trapezoid: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[w * 0.2, 0],
				[w * 0.8, 0],
				[w, h],
				[0, h]
			])
		}),
	cross: (w, h) => ({ kind: 'path', d: crossPath(w, h) }),
	speech: (w, h) => ({ kind: 'path', d: speechPath(w, h) }),
	speechSquare: (w, h) => ({ kind: 'path', d: speechSquarePath(w, h) }),
	pentagon: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[w / 2, 0],
				[w, h * 0.38],
				[w * 0.82, h],
				[w * 0.18, h],
				[0, h * 0.38]
			])
		}),
	star: (w, h) => ({ kind: 'path', d: starPath(w, h) }),
	arrowLeft: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[w, h * 0.3],
				[w * 0.4, h * 0.3],
				[w * 0.4, 0],
				[0, h / 2],
				[w * 0.4, h],
				[w * 0.4, h * 0.7],
				[w, h * 0.7]
			])
		}),
	arrowRight: (w, h) => ({ kind: 'path', d: arrowPath(w, h) }),
	arrow: (w, h) => ({ kind: 'path', d: arrowPath(w, h) }),
	arrowDouble: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[0, h / 2],
				[w * 0.28, 0],
				[w * 0.28, h * 0.3],
				[w * 0.72, h * 0.3],
				[w * 0.72, 0],
				[w, h / 2],
				[w * 0.72, h],
				[w * 0.72, h * 0.7],
				[w * 0.28, h * 0.7],
				[w * 0.28, h]
			])
		}),
	chevron: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[0, 0],
				[w * 0.7, 0],
				[w, h / 2],
				[w * 0.7, h],
				[0, h],
				[w * 0.3, h / 2]
			])
		}),
	hexagon: (w, h) => ({ kind: 'path', d: hexagonPath(w, h) }),
	cylinder: (w, h) => cylinderGeometry(w, h),
	document: (w, h) => ({ kind: 'path', d: documentD(w, h) }),
	cloud: (w, h) =>
		({
			kind: 'path',
			d: `M ${fmt(w * 0.28)} ${fmt(h * 0.82)} C ${fmt(w * 0.05)} ${fmt(h * 0.82)} ${fmt(w * 0.02)} ${fmt(h * 0.48)} ${fmt(w * 0.22)} ${fmt(h * 0.42)} C ${fmt(w * 0.2)} ${fmt(h * 0.16)} ${fmt(w * 0.48)} ${fmt(h * 0.04)} ${fmt(w * 0.62)} ${fmt(h * 0.2)} C ${fmt(w * 0.78)} ${fmt(h * 0.04)} ${fmt(w * 0.98)} ${fmt(h * 0.18)} ${fmt(w * 0.9)} ${fmt(h * 0.44)} C ${fmt(w * 1)} ${fmt(h * 0.58)} ${fmt(w * 0.94)} ${fmt(h * 0.82)} ${fmt(w * 0.74)} ${fmt(h * 0.82)} Z`
		}),
	table: (w, h) => ({ kind: 'path', d: rectPath(w, h), lines: tableLines(w, h, false) }),
	tableHeader: (w, h) => ({ kind: 'path', d: rectPath(w, h), lines: tableLines(w, h, true) }),
	sticky: (w, h) => ({ kind: 'path', d: rectPath(w, h) }),

	// ---------- 流程图 ----------
	process: (w, h) => ({ kind: 'path', d: rectPath(w, h) }),
	decision: (w, h) => ({ kind: 'path', d: diamondPath(w, h) }),
	terminal: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, h / 2) }),
	start: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, h / 2) }),
	end: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, h / 2) }),
	capsule: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, h / 2) }),
	predefined: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [line(w * 0.22, 0, w * 0.22, h), line(w * 0.78, 0, w * 0.78, h)]
	}),
	subprocess: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [line(w * 0.22, 0, w * 0.22, h), line(w * 0.78, 0, w * 0.78, h)]
	}),
	multiDocument: (w, h) => ({
		kind: 'path',
		d: documentD(w * 0.86, h * 0.86, 0, h * 0.14),
		lines: [documentD(w * 0.86, h * 0.86, w * 0.14, 0)]
	}),
	data: (w, h) => ({ kind: 'path', d: parallelogramPath(w, h) }),
	preparation: (w, h) => ({ kind: 'path', d: hexagonPath(w, h) }),
	manualInput: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[0, h],
				[w * 0.18, 0],
				[w, 0],
				[w, h]
			])
		}),
	database: (w, h) => cylinderGeometry(w, h),
	internalStorage: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [line(0, h * 0.28, w, h * 0.28), line(w * 0.28, 0, w * 0.28, h * 0.28)]
	}),
	dividedProcess: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [line(w * 0.25, 0, w * 0.25, h), line(w * 0.75, 0, w * 0.75, h)]
	}),
	display: (w, h) => ({ kind: 'path', d: displayD(w, h) }),
	invertedTrapezoid: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[0, 0],
				[w, 0],
				[w * 0.8, h],
				[w * 0.2, h]
			])
		}),
	delay: (w, h) => ({ kind: 'path', d: delayD(w, h) }),
	callout: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[0, 0],
				[w * 0.76, 0],
				[w, h / 2],
				[w * 0.76, h],
				[0, h]
			])
		}),
	invertedTriangle: (w, h) => ({ kind: 'path', d: invertedTrianglePath(w, h) }),
	connector: (w, h) => {
		const r = Math.min(w, h) / 2;
		return { kind: 'ellipse', cx: w / 2, cy: h / 2, rx: r, ry: r };
	},
	summingJunction: (w, h) => {
		const r = Math.min(w, h) / 2;
		return {
			kind: 'ellipse',
			cx: w / 2,
			cy: h / 2,
			rx: r,
			ry: r,
			lines: [line(w / 2 - r * 0.6, h / 2, w / 2 + r * 0.6, h / 2), line(w / 2, h / 2 - r * 0.6, w / 2, h / 2 + r * 0.6)]
		};
	},
	connectorX: (w, h) => {
		const r = Math.min(w, h) / 2;
		return {
			kind: 'ellipse',
			cx: w / 2,
			cy: h / 2,
			rx: r,
			ry: r,
			lines: [line(w / 2 - r * 0.5, h / 2 - r * 0.5, w / 2 + r * 0.5, h / 2 + r * 0.5), line(w / 2 + r * 0.5, h / 2 - r * 0.5, w / 2 - r * 0.5, h / 2 + r * 0.5)]
		};
	},
	tag: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[w * 0.18, 0],
				[w, 0],
				[w, h],
				[w * 0.18, h],
				[0, h / 2]
			])
		}),
	bookmark: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[0, 0],
				[w, 0],
				[w, h * 0.72],
				[w / 2, h],
				[0, h * 0.72]
			])
		}),
	domedRect: (w, h) => ({ kind: 'path', d: domedD(w, h) }),
	thinDiamond: (w, h) => ({ kind: 'path', d: diamondPath(w, h) }),
	bowtie: (w, h) => ({
		kind: 'path',
		d: `M 0 0 L ${fmt(w / 2)} ${fmt(h / 2)} L 0 ${fmt(h)} Z M ${fmt(w)} 0 L ${fmt(w / 2)} ${fmt(h / 2)} L ${fmt(w)} ${fmt(h)} Z`
	}),
	doubleLine: (w, h) => ({ kind: 'path', d: '', lines: [line(0, h * 0.34, w, h * 0.34), line(0, h * 0.66, w, h * 0.66)] }),
	dataStore: (w, h) => ({
		kind: 'path',
		d: '',
		lines: [line(0, 0, 0, h), line(0, 0, w * 0.5, 0), line(0, h, w * 0.5, h), line(w * 0.55, h * 0.25, w, h * 0.25), line(w * 0.55, h * 0.5, w, h * 0.5), line(w * 0.55, h * 0.75, w, h * 0.75)]
	}),

	// ---------- Smart ----------
	pyramid: (w, h) => ({ kind: 'path', d: trianglePath(w, h), lines: [line(w * 0.22, h * 0.44, w * 0.78, h * 0.44), line(w * 0.34, h * 0.68, w * 0.66, h * 0.68)] }),
	pyramidLayers: (w, h) => ({
		kind: 'path',
		d: trianglePath(w, h),
		lines: [line(w * 0.2, h * 0.4, w * 0.8, h * 0.4), line(w * 0.32, h * 0.62, w * 0.68, h * 0.62), line(w * 0.42, h * 0.8, w * 0.58, h * 0.8), line(w / 2, h * 0.4, w / 2, h)]
	}),
	flowArrow: (w, h) =>
		({
			kind: 'path',
			d: polygonPath([
				[0, 0],
				[w * 0.7, 0],
				[w, h / 2],
				[w * 0.7, h],
				[0, h],
				[w * 0.3, h / 2]
			])
		}),
	formCard: (w, h) => ({
		kind: 'path',
		d: roundRectPath(w, h, 6),
		lines: [line(0, h * 0.28, w, h * 0.28), line(w * 0.12, h * 0.48, w * 0.5, h * 0.48), line(w * 0.12, h * 0.64, w * 0.62, h * 0.64), line(w * 0.12, h * 0.8, w * 0.42, h * 0.8)]
	}),

	// ---------- UML ----------
	actor: (w, h) => {
		const r = Math.min(w * 0.16, h * 0.15);
		return {
			kind: 'ellipse',
			cx: w / 2,
			cy: h * 0.16,
			rx: r,
			ry: r,
			lines: [
				line(w / 2, h * 0.16 + r, w / 2, h * 0.66),
				line(w * 0.22, h * 0.36, w * 0.78, h * 0.36),
				line(w / 2, h * 0.66, w * 0.28, h),
				line(w / 2, h * 0.66, w * 0.72, h)
			]
		};
	},
	usecase: (w, h) => ({ kind: 'ellipse', cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 }),
	package: (w, h) => ({
		kind: 'path',
		d: `M 0 ${fmt(h * 0.22)} H ${fmt(w * 0.4)} V 0 H ${fmt(w)} V ${fmt(h)} H 0 Z`
	}),
	note: (w, h) => ({
		kind: 'path',
		d: `M 0 0 H ${fmt(w * 0.82)} L ${fmt(w)} ${fmt(h * 0.18)} V ${fmt(h)} H 0 Z`,
		lines: [line(w * 0.82, 0, w * 0.82, h * 0.18), line(w * 0.82, h * 0.18, w, h * 0.18)]
	}),
	braces: (w, h) => ({
		kind: 'path',
		d: '',
		lines: [
			`M ${fmt(w * 0.36)} 0 C ${fmt(w * 0.2)} ${fmt(h * 0.1)} ${fmt(w * 0.42)} ${fmt(h * 0.4)} ${fmt(w * 0.28)} ${fmt(h * 0.5)} C ${fmt(w * 0.42)} ${fmt(h * 0.6)} ${fmt(w * 0.2)} ${fmt(h * 0.9)} ${fmt(w * 0.36)} ${fmt(h)}`,
			`M ${fmt(w * 0.64)} 0 C ${fmt(w * 0.8)} ${fmt(h * 0.1)} ${fmt(w * 0.58)} ${fmt(h * 0.4)} ${fmt(w * 0.72)} ${fmt(h * 0.5)} C ${fmt(w * 0.58)} ${fmt(h * 0.6)} ${fmt(w * 0.8)} ${fmt(h * 0.9)} ${fmt(w * 0.64)} ${fmt(h)}`
		]
	}),
	file: (w, h) => ({
		kind: 'path',
		d: `M 0 0 H ${fmt(w * 0.82)} L ${fmt(w)} ${fmt(h * 0.18)} V ${fmt(h)} H 0 Z`,
		lines: [line(w * 0.82, 0, w * 0.82, h * 0.18), line(w * 0.82, h * 0.18, w, h * 0.18)]
	}),
	component: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [
			`M 0 ${fmt(h * 0.24)} H ${fmt(w * 0.18)} V ${fmt(h * 0.44)} H 0`,
			`M 0 ${fmt(h * 0.56)} H ${fmt(w * 0.18)} V ${fmt(h * 0.76)} H 0`
		]
	}),
	artifact: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [line(w * 0.22, 0, w * 0.22, h * 0.34), line(w * 0.22, h * 0.34, w * 0.44, h * 0.34), line(w * 0.44, h * 0.34, w * 0.44, h * 0.66), line(w * 0.44, h * 0.66, w * 0.22, h * 0.66), line(w * 0.22, h * 0.66, w * 0.22, h)]
	}),
	classBox: (w, h) => ({ kind: 'path', d: rectPath(w, h), lines: [line(0, h * 0.3, w, h * 0.3), line(0, h * 0.66, w, h * 0.66)] }),
	objectBox: (w, h) => ({ kind: 'path', d: rectPath(w, h), lines: [line(0, h * 0.3, w, h * 0.3), line(w * 0.12, h * 0.5, w * 0.7, h * 0.5), line(w * 0.12, h * 0.7, w * 0.55, h * 0.7)] }),
	nodeBox: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [line(0, h * 0.18, w * 0.18, 0), line(w * 0.18, 0, w, 0), line(w * 0.18, h * 0.18, w, h * 0.18), line(w, h * 0.18, w * 0.82, h)]
	}),
	forkJoin: (w, h) => ({ kind: 'path', d: `M ${fmt(w * 0.42)} 0 H ${fmt(w * 0.58)} V ${fmt(h)} H ${fmt(w * 0.42)} Z` }),
	lifeline: (w, h) => ({
		kind: 'path',
		d: `M ${fmt(w * 0.38)} 0 H ${fmt(w * 0.62)} V ${fmt(h)} H ${fmt(w * 0.38)} Z`,
		lines: [line(w / 2, h * 0.28, w / 2, h)]
	}),
	boundary: (w, h) => ({
		kind: 'ellipse',
		cx: w / 2,
		cy: h / 2,
		rx: w / 2,
		ry: h / 2,
		lines: [line(w * 0.22, h * 0.06, w * 0.22, h * 0.94), line(w * 0.22, h / 2, w * 0.7, h / 2)]
	}),
	control: (w, h) => ({
		kind: 'ellipse',
		cx: w / 2,
		cy: h / 2,
		rx: w / 2,
		ry: h / 2,
		lines: [line(w * 0.34, h * 0.2, w * 0.5, h * 0.06), line(w * 0.66, h * 0.2, w * 0.5, h * 0.06)]
	}),
	entity: (w, h) => ({
		kind: 'ellipse',
		cx: w / 2,
		cy: h / 2,
		rx: w / 2,
		ry: h / 2,
		lines: [line(w * 0.16, h * 0.9, w * 0.84, h * 0.9)]
	}),
	destroy: (w, h) => ({
		kind: 'path',
		d: '',
		lines: [line(w * 0.2, h * 0.2, w * 0.8, h * 0.8), line(w * 0.8, h * 0.2, w * 0.2, h * 0.8)]
	}),
	umlRect: (w, h) => ({ kind: 'path', d: rectPath(w, h) }),

	// ---------- ER ----------
	erEntity: (w, h) => ({ kind: 'path', d: rectPath(w, h) }),
	weakEntity: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [`M ${fmt(w * 0.12)} ${fmt(h * 0.15)} H ${fmt(w * 0.88)} V ${fmt(h * 0.85)} H ${fmt(w * 0.12)} Z`]
	}),
	attribute: (w, h) => ({ kind: 'ellipse', cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2, dash: true }),
	keyAttribute: (w, h) => ({ kind: 'ellipse', cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 }),
	multiAttribute: (w, h) => ({
		kind: 'ellipse',
		cx: w / 2,
		cy: h / 2,
		rx: w / 2,
		ry: h / 2,
		lines: [
			`M ${fmt(w * 0.18)} ${fmt(h / 2)} A ${fmt(w * 0.32)} ${fmt(h * 0.3)} 0 1 0 ${fmt(w * 0.82)} ${fmt(h / 2)} A ${fmt(w * 0.32)} ${fmt(h * 0.3)} 0 1 0 ${fmt(w * 0.18)} ${fmt(h / 2)}`
		]
	}),
	relationship: (w, h) => ({ kind: 'path', d: diamondPath(w, h) }),
	weakRelationship: (w, h) => ({
		kind: 'path',
		d: diamondPath(w, h),
		lines: [polygonPath([
			[w / 2, h * 0.16],
			[w * 0.84, h / 2],
			[w / 2, h * 0.84],
			[w * 0.16, h / 2]
		])]
	}),
	specialization: (w, h) => ({ kind: 'path', d: trianglePath(w, h) }),
	overlapping: (w, h) => ({
		kind: 'path',
		d: trianglePath(w, h),
		lines: [line(w * 0.28, h * 0.62, w * 0.72, h * 0.62), line(w / 2, h * 0.62, w / 2, h)]
	})
};

// ---------- 语雀原版图形 ----------
// 旧文档里的形状 id 与语雀命名不同，统一映射到语雀图形。
const ALIASES = {
	roundRect: 'rounded-rect',
	start: 'start-end',
	end: 'start-end',
	terminal: 'start-end',
	capsule: 'start-end',
	cylinder: 'database',
	predefined: 'subroutine',
	subprocess: 'subroutine',
	dividedProcess: 'subroutine',
	multiDocument: 'multi-document',
	manualInput: 'manual-input',
	internalStorage: 'internal-storage',
	invertedTrapezoid: 'loop-limit',
	callout: 'annotation',
	arrow: 'arrow-2',
	arrowLeft: 'arrow-1',
	arrowRight: 'arrow-2',
	arrowDouble: 'arrow-3',
	chevron: 'process-arrow',
	speech: 'comment',
	speechSquare: 'comment-2',
	usecase: 'use-case',
	classBox: 'class',
	objectBox: 'object',
	forkJoin: 'fork',
	umlRect: 'simple-class',
	erEntity: 'er-entity',
	weakEntity: 'weak-entity',
	keyAttribute: 'attribute',
	multiAttribute: 'multivalued-attribute',
	weakRelationship: 'weak-relationship',
	specialization: 'generalization',
	overlapping: 'total-generalization',
	pyramidLayers: 'segmented pyramid',
	flowArrow: 'stage',
	formCard: 'architecture',
	file: 'note',
	artifact: 'component',
	laneH: 'swimlane-horizontal',
	laneV: 'swimlane-vertical'
};

function trapezoidShape(w, h) {
	return polygonPath([
		[w * 0.2, 0],
		[w * 0.8, 0],
		[w, h],
		[0, h]
	]);
}

function chevronShape(w, h) {
	return polygonPath([
		[0, 0],
		[w * 0.72, 0],
		[w, h / 2],
		[w * 0.72, h],
		[0, h],
		[w * 0.28, h / 2]
	]);
}

function packageShape(w, h) {
	return `M 0 ${fmt(h * 0.22)} H ${fmt(w * 0.4)} V 0 H ${fmt(w)} V ${fmt(h)} H 0 Z`;
}

// 语雀把部分轮廓写成函数，这里按同样语义给出等价几何。
const FN_OUTLINES = {
	'rounded-rect': (w, h) => ({ kind: 'path', d: roundRectPath(w, h, Math.min(10, w / 5, h / 2)) }),
	parallelogram: (w, h) => ({ kind: 'path', d: parallelogramPath(w, h) }),
	trapezoid: (w, h) => ({ kind: 'path', d: trapezoidShape(w, h) }),
	comment: (w, h) => ({ kind: 'path', d: speechPath(w, h) }),
	'comment-2': (w, h) => ({ kind: 'path', d: speechSquarePath(w, h) }),
	'arrow-1': (w, h) => ({
		kind: 'path',
		d: polygonPath([
			[w, h * 0.3],
			[w * 0.4, h * 0.3],
			[w * 0.4, 0],
			[0, h / 2],
			[w * 0.4, h],
			[w * 0.4, h * 0.7],
			[w, h * 0.7]
		])
	}),
	'arrow-2': (w, h) => ({ kind: 'path', d: arrowPath(w, h) }),
	'arrow-3': (w, h) => ({
		kind: 'path',
		d: polygonPath([
			[0, h / 2],
			[w * 0.28, 0],
			[w * 0.28, h * 0.3],
			[w * 0.72, h * 0.3],
			[w * 0.72, 0],
			[w, h / 2],
			[w * 0.72, h],
			[w * 0.72, h * 0.7],
			[w * 0.28, h * 0.7],
			[w * 0.28, h]
		])
	}),
	'pentagon-arrow': (w, h) => ({ kind: 'path', d: chevronShape(w, h) }),
	'process-arrow': (w, h) => ({ kind: 'path', d: chevronShape(w, h) }),
	package: (w, h) => ({ kind: 'path', d: packageShape(w, h) }),
	component: (w, h) => ({
		kind: 'path',
		d: rectPath(w, h),
		lines: [`M 0 ${fmt(h * 0.24)} H ${fmt(w * 0.18)} V ${fmt(h * 0.44)} H 0`, `M 0 ${fmt(h * 0.56)} H ${fmt(w * 0.18)} V ${fmt(h * 0.76)} H 0`]
	}),
	frame: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, 4) }),
	class: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, Math.min(8, w / 2, h / 2)) }),
	interface: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, Math.min(8, w / 2, h / 2)) }),
	activity: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, h / 2) }),
	'start-end': (w, h) => ({ kind: 'path', d: roundRectPath(w, h, h / 2) }),
	'swimlane-horizontal': (w, h) => ({ kind: 'path', d: rectPath(w, h) }),
	'swimlane-vertical': (w, h) => ({ kind: 'path', d: rectPath(w, h) }),
	pyramid: (w, h) => ({ kind: 'path', d: trianglePath(w, h) }),
	'segmented pyramid': (w, h) => ({ kind: 'path', d: trianglePath(w, h) }),
	stage: (w, h) => ({ kind: 'path', d: chevronShape(w, h) }),
	architecture: (w, h) => ({ kind: 'path', d: roundRectPath(w, h, 4) })
};

// 把语雀 0..1 之外的默认尺寸路径按节点尺寸缩放。
function scalePathData(data, sx, sy) {
	const parts = [];
	for (const segment of data) {
		const [command, ...values] = segment;
		if (!values.length) {
			parts.push(command);
			continue;
		}
		parts.push(`${command}${values.map((value, index) => fmt(value * (index % 2 === 0 ? sx : sy))).join(' ')}`);
	}
	return parts.join(' ');
}

function stencilGeometry(stencil, w, h, id) {
	const sx = w / stencil.w;
	const sy = h / stencil.h;
	const sceneLines = (stencil.scene || []).map((data) => scalePathData(data, sx, sy));
	const fills = (stencil.fills || []).map((data) => scalePathData(data, sx, sy));
	// 内部线与填充区统一按节点尺寸缩放，避免各分支重复处理。
	const decorate = (geometry) => ({
		...geometry,
		lines: [...(geometry.lines || []), ...sceneLines],
		...(fills.length ? { fills } : {})
	});
	const outline = stencil.outline;
	if (!outline || outline.hidden) return decorate({ kind: 'path', d: '' });
	if (outline.type === 'rect') {
		const radius = (outline.r || 0) * Math.min(sx, sy);
		return decorate({ kind: 'path', d: radius > 0 ? roundRectPath(w, h, radius) : rectPath(w, h) });
	}
	if (outline.type === 'ellipse')
		return decorate({
			kind: 'ellipse',
			cx: outline.cx * sx,
			cy: outline.cy * sy,
			rx: outline.rx * sx,
			ry: outline.ry * sy
		});
	if (outline.type === 'polygon')
		return decorate({ kind: 'path', d: polygonPath(outline.points.map(([x, y]) => [x * sx, y * sy])) });
	if (outline.type === 'path') return decorate({ kind: 'path', d: scalePathData(outline.d, sx, sy) });
	const build = FN_OUTLINES[id];
	return decorate(build ? build(w, h) : { kind: 'path', d: rectPath(w, h) });
}

// 矩形类形状：可安全用 style.radius 覆盖圆角，其他轮廓不受影响。
const RADIUS_SHAPES = new Set(['rect', 'rounded-rect', 'process']);

export function shapeSupportsRadius(shape) {
	const id = ALIASES[shape] || String(shape || '');
	return RADIUS_SHAPES.has(id);
}

// 支持 --- 分栏的形状：内部只有横向分区线，可按文本段落重新分配空间。
const SECTION_SHAPES = new Set(['class', 'interface', 'object', 'simple-class', 'er-entity', 'weak-entity']);

export function shapeSupportsSections(shape) {
	const id = ALIASES[shape] || String(shape || '');
	return SECTION_SHAPES.has(id);
}

export function shapePath(shape, w, h, radius) {
	const { w: width, h: height } = sizeOf(w, h);
	const id = ALIASES[shape] || String(shape || 'rect');
	const stencil = YUQUE_STENCILS[id];
	if (radius !== undefined && RADIUS_SHAPES.has(id)) {
		const max = Math.min(width, height) / 2;
		const r = Math.min(Math.max(0, Number(radius) || 0), max);
		const lines = stencil
			? (stencil.scene || []).map((data) => scalePathData(data, width / stencil.w, height / stencil.h))
			: [];
		return { kind: 'path', d: r > 0 ? roundRectPath(width, height, r) : rectPath(width, height), lines };
	}
	if (stencil) return stencilGeometry(stencil, width, height, id);
	const build = GEOMETRY[shape] || GEOMETRY.rect;
	return build(width, height);
}

// 形状库面板使用的语雀原版图标（32×32）。
export function shapeIcon(id) {
	const stencil = YUQUE_STENCILS[ALIASES[id] || id];
	if (!stencil || !stencil.thumb.length) return null;
	return stencil.thumb;
}

// ---------- 图形清单（与语雀面板一致） ----------
// 分类键对应语雀形状的 group，数组顺序即面板 Tab 顺序。
const SHAPE_CATEGORIES = [
	{ key: 'basic', label: '基础图形' },
	{ key: 'container', label: '容器' },
	{ key: 'flowchart', label: '流程图' },
	{ key: 'DSL', label: 'Smart' },
	{ key: 'UML', label: 'UML' },
	{ key: 'uml-sequence', label: 'UML 时序图' },
	{ key: 'uml-state', label: 'UML 状态图' },
	{ key: 'dfd', label: '数据流图' },
	{ key: 'ER', label: 'ER' },
	{ key: 'other', label: '其他' }
];

const CATEGORY_ORDER = new Map(SHAPE_CATEGORIES.map((category, index) => [category.key, index]));
const CATEGORY_LABELS = new Map(SHAPE_CATEGORIES.map((category) => [category.key, category.label]));

function buildGroups() {
	return YUQUE_CATALOG.map((entry) => {
		const items = entry.ids
			.map((id) => {
				const stencil = YUQUE_STENCILS[id];
				if (!stencil) return null;
				return { id, label: stencil.label, w: stencil.w, h: stencil.h };
			})
			.filter(Boolean);
		const key = YUQUE_STENCILS[entry.ids[0]]?.group || entry.tab;
		return { tab: CATEGORY_LABELS.get(key) || entry.tab, group: key, items };
	})
		.filter((group) => group.items.length)
		.sort(
			(first, second) =>
				(CATEGORY_ORDER.get(first.group) ?? Number.MAX_SAFE_INTEGER) -
				(CATEGORY_ORDER.get(second.group) ?? Number.MAX_SAFE_INTEGER)
		);
}

export const BOARD_SHAPES = buildGroups();

export const FLOWCHART_SHAPES = buildGroups();
