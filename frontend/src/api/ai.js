import { api } from "./client.js";

const base = (import.meta.env?.BASE_URL || "/").replace(/\/$/, "");

export function fetchAiProviders() {
  return api("/ai/providers");
}

export function fetchAiSkills() {
  return api("/ai/skills");
}

export function fetchAiSettings() {
  return api("/ai/settings");
}

export function updateAiSettings(patch) {
  return api("/ai/settings", "PUT", patch);
}

export function fetchAiMemories() {
  return api("/ai/memories");
}

export function updateAiMemory(id, patch) {
  return api("/ai/memories/" + encodeURIComponent(id), "PUT", patch);
}

export function deleteAiMemory(id) {
  return api("/ai/memories/" + encodeURIComponent(id), "DELETE");
}

export function clearAiMemories() {
  return api("/ai/memories", "DELETE");
}

export function consolidateAiMemories() {
  return api("/ai/memories/consolidate", "POST", {});
}

export function fetchAiConversations(notePath, query) {
  const params = new URLSearchParams();
  if (notePath) params.set("notePath", notePath);
  if (query) params.set("q", query);
  const search = params.toString();
  return api("/ai/conversations" + (search ? "?" + search : ""));
}

export function fetchAiConversation(id) {
  return api("/ai/conversations/" + encodeURIComponent(id));
}

export function renameAiConversation(id, title) {
  return api("/ai/conversations/" + encodeURIComponent(id), "PUT", { title });
}

export function generateAiConversationTitle(id, payload) {
  return api("/ai/conversations/" + encodeURIComponent(id) + "/title", "POST", payload || {});
}

export function deleteAiConversation(id) {
  return api("/ai/conversations/" + encodeURIComponent(id), "DELETE");
}

export function callAiMcpTool(body) {
  return api("/ai/mcp/call", "POST", body);
}

export function previewAiReference(reference) {
  return api("/ai/references/preview", "POST", { reference });
}

// 解析单个 SSE 数据块：event: xxx\ndata: {...}
function emitBlock(block, onEvent) {
  let event = "message";
  const dataLines = [];
  for (const rawLine of block.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) {
      const value = line.slice(5);
      dataLines.push(value.startsWith(" ") ? value.slice(1) : value);
    }
  }
  if (!dataLines.length) return;
  let data;
  try {
    data = JSON.parse(dataLines.join("\n"));
  } catch {
    return;
  }
  onEvent?.(event, data);
}

// 流式对话：按空行拆分 SSE 块，逐事件回调；支持 AbortController。
export async function streamChat(body, { onEvent, signal } = {}) {
  const response = await fetch(`${base}/api/ai/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-NoteSpace-Request": "1" },
    body: JSON.stringify(body || {}),
    signal,
  });
  if (!response.ok) {
    let message = "AI 请求失败";
    try {
      const data = await response.json();
      if (data?.error) message = data.error;
    } catch {
      /* 非 JSON 错误响应时使用默认文案。 */
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  if (!response.body) throw new Error("当前浏览器不支持流式响应");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const drain = (force) => {
    let index;
    while ((index = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      if (block.trim()) emitBlock(block, onEvent);
    }
    if (force && buffer.trim()) {
      emitBlock(buffer, onEvent);
      buffer = "";
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
      drain(false);
    }
    buffer += decoder.decode();
    drain(true);
  } finally {
    reader.releaseLock?.();
  }
}
