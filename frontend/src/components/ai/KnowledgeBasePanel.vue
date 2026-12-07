<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { CopyDocument, Delete, EditPen, Plus, Refresh } from "@element-plus/icons-vue";
import { api } from "../../api/client.js";

const props = defineProps({
	notes: { type: Array, default: () => [] },
});
const emit = defineEmits(["open-note"]);

const appBase = (import.meta.env?.BASE_URL || "/").replace(/\/$/, "");
const mcpUrl = `${location.origin}${appBase}/api/mcp`;
const mediaQuery = window.matchMedia("(max-width:800px)");
const isMobile = ref(mediaQuery.matches);
const onMediaChange = (event) => {
	isMobile.value = event.matches;
};

const noteTitle = (path) =>
	typeof path === "string" && path ? path.split("/").at(-1).replace(/\.md$/i, "") : "未命名笔记";
const noteLabel = (note) => `${noteTitle(note.path)}（${note.path}）`;
const formatTime = (value) => (value ? new Date(value).toLocaleString("zh-CN") : "—");

const statusLabels = {
	active: "有效",
	expired: "已过期",
	superseded: "已被替代",
	archived: "已归档",
	missing: "笔记缺失",
};
const statusTypes = {
	active: "success",
	expired: "warning",
	superseded: "info",
	archived: "info",
	missing: "danger",
};
const effectiveStatus = (row) => row?.effectiveStatus || row?.status || "active";
const statusLabel = (row) => statusLabels[effectiveStatus(row)] || effectiveStatus(row);
const statusType = (row) => statusTypes[effectiveStatus(row)] || "info";

const kbs = ref([]),
	kbLoading = ref(false),
	kbError = ref("");
const activeSection = ref("knowledge");
const selectedId = ref(""),
	detail = ref(null),
	detailLoading = ref(false),
	detailError = ref("");

const createOpen = ref(false),
	createForm = ref({ name: "", slug: "", description: "" }),
	creating = ref(false);
const editOpen = ref(false),
	editForm = ref({ name: "", slug: "", description: "" }),
	savingKb = ref(false);

const addOpen = ref(false),
	addSelected = ref([]),
	adding = ref(false);
const expiryOpen = ref(false),
	expiryTarget = ref(null),
	expiryDate = ref(null),
	expirySaving = ref(false);

const tokens = ref([]),
	tokensLoading = ref(false),
	tokensError = ref("");
const tokenCreateOpen = ref(false),
	tokenForm = ref({ name: "", scope: "all", kbIds: [] }),
	creatingToken = ref(false);
const newToken = ref(null),
	newTokenVisible = ref(false);
const revoking = ref(new Set());

const noteOptions = computed(() =>
	props.notes.filter((note) => note?.type === "note" && note.id),
);
const memberIds = computed(() => new Set((detail.value?.notes || []).map((note) => note.noteId)));
const availableNotes = computed(() =>
	noteOptions.value.filter((note) => !memberIds.value.has(note.id)),
);
const memberTitles = computed(
	() => new Map((detail.value?.notes || []).map((note) => [note.noteId, note.title])),
);
const publishedKbs = computed(() => kbs.value.filter((kb) => kb.published));

async function copyText(text) {
	if (!text) return;
	try {
		let copied = false;
		if (navigator.clipboard?.writeText) {
			try {
				await navigator.clipboard.writeText(text);
				copied = true;
			} catch {
				/* 普通 HTTP 页面降级为手动复制。 */
			}
		}
		if (!copied) {
			const input = document.createElement("textarea");
			const focused = document.activeElement;
			input.value = text;
			input.style.cssText = "position:fixed;top:0;left:0;opacity:0";
			document.body.appendChild(input);
			try {
				input.focus();
				input.select();
				copied = document.execCommand("copy");
			} finally {
				input.remove();
				focused?.focus?.();
			}
		}
		if (copied) ElMessage.success("已复制");
		else ElMessage.info("请选中内容手动复制");
	} catch {
		ElMessage.error("复制失败，请手动复制");
	}
}

async function loadKbs() {
	kbLoading.value = true;
	kbError.value = "";
	try {
		const result = await api("/knowledge-bases");
		kbs.value = result.knowledgeBases || [];
		if (!kbs.value.length) {
			selectedId.value = "";
			detail.value = null;
		} else if (!kbs.value.some((kb) => kb.id === selectedId.value)) {
			await selectKb(kbs.value[0].id);
		}
	} catch (error) {
		kbError.value = error.message || "知识库加载失败";
		kbs.value = [];
		selectedId.value = "";
		detail.value = null;
	} finally {
		kbLoading.value = false;
	}
}

