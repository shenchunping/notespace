<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Delete, EditPen, Plus, Refresh, View } from "@element-plus/icons-vue";
import { api } from "../../api/client.js";
import {
	clearAiMemories,
	deleteAiMemory,
	fetchAiMemories,
	updateAiMemory,
	updateAiSettings,
} from "../../api/ai.js";

const props = defineProps({
	modelValue: Boolean,
	notes: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue", "open-note"]);

const visible = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const mediaQuery = window.matchMedia("(max-width:800px)");
const isMobile = ref(mediaQuery.matches);
const onMediaChange = (event) => {
	isMobile.value = event.matches;
};

const activeTab = ref("providers");
const kindOptions = [
	{ value: "openai-compatible", label: "OpenAI 兼容" },
	{ value: "anthropic", label: "Anthropic" },
	{ value: "gemini", label: "Gemini" },
];
const kindLabel = (kind) => kindOptions.find((option) => option.value === kind)?.label || kind || "未知";
const splitLines = (value) =>
	String(value || "")
		.split(/\r?\n/)
		.map((item) => item.trim())
		.filter(Boolean);

/* --------------------------------- AI 服务商 -------------------------------- */

const providers = ref([]),
	presets = ref([]),
	providerLoading = ref(false),
	providerError = ref("");
const emptyProviderForm = () => ({
	preset: "",
	name: "",
	kind: "openai-compatible",
	baseUrl: "",
	apiKey: "",
	enabled: true,
	clearKey: false,
});
const providerFormOpen = ref(false),
	providerEditingId = ref(""),
	providerSaving = ref(false),
	providerForm = ref(emptyProviderForm());
const providerTests = ref({}),
	testingProvider = ref(""),
	modelsLoadingId = ref("");
const modelPanelProviderId = ref(""),
	modelCandidates = ref({}),
	pendingModel = ref(""),
	manualModelName = ref(""),
	expandedModelKeys = ref({}),
	modelSaving = ref(false);
const aiSettings = ref({
	defaultProviderId: "",
	defaultModel: "",
	taskModels: { writing: "", agent: "", canvas: "" },
	attachCanvasImages: false,
	memoryEnabled: true,
	modelParams: {},
});
const settingsSaving = ref(false);
const modelParamsFromServer = ref({});
const prefilledModelKeys = new Set();

const editingProvider = computed(
	() => providers.value.find((provider) => provider.id === providerEditingId.value) || null,
);
const defaultProviderModels = computed(() =>
	(
		providers.value.find((provider) => provider.id === aiSettings.value.defaultProviderId)
			?.models || []
	).filter(
		(model) =>
			aiSettings.value.modelParams[`${aiSettings.value.defaultProviderId}::${model}`]?.enabled !==
			false,
	),
);

const modelPanelProvider = computed(
	() => providers.value.find((provider) => provider.id === modelPanelProviderId.value) || null,
);
const panelModelRows = computed(() =>
	(modelPanelProvider.value?.models || []).map((model) => ({
		model,
		key: `${modelPanelProvider.value.id}::${model}`,
	})),
);
const modelCandidateOptions = computed(() => {
	const provider = modelPanelProvider.value;
	if (!provider) return [];
	const rows = provider.models || [];
	return (modelCandidates.value[provider.id] || []).filter((model) => !rows.includes(model));
});

const modelParamRows = computed(() =>
	providers.value.flatMap((provider) =>
		(provider.models || []).map((model) => ({
			key: `${provider.id}::${model}`,
			providerName: provider.name,
			model,
		})),
	),
);

function ensureModelParams() {
	const map = { ...(aiSettings.value.modelParams || {}) };
	for (const row of modelParamRows.value) {
		const existing = map[row.key];
		if (!existing) {
			map[row.key] = { enabled: true, vision: false, tools: false, nCtx: null, maxTokens: null };
			continue;
		}
		const next = { ...existing };
		if (next.enabled === undefined) next.enabled = true;
		if (typeof next.vision !== "boolean") next.vision = false;
		if (typeof next.tools !== "boolean") next.tools = false;
		map[row.key] = next;
	}
	aiSettings.value.modelParams = map;
}

// 首次进入模型面板时，用服务商旧开关兜底未显式配置的模型能力。
function prefillProviderDefaults(provider) {
	if (!provider?.id) return;
	const map = { ...(aiSettings.value.modelParams || {}) };
	let changed = false;
	for (const model of provider.models || []) {
		const key = `${provider.id}::${model}`;
		if (prefilledModelKeys.has(key)) continue;
		prefilledModelKeys.add(key);
		const saved = modelParamsFromServer.value[key] || {};
		const entry = {
			enabled: true,
			vision: false,
			tools: false,
			nCtx: null,
			maxTokens: null,
			...(map[key] || {}),
		};
		if (saved.vision === undefined)
			entry.vision = entry.vision === true || provider.vision === true;
		if (saved.tools === undefined)
			entry.tools = entry.tools === true || provider.tools === true;
		map[key] = entry;
		changed = true;
	}
	if (changed) aiSettings.value.modelParams = map;
}

function applySettings(settings) {
	aiSettings.value = {
		defaultProviderId: settings?.defaultProviderId || "",
		defaultModel: settings?.defaultModel || "",
		taskModels: {
			writing: settings?.taskModels?.writing || "",
			agent: settings?.taskModels?.agent || "",
			canvas: settings?.taskModels?.canvas || "",
		},
		attachCanvasImages: settings?.attachCanvasImages === true,
		memoryEnabled: settings?.memoryEnabled !== false,
		modelParams: { ...(settings?.modelParams || {}) },
	};
	modelParamsFromServer.value = { ...(settings?.modelParams || {}) };
}

async function loadProviders() {
	providerLoading.value = true;
	providerError.value = "";
	try {
		const result = await api("/ai/providers");
		providers.value = result.providers || [];
		presets.value = result.presets || [];
		applySettings(result.settings);
		prefilledModelKeys.clear();
		ensureModelParams();
	} catch (error) {
		providerError.value = error.message || "服务商加载失败";
		providers.value = [];
		presets.value = [];
	} finally {
		providerLoading.value = false;
	}
}

function openCreateProvider() {
	providerEditingId.value = "";
	providerForm.value = emptyProviderForm();
	providerFormOpen.value = true;
}

function openEditProvider(row) {
	providerEditingId.value = row.id;
	providerForm.value = {
		preset: "",
		name: row.name || "",
		kind: row.kind || "openai-compatible",
		baseUrl: row.baseUrl || "",
		apiKey: "",
		enabled: row.enabled !== false,
		clearKey: false,
	};
	providerFormOpen.value = true;
}

function applyPreset(id) {
	const preset = presets.value.find((item) => item.id === id);
	if (!preset) return;
	providerForm.value.name = preset.label || providerForm.value.name;
	providerForm.value.kind = preset.kind || "openai-compatible";
	providerForm.value.baseUrl = preset.baseUrl || "";
}

async function saveProvider() {
	const form = providerForm.value;
	const name = form.name.trim();
	if (!name) return ElMessage.warning("请填写服务商名称");
	if (!form.baseUrl.trim()) return ElMessage.warning("请填写 Base URL");
	const body = {
		name,
		kind: form.kind,
		baseUrl: form.baseUrl.trim(),
		enabled: form.enabled,
	};
	providerSaving.value = true;
	try {
		if (providerEditingId.value) {
			if (form.clearKey) body.clearKey = true;
			else if (form.apiKey.trim()) body.apiKey = form.apiKey.trim();
			await api(`/ai/providers/${encodeURIComponent(providerEditingId.value)}`, "PUT", body);
		} else {
			if (form.apiKey.trim()) body.apiKey = form.apiKey.trim();
			await api("/ai/providers", "POST", body);
		}
		providerFormOpen.value = false;
		ElMessage.success(providerEditingId.value ? "服务商已更新" : "服务商已添加");
		await loadProviders();
	} catch (error) {
		ElMessage.error(error.message || "保存服务商失败");
	} finally {
		providerSaving.value = false;
	}
}

async function toggleProvider(row, enabled) {
	try {
		await api(`/ai/providers/${encodeURIComponent(row.id)}`, "PUT", { enabled });
		row.enabled = enabled;
	} catch (error) {
		ElMessage.error(error.message || "更新启用状态失败");
	}
}

async function testProvider(row) {
	testingProvider.value = row.id;
	try {
		const result = await api(`/ai/providers/${encodeURIComponent(row.id)}/test`, "POST", {
			model:
				(row.id === aiSettings.value.defaultProviderId ? aiSettings.value.defaultModel : "") ||
				row.models?.[0] ||
				"",
		});
		providerTests.value = { ...providerTests.value, [row.id]: result };
		if (result.ok)
			ElMessage.success(
				`连接成功${Number.isFinite(result.latencyMs) ? `（${result.latencyMs} ms）` : ""}`,
			);
		else ElMessage.error(result.error || "连接失败");
	} catch (error) {
		providerTests.value = {
			...providerTests.value,
			[row.id]: { ok: false, error: error.message },
		};
		ElMessage.error(error.message || "测试失败");
	} finally {
		testingProvider.value = "";
	}
}

function toggleModelPanel(row) {
	if (!row?.id) return;
	if (modelPanelProviderId.value === row.id) {
		modelPanelProviderId.value = "";
		return;
	}
	modelPanelProviderId.value = row.id;
	pendingModel.value = "";
	manualModelName.value = "";
	expandedModelKeys.value = {};
	ensureModelParams();
	prefillProviderDefaults(row);
}

async function fetchPanelModels(provider) {
	if (!provider?.id) return;
	modelsLoadingId.value = provider.id;
	try {
		const result = await api(`/ai/models?providerId=${encodeURIComponent(provider.id)}`);
		if (result.error) {
			ElMessage.warning(result.error);
			return;
		}
		const ids = [
			...new Set(
				[
					...(Array.isArray(result.models) ? result.models : []),
					...(Array.isArray(result.items) ? result.items.map((item) => item?.id) : []),
				].filter((value) => typeof value === "string" && value),
			),
		];
		modelCandidates.value = { ...modelCandidates.value, [provider.id]: ids };
		ElMessage.success(`已获取 ${ids.length} 个模型`);
	} catch (error) {
		ElMessage.error(error.message || "获取模型失败");
	} finally {
		modelsLoadingId.value = "";
	}
}

async function addModelToProvider(provider, value) {
	const model = typeof value === "string" ? value.trim() : "";
	if (!provider?.id || !model) return;
	const rows = provider.models || [];
	if (rows.includes(model)) {
		pendingModel.value = "";
		manualModelName.value = "";
		return ElMessage.info("该模型已在列表中");
	}
	try {
		const result = await api(`/ai/providers/${encodeURIComponent(provider.id)}`, "PUT", {
			models: [...rows, model],
		});
		provider.models = result.provider?.models || [...rows, model];
		ensureModelParams();
		prefillProviderDefaults(provider);
		pendingModel.value = "";
		manualModelName.value = "";
		ElMessage.success("模型已添加");
	} catch (error) {
		ElMessage.error(error.message || "添加模型失败");
	}
}

function onPickModel(value) {
	if (!value) return;
	addModelToProvider(modelPanelProvider.value, value);
}

function addManualModel() {
	addModelToProvider(modelPanelProvider.value, manualModelName.value);
}

function toggleModelExpand(key) {
	expandedModelKeys.value = {
		...expandedModelKeys.value,
		[key]: !expandedModelKeys.value[key],
	};
}

function warnIfModelInUse(model) {
	const settings = aiSettings.value;
	const used =
		settings.defaultModel === model ||
		Object.values(settings.taskModels || {}).includes(model);
	if (used) ElMessage.warning("该模型已停用，请重新选择默认模型/任务模型");
}

function setModelEnabled(model, enabled) {
	const provider = modelPanelProvider.value;
	if (!provider) return;
	const key = `${provider.id}::${model}`;
	const map = { ...(aiSettings.value.modelParams || {}) };
	const entry = {
		vision: false,
		tools: false,
		nCtx: null,
		maxTokens: null,
		...(map[key] || {}),
	};
	entry.enabled = enabled;
	map[key] = entry;
	aiSettings.value.modelParams = map;
	if (enabled === false) warnIfModelInUse(model);
}

function collectModelParams() {
	const modelParams = {};
	for (const [key, value] of Object.entries(aiSettings.value.modelParams || {})) {
		const entry = {
			enabled: value?.enabled !== false,
			vision: value?.vision === true,
			tools: value?.tools === true,
		};
		const nCtx = Math.trunc(Number(value?.nCtx));
		const maxTokens = Math.trunc(Number(value?.maxTokens));
		if (Number.isFinite(nCtx) && nCtx > 0) entry.nCtx = nCtx;
		if (Number.isFinite(maxTokens) && maxTokens > 0) entry.maxTokens = maxTokens;
		modelParams[key] = entry;
	}
	return modelParams;
}

async function saveModelConfig() {
	modelSaving.value = true;
	try {
		const result = await api("/ai/settings", "PUT", { modelParams: collectModelParams() });
		if (result.settings?.modelParams) {
			aiSettings.value.modelParams = { ...result.settings.modelParams };
			modelParamsFromServer.value = { ...result.settings.modelParams };
			ensureModelParams();
		}
		ElMessage.success("模型配置已保存");
	} catch (error) {
		ElMessage.error(error.message || "保存模型配置失败");
	} finally {
		modelSaving.value = false;
	}
}

async function deleteProvider(row) {
	try {
		await ElMessageBox.confirm(
			`删除服务商“${row.name}”后，相关对话仍会保留，但需要重新配置服务商才能继续使用。`,
			"删除服务商",
			{ type: "warning", confirmButtonText: "删除", cancelButtonText: "取消" },
		);
		await api(`/ai/providers/${encodeURIComponent(row.id)}`, "DELETE");
		ElMessage.success("服务商已删除");
		if (modelPanelProviderId.value === row.id) modelPanelProviderId.value = "";
		if (providerEditingId.value === row.id) {
			providerEditingId.value = "";
			providerFormOpen.value = false;
		}
		await loadProviders();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "删除失败");
	}
}

async function saveSettings() {
	settingsSaving.value = true;
	try {
		const result = await api("/ai/settings", "PUT", {
			defaultProviderId: aiSettings.value.defaultProviderId,
			defaultModel: aiSettings.value.defaultModel,
			taskModels: { ...aiSettings.value.taskModels },
			attachCanvasImages: aiSettings.value.attachCanvasImages,
		});
		if (result.settings) {
			// 默认设置保存不覆盖模型面板中尚未保存的参数。
			const modelParams = aiSettings.value.modelParams;
			applySettings(result.settings);
			aiSettings.value.modelParams = modelParams;
			ensureModelParams();
		}
		ElMessage.success("默认设置已保存");
	} catch (error) {
		ElMessage.error(error.message || "保存设置失败");
	} finally {
		settingsSaving.value = false;
	}
}

/* ----------------------------------- 技能 ---------------------------------- */

const builtinTools = [
	"list_notes",
	"search_notes",
	"read_note",
	"get_note_outline",
	"read_canvas",
	"get_note_references",
	"list_knowledge_bases",
	"propose_insert",
	"propose_replace_selection",
	"propose_create_note",
	"propose_update_note",
	"propose_create_canvas",
	"propose_create_reference",
];
const skills = ref([]),
	skillsLoading = ref(false),
	skillsError = ref("");
const skillDrawer = ref(false),
	skillDrawerTitle = ref(""),
	skillContent = ref("");
const emptySkillForm = () => ({ name: "", description: "", tools: [], content: "" });
const skillFormOpen = ref(false),
	skillEditingId = ref(""),
	skillSaving = ref(false),
	skillForm = ref(emptySkillForm());
const editingSkill = computed(
	() => skills.value.find((skill) => skill.id === skillEditingId.value) || null,
);

async function loadSkills() {
	skillsLoading.value = true;
	skillsError.value = "";
	try {
		const result = await api("/ai/skills");
		skills.value = result.skills || [];
	} catch (error) {
		skillsError.value = error.message || "技能加载失败";
		skills.value = [];
	} finally {
		skillsLoading.value = false;
	}
}

function viewSkill(row) {
	skillDrawerTitle.value = row.name || "技能内容";
	skillContent.value = row.content || "";
	skillDrawer.value = true;
}

function openCreateSkill() {
	skillEditingId.value = "";
	skillForm.value = emptySkillForm();
	skillFormOpen.value = true;
}

function openEditSkill(row) {
	if (row.source === "builtin") return;
	skillEditingId.value = row.id;
	skillForm.value = {
		name: row.name || "",
		description: row.description || "",
		tools: [...(row.tools || [])],
		content: row.content || "",
	};
	skillFormOpen.value = true;
}

async function toggleSkill(row, enabled) {
	try {
		await api(`/ai/skills/${encodeURIComponent(row.id)}`, "PUT", { enabled });
		row.enabled = enabled;
	} catch (error) {
		ElMessage.error(error.message || "更新技能状态失败");
	}
}

async function saveSkill() {
	const form = skillForm.value;
	const name = form.name.trim(),
		content = form.content.trim();
	if (!name) return ElMessage.warning("请填写技能名称");
	if (!content) return ElMessage.warning("请填写技能内容");
	const body = {
		name,
		description: form.description.trim(),
		tools: [...form.tools],
		content,
	};
	skillSaving.value = true;
	try {
		if (skillEditingId.value) {
			body.enabled = editingSkill.value?.enabled !== false;
			await api(`/ai/skills/${encodeURIComponent(skillEditingId.value)}`, "PUT", body);
		} else {
			await api("/ai/skills", "POST", body);
		}
		skillFormOpen.value = false;
		ElMessage.success(skillEditingId.value ? "技能已更新" : "技能已创建");
		await loadSkills();
	} catch (error) {
		ElMessage.error(error.message || "保存技能失败");
	} finally {
		skillSaving.value = false;
	}
}

async function deleteSkill(row) {
	try {
		await ElMessageBox.confirm(`删除自定义技能“${row.name}”？`, "删除技能", {
			type: "warning",
			confirmButtonText: "删除",
			cancelButtonText: "取消",
		});
		await api(`/ai/skills/${encodeURIComponent(row.id)}`, "DELETE");
		ElMessage.success("技能已删除");
		await loadSkills();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "删除失败");
	}
}

