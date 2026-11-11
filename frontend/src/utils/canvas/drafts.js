// 本地草稿存储（localStorage 运行时防护）。

const PREFIX = 'ns-canvas-draft:';

function storage() {
	try {
		if (typeof localStorage === 'undefined') return null;
		return localStorage;
	} catch (error) {
		return null;
	}
}

export function canvasDraftKey({ kind, title, sourceHash } = {}) {
	const safeKind = String(kind || 'board');
	const safeHash = String(sourceHash || '');
	const safeTitle = String(title || '').slice(0, 60);
	return `${PREFIX}${safeKind}:${safeHash}:${safeTitle}`;
}

export function saveCanvasDraft(key, source) {
	const store = storage();
	if (!store || !key) return false;
	try {
		store.setItem(
			key,
			JSON.stringify({ source: String(source ?? ''), updatedAt: new Date().toISOString() })
		);
		return true;
	} catch (error) {
		return false;
	}
}

export function readCanvasDraft(key) {
	const store = storage();
	if (!store || !key) return null;
	try {
		const raw = store.getItem(key);
		if (!raw) return null;
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed.source !== 'string') return null;
		return { source: parsed.source, updatedAt: String(parsed.updatedAt || '') };
	} catch (error) {
		return null;
	}
}

export function clearCanvasDraft(key) {
	const store = storage();
	if (!store || !key) return false;
	try {
		store.removeItem(key);
		return true;
	} catch (error) {
		return false;
	}
}

export function listCanvasDrafts() {
	const store = storage();
	if (!store) return [];
	const result = [];
	try {
		for (let index = 0; index < store.length; index += 1) {
			const key = store.key(index);
			if (!key || !key.startsWith(PREFIX)) continue;
			const draft = readCanvasDraft(key);
			if (draft) result.push({ key, source: draft.source, updatedAt: draft.updatedAt });
		}
	} catch (error) {
		return [];
	}
	return result.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