async function loadDetail(id = selectedId.value) {
	if (!id) return;
	detailLoading.value = true;
	detailError.value = "";
	try {
		const result = await api(
			`/knowledge-bases/${encodeURIComponent(id)}?includeSuperseded=1`,
		);
		detail.value = result.knowledgeBase || null;
	} catch (error) {
		detailError.value = error.message || "知识库详情加载失败";
	} finally {
		detailLoading.value = false;
	}
}

async function selectKb(id) {
	selectedId.value = id;
	addSelected.value = [];
	editOpen.value = false;
	await loadDetail(id);
}

function openCreateKb() {
	createForm.value = { name: "", slug: "", description: "" };
	createOpen.value = true;
}

async function createKb() {
	const form = createForm.value;
	const name = form.name.trim(),
		slug = form.slug.trim();
	if (!name) return ElMessage.warning("请填写知识库名称");
	if (!slug) return ElMessage.warning("请填写知识库标识");
	if (!/^[A-Za-z0-9_-]+$/.test(slug))
		return ElMessage.warning("标识只能包含字母、数字、短横线和下划线");
	creating.value = true;
	try {
		const result = await api("/knowledge-bases", "POST", {
			name,
			slug,
			description: form.description.trim(),
		});
		createOpen.value = false;
		ElMessage.success("知识库已创建");
		await loadKbs();
		if (result.knowledgeBase?.id) await selectKb(result.knowledgeBase.id);
	} catch (error) {
		ElMessage.error(error.message || "创建失败");
	} finally {
		creating.value = false;
	}
}

function openEditKb() {
	if (!detail.value) return;
	editForm.value = {
		name: detail.value.name || "",
		slug: detail.value.slug || "",
		description: detail.value.description || "",
	};
	editOpen.value = true;
}

async function saveKb() {
	if (!detail.value) return;
	const form = editForm.value;
	const name = form.name.trim(),
		slug = form.slug.trim();
	if (!name) return ElMessage.warning("请填写知识库名称");
	if (!slug) return ElMessage.warning("请填写知识库标识");
	if (!/^[A-Za-z0-9_-]+$/.test(slug))
		return ElMessage.warning("标识只能包含字母、数字、短横线和下划线");
	savingKb.value = true;
	try {
		await api(`/knowledge-bases/${encodeURIComponent(detail.value.id)}`, "PUT", {
			name,
			slug,
			description: form.description.trim(),
		});
		editOpen.value = false;
		ElMessage.success("知识库已更新");
		await loadKbs();
		await loadDetail(detail.value.id);
	} catch (error) {
		ElMessage.error(error.message || "保存失败");
	} finally {
		savingKb.value = false;
	}
}

async function deleteKb() {
	if (!detail.value) return;
	const kb = detail.value;
	try {
		await ElMessageBox.confirm(
			`删除知识库“${kb.name}”会移除全部成员关系，但不会删除笔记文件。`,
			"删除知识库",
			{ type: "warning", confirmButtonText: "删除知识库", cancelButtonText: "取消" },
		);
		await api(`/knowledge-bases/${encodeURIComponent(kb.id)}`, "DELETE");
		ElMessage.success("知识库已删除");
		if (selectedId.value === kb.id) {
			selectedId.value = "";
			detail.value = null;
		}
		await loadKbs();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "删除失败");
	}
}

async function togglePublish() {
	if (!detail.value) return;
	const kb = detail.value;
	const publishing = !kb.published;
	try {
		await ElMessageBox.confirm(
			publishing
				? `发布知识库“${kb.name}”后，将允许持有有效令牌的外部 MCP 客户端列出并读取其成员。确定发布？`
				: `取消发布“${kb.name}”后，外部 MCP 客户端将无法访问；知识库、成员、令牌和历史数据都会保留。确定取消发布？`,
			publishing ? "发布知识库" : "取消发布",
			{ type: "warning", confirmButtonText: publishing ? "发布" : "取消发布", cancelButtonText: "返回" },
		);
		const result = await api(
			`/knowledge-bases/${encodeURIComponent(kb.id)}/${publishing ? "publish" : "unpublish"}`,
			"POST",
		);
		if (result?.knowledgeBase) detail.value = result.knowledgeBase;
		await loadKbs();
		ElMessage.success(publishing ? "知识库已发布，外部 MCP 将可访问" : "已取消发布，外部 MCP 将无法访问");
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "发布状态更新失败");
	}
}