/* --------------------------------- MCP 服务 -------------------------------- */

const emptyServerForm = () => ({
	name: "",
	transport: "http",
	url: "",
	command: "",
	args: "",
	headers: "",
	env: "",
	clearHeaders: false,
	clearEnv: false,
	enabled: true,
});
const servers = ref([]),
	serversLoading = ref(false),
	serversError = ref("");
const serverFormOpen = ref(false),
	serverEditingId = ref(""),
	serverSaving = ref(false),
	serverForm = ref(emptyServerForm());
const serverTests = ref({}),
	testingServer = ref("");
const serverTools = ref({});
const serverTable = ref(null);
const editingServer = computed(
	() => servers.value.find((server) => server.id === serverEditingId.value) || null,
);

function serverEndpoint(row) {
	if (row.transport === "stdio")
		return [row.command, ...(row.args || [])].filter(Boolean).join(" ");
	return row.url || "";
}

function toolsState(id) {
	return serverTools.value[id] || { tools: [], loading: false, error: "" };
}

function serverToolCount(row) {
	const state = serverTools.value[row.id];
	if (state) return Array.isArray(state.tools) ? state.tools.length : 0;
	if (serverTests.value[row.id]?.ok) return serverTests.value[row.id].count ?? 0;
	return "—";
}

