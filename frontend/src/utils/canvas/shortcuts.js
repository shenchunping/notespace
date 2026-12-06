// 画布快捷键表与事件解析。

const SHORTCUT_TABLE = [
	{ keys: 'V', combo: 'V', label: '选择工具', group: '工具', action: 'tool.select' },
	{ keys: 'H', combo: 'H', label: '抓手工具', group: '工具', action: 'tool.pan' },
	{ keys: 'P', combo: 'P', label: '画笔工具', group: '工具', action: 'tool.pen' },
	{ keys: 'B', combo: 'B', label: '矢量笔工具', group: '工具', action: 'tool.path' },
	{ keys: 'E', combo: 'E', label: '橡皮擦', group: '工具', action: 'tool.eraser' },
	{ keys: 'T', combo: 'T', label: '文本工具', group: '工具', action: 'tool.text' },
	{ keys: 'S', combo: 'S', label: '形状工具', group: '工具', action: 'tool.shape' },
	{ keys: 'Mod+L', combo: 'Mod+L', label: '连线工具', group: '工具', action: 'tool.edge' },
	{ keys: 'N', combo: 'N', label: '便签工具', group: '工具', action: 'tool.sticky' },
	{ keys: 'L', combo: 'L', label: '泳道工具', group: '工具', action: 'tool.lane' },
	{ keys: 'M', combo: 'M', label: '思维导图', group: '工具', action: 'tool.mindmap' },
	{ keys: 'Cmd/Ctrl+Z', combo: 'Mod+Z', label: '撤销', group: '编辑', action: 'edit.undo' },
	{ keys: 'Shift+Cmd/Ctrl+Z', combo: 'Mod+Shift+Z', label: '重做', group: '编辑', action: 'edit.redo' },
	{ keys: 'Cmd/Ctrl+S', combo: 'Mod+S', label: '保存画布', group: '编辑', action: 'edit.save' },
	{ keys: 'Cmd/Ctrl+C', combo: 'Mod+C', label: '复制', group: '编辑', action: 'edit.copy' },
	{ keys: 'Cmd/Ctrl+V', combo: 'Mod+V', label: '粘贴', group: '编辑', action: 'edit.paste' },
	{ keys: 'Cmd/Ctrl+X', combo: 'Mod+X', label: '剪切', group: '编辑', action: 'edit.cut' },
	{ keys: 'Cmd/Ctrl+D', combo: 'Mod+D', label: '创建副本', group: '编辑', action: 'edit.duplicate' },
	{ keys: 'Cmd/Ctrl+A', combo: 'Mod+A', label: '全选', group: '编辑', action: 'edit.selectAll' },
	{ keys: 'Delete/Backspace', combo: 'Delete', label: '删除选中', group: '编辑', action: 'edit.delete' },
	{ keys: '↑', combo: 'ArrowUp', label: '向上微移', group: '编辑', action: 'edit.nudgeUp' },
	{ keys: '↓', combo: 'ArrowDown', label: '向下微移', group: '编辑', action: 'edit.nudgeDown' },
	{ keys: '←', combo: 'ArrowLeft', label: '向左微移', group: '编辑', action: 'edit.nudgeLeft' },
	{ keys: '→', combo: 'ArrowRight', label: '向右微移', group: '编辑', action: 'edit.nudgeRight' },
	{ keys: 'Cmd/Ctrl+G', combo: 'Mod+G', label: '编组 / 解组', group: '对象', action: 'object.group' },
	{ keys: 'Cmd/Ctrl+=', combo: 'Mod+=', label: '放大画布', group: '视图', action: 'view.zoomIn' },
	{ keys: 'Cmd/Ctrl+-', combo: 'Mod+-', label: '缩小画布', group: '视图', action: 'view.zoomOut' },
	{ keys: 'Cmd/Ctrl+0', combo: 'Mod+0', label: '重置缩放', group: '视图', action: 'view.zoomReset' },
	{ keys: 'Esc', combo: 'Escape', label: '取消当前操作', group: '编辑', action: 'edit.cancel' },
	{ keys: 'Enter', combo: 'Enter', label: '确认 / 进入编辑', group: '编辑', action: 'edit.confirm' },
	{ keys: 'Tab', combo: 'Tab', label: '增加层级', group: '编辑', action: 'edit.tab' },
	{ keys: 'Shift+Tab', combo: 'Shift+Tab', label: '减少层级', group: '编辑', action: 'edit.tabBack' }
];

export const CANVAS_SHORTCUTS = SHORTCUT_TABLE.map(({ keys, label, group }) => ({ keys, label, group }));

const ACTION_MAP = new Map(SHORTCUT_TABLE.map(item => [item.combo, item.action]));

function normalizeKey(event) {
	let key = String(event.key || '');
	if (key === ' ') return 'Space';
	if (key === 'Esc') return 'Escape';
	if (key === 'Backspace' || key === 'Del') return 'Delete';
	if (key === '+') return '=';
	if (key === '_') return '-';
	if (key.length === 1) return key.toUpperCase();
	return key;
}

function normalizeCombo(event) {
	const parts = [];
	if (event.metaKey || event.ctrlKey) parts.push('Mod');
	if (event.altKey) parts.push('Alt');
	if (event.shiftKey) parts.push('Shift');
	parts.push(normalizeKey(event));
	return parts.join('+');
}

export function shortcutAction(event) {
	if (!event) return null;
	return ACTION_MAP.get(normalizeCombo(event)) || null;
}

export function isEditableTarget(target) {
	if (!target || typeof target !== 'object') return false;
	if (target.isContentEditable) return true;
	const tag = String(target.tagName || '').toLowerCase();
	return tag === 'input' || tag === 'textarea' || tag === 'select';
}
