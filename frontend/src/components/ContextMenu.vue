<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from "vue";
import { ArrowRight } from "@element-plus/icons-vue";

const props = defineProps({
	items: { type: Array, required: true },
	x: { type: Number, required: true },
	y: { type: Number, required: true },
});
const emit = defineEmits(["select", "close"]);
const menu = ref(null), submenuEl = ref(null), width = ref(208), height = ref(0);
const submenu = ref(null), submenuPosition = ref({ left: 0, top: 0 });
const position = computed(() => ({
	left: Math.max(8, Math.min(props.x, window.innerWidth - width.value - 8)) + "px",
	top: Math.max(8, Math.min(props.y, window.innerHeight - height.value - 8)) + "px",
}));
const submenuStyle = computed(() => ({ left: `${submenuPosition.value.left}px`, top: `${submenuPosition.value.top}px` }));
function closeOutside(event) {
	if (!menu.value?.contains(event.target)) emit("close");
}
function close() { emit("close"); }
function mainButtons() {
	if (!menu.value) return [];
	return [...menu.value.querySelectorAll(".resource-context-item")].filter((button) => !button.closest(".resource-context-submenu") && !button.disabled);
}
function submenuButtons() {
	if (!submenuEl.value) return [];
	return [...submenuEl.value.querySelectorAll(".resource-context-item:not(:disabled)")];
}
function focusMain(index) {
	const buttons = menu.value ? [...menu.value.querySelectorAll(".resource-context-item[data-index]")] : [];
	buttons.find((button) => Number(button.dataset.index) === index)?.focus();
}
function positionSubmenu(rect, focusFirst) {
	const el = submenuEl.value;
	if (!el || !submenu.value) return;
	const subWidth = el.offsetWidth || 184;
	const subHeight = el.offsetHeight;
	let left = rect.right + 4;
	if (left + subWidth > window.innerWidth - 8) left = rect.left - subWidth - 4;
	left = Math.max(8, Math.min(left, window.innerWidth - subWidth - 8));
	let top = rect.top - 6;
	if (top + subHeight > window.innerHeight - 8) top = window.innerHeight - subHeight - 8;
	top = Math.max(8, top);
	submenuPosition.value = { left, top };
	if (focusFirst) el.querySelector(".resource-context-item:not(:disabled)")?.focus();
}
function openSubmenu(item, index, event, focusFirst = false) {
	const trigger = event?.currentTarget instanceof Element ? event.currentTarget : null;
	if (!trigger || !item || item.disabled || !item.children?.length) return;
	if (submenu.value?.index === index) {
		if (focusFirst) submenuEl.value?.querySelector(".resource-context-item:not(:disabled)")?.focus();
		return;
	}
	const rect = trigger.getBoundingClientRect();
	submenu.value = { index, label: item.label || "", items: item.children };
	submenuPosition.value = { left: rect.right + 4, top: Math.max(8, rect.top - 6) };
	nextTick(() => positionSubmenu(rect, focusFirst));
}
function closeSubmenu(restoreFocus = false) {
	if (!submenu.value) return;
	const index = submenu.value.index;
	submenu.value = null;
	if (restoreFocus) focusMain(index);
}
function selectChild(child) {
	if (child.disabled) return;
	emit("select", child.command);
}
function keydown(event) {
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		if (submenu.value) closeSubmenu(true);
		else emit("close");
		return;
	}
	if (event.key === "Tab") return emit("close");
	const inSubmenu = Boolean(submenuEl.value?.contains(document.activeElement));
	if (event.key === "ArrowRight") {
		if (inSubmenu || !(document.activeElement instanceof Element)) return;
		const trigger = document.activeElement.closest(".resource-context-item[data-index]");
		if (!trigger || trigger.closest(".resource-context-submenu") || trigger.disabled) return;
		event.preventDefault();
		const index = Number(trigger.dataset.index);
		openSubmenu(props.items[index], index, { currentTarget: trigger }, true);
		return;
	}
	if (event.key === "ArrowLeft") {
		if (!submenu.value) return;
		event.preventDefault();
		closeSubmenu(true);
		return;
	}
	if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
	event.preventDefault();
	const buttons = inSubmenu ? submenuButtons() : mainButtons();
	if (!buttons.length) return;
	if (!inSubmenu) closeSubmenu(false);
	const current = buttons.indexOf(document.activeElement);
	const step = event.key === "ArrowUp" ? -1 : 1;
	let index = current < 0 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
	if (event.key === "Home") index = 0;
	if (event.key === "End") index = buttons.length - 1;
	buttons[index]?.focus();
}
onMounted(async () => {
	document.addEventListener("pointerdown", closeOutside, true);
	window.addEventListener("resize", close);
	window.addEventListener("blur", close);
	document.addEventListener("scroll", closeOutside, true);
	await nextTick();
	if (!menu.value) return;
	width.value = menu.value.offsetWidth;
	height.value = menu.value.offsetHeight;
	menu.value.querySelector("button:not(:disabled)")?.focus();
});
onBeforeUnmount(() => {
	document.removeEventListener("pointerdown", closeOutside, true);
	window.removeEventListener("resize", close);
	window.removeEventListener("blur", close);
	document.removeEventListener("scroll", closeOutside, true);
});
</script>