async function loadServers() {
	serversLoading.value = true;
	serversError.value = "";
	try {
		const result = await api("/ai/mcp-servers");
		servers.value = result.servers || [];
	} catch (error) {
		serversError.value = error.message || "MCP 服务加载失败";
		servers.value = [];
	} finally {
		serversLoading.value = false;
	}
}

function openCreateServer() {
	serverEditingId.value = "";
	serverForm.value = emptyServerForm();
	serverFormOpen.value = true;
}

function openEditServer(row) {
	serverEditingId.value = row.id;
	serverForm.value = {
		name: row.name || "",
		transport: row.transport || "http",
		url: row.url || "",
		command: row.command || "",
		args: (row.args || []).join("\n"),
		headers: "",
		env: "",
		clearHeaders: false,
		clearEnv: false,
		enabled: row.enabled !== false,
	};
	serverFormOpen.value = true;
}

function onServerTransportChange(value) {
	if (value === "stdio" && !serverEditingId.value) serverForm.value.enabled = false;
}

function parseJsonObject(text, label) {
	const raw = String(text || "").trim();
	if (!raw) return undefined;
	let value;
	try {
		value = JSON.parse(raw);
	} catch {
		throw Error(`${label} 必须是 JSON 对象`);
	}
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw Error(`${label} 必须是 JSON 对象`);
	for (const item of Object.values(value))
		if (typeof item !== "string") throw Error(`${label} 的键和值都必须是字符串`);
	return value;
}

async function saveServer() {
	const form = serverForm.value;
	const name = form.name.trim();
	if (!name) return ElMessage.warning("请填写服务名称");
	const body = { name, transport: form.transport, enabled: form.enabled };
	if (form.transport === "stdio") {
		if (!form.command.trim()) return ElMessage.warning("请填写启动命令");
		body.command = form.command.trim();
		body.args = splitLines(form.args);
	} else {
		if (!form.url.trim()) return ElMessage.warning("请填写服务地址");
		body.url = form.url.trim();
	}
	try {
		if (form.clearHeaders) body.clearHeaders = true;
		else {
			const headers = parseJsonObject(form.headers, "Headers");
			if (headers) body.headers = headers;
		}
		if (form.clearEnv) body.clearEnv = true;
		else {
			const env = parseJsonObject(form.env, "Env");
			if (env) body.env = env;
		}
	} catch (error) {
		return ElMessage.warning(error.message);
	}
	serverSaving.value = true;
	try {
		if (serverEditingId.value) {
			await api(`/ai/mcp-servers/${encodeURIComponent(serverEditingId.value)}`, "PUT", body);
		} else {
			await api("/ai/mcp-servers", "POST", body);
		}
		serverFormOpen.value = false;
		ElMessage.success(serverEditingId.value ? "MCP 服务已更新" : "MCP 服务已添加");
		await loadServers();
	} catch (error) {
		ElMessage.error(error.message || "保存 MCP 服务失败");
	} finally {
		serverSaving.value = false;
	}
}

