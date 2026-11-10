<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

const props = defineProps({
	x: { type: Number, default: 0 },
	y: { type: Number, default: 0 },
});
const emit = defineEmits(["select", "close"]);

const STORAGE_KEY = "notespace:emoji-recent";
const RECENT_LIMIT = 16;
const PICKER_WIDTH = 320;
const PICKER_HEIGHT = 320;

function emoji(char, keywords) {
	return { char, keywords };
}

const CATEGORIES = [
	{
		key: "common",
		label: "常用",
		items: [
			emoji("😀", "笑 笑脸 开心 快乐"),
			emoji("😂", "笑 笑哭 开心 流泪"),
			emoji("🥰", "喜欢 爱 开心 笑脸"),
			emoji("😎", "酷 墨镜 得意"),
			emoji("🤔", "想 思考 疑问"),
			emoji("👍", "赞 好 同意 手势"),
			emoji("👏", "鼓掌 赞 手势"),
			emoji("🎉", "庆祝 派对 开心 活动"),
			emoji("❤️", "心 爱 喜欢 红色"),
			emoji("🔥", "火 热门 厉害"),
			emoji("✅", "完成 对 勾 符号"),
			emoji("⭐", "星 收藏 符号"),
		],
	},
	{
		key: "smileys",
		label: "表情",
		items: [
			emoji("😀", "笑 大笑 笑脸 开心"),
			emoji("😄", "笑 开心 笑脸"),
			emoji("😁", "笑 露齿 开心"),
			emoji("😆", "笑 咧嘴 开心"),
			emoji("😅", "笑 尴尬 汗"),
			emoji("😂", "笑 笑哭 开心"),
			emoji("🤣", "笑 打滚 开心"),
			emoji("😊", "笑 微笑 害羞"),
			emoji("😇", "笑 天使 光环"),
			emoji("🙂", "笑 微笑"),
			emoji("😉", "眨眼 调皮"),
			emoji("😍", "爱 心 喜欢"),
			emoji("😘", "亲吻 爱 喜欢"),
			emoji("😜", "调皮 舌头 眨眼"),
			emoji("🤪", "疯狂 搞笑 调皮"),
			emoji("🤗", "拥抱 开心"),
			emoji("🤔", "想 思考 疑问"),
			emoji("😴", "睡 困 休息"),
		],
	},
	{
		key: "gestures",
		label: "手势",
		items: [
			emoji("👍", "赞 好 同意"),
			emoji("👎", "差 反对 不同意"),
			emoji("👌", "好的 ok 同意"),
			emoji("✌️", "胜利 剪刀手"),
			emoji("🤞", "祈祷 好运"),
			emoji("🤙", "电话 加油"),
			emoji("👋", "挥手 你好 再见"),
			emoji("🙌", "举手 庆祝 开心"),
			emoji("👏", "鼓掌 赞"),
			emoji("🙏", "感谢 祈祷 拜托"),
			emoji("💪", "力量 加油 强壮"),
			emoji("🤝", "握手 合作 同意"),
			emoji("☝️", "一 提醒 上方"),
			emoji("👆", "上 指向"),
			emoji("👇", "下 指向"),
			emoji("🤟", "爱你 手势"),
		],
	},
	{
		key: "symbols",
		label: "符号",
		items: [
			emoji("❤️", "心 爱 喜欢 红色"),
			emoji("💔", "心碎 难过 失恋"),
			emoji("✅", "完成 对 勾"),
			emoji("❌", "错 叉 取消"),
			emoji("⚠️", "警告 注意 提醒"),
			emoji("❓", "问号 疑问"),
			emoji("❗", "感叹 注意 提醒"),
			emoji("➕", "加 新增"),
			emoji("💯", "满分 一百 厉害"),
			emoji("🔔", "铃 提醒 通知"),
			emoji("🔥", "火 热门 厉害"),
			emoji("✨", "闪 亮 新"),
			emoji("⭐", "星 收藏"),
			emoji("💡", "灯泡 想法 提示"),
			emoji("📌", "图钉 固定 标记"),
			emoji("🎯", "目标 准 命中"),
		],
	},
	{
		key: "nature",
		label: "自然",
		items: [
			emoji("🌸", "花 樱花 春天"),
			emoji("🌻", "花 向日葵 夏天"),
			emoji("🌹", "花 玫瑰 爱"),
			emoji("🌳", "树 森林 自然"),
			emoji("🌲", "树 松树 森林"),
			emoji("🌈", "彩虹 天气"),
			emoji("☀️", "太阳 晴 天气"),
			emoji("🌙", "月亮 夜 天气"),
			emoji("⛅", "云 天气 阴"),
			emoji("🌧️", "雨 天气"),
			emoji("❄️", "雪 冬天 冷"),
			emoji("🐱", "猫 动物 宠物"),
			emoji("🐶", "狗 动物 宠物"),
			emoji("🐼", "熊猫 动物"),
			emoji("🦊", "狐狸 动物"),
			emoji("🐟", "鱼 动物 海洋"),
		],
	},
	{
		key: "objects",
		label: "物品",
		items: [
			emoji("💻", "电脑 笔记本 工作"),
			emoji("📱", "手机 电话"),
			emoji("⌨️", "键盘 输入 工作"),
			emoji("🖥️", "显示器 电脑 工作"),
			emoji("📝", "笔记 记录 写作"),
			emoji("📎", "回形针 附件"),
			emoji("📌", "图钉 固定 标记"),
			emoji("🔗", "链接 连接"),
			emoji("📷", "相机 拍照 照片"),
			emoji("🎧", "耳机 音乐 听"),
			emoji("🕒", "时间 时钟"),
			emoji("💰", "钱 金钱 预算"),
			emoji("🎁", "礼物 惊喜"),
			emoji("📦", "箱子 包裹 归档"),
			emoji("🔑", "钥匙 密码 关键"),
			emoji("💡", "灯泡 想法 提示"),
		],
	},
	{
		key: "activities",
		label: "活动",
		items: [
			emoji("⚽", "足球 运动 球"),
			emoji("🏀", "篮球 运动 球"),
			emoji("🎾", "网球 运动 球"),
			emoji("🏆", "奖杯 冠军 成就"),
			emoji("🎯", "目标 准 命中"),
			emoji("🎮", "游戏 手柄 娱乐"),
			emoji("🎲", "骰子 随机 游戏"),
			emoji("🎨", "画画 艺术 设计"),
			emoji("🎵", "音乐 音符 歌"),
			emoji("🎬", "电影 视频 拍摄"),
			emoji("🚀", "火箭 发布 快速"),
			emoji("✈️", "飞机 旅行"),
			emoji("🚗", "汽车 出行"),
			emoji("🏃", "跑步 运动"),
			emoji("🧘", "冥想 放松 瑜伽"),
			emoji("🎉", "庆祝 派对 开心"),
		],
	},
];