<template>
	<Teleport to="body">
		<div ref="menu" class="resource-context-menu" :style="position" role="menu" aria-label="内容操作" @contextmenu.prevent @keydown="keydown">
			<template v-for="(item, index) in items" :key="item.command || index">
				<div v-if="item.divided" class="resource-context-divider" role="separator">
				</div>
				<div v-if="item.header" class="resource-context-header" role="presentation">{{ item.label }}</div>
				<button v-else-if="item.children?.length" type="button" class="resource-context-item has-children" :class="{ danger: item.danger, favorited: item.favorited }" :disabled="item.disabled" :data-index="index" role="menuitem" aria-haspopup="menu" :aria-expanded="submenu?.index === index" @pointerenter="openSubmenu(item, index, $event)" @click="openSubmenu(item, index, $event, true)">
					<el-icon v-if="item.icon"><component :is="item.icon" /></el-icon>
					<span>{{ item.label }}</span>
					<el-icon class="resource-context-arrow"><ArrowRight /></el-icon>
				</button>
				<button v-else type="button" class="resource-context-item" :class="{ danger: item.danger, favorited: item.favorited }" :disabled="item.disabled" :data-index="index" role="menuitem" @pointerenter="closeSubmenu(false)" @click="emit('select', item.command)">
					<el-icon v-if="item.icon"><component :is="item.icon" /></el-icon>
					<span>{{ item.label }}</span>
				</button>
			</template>
			<div v-if="submenu" ref="submenuEl" class="resource-context-menu resource-context-submenu" :style="submenuStyle" role="menu" :aria-label="submenu.label" @contextmenu.prevent>
				<template v-for="(child, childIndex) in submenu.items" :key="child.command || childIndex">
					<div v-if="child.divided" class="resource-context-divider" role="separator">
					</div>
					<div v-if="child.header" class="resource-context-header" role="presentation">{{ child.label }}</div>
					<button v-else type="button" class="resource-context-item" :class="{ danger: child.danger }" :disabled="child.disabled" role="menuitem" @click="selectChild(child)">
						<el-icon v-if="child.icon"><component :is="child.icon" /></el-icon>
						<span>{{ child.label }}</span>
					</button>
				</template>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.resource-context-menu {
  position: fixed;
  z-index: 4000;
  width: 208px;
  max-width: calc(100vw - 16px);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  padding: 6px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: var(--el-box-shadow-light, 0 8px 28px #0002);
  color: var(--el-text-color-primary);
}
.resource-context-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  text-align: left;
  font-size: 13px;
  cursor: pointer;
}
.resource-context-item:hover,
.resource-context-item:focus-visible { background: var(--el-fill-color-light); }
.resource-context-item.danger { color: var(--el-color-danger); }
.resource-context-item.favorited:not(:disabled) > .el-icon { color: #bba766; }
.resource-context-item:disabled { color: var(--el-text-color-placeholder); cursor: not-allowed; background: transparent; }
.resource-context-arrow {
  margin-left: auto;
  color: var(--el-text-color-secondary);
}
.resource-context-item:disabled .resource-context-arrow { color: var(--el-text-color-placeholder); }
.resource-context-header {
  padding: 6px 12px 2px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  line-height: 16px;
}
.resource-context-divider { height: 1px; margin: 5px 0; background: var(--el-border-color-light); }
.resource-context-submenu { width: 184px; }
</style>