function openAddMembers() {
	addSelected.value = [];
	addOpen.value = true;
}

async function addMembers() {
	if (!detail.value) return;
	if (!addSelected.value.length) return ElMessage.warning("请选择要添加的笔记");
	adding.value = true;
	try {
		const result = await api(
			`/knowledge-bases/${encodeURIComponent(detail.value.id)}/notes`,
			"POST",
			{ notes: addSelected.value.map((id) => ({ id })) },
		);
		detail.value = result.knowledgeBase || detail.value;
		addOpen.value = false;
		addSelected.value = [];
		ElMessage.success("成员已添加");
		await loadKbs();
	} catch (error) {
		ElMessage.error(error.message || "添加失败");
	} finally {
		adding.value = false;
	}
}

async function removeMember(row) {
	if (!detail.value) return;
	try {
		await ElMessageBox.confirm(
			`从知识库移除《${row.title || noteTitle(row.path)}》？笔记文件不会被删除。`,
			"移除成员",
			{ type: "warning", confirmButtonText: "移除", cancelButtonText: "取消" },
		);
		await api(`/knowledge-bases/${encodeURIComponent(detail.value.id)}/notes`, "DELETE", {
			noteIds: [row.noteId],
		});
		ElMessage.success("成员已移除");
		await loadDetail(detail.value.id);
		await loadKbs();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "移除失败");
	}
}

function openExpiry(row) {
	expiryTarget.value = row;
	expiryDate.value = row.validUntil ? new Date(row.validUntil) : null;
	expiryOpen.value = true;
}

async function saveExpiry() {
	if (!detail.value || !expiryTarget.value) return;
	if (!(expiryDate.value instanceof Date) || Number.isNaN(expiryDate.value.getTime()))
		return ElMessage.warning("请选择有效期");
	expirySaving.value = true;
	try {
		await api(`/knowledge-bases/${encodeURIComponent(detail.value.id)}/expire`, "POST", {
			noteId: expiryTarget.value.noteId,
			validUntil: expiryDate.value.getTime(),
		});
		expiryOpen.value = false;
		ElMessage.success("有效期已更新");
		await loadDetail(detail.value.id);
	} catch (error) {
		ElMessage.error(error.message || "设置有效期失败");
	} finally {
		expirySaving.value = false;
	}
}

async function markExpired(row) {
	if (!detail.value) return;
	try {
		await ElMessageBox.confirm(
			`标记《${row.title || noteTitle(row.path)}》为过期后，默认知识库读取将排除该成员。`,
			"标记过期",
			{ type: "warning", confirmButtonText: "标记过期", cancelButtonText: "取消" },
		);
		await api(`/knowledge-bases/${encodeURIComponent(detail.value.id)}/expire`, "POST", {
			noteId: row.noteId,
		});
		ElMessage.success("已标记过期");
		await loadDetail(detail.value.id);
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "标记过期失败");
	}
}

async function createReplacement(row) {
	if (!detail.value) return;
	try {
		await ElMessageBox.confirm(
			`将保留《${row.title || noteTitle(row.path)}》并复制其正文，新建一篇替代笔记，同时建立双向替代关系。`,
			"新建替代笔记",
			{ type: "warning", confirmButtonText: "创建替代笔记", cancelButtonText: "取消" },
		);
		const result = await api(
			`/knowledge-bases/${encodeURIComponent(detail.value.id)}/expire`,
			"POST",
			{ noteId: row.noteId, createReplacement: true },
		);
		await loadDetail(detail.value.id);
		await loadKbs();
		ElMessage.success("替代笔记已创建");
		if (result.note?.path) {
			try {
				await ElMessageBox.confirm(
					`替代笔记《${result.note.title || noteTitle(result.note.path)}》已创建，是否立即打开？`,
					"打开替代笔记",
					{ confirmButtonText: "打开", cancelButtonText: "稍后" },
				);
				emit("open-note", result.note.path);
			} catch {
				/* 用户选择稍后打开。 */
			}
		}
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "创建替代笔记失败");
	}
}