const rootEl = ref(null);
const searchEl = ref(null);
const query = ref("");
const activeKey = ref("common");
const recent = ref(readRecent());

const position = computed(() => {
	const left = Math.max(8, Math.min(props.x, window.innerWidth - PICKER_WIDTH - 8));
	const top = Math.max(8, Math.min(props.y, window.innerHeight - PICKER_HEIGHT - 16));
	return { left: `${left}px`, top: `${top}px` };
});

const tabs = computed(() => {
	const list = [];
	if (recent.value.length) {
		list.push({ key: "recent", label: "最近", items: recent.value.map((char) => emoji(char, "")) });
	}
	CATEGORIES.forEach((category) => list.push(category));
	return list;
});

const visibleEmojis = computed(() => {
	const keyword = query.value.trim().toLowerCase();
	if (keyword) {
		const seen = new Set();
		const result = [];
		tabs.value.forEach((tab) => {
			const categoryHit = tab.label.toLowerCase().includes(keyword);
			tab.items.forEach((item) => {
				const hit = categoryHit || item.char.toLowerCase().includes(keyword) || item.keywords.toLowerCase().includes(keyword);
				if (!hit || seen.has(item.char)) return;
				seen.add(item.char);
				result.push(item);
			});
		});
		return result;
	}
	const tab = tabs.value.find((entry) => entry.key === activeKey.value) || tabs.value[0];
	return tab ? tab.items : [];
});

watch(
	tabs,
	(value) => {
		if (!value.some((tab) => tab.key === activeKey.value)) activeKey.value = value[0]?.key || "common";
	},
	{ immediate: true },
);

function readRecent() {
	try {
		const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
		return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string").slice(0, RECENT_LIMIT) : [];
	} catch {
		return [];
	}
}

