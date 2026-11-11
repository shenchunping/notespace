// 撤销/重做栈，使用 JSON 深拷贝快照。

export function createHistory(initialState, options = {}) {
	const limit = Number(options.limit) > 0 ? Math.floor(Number(options.limit)) : 80;
	let snapshots = [JSON.stringify(initialState ?? null)];
	let cursor = 0;

	const read = index => JSON.parse(snapshots[index]);

	function current() {
		return read(cursor);
	}

	function push(state, label = '') {
		const snapshot = JSON.stringify(state ?? null);
		if (snapshot === snapshots[cursor]) return false;
		snapshots = snapshots.slice(0, cursor + 1);
		snapshots.push(snapshot);
		if (snapshots.length > limit) {
			snapshots.splice(0, snapshots.length - limit);
		}
		cursor = snapshots.length - 1;
		return label !== undefined;
	}

	function replace(state) {
		const snapshot = JSON.stringify(state ?? null);
		snapshots[cursor] = snapshot;
		return snapshot;
	}

	function undo() {
		if (cursor <= 0) return null;
		cursor -= 1;
		return read(cursor);
	}

	function redo() {
		if (cursor >= snapshots.length - 1) return null;
		cursor += 1;
		return read(cursor);
	}

	return {
		push,
		replace,
		undo,
		redo,
		canUndo: () => cursor > 0,
		canRedo: () => cursor < snapshots.length - 1,
		reset(state) {
			snapshots = [JSON.stringify(state ?? null)];
			cursor = 0;
		},
		current,
		index: () => cursor,
		size: () => snapshots.length
	};
}