async function toggleServer(row, enabled) {
	try {
		await api(`/ai/mcp-servers/${encodeURIComponent(row.id)}`, "PUT", { enabled });
		row.enabled = enabled;
	} catch (error) {
		ElMessage.error(error.message || "更新启用状态失败");
	}
}

async function testServer(row) {
	testingServer.value = row.id;
	try {
		const result = await api(`/ai/mcp-servers/${encodeURIComponent(row.id)}/test`, "POST", {});
		serverTests.value = { ...serverTests.value, [row.id]: result };
		if (result.ok) ElMessage.success(`连接成功，发现 ${result.count ?? 0} 个工具`);
		else ElMessage.error(result.error || "连接失败");
	} catch (error) {
		serverTests.value = {
			...serverTests.value,
			[row.id]: { ok: false, error: error.message },
		};
		ElMessage.error(error.message || "测试失败");
	} finally {
		testingServer.value = "";
	}
}

async function fetchServerTools(row, force = false) {
	const current = serverTools.value[row.id];
	if (!force && Array.isArray(current?.tools)) return;
	serverTools.value = {
		...serverTools.value,
		[row.id]: { tools: current?.tools || [], loading: true, error: "" },
	};
	try {
		const result = await api(`/ai/mcp-servers/${encodeURIComponent(row.id)}/tools`);
		serverTools.value = {
			...serverTools.value,
			[row.id]: { tools: result.tools || [], loading: false, error: "" },
		};
	} catch (error) {
		serverTools.value = {
			...serverTools.value,
			[row.id]: { tools: [], loading: false, error: error.message || "工具加载失败" },
		};
	}
}

function onServerExpand(row, expanded) {
	const open = Array.isArray(expanded) ? expanded.includes(row) : Boolean(expanded);
	if (open) fetchServerTools(row);
}

function toggleServerTools(row) {
	serverTable.value?.toggleRowExpansion(row);
}

async function deleteServer(row) {
	try {
		await ElMessageBox.confirm(`删除 MCP 服务“${row.name}”？`, "删除 MCP 服务", {
			type: "warning",
			confirmButtonText: "删除",
			cancelButtonText: "取消",
		});
		await api(`/ai/mcp-servers/${encodeURIComponent(row.id)}`, "DELETE");
		ElMessage.success("MCP 服务已删除");
		if (serverEditingId.value === row.id) {
			serverEditingId.value = "";
			serverFormOpen.value = false;
		}
		await loadServers();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "删除失败");
	}
}

/* --------------------------------- 长期记忆 -------------------------------- */

const memoryKinds = [
	{ value: "preference", label: "偏好" },
	{ value: "habit", label: "习惯" },
	{ value: "fact", label: "事实" },
];
const memoryKindLabel = (kind) => memoryKinds.find((item) => item.value === kind)?.label || kind || "未知";
const formatMemoryTime = (value) => {
	const time = Number(value);
	if (!Number.isFinite(time) || time <= 0) return "—";
	return new Date(time).toLocaleString("zh-CN", { hour12: false });
};
const memories = ref([]),
	memoriesLoading = ref(false),
	memoriesError = ref(""),
	memoryToggling = ref(false);
const emptyMemoryForm = () => ({ kind: "preference", content: "", tags: "" });
const memoryFormOpen = ref(false),
	memoryEditingId = ref(""),
	memorySaving = ref(false),
	memoryForm = ref(emptyMemoryForm());

async function loadMemories() {
	memoriesLoading.value = true;
	memoriesError.value = "";
	try {
		const result = await fetchAiMemories();
		memories.value = result.memories || [];
		if (typeof result.enabled === "boolean") aiSettings.value.memoryEnabled = result.enabled;
	} catch (error) {
		memoriesError.value = error.message || "长期记忆加载失败";
		memories.value = [];
	} finally {
		memoriesLoading.value = false;
	}
}

async function toggleMemoryEnabled(value) {
	memoryToggling.value = true;
	const previous = !value;
	aiSettings.value.memoryEnabled = value;
	try {
		const result = await updateAiSettings({ memoryEnabled: value });
		if (result.settings) applySettings(result.settings);
		ElMessage.success(value ? "已启用长期记忆" : "已关闭长期记忆");
	} catch (error) {
		aiSettings.value.memoryEnabled = previous;
		ElMessage.error(error.message || "更新长期记忆设置失败");
	} finally {
		memoryToggling.value = false;
	}
}

function openEditMemory(row) {
	memoryEditingId.value = row.id;
	memoryForm.value = {
		kind: row.kind || "preference",
		content: row.content || "",
		tags: (row.tags || []).join("、"),
	};
	memoryFormOpen.value = true;
}

async function saveMemory() {
	const content = memoryForm.value.content.trim();
	if (!content) return ElMessage.warning("请填写记忆内容");
	if (content.length > 500) return ElMessage.warning("记忆内容不能超过 500 字");
	const tags = [
		...new Set(
			String(memoryForm.value.tags || "")
				.split(/[,，、\n]/)
				.map((item) => item.trim())
				.filter(Boolean),
		),
	];
	memorySaving.value = true;
	try {
		await updateAiMemory(memoryEditingId.value, {
			kind: memoryForm.value.kind,
			content,
			tags,
		});
		memoryFormOpen.value = false;
		ElMessage.success("记忆已更新");
		await loadMemories();
	} catch (error) {
		ElMessage.error(error.message || "更新记忆失败");
	} finally {
		memorySaving.value = false;
	}
}

async function deleteMemory(row) {
	try {
		await ElMessageBox.confirm(`删除这条长期记忆？\n${row.content}`, "删除记忆", {
			type: "warning",
			confirmButtonText: "删除",
			cancelButtonText: "取消",
		});
		await deleteAiMemory(row.id);
		ElMessage.success("记忆已删除");
		await loadMemories();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "删除记忆失败");
	}
}

async function clearAllMemories() {
	try {
		await ElMessageBox.confirm(
			`将清空全部 ${memories.value.length} 条长期记忆，此操作不可撤销。`,
			"清空长期记忆",
			{ type: "warning", confirmButtonText: "清空", cancelButtonText: "取消" },
		);
		const result = await clearAiMemories();
		ElMessage.success(`已清空 ${result.removed ?? 0} 条长期记忆`);
		await loadMemories();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "清空长期记忆失败");
	}
}

/* ---------------------------------- 集成 ---------------------------------- */

function resetTransient() {
	providerFormOpen.value = false;
	providerEditingId.value = "";
	modelPanelProviderId.value = "";
	skillFormOpen.value = false;
	skillEditingId.value = "";
	serverFormOpen.value = false;
	serverEditingId.value = "";
	skillDrawer.value = false;
	memoryFormOpen.value = false;
	memoryEditingId.value = "";
}