function relationText(row) {
	if (row.replacesNoteId)
		return `替代《${memberTitles.value.get(row.replacesNoteId) || row.replacesNoteId}》`;
	if (row.replacedByNoteId)
		return `已由《${memberTitles.value.get(row.replacedByNoteId) || row.replacedByNoteId}》替代`;
	return "—";
}

async function loadTokens() {
	tokensLoading.value = true;
	tokensError.value = "";
	try {
		const result = await api("/mcp-tokens");
		tokens.value = result.tokens || [];
	} catch (error) {
		tokensError.value = error.message || "令牌加载失败";
		tokens.value = [];
	} finally {
		tokensLoading.value = false;
	}
}

function openCreateToken() {
	tokenForm.value = { name: "", scope: "all", kbIds: [] };
	tokenCreateOpen.value = true;
}

async function createToken() {
	const name = tokenForm.value.name.trim();
	if (!name) return ElMessage.warning("请填写令牌名称");
	if (tokenForm.value.scope === "specific" && !tokenForm.value.kbIds.length)
		return ElMessage.warning("请选择知识库范围");
	creatingToken.value = true;
	try {
		const body = { name };
		if (tokenForm.value.scope === "specific") body.kbIds = [...tokenForm.value.kbIds];
		const result = await api("/mcp-tokens", "POST", body);
		tokenCreateOpen.value = false;
		newToken.value = { ...result, url: result.mcpUrl || mcpUrl };
		newTokenVisible.value = true;
		await loadTokens();
	} catch (error) {
		ElMessage.error(error.message || "创建令牌失败");
	} finally {
		creatingToken.value = false;
	}
}

function tokenScope(token) {
	if (!token.kbIds || token.kbIds.includes("*")) return "全部知识库";
	return (
		token.kbIds
			.map((id) => {
				const kb = kbs.value.find((item) => item.id === id);
				if (!kb) return id;
				return kb.published ? kb.name : `${kb.name}（未发布）`;
			})
			.join("、") || "未指定"
	);
}

async function revokeToken(token) {
	try {
		await ElMessageBox.confirm(`撤销令牌“${token.name}”后，使用该令牌的客户端将无法访问。`, "撤销令牌", {
			type: "warning",
			confirmButtonText: "撤销",
			cancelButtonText: "取消",
		});
		const next = new Set(revoking.value);
		next.add(token.id);
		revoking.value = next;
		await api(`/mcp-tokens/${encodeURIComponent(token.id)}`, "DELETE");
		ElMessage.success("令牌已撤销");
		await loadTokens();
	} catch (error) {
		if (error !== "cancel" && error !== "close")
			ElMessage.error(error.message || "撤销失败");
	} finally {
		const next = new Set(revoking.value);
		next.delete(token.id);
		revoking.value = next;
	}
}

onMounted(() => {
	mediaQuery.addEventListener("change", onMediaChange);
	loadKbs();
	loadTokens();
});
onBeforeUnmount(() => {
	mediaQuery.removeEventListener("change", onMediaChange);
});
</script>

