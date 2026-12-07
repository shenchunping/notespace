// 引用预览指令：为消息中的引用标签绑定悬停预览。
// 用法（script setup）：import { refPreview as vRefPreview } ...
// <span v-ref-preview="part.reference">...</span>

import { showReferencePreview, hideReferencePreview } from "../utils/reference-preview.js";

function attach(el, reference) {
	if (!reference) return;
	const enter = () => showReferencePreview(reference, el);
	const leave = () => hideReferencePreview();
	el.__rpEnter = enter;
	el.__rpLeave = leave;
	el.addEventListener("mouseenter", enter);
	el.addEventListener("mouseleave", leave);
}

function detach(el) {
	if (el.__rpEnter) {
		el.removeEventListener("mouseenter", el.__rpEnter);
		el.__rpEnter = null;
	}
	if (el.__rpLeave) {
		el.removeEventListener("mouseleave", el.__rpLeave);
		el.__rpLeave = null;
	}
}

export const refPreview = {
	mounted(el, binding) {
		attach(el, binding.value);
	},
	updated(el, binding) {
		detach(el);
		attach(el, binding.value);
	},
	unmounted(el) {
		detach(el);
	},
};