watch(activeTab, (tab) => {
	if (tab === "memories") loadMemories();
});

watch(visible, (open) => {
	if (!open) {
		resetTransient();
		return;
	}
	loadProviders();
	loadSkills();
	loadServers();
	if (activeTab.value === "memories") loadMemories();
});

onMounted(() => {
	mediaQuery.addEventListener("change", onMediaChange);
});
onBeforeUnmount(() => {
	mediaQuery.removeEventListener("change", onMediaChange);
});
</script>

<template>
	<el-dialog v-model="visible" title="AI 与集成" :width="isMobile ? '94%' : '860px'" class="ai-settings-dialog" :close-on-click-modal="false" destroy-on-close @closed="resetTransient">
		<el-tabs v-model="activeTab" class="ai-settings-tabs">
			<el-tab-pane label="AI 服务" name="providers">
				<div class="ai-settings-toolbar">
					<div>
						<strong>AI 服务商</strong>
						<p class="ai-settings-muted">支持 OpenAI 兼容、Anthropic 与 Gemini；本地 OpenAI 兼容服务可留空 API Key。</p>
					</div>
					<div class="ai-settings-actions">
						<el-button :icon="Refresh" :loading="providerLoading" @click="loadProviders">刷新</el-button>
						<el-button type="primary" :icon="Plus" @click="openCreateProvider">新增服务商</el-button>
					</div>
				</div>
				<el-alert v-if="providerError" :title="providerError" type="error" :closable="false" show-icon />
				<el-table v-loading="providerLoading" :data="providers" empty-text="尚未添加 AI 服务商。" max-height="340">
					<el-table-column label="名称" min-width="150">
						<template #default="{ row }">
							<div class="ai-settings-name">
								<strong>{{ row.name }}</strong>
								<el-tag v-if="aiSettings.defaultProviderId === row.id" size="small" effect="plain">默认</el-tag>
							</div>
						</template>
					</el-table-column>
					<el-table-column label="协议" width="120">
						<template #default="{ row }">
							{{ kindLabel(row.kind) }}
						</template>
					</el-table-column>
					<el-table-column label="Base URL" min-width="200">
						<template #default="{ row }">
							<code class="ai-settings-url">{{ row.baseUrl }}</code>
						</template>
					</el-table-column>
					<el-table-column label="模型" width="150">
						<template #default="{ row }">
							<el-tooltip :content="row.models?.length ? row.models.join('、') : '尚未添加模型'" placement="top">
								<span>{{ row.models?.length || 0 }} 个</span>
							</el-tooltip>
						</template>
					</el-table-column>
					<el-table-column label="启用" width="80">
						<template #default="{ row }">
							<el-switch :model-value="row.enabled" size="small" @change="toggleProvider(row, $event)" />
						</template>
					</el-table-column>
					<el-table-column label="测试" width="120">
						<template #default="{ row }">
							<el-tooltip v-if="providerTests[row.id]?.error" :content="providerTests[row.id].error" placement="top">
								<el-tag type="danger" size="small" effect="plain">失败</el-tag>
							</el-tooltip>
							<el-tag v-else-if="providerTests[row.id]?.ok" type="success" size="small" effect="plain">成功 {{ providerTests[row.id].latencyMs ?? 0 }} ms</el-tag>
							<span v-else class="ai-settings-muted">未测试</span>
						</template>
					</el-table-column>
					<el-table-column label="操作" width="250" fixed="right">
						<template #default="{ row }">
							<el-button link type="primary" :icon="EditPen" @click="openEditProvider(row)">编辑</el-button>
							<el-button link type="primary" @click="toggleModelPanel(row)">模型配置</el-button>
							<el-button link type="primary" :loading="testingProvider === row.id" @click="testProvider(row)">测试</el-button>
							<el-button link type="danger" :icon="Delete" @click="deleteProvider(row)">删除</el-button>
						</template>
					</el-table-column>
				</el-table>
				<div v-if="modelPanelProvider" class="ai-settings-card ai-model-panel">
					<div class="ai-settings-card-head">
						<div>
							<strong>服务商模型配置</strong>
							<p class="ai-settings-muted">{{ modelPanelProvider.name }}</p>
						</div>
						<el-button text @click="modelPanelProviderId = ''">收起</el-button>
					</div>
					<div class="ai-model-panel-toolbar">
						<el-button :loading="modelsLoadingId === modelPanelProvider.id" @click="fetchPanelModels(modelPanelProvider)">获取模型</el-button>
						<el-select v-model="pendingModel" class="ai-model-add-select" filterable clearable placeholder="添加可用模型" :disabled="!modelCandidateOptions.length" @change="onPickModel">
							<el-option v-for="model in modelCandidateOptions" :key="model" :label="model" :value="model" />
						</el-select>
						<div class="ai-model-manual">
							<el-input v-model="manualModelName" placeholder="手动输入模型名" @keyup.enter="addManualModel" />
							<el-button @click="addManualModel">添加</el-button>
						</div>
					</div>
					<div v-if="panelModelRows.length" class="ai-model-list">
						<div v-for="row in panelModelRows" :key="row.key" class="ai-model-item">
							<div class="ai-model-item-head">
								<span class="ai-model-item-name">{{ row.model }}</span>
								<div class="ai-model-item-actions">
									<el-switch :model-value="aiSettings.modelParams[row.key]?.enabled !== false" size="small" @change="setModelEnabled(row.model, $event)" />
									<el-button link type="primary" @click="toggleModelExpand(row.key)">{{ expandedModelKeys[row.key] ? '收起' : '展开' }}</el-button>
								</div>
							</div>
							<div v-if="expandedModelKeys[row.key] && aiSettings.modelParams[row.key]" class="ai-model-item-detail">
								<div class="ai-model-field">
									<span>视觉（vision）</span>
									<el-switch v-model="aiSettings.modelParams[row.key].vision" size="small" />
								</div>
								<div class="ai-model-field">
									<span>工具（tools）</span>
									<el-switch v-model="aiSettings.modelParams[row.key].tools" size="small" />
								</div>
								<label class="ai-model-field">
									<span>上下文长度（n_ctx）</span>
									<el-input-number v-model="aiSettings.modelParams[row.key].nCtx" :min="0" :max="2000000" :step="1024" controls-position="right" placeholder="例如 131072" />
								</label>
								<label class="ai-model-field">
									<span>最大输出（max_tokens）</span>
									<el-input-number v-model="aiSettings.modelParams[row.key].maxTokens" :min="0" :max="200000" :step="1024" controls-position="right" placeholder="例如 32768" />
								</label>
							</div>
						</div>
					</div>
					<p v-else class="ai-settings-muted">暂无模型，请先获取或手动添加。</p>
					<div class="ai-settings-form-actions">
						<el-button type="primary" :loading="modelSaving" @click="saveModelConfig">保存模型配置</el-button>
					</div>
				</div>
				<div v-if="providerFormOpen" class="ai-settings-card">
					<div class="ai-settings-card-head">
						<strong>{{ providerEditingId ? '编辑服务商' : '新增服务商' }}</strong>
						<el-button text @click="providerFormOpen = false">收起</el-button>
					</div>
					<el-form label-position="top" @submit.prevent>
						<div class="ai-settings-grid">
							<el-form-item label="预设">
								<el-select v-model="providerForm.preset" clearable placeholder="选择预设或自定义" @change="applyPreset">
									<el-option v-for="preset in presets" :key="preset.id" :label="preset.label" :value="preset.id" />
								</el-select>
							</el-form-item>
							<el-form-item label="名称">
								<el-input v-model="providerForm.name" maxlength="60" placeholder="例如：本地模型" />
							</el-form-item>
							<el-form-item label="协议">
								<el-select v-model="providerForm.kind">
									<el-option v-for="option in kindOptions" :key="option.value" :label="option.label" :value="option.value" />
								</el-select>
							</el-form-item>
							<el-form-item label="Base URL">
								<el-input v-model="providerForm.baseUrl" placeholder="https://example.com/v1" />
							</el-form-item>
						</div>
						<el-form-item label="API Key">
							<el-input v-model="providerForm.apiKey" type="password" show-password autocomplete="off" :disabled="providerForm.clearKey" :placeholder="providerEditingId ? '留空表示不修改' : '本地服务可留空'" />
							<p v-if="providerEditingId" class="ai-settings-muted">当前 Key： {{ editingProvider?.keyMasked || (editingProvider?.hasKey ? '已配置' : '未设置') }}</p>
							<p v-else class="ai-settings-muted">本地 OpenAI 兼容服务可留空，保存后不会发送 Authorization 请求头。</p>
							<el-checkbox v-if="providerEditingId && editingProvider?.hasKey" v-model="providerForm.clearKey">清除已保存的 Key</el-checkbox>
						</el-form-item>
						<div class="ai-settings-switches">
							<el-checkbox v-model="providerForm.enabled">启用服务商</el-checkbox>
						</div>
						<div class="ai-settings-form-actions">
							<el-button @click="providerFormOpen = false">取消</el-button>
							<el-button type="primary" :loading="providerSaving" @click="saveProvider">保存服务商</el-button>
						</div>
					</el-form>
				</div>
				<el-divider content-position="left">默认设置</el-divider>
				<div class="ai-settings-card">
					<div class="ai-settings-grid">
						<el-form-item label="默认服务商">
							<el-select v-model="aiSettings.defaultProviderId" clearable placeholder="未选择">
								<el-option v-for="provider in providers" :key="provider.id" :label="provider.name" :value="provider.id" />
							</el-select>
						</el-form-item>
						<el-form-item label="默认模型">
							<el-select v-model="aiSettings.defaultModel" filterable allow-create clearable placeholder="选择或输入模型名称">
								<el-option v-for="model in defaultProviderModels" :key="model" :label="model" :value="model" />
							</el-select>
						</el-form-item>
						<el-form-item label="写作任务模型">
							<el-select v-model="aiSettings.taskModels.writing" filterable allow-create clearable placeholder="留空使用默认模型">
								<el-option v-for="model in defaultProviderModels" :key="model" :label="model" :value="model" />
							</el-select>
						</el-form-item>
						<el-form-item label="Agent 任务模型">
							<el-select v-model="aiSettings.taskModels.agent" filterable allow-create clearable placeholder="留空使用默认模型">
								<el-option v-for="model in defaultProviderModels" :key="model" :label="model" :value="model" />
							</el-select>
						</el-form-item>
						<el-form-item label="画布任务模型">
							<el-select v-model="aiSettings.taskModels.canvas" filterable allow-create clearable placeholder="留空使用默认模型">
								<el-option v-for="model in defaultProviderModels" :key="model" :label="model" :value="model" />
							</el-select>
						</el-form-item>
					</div>
					<div class="ai-settings-switches">
						<el-checkbox v-model="aiSettings.attachCanvasImages">附带画布预览图片</el-checkbox>
					</div>
					<div class="ai-settings-form-actions">
						<el-button type="primary" :loading="settingsSaving" @click="saveSettings">保存默认设置</el-button>
					</div>
				</div>
			</el-tab-pane>
			<el-tab-pane label="技能" name="skills">
				<div class="ai-settings-toolbar">
					<div>
						<strong>技能</strong>
						<p class="ai-settings-muted">内置技能可启停和查看内容；自定义技能可编辑名称、描述、工具与内容。</p>
					</div>
					<div class="ai-settings-actions">
						<el-button :icon="Refresh" :loading="skillsLoading" @click="loadSkills">刷新</el-button>
						<el-button type="primary" :icon="Plus" @click="openCreateSkill">新建技能</el-button>
					</div>
				</div>
				<el-alert v-if="skillsError" :title="skillsError" type="error" :closable="false" show-icon />
				<el-table v-loading="skillsLoading" :data="skills" empty-text="暂无技能。" max-height="430">
					<el-table-column label="名称" min-width="140" prop="name" />
					<el-table-column label="描述" min-width="220">
						<template #default="{ row }">
							<span class="ai-settings-muted">{{ row.description || '—' }}</span>
						</template>
					</el-table-column>
					<el-table-column label="来源" width="90">
						<template #default="{ row }">
							<el-tag :type="row.source === 'builtin' ? 'info' : 'success'" size="small" effect="plain">{{ row.source === 'builtin' ? '内置' : '自定义' }}</el-tag>
						</template>
					</el-table-column>
					<el-table-column label="启用" width="80">
						<template #default="{ row }">
							<el-switch :model-value="row.enabled" size="small" @change="toggleSkill(row, $event)" />
						</template>
					</el-table-column>
					<el-table-column label="操作" width="185" fixed="right">
						<template #default="{ row }">
							<el-button link type="primary" :icon="View" @click="viewSkill(row)">查看</el-button>
							<el-button link type="primary" :icon="EditPen" :disabled="row.source === 'builtin'" @click="openEditSkill(row)">编辑</el-button>
							<el-button link type="danger" :icon="Delete" :disabled="row.source === 'builtin'" @click="deleteSkill(row)">删除</el-button>
						</template>
					</el-table-column>
				</el-table>
			</el-tab-pane>
			<el-tab-pane label="MCP 服务" name="mcp">
				<div class="ai-settings-toolbar">
					<div>
						<strong>MCP 服务</strong>
						<p class="ai-settings-muted">连接外部 MCP 工具；凭证只显示是否已配置，留空表示不修改。</p>
					</div>
					<div class="ai-settings-actions">
						<el-button :icon="Refresh" :loading="serversLoading" @click="loadServers">刷新</el-button>
						<el-button type="primary" :icon="Plus" @click="openCreateServer">添加服务</el-button>
					</div>
				</div>
				<el-alert v-if="serversError" :title="serversError" type="error" :closable="false" show-icon />
				<el-table ref="serverTable" v-loading="serversLoading" :data="servers" row-key="id" empty-text="尚未配置 MCP 服务。" max-height="420" @expand-change="onServerExpand">
					<el-table-column type="expand">
						<template #default="{ row }">
							<div class="ai-settings-server-tools">
								<el-alert v-if="toolsState(row.id).error" :title="toolsState(row.id).error" type="error" :closable="false" show-icon />
								<div v-else v-loading="toolsState(row.id).loading" class="ai-settings-server-tools-body">
									<template v-if="toolsState(row.id).tools.length">
										<div v-for="tool in toolsState(row.id).tools" :key="tool.name" class="ai-settings-server-tool">
											<code>{{ tool.name }}</code>
											<span class="ai-settings-muted">{{ tool.description || '无描述' }}</span>
											<el-tag v-if="tool.readOnly" size="small" type="info" effect="plain">只读</el-tag>
										</div>
									</template>
									<el-empty v-else description="暂无工具" :image-size="48" />
								</div>
								<el-button text type="primary" @click="fetchServerTools(row, true)">重新加载工具</el-button>
							</div>
						</template>
					</el-table-column>
					<el-table-column label="名称" min-width="140">
						<template #default="{ row }">
							<div class="ai-settings-name">
								<strong>{{ row.name }}</strong>
								<el-tag v-if="row.transport === 'stdio'" size="small" type="warning" effect="plain">stdio</el-tag>
							</div>
						</template>
					</el-table-column>
					<el-table-column label="连接方式" width="95" prop="transport" />
					<el-table-column label="地址 / 命令" min-width="220">
						<template #default="{ row }">
							<code class="ai-settings-url">{{ serverEndpoint(row) }}</code>
						</template>
					</el-table-column>
					<el-table-column label="工具" width="80">
						<template #default="{ row }">
							{{ serverToolCount(row) }}
						</template>
					</el-table-column>
					<el-table-column label="启用" width="80">
						<template #default="{ row }">
							<el-switch :model-value="row.enabled" size="small" @change="toggleServer(row, $event)" />
						</template>
					</el-table-column>
					<el-table-column label="测试" width="110">
						<template #default="{ row }">
							<el-tooltip v-if="serverTests[row.id]?.error" :content="serverTests[row.id].error" placement="top">
								<el-tag type="danger" size="small" effect="plain">失败</el-tag>
							</el-tooltip>
							<el-tag v-else-if="serverTests[row.id]?.ok" type="success" size="small" effect="plain">{{ serverTests[row.id].count ?? 0 }} 个工具</el-tag>
							<span v-else class="ai-settings-muted">未测试</span>
						</template>
					</el-table-column>
					<el-table-column label="操作" width="235" fixed="right">
						<template #default="{ row }">
							<el-button link type="primary" @click="toggleServerTools(row)">工具</el-button>
							<el-button link type="primary" :icon="EditPen" @click="openEditServer(row)">编辑</el-button>
							<el-button link type="primary" :loading="testingServer === row.id" @click="testServer(row)">测试</el-button>
							<el-button link type="danger" :icon="Delete" @click="deleteServer(row)">删除</el-button>
						</template>
					</el-table-column>
				</el-table>
			</el-tab-pane>
			<el-tab-pane label="记忆" name="memories">
				<div class="ai-settings-toolbar">
					<div>
						<strong>长期记忆</strong>
						<p class="ai-settings-muted">从对话摘要中学习稳定的偏好与习惯，按用户隔离；可编辑或删除单条记忆。</p>
					</div>
					<div class="ai-settings-actions">
						<el-button :icon="Refresh" :loading="memoriesLoading" @click="loadMemories">刷新</el-button>
						<el-button type="danger" plain :disabled="!memories.length" @click="clearAllMemories">清空全部</el-button>
					</div>
				</div>
				<div class="ai-settings-card ai-settings-memory-switch">
					<div class="ai-settings-memory-switch-row">
						<div>
							<strong>启用长期记忆</strong>
							<p class="ai-settings-muted">开启后会在对话摘要后抽取偏好并用于后续对话，空闲时自动整理。</p>
						</div>
						<el-switch :model-value="aiSettings.memoryEnabled" :loading="memoryToggling" @change="toggleMemoryEnabled" />
					</div>
					<el-alert v-if="!aiSettings.memoryEnabled" title="长期记忆已关闭：不会读取或新增长期记忆，已有记忆仍可删除。" type="info" :closable="false" show-icon />
				</div>
				<el-alert v-if="memoriesError" :title="memoriesError" type="error" :closable="false" show-icon />
				<div v-loading="memoriesLoading" class="ai-settings-memory-list">
					<el-empty v-if="!memoriesLoading && !memories.length && !memoriesError" description="暂无长期记忆。" :image-size="64" />
					<el-table v-else :data="memories" empty-text="暂无长期记忆。" max-height="380">
						<el-table-column label="内容" min-width="280">
							<template #default="{ row }">
								<div class="ai-settings-memory-content">
									<span>{{ row.content }}</span>
									<el-tag v-if="row.disabled" size="small" type="info" effect="plain">已停用</el-tag>
								</div>
							</template>
						</el-table-column>
						<el-table-column label="类型" width="90">
							<template #default="{ row }">
								<el-tag size="small" effect="plain">{{ memoryKindLabel(row.kind) }}</el-tag>
							</template>
						</el-table-column>
						<el-table-column label="标签" min-width="120">
							<template #default="{ row }">
								<span v-if="row.tags?.length" class="ai-settings-memory-tags"><el-tag v-for="tag in row.tags" :key="tag" size="small" type="info" effect="plain">{{ tag }}</el-tag></span>
								<span v-else class="ai-settings-muted">—</span>
							</template>
						</el-table-column>
						<el-table-column label="更新时间" width="160">
							<template #default="{ row }">
								<span class="ai-settings-muted">{{ formatMemoryTime(row.updated) }}</span>
							</template>
						</el-table-column>
						<el-table-column label="操作" width="140" fixed="right">
							<template #default="{ row }">
								<el-button link type="primary" :icon="EditPen" @click="openEditMemory(row)">编辑</el-button>
								<el-button link type="danger" :icon="Delete" @click="deleteMemory(row)">删除</el-button>
							</template>
						</el-table-column>
					</el-table>
				</div>
			</el-tab-pane>
		</el-tabs>
		<el-dialog v-model="skillFormOpen" :title="skillEditingId ? '编辑技能' : '新建技能'" :width="isMobile ? '94%' : '600px'" append-to-body :close-on-click-modal="false">
			<el-form label-position="top" @submit.prevent>
				<el-form-item label="名称">
					<el-input v-model="skillForm.name" maxlength="100" />
				</el-form-item>
				<el-form-item label="描述">
					<el-input v-model="skillForm.description" maxlength="2000" />
				</el-form-item>
				<el-form-item label="可用工具">
					<el-select v-model="skillForm.tools" multiple filterable collapse-tags placeholder="不选表示不限制工具" style="width: 100%">
						<el-option v-for="tool in builtinTools" :key="tool" :label="tool" :value="tool" />
					</el-select>
				</el-form-item>
				<el-form-item label="内容">
					<el-input v-model="skillForm.content" type="textarea" :rows="10" placeholder="描述该技能的使用场景、步骤与约束。技能只注入文本，不执行代码。" />
				</el-form-item>
			</el-form>
			<template #footer>
				<el-button @click="skillFormOpen = false">取消</el-button>
				<el-button type="primary" :loading="skillSaving" @click="saveSkill">保存技能</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="serverFormOpen" :title="serverEditingId ? '编辑 MCP 服务' : '添加 MCP 服务'" :width="isMobile ? '94%' : '600px'" append-to-body :close-on-click-modal="false">
			<el-form label-position="top" @submit.prevent>
				<el-form-item label="名称">
					<el-input v-model="serverForm.name" maxlength="100" />
				</el-form-item>
				<el-form-item label="连接方式">
					<el-radio-group v-model="serverForm.transport" @change="onServerTransportChange">
						<el-radio-button value="http">HTTP</el-radio-button>
						<el-radio-button value="sse">SSE</el-radio-button>
						<el-radio-button value="stdio">stdio</el-radio-button>
					</el-radio-group>
				</el-form-item>
				<el-alert v-if="serverForm.transport === 'stdio'" type="warning" :closable="false" show-icon title="stdio 会在服务器上启动本地进程，存在安全风险，建议仅在受信任环境使用；新添加的 stdio 服务默认停用。" />
				<template v-if="serverForm.transport === 'stdio'">
					<el-form-item label="启动命令">
						<el-input v-model="serverForm.command" placeholder="例如：npx" />
					</el-form-item>
					<el-form-item label="启动参数（每行一个）">
						<el-input v-model="serverForm.args" type="textarea" :rows="3" placeholder="@modelcontextprotocol/server-filesystem&#10;/data/notes" />
					</el-form-item>
				</template>
				<el-form-item v-else label="服务地址">
					<el-input v-model="serverForm.url" placeholder="https://example.com/mcp" />
				</el-form-item>
				<el-form-item label="Headers（JSON 对象）">
					<div class="ai-settings-secret-head">
						<el-tag v-if="serverEditingId && editingServer?.hasHeaders" size="small" type="success" effect="plain">已配置</el-tag>
						<span class="ai-settings-muted">留空表示不修改</span>
						<el-checkbox v-if="serverEditingId && editingServer?.hasHeaders" v-model="serverForm.clearHeaders">清除</el-checkbox>
					</div>
					<el-input v-model="serverForm.headers" type="textarea" :rows="2" :disabled="serverForm.clearHeaders" placeholder='{"Authorization":"Bearer ..."}' />
				</el-form-item>
				<el-form-item label="Env（JSON 对象）">
					<div class="ai-settings-secret-head">
						<el-tag v-if="serverEditingId && editingServer?.hasEnv" size="small" type="success" effect="plain">已配置</el-tag>
						<span class="ai-settings-muted">留空表示不修改</span>
						<el-checkbox v-if="serverEditingId && editingServer?.hasEnv" v-model="serverForm.clearEnv">清除</el-checkbox>
					</div>
					<el-input v-model="serverForm.env" type="textarea" :rows="2" :disabled="serverForm.clearEnv" placeholder='{"API_TOKEN":"..."}' />
				</el-form-item>
				<el-checkbox v-model="serverForm.enabled">启用服务</el-checkbox>
			</el-form>
			<template #footer>
				<el-button @click="serverFormOpen = false">取消</el-button>
				<el-button type="primary" :loading="serverSaving" @click="saveServer">保存服务</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="memoryFormOpen" title="编辑长期记忆" :width="isMobile ? '94%' : '520px'" append-to-body :close-on-click-modal="false">
			<el-form label-position="top" @submit.prevent>
				<el-form-item label="类型">
					<el-select v-model="memoryForm.kind">
						<el-option v-for="item in memoryKinds" :key="item.value" :label="item.label" :value="item.value" />
					</el-select>
				</el-form-item>
				<el-form-item label="内容（不超过 500 字）">
					<el-input v-model="memoryForm.content" type="textarea" :rows="4" maxlength="500" show-word-limit />
				</el-form-item>
				<el-form-item label="标签（逗号或顿号分隔）">
					<el-input v-model="memoryForm.tags" placeholder="例如：写作风格、排版" />
				</el-form-item>
			</el-form>
			<template #footer>
				<el-button @click="memoryFormOpen = false">取消</el-button>
				<el-button type="primary" :loading="memorySaving" @click="saveMemory">保存记忆</el-button>
			</template>
		</el-dialog>
		<el-drawer v-model="skillDrawer" :title="skillDrawerTitle" :size="isMobile ? '92%' : '480px'" append-to-body>
			<pre class="ai-settings-skill-content">{{ skillContent }}</pre>
		</el-drawer>
	</el-dialog>
