// 源码编解码：稳定 JSON 序列化、限制校验与哈希。

import { CANVAS_LIMITS, canvasLabelOf } from './constants.js';
import {
	createBoardDoc,
	createFlowchartDoc,
	createMindmapDoc,
	normalizeDocument
} from './schema.js';

function encodeString(value) {
	return JSON.stringify(String(value ?? '')).replace(/`/g, '\\u0060');
}

function encodeNumber(value) {
	const num = Number(value);
	if (!Number.isFinite(num)) return '0';
	const rounded = Math.round(num * 10) / 10;
	return String(rounded);
}

function stableSerialize(value, level, unit) {
	const pad = unit.repeat(level);
	const padInner = unit.repeat(level + 1);
	if (value === null || value === undefined) return 'null';
	const type = typeof value;
	if (type === 'number') return encodeNumber(value);
	if (type === 'boolean') return value ? 'true' : 'false';
	if (type === 'string') return encodeString(value);
	if (Array.isArray(value)) {
		if (!value.length) return '[]';
		const items = value.map(item => padInner + stableSerialize(item, level + 1, unit));
		return `[\n${items.join(',\n')}\n${pad}]`;
	}
	if (type === 'object') {
		const keys = Object.keys(value)
			.filter(key => value[key] !== undefined)
			.sort();
		if (!keys.length) return '{}';
		const items = keys.map(
			key => `${padInner}${encodeString(key)}: ${stableSerialize(value[key], level + 1, unit)}`
		);
		return `{\n${items.join(',\n')}\n${pad}}`;
	}
	return 'null';
}

export function encodeCanvasDocument(kind, doc) {
	const normalized = normalizeDocument(kind, doc);
	return stableSerialize(normalized, 0, '  ');
}

export function decodeCanvasDocument(kind, source) {
	const text = typeof source === 'string' ? source : '';
	if (!text.trim()) {
		return { ok: true, doc: createDefaultDocument(kind) };
	}
	if (canvasSourceBytes(text) > CANVAS_LIMITS.sourceBytes) {
		return { ok: false, error: '画布数据过大，超过 2 MB 限制' };
	}
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch (error) {
		return { ok: false, error: '画布数据不是有效的 JSON' };
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return { ok: false, error: '画布数据格式不正确' };
	}
	if (parsed.kind !== kind) {
		return { ok: false, error: `画布数据类型不匹配，期望${canvasLabelOf(kind)}` };
	}
	const limitErrors = checkCanvasLimits(parsed);
	if (limitErrors.length) {
		return { ok: false, error: limitErrors[0] };
	}
	try {
		return { ok: true, doc: normalizeDocument(kind, parsed) };
	} catch (error) {
		return { ok: false, error: error?.message || '画布数据格式不正确' };
	}
}

function createDefaultDocument(kind) {
	if (kind === 'mindmap') return createMindmapDoc();
	if (kind === 'flowchart') return createFlowchartDoc();
	return createBoardDoc();
}

export function checkCanvasLimits(doc) {
	const errors = [];
	if (!doc || typeof doc !== 'object') {
		return ['画布数据格式不正确'];
	}
	const bytes = canvasSourceBytes(JSON.stringify(doc));
	if (bytes > CANVAS_LIMITS.sourceBytes) {
		errors.push(`画布数据过大（${bytes} 字节），上限 2 MB`);
	}
	const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
	const edges = Array.isArray(doc.edges) ? doc.edges : [];
	if (nodes.length > CANVAS_LIMITS.nodes) {
		errors.push(`节点数量超过上限（${nodes.length}/${CANVAS_LIMITS.nodes}）`);
	}
	if (edges.length > CANVAS_LIMITS.edges) {
		errors.push(`连线数量超过上限（${edges.length}/${CANVAS_LIMITS.edges}）`);
	}
	for (const node of nodes) {
		const points = node?.type === 'pen' || node?.type === 'path' ? node.points : null;
		if (Array.isArray(points) && points.length > CANVAS_LIMITS.penPoints) {
			errors.push(`单笔画点数超过上限（${points.length}/${CANVAS_LIMITS.penPoints}）`);
			break;
		}
	}
	return errors;
}

export function canvasSourceBytes(source) {
	const text = typeof source === 'string' ? source : '';
	if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
	if (typeof Buffer !== 'undefined') return Buffer.byteLength(text, 'utf8');
	return text.length;
}

export function hashCanvasSource(source) {
	const text = typeof source === 'string' ? source : '';
	let hash = 0x811c9dc5;
	for (let index = 0; index < text.length; index += 1) {
		hash ^= text.charCodeAt(index);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0).toString(36);
}