<template>
	<div class="kb-panel">
		<el-tabs v-model="activeSection" class="kb-panel-tabs">
			<el-tab-pane label="知识库" name="knowledge">
				<div class="kb-panel-layout">
					<aside class="kb-panel-sidebar">
						<div class="kb-panel-sidebar-head">
							<strong>知识库</strong>
							<el-button size="small" type="primary" :icon="Plus" @click="openCreateKb">新建</el-button>
						</div>
						<el-alert v-if="kbError" :title="kbError" type="error" :closable="false" show-icon />
						<div v-loading="kbLoading" class="kb-panel-list">
							<el-empty v-if="!kbs.length" description="还没有知识库，先新建一个。" :image-size="60" />
							<button v-for="kb in kbs" :key="kb.id" class="kb-panel-item" :class="{ active: kb.id === selectedId }" @click="selectKb(kb.id)"><span class="kb-panel-item-head"><span class="kb-panel-item-name">{{ kb.name }}</span> <el-tag :type="kb.published ? 'success' : 'info'" size="small" effect="plain">{{ kb.published ? "已发布" : "未发布" }}</el-tag></span> <span class="kb-panel-item-meta">{{ kb.slug }} · {{ kb.noteCount ?? 0 }} 篇</span></button>
						</div>
					</aside>
					<section class="kb-panel-detail">
						<el-empty v-if="!selectedId" description="选择或新建一个知识库。" :image-size="70" />
						<div v-else v-loading="detailLoading">
							<el-alert v-if="detailError" :title="detailError" type="error" :closable="false" show-icon />
							<template v-if="detail">
								<header class="kb-panel-head">
									<div>
										<div class="kb-panel-title-row">
											<h3>{{ detail.name }}</h3>
											<el-tag :type="detail.published ? 'success' : 'info'" size="small" effect="plain">{{ detail.published ? "已发布" : "未发布" }}</el-tag>
										</div>
										<p class="ai-settings-muted">{{ detail.slug }} · {{ detail.noteCount }} 篇成员</p>
									</div>
									<div class="ai-settings-actions">
										<el-button :type="detail.published ? 'warning' : 'success'" plain @click="togglePublish">{{ detail.published ? "取消发布" : "发布" }}</el-button>
										<el-button :icon="EditPen" @click="openEditKb">编辑</el-button>
										<el-button type="danger" plain :icon="Delete" @click="deleteKb">删除</el-button>
									</div>
								</header>
								<p class="kb-panel-publish-hint">{{ detail.published ? "已发布：外部 MCP 客户端可通过有效令牌访问。" : "未发布：仅应用内可用，外部 MCP 不可访问。" }}</p>
								<p v-if="detail.description" class="kb-panel-desc">{{ detail.description }}</p>
								<div class="kb-panel-section-head">
									<strong>成员</strong>
									<div class="ai-settings-actions">
										<el-button size="small" :icon="Refresh" :loading="detailLoading" @click="loadDetail(detail.id)">刷新</el-button>
										<el-button size="small" :icon="Plus" @click="openAddMembers">添加成员</el-button>
									</div>
								</div>
								<el-table :data="detail.notes" empty-text="知识库暂无成员。" max-height="340">
									<el-table-column label="标题" min-width="150">
										<template #default="{ row }">
											<span>{{ row.title || noteTitle(row.path) }}</span>
										</template>
									</el-table-column>
									<el-table-column label="状态" width="95">
										<template #default="{ row }">
											<el-tag :type="statusType(row)" size="small" effect="plain">{{ statusLabel(row) }}</el-tag>
										</template>
									</el-table-column>
									<el-table-column label="有效期" width="150">
										<template #default="{ row }">
											<span :class="{ 'ai-settings-muted': !row.validUntil }">{{ row.validUntil ? formatTime(row.validUntil) : '长期' }}</span>
										</template>
									</el-table-column>
									<el-table-column label="替代关系" min-width="150">
										<template #default="{ row }">
											<span class="ai-settings-muted">{{ relationText(row) }}</span>
										</template>
									</el-table-column>
									<el-table-column label="操作" width="250" fixed="right">
										<template #default="{ row }">
											<el-button link type="primary" @click="openExpiry(row)">有效期</el-button>
											<el-button link type="warning" @click="markExpired(row)">标记过期</el-button>
											<el-button link type="primary" @click="createReplacement(row)">新建替代</el-button>
											<el-button link type="danger" @click="removeMember(row)">移除</el-button>
										</template>
									</el-table-column>
								</el-table>
							</template>
						</div>
					</section>
				</div>
			</el-tab-pane>
			<el-tab-pane label="访问令牌" name="tokens">
				<div class="kb-panel-mcp-head">
					<div class="kb-panel-url-block">
						<strong>MCP 地址</strong>
						<code class="kb-panel-url">{{ mcpUrl }}</code>
					</div>
					<el-button size="small" :icon="CopyDocument" @click="copyText(mcpUrl)">复制地址</el-button>
				</div>
				<p class="ai-settings-muted">外部 MCP 客户端使用 Bearer 令牌访问，只有已发布知识库会对外可见；完整令牌只在创建成功时显示一次。</p>
				<div class="kb-panel-section-head">
					<strong>访问令牌</strong>
					<div class="ai-settings-actions">
						<el-button size="small" :icon="Refresh" :loading="tokensLoading" @click="loadTokens">刷新</el-button>
						<el-button size="small" type="primary" :icon="Plus" @click="openCreateToken">创建令牌</el-button>
					</div>
				</div>
				<el-alert v-if="tokensError" :title="tokensError" type="error" :closable="false" show-icon />
				<el-table v-loading="tokensLoading" :data="tokens" empty-text="暂无访问令牌。" max-height="320">
					<el-table-column label="名称" min-width="140" prop="name" />
					<el-table-column label="范围" min-width="160">
						<template #default="{ row }">
							<span>{{ tokenScope(row) }}</span>
						</template>
					</el-table-column>
					<el-table-column label="最后使用" width="170">
						<template #default="{ row }">
							<span :class="{ 'ai-settings-muted': !row.lastUsed }">{{ row.lastUsed ? formatTime(row.lastUsed) : '未使用' }}</span>
						</template>
					</el-table-column>
					<el-table-column label="状态" width="90">
						<template #default="{ row }">
							<el-tag :type="row.revoked ? 'info' : 'success'" size="small" effect="plain">{{ row.revoked ? '已撤销' : '有效' }}</el-tag>
						</template>
					</el-table-column>
					<el-table-column label="操作" width="95" fixed="right">
						<template #default="{ row }">
							<el-button link type="danger" :disabled="row.revoked" :loading="revoking.has(row.id)" @click="revokeToken(row)">撤销</el-button>
						</template>
					</el-table-column>
				</el-table>
			</el-tab-pane>
		</el-tabs>
		<el-dialog v-model="createOpen" title="新建知识库" :width="isMobile ? '94%' : '460px'" append-to-body :close-on-click-modal="false">
			<el-form label-position="top" @submit.prevent>
				<el-form-item label="名称">
					<el-input v-model="createForm.name" maxlength="200" placeholder="例如：产品文档" />
				</el-form-item>
				<el-form-item label="标识">
					<el-input v-model="createForm.slug" maxlength="64" placeholder="只含字母、数字、短横线或下划线" />
				</el-form-item>
				<el-form-item label="描述（可选）">
					<el-input v-model="createForm.description" type="textarea" :rows="3" maxlength="2000" />
				</el-form-item>
			</el-form>
			<template #footer>
				<el-button @click="createOpen = false">取消</el-button>
				<el-button type="primary" :loading="creating" @click="createKb">创建</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="editOpen" title="编辑知识库" :width="isMobile ? '94%' : '460px'" append-to-body :close-on-click-modal="false">
			<el-form label-position="top" @submit.prevent>
				<el-form-item label="名称">
					<el-input v-model="editForm.name" maxlength="200" />
				</el-form-item>
				<el-form-item label="标识">
					<el-input v-model="editForm.slug" maxlength="64" />
				</el-form-item>
				<el-form-item label="描述（可选）">
					<el-input v-model="editForm.description" type="textarea" :rows="3" maxlength="2000" />
				</el-form-item>
			</el-form>
			<template #footer>
				<el-button @click="editOpen = false">取消</el-button>
				<el-button type="primary" :loading="savingKb" @click="saveKb">保存</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="addOpen" title="添加成员" :width="isMobile ? '94%' : '520px'" append-to-body :close-on-click-modal="false">
			<el-select v-model="addSelected" multiple filterable clearable collapse-tags placeholder="搜索并选择笔记" style="width: 100%">
				<el-option v-for="note in availableNotes" :key="note.id" :label="noteLabel(note)" :value="note.id" />
			</el-select>
			<p class="ai-settings-muted">已在知识库中的笔记不会重复添加，加锁笔记也不会出现在列表中。</p>
			<template #footer>
				<el-button @click="addOpen = false">取消</el-button>
				<el-button type="primary" :loading="adding" :disabled="!addSelected.length" @click="addMembers">添加</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="expiryOpen" title="设置有效期" :width="isMobile ? '94%' : '420px'" append-to-body :close-on-click-modal="false">
			<p class="ai-settings-muted">到期后该成员默认从知识库读取中排除，可通过“包含过期成员”再次查看。</p>
			<el-date-picker v-model="expiryDate" type="datetime" placeholder="选择有效期" style="width: 100%" />
			<template #footer>
				<el-button @click="expiryOpen = false">取消</el-button>
				<el-button type="primary" :loading="expirySaving" :disabled="!expiryDate" @click="saveExpiry">保存</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="tokenCreateOpen" title="创建访问令牌" :width="isMobile ? '94%' : '460px'" append-to-body :close-on-click-modal="false">
			<el-form label-position="top" @submit.prevent>
				<el-form-item label="令牌名称">
					<el-input v-model="tokenForm.name" maxlength="100" placeholder="例如：Claude Desktop" />
				</el-form-item>
				<el-form-item label="知识库范围">
					<el-radio-group v-model="tokenForm.scope">
						<el-radio value="all">全部知识库</el-radio>
						<el-radio value="specific">指定知识库</el-radio>
					</el-radio-group>
				</el-form-item>
				<el-form-item v-if="tokenForm.scope === 'specific'" label="选择知识库">
					<el-select v-model="tokenForm.kbIds" multiple placeholder="选择已发布的知识库" style="width: 100%">
						<el-option v-for="kb in publishedKbs" :key="kb.id" :label="kb.name" :value="kb.id" />
					</el-select>
					<p class="ai-settings-muted">只有已发布知识库可被外部 MCP 访问。</p>
				</el-form-item>
			</el-form>
			<template #footer>
				<el-button @click="tokenCreateOpen = false">取消</el-button>
				<el-button type="primary" :loading="creatingToken" @click="createToken">创建令牌</el-button>
			</template>
		</el-dialog>
		<el-dialog v-model="newTokenVisible" title="令牌创建成功" :width="isMobile ? '94%' : '520px'" append-to-body :close-on-click-modal="false" @closed="newToken = null">
			<el-alert title="请立即复制并妥善保存，完整令牌只显示这一次。" type="warning" :closable="false" show-icon />
			<el-form label-position="top" class="kb-panel-token-form">
				<el-form-item label="访问令牌">
					<div class="kb-panel-copy-row">
						<el-input :model-value="newToken?.token || ''" readonly />
						<el-button :icon="CopyDocument" @click="copyText(newToken?.token)">复制</el-button>
					</div>
				</el-form-item>
				<el-form-item label="MCP 地址">
					<div class="kb-panel-copy-row">
						<el-input :model-value="newToken?.url || mcpUrl" readonly />
						<el-button :icon="CopyDocument" @click="copyText(newToken?.url || mcpUrl)">复制</el-button>
					</div>
				</el-form-item>
			</el-form>
			<p class="ai-settings-muted">客户端请求时使用请求头：Authorization: Bearer &lt;访问令牌&gt;。</p>
			<template #footer>
				<el-button type="primary" @click="newTokenVisible = false">我已保存</el-button>
			</template>
		</el-dialog>
	</div>
