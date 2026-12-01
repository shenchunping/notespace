/**
 * 导出当前预览内容为 PDF（通过浏览器原生打印 → 另存为 PDF）。
 * 该函数会：
 *   1. 在 body 末尾插入一个临时的 print container，克隆预览 DOM 并做打印友好处理
 *   2. 等待所有图片/字体加载完成
 *   3. 触发 window.print()，浏览器将显示打印对话框，用户选择「保存为 PDF」
 *   4. 打印对话框关闭后清理临时 DOM
 */
export async function exportPreviewToPdf({ title = "", updatedAt = "", wordCount = 0, todoStats = null } = {}) {
	// 找到预览区域中的 md-editor-preview 元素
	const previewDoc = document.querySelector(".preview-doc");
	if (!previewDoc) {
		// 如果当前在编辑态，退而求其次找 history-preview / trash-preview 中的预览
		const fallback = document.querySelector(".md-editor-preview");
		if (!fallback) {
			return { ok: false, error: "请先切换到预览模式再导出 PDF" };
		}
		doPrint({ title, updatedAt, wordCount, todoStats, previewElement: fallback, titleFromContainer: null, metaFromContainer: null });
		return { ok: true };
	}

	const titleEl = previewDoc.querySelector(".editor-title-display");
	const metaEl = previewDoc.querySelector(".editor-title-meta");
	const previewEl = previewDoc.querySelector(".md-editor-preview");

	if (!previewEl) {
		return { ok: false, error: "预览内容尚未渲染完成，请稍后再试" };
	}

	doPrint({
		title: title || (titleEl?.textContent || "").trim(),
		updatedAt,
		wordCount,
		todoStats,
		previewElement: previewEl,
		titleFromContainer: null,
		metaFromContainer: null,
	});
	return { ok: true };
}

function doPrint({ title, updatedAt, wordCount, todoStats, previewElement }) {
	// 清理旧的 print container
	const old = document.querySelector(".ns-print-container");
	old?.remove();

	// 克隆预览内容
	const clone = previewElement.cloneNode(true);
	prepareClone(clone);

	// 构建 title 和 meta
	const container = document.createElement("div");
	container.className = "ns-print-container";

	const titleNode = document.createElement("h1");
	titleNode.className = "ns-print-title";
	titleNode.textContent = title?.trim() || "无标题";
	container.appendChild(titleNode);

	const meta = document.createElement("div");
	meta.className = "ns-print-meta";
	const parts = [];
	if (updatedAt) parts.push(updatedAt);
	if (wordCount) parts.push(`${wordCount} 字`);
	if (todoStats?.total) parts.push(`待办 ${todoStats.checked || 0} / ${todoStats.total}`);
	parts.forEach((text) => {
		const span = document.createElement("span");
		span.textContent = text;
		meta.appendChild(span);
	});
	if (meta.children.length) container.appendChild(meta);

	const body = document.createElement("div");
	body.className = "ns-print-body";
	body.appendChild(clone);
	container.appendChild(body);

	document.body.appendChild(container);

	// 等待图片加载完成后再打印
	const images = [...container.querySelectorAll("img")];
	const svgImages = [...container.querySelectorAll("svg")];

	if (images.length > 0 || svgImages.length > 0) {
		waitForResources(images).then(() => triggerPrint(container));
	} else {
		// 下一帧再打印，确保 DOM 已就绪
		requestAnimationFrame(() => triggerPrint(container));
	}

	return true;
}

function waitForResources(images) {
	return new Promise((resolve) => {
		if (!images.length) {
			resolve();
			return;
		}
		let remaining = images.length;
		const done = () => {
			remaining -= 1;
			if (remaining <= 0) resolve();
		};
		for (const img of images) {
			if (img.complete) {
				done();
				continue;
			}
			img.addEventListener("load", done, { once: true });
			img.addEventListener("error", done, { once: true });
		}
		// 兜底：最多等 5 秒
		setTimeout(resolve, 5000);
	});
}

function triggerPrint(container) {
	try {
		window.print();
	} finally {
		// 打印对话框关闭后清理 —— 监听 afterprint 事件（Safari/Chrome 支持）
		const cleanup = () => {
			container.remove();
			window.removeEventListener("afterprint", cleanup);
		};
		window.addEventListener("afterprint", cleanup, { once: true });
		// 兜底：即使 afterprint 不触发，5 秒后也清理
		setTimeout(() => {
			if (container.isConnected) container.remove();
		}, 5000);
	}
}

/**
 * 对克隆的 DOM 做打印友好处理：
 *   - 任务列表的 checkbox 替换为文本 ✅ / ☐
 *   - 清理 Canvas 卡片上的操作按钮等 UI
 *   - 清理图片的 lightbox 相关
 */
function prepareClone(clone) {
	// 任务列表复选框：把勾选状态写到 data-print，打印 CSS 使用它渲染
	const checkboxes = clone.querySelectorAll(".task-list-item input[type=\"checkbox\"]");
	for (const cb of checkboxes) {
		cb.dataset.print = cb.checked ? "☑ " : "☐ ";
	}

	// 移除图片 figure 中的下载按钮/操作条
	const removeSelectors = [
		".ns-attachment-download",
		".ns-canvas-bar",
		".ns-canvas-actions",
		".ns-image-lightbox",
		".ns-canvas-lightbox",
		".md-editor-code-copy",
		".md-editor-code-head",
		"button",
		"input[type='text']",
		"input[type='password']",
		"input[type='file']",
		".el-button",
		".el-dropdown",
		".el-icon",
	];
	for (const sel of removeSelectors) {
		clone.querySelectorAll(sel).forEach((el) => {
			// 保留 checkbox（已在上面处理）
			if (el.matches(".task-list-item input[type='checkbox']")) return;
			// 保留 SVG 图表本身（ns-canvas-body / ns-diagram-figure 内部的 svg）
			if (el.tagName === "svg" && el.closest(".ns-canvas-body, .ns-diagram-figure")) return;
			el.remove();
		});
	}
}