function writeRecent(char) {
	const next = [char, ...recent.value.filter((item) => item !== char)].slice(0, RECENT_LIMIT);
	recent.value = next;
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	} catch {
		// 隐私模式下存储不可用时仅保留内存内的最近记录。
	}
}

function selectTab(key) {
	activeKey.value = key;
	query.value = "";
}

function pick(char) {
	writeRecent(char);
	emit("select", char);
}

function handlePointerDown(event) {
	if (!rootEl.value?.contains(event.target)) emit("close");
}

function handleKeydown(event) {
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		emit("close");
	}
}

onMounted(async () => {
	document.addEventListener("pointerdown", handlePointerDown, true);
	document.addEventListener("keydown", handleKeydown, true);
	await nextTick();
	searchEl.value?.focus();
});

onBeforeUnmount(() => {
	document.removeEventListener("pointerdown", handlePointerDown, true);
	document.removeEventListener("keydown", handleKeydown, true);
});
</script>

<template>
	<Teleport to="body">
		<div ref="rootEl" class="ns-emoji-picker" :style="position" @mousedown.stop>
			<div class="ns-emoji-search">
				<input ref="searchEl" v-model="query" class="ns-emoji-search-input" type="text" placeholder="搜索表情，如 笑、心、工具" aria-label="搜索表情" />
			</div>
			<div class="ns-emoji-tabs">
				<button v-for="tab in tabs" :key="tab.key" type="button" class="ns-emoji-tab" :class="{ active: tab.key === activeKey && !query.trim() }" @click="selectTab(tab.key)">{{ tab.label }}</button>
			</div>
			<div class="ns-emoji-grid">
				<button v-for="item in visibleEmojis" :key="item.char" type="button" class="ns-emoji-item" :title="item.keywords" @mousedown.prevent="pick(item.char)">{{ item.char }}</button>
			</div>
			<div v-if="!visibleEmojis.length" class="ns-emoji-empty">没有匹配的表情</div>
		</div>
	</Teleport>
</template>

<style scoped>
.ns-emoji-picker {
	position: fixed;
	z-index: 3600;
	display: flex;
	flex-direction: column;
	width: min(320px, calc(100vw - 16px));
	max-height: min(320px, calc(100vh - 16px));
	padding: 8px;
	background: var(--doc-paper, #fff);
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 10px;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
}
.ns-emoji-search {
	flex: 0 0 auto;
	margin-bottom: 6px;
}
.ns-emoji-search-input {
	width: 100%;
	height: 28px;
	padding: 0 8px;
	border: 1px solid var(--el-border-color-light, #e0e7e3);
	border-radius: 6px;
	background: transparent;
	color: inherit;
	font-size: 12px;
	outline: none;
}
.ns-emoji-search-input:focus {
	border-color: var(--el-color-primary, #4d7260);
}
.ns-emoji-tabs {
	display: flex;
	flex: 0 0 auto;
	gap: 2px;
	margin-bottom: 6px;
	overflow-x: auto;
	scrollbar-width: none;
}
.ns-emoji-tabs::-webkit-scrollbar {
	display: none;
}
.ns-emoji-tab {
	flex: 0 0 auto;
	height: 24px;
	padding: 0 8px;
	border: 0;
	border-radius: 5px;
	background: transparent;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
	cursor: pointer;
}
.ns-emoji-tab:hover {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-emoji-tab.active {
	background: var(--el-color-primary, #4d7260);
	color: #fff;
}
.ns-emoji-grid {
	display: grid;
	grid-template-columns: repeat(8, 1fr);
	gap: 2px;
	min-height: 0;
	overflow-y: auto;
}
.ns-emoji-item {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	aspect-ratio: 1;
	padding: 0;
	border: 0;
	border-radius: 6px;
	background: transparent;
	font-size: 18px;
	line-height: 1;
	cursor: pointer;
}
.ns-emoji-item:hover {
	background: var(--el-fill-color-light, #f2f7f4);
}
.ns-emoji-empty {
	padding: 24px 0;
	color: var(--el-text-color-secondary, #7f9187);
	font-size: 12px;
	text-align: center;
}
:global(html.dark) .ns-emoji-picker {
	background: #1f2a25;
	border-color: #364640;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
}
:global(html.dark) .ns-emoji-search-input {
	border-color: #364640;
}
:global(html.dark) .ns-emoji-tab:hover,
:global(html.dark) .ns-emoji-item:hover {
	background: rgba(255, 255, 255, 0.08);
}
</style>