</template>

<style scoped>
.kb-panel-sidebar-head,
.kb-panel-head,
.kb-panel-section-head,
.kb-panel-mcp-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}
.kb-panel-sidebar-head {
	margin-bottom: 10px;
}
.kb-panel-list {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-height: 80px;
}
.kb-panel-item {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 3px;
	padding: 9px 11px;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	background: transparent;
	color: var(--el-text-color-regular);
	text-align: left;
	cursor: pointer;
}
.kb-panel-item:hover {
	background: var(--el-fill-color-light);
}
.kb-panel-item.active {
	border-color: var(--el-color-primary);
	background: var(--el-color-primary-light-9);
	color: var(--el-color-primary);
}
.kb-panel-item-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	width: 100%;
}
.kb-panel-item-name {
	font-weight: 500;
	overflow-wrap: anywhere;
}
.kb-panel-item-meta {
	font-size: 11px;
	color: var(--el-text-color-secondary);
	overflow-wrap: anywhere;
}
.kb-panel-head {
	flex-wrap: wrap;
	align-items: flex-start;
	margin-bottom: 8px;
}
.kb-panel-title-row {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: 4px;
}
.kb-panel-publish-hint {
	margin: 0 0 12px;
	font-size: 12px;
	line-height: 1.6;
	color: var(--el-text-color-secondary);
}
.kb-panel-head h3 {
	margin: 0;
}
.kb-panel-desc {
	margin: 0 0 12px;
	font-size: 12px;
	line-height: 1.7;
	color: var(--el-text-color-secondary);
	overflow-wrap: anywhere;
}
.kb-panel-section-head {
	margin: 14px 0 8px;
}
.kb-panel-mcp-head {
	flex-wrap: wrap;
	align-items: flex-start;
	margin-bottom: 6px;
}
.kb-panel-url-block {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}
.kb-panel-url {
	font-size: 12px;
	overflow-wrap: anywhere;
	color: var(--el-text-color-regular);
}
.kb-panel-copy-row {
	display: flex;
	gap: 8px;
	width: 100%;
}
.kb-panel-token-form {
	margin-top: 14px;
}
@media (max-width: 800px) {
	.kb-panel-section-head,
	.kb-panel-head {
		flex-wrap: wrap;
	}
}
</style>