</template>

<style scoped>
.ai-settings-toolbar {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 12px;
}
.ai-settings-actions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
	flex-wrap: wrap;
}
.ai-settings-name {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	overflow-wrap: anywhere;
}
.ai-settings-url {
	font-size: 12px;
	overflow-wrap: anywhere;
	color: var(--el-text-color-regular);
}
.ai-settings-card {
	margin-top: 16px;
	padding: 14px 16px;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 10px;
	background: var(--el-fill-color-blank);
}
.ai-settings-card-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 12px;
}
.ai-settings-switches {
	display: flex;
	align-items: center;
	gap: 8px 18px;
	flex-wrap: wrap;
	margin: 4px 0 14px;
}
.ai-model-panel .ai-settings-card-head p {
	margin: 2px 0 0;
}
.ai-model-panel-toolbar {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
	margin-bottom: 12px;
}
.ai-model-add-select {
	width: 240px;
}
.ai-model-manual {
	display: flex;
	align-items: center;
	gap: 8px;
	flex: 1;
	min-width: 220px;
}
.ai-model-manual .el-input {
	flex: 1;
}
.ai-model-list {
	display: flex;
	flex-direction: column;
}
.ai-model-item {
	padding: 8px 0;
	border-top: 1px solid var(--el-border-color-lighter);
}
.ai-model-item:first-child {
	border-top: none;
}
.ai-model-item-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}
.ai-model-item-name {
	font-size: 13px;
	overflow-wrap: anywhere;
}
.ai-model-item-actions {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-shrink: 0;
}
.ai-model-item-detail {
	display: flex;
	align-items: center;
	gap: 12px 20px;
	flex-wrap: wrap;
	margin-top: 10px;
	padding: 10px 12px;
	border-radius: 8px;
	background: var(--el-fill-color-light);
}
.ai-model-field {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 12px;
	color: var(--el-text-color-secondary);
}
.ai-model-field .el-input-number {
	width: 150px;
}
.ai-settings-form-actions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
}
.ai-settings-secret-head {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
	margin-bottom: 6px;
}
.ai-settings-server-tools {
	padding: 10px 16px 4px;
}
.ai-settings-server-tools-body {
	min-height: 40px;
}
.ai-settings-server-tool {
	display: flex;
	align-items: baseline;
	gap: 10px;
	padding: 5px 0;
	border-bottom: 1px dashed var(--el-border-color-lighter);
	overflow-wrap: anywhere;
}
.ai-settings-server-tool:last-child {
	border-bottom: none;
}
.ai-settings-server-tool code {
	font-size: 12px;
	flex-shrink: 0;
}
.ai-settings-skill-content {
	margin: 0;
	padding: 4px 0;
	font-family: inherit;
	font-size: 12px;
	line-height: 1.8;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	color: var(--el-text-color-regular);
}
.ai-settings-memory-switch {
	margin: 0 0 12px;
}
.ai-settings-memory-switch-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16px;
}
.ai-settings-memory-switch-row p {
	margin: 2px 0 0;
}
.ai-settings-memory-switch :deep(.el-alert) {
	margin-top: 10px;
}
.ai-settings-memory-list {
	min-height: 120px;
}
.ai-settings-memory-content {
	display: flex;
	align-items: baseline;
	gap: 8px;
	overflow-wrap: anywhere;
}
.ai-settings-memory-tags {
	display: flex;
	align-items: center;
	gap: 4px;
	flex-wrap: wrap;
}
@media (max-width: 800px) {
	.ai-settings-toolbar {
		flex-direction: column;
	}
	.ai-settings-form-actions {
		justify-content: flex-start;
	}
}
</style>
