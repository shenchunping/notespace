// 外部 MCP 客户端：JSON-RPC 2.0，支持 Streamable HTTP / SSE 与可选 stdio。
// 只负责协议与传输；凭证由调用方解密后通过 headers/env 传入，不写入日志。

import { spawn } from "node:child_process";
import readline from "node:readline";
import { assertSafeUrl } from "./providers.mjs";

const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_INFO = { name: "notespace", version: "1.0.0" };
const TIMEOUT = 45000;
const MAX_BODY = 4 * 1024 * 1024;

const plain = (value) => (typeof value === "string" ? value.trim() : "");

function parseJsonObject(value, label) {
  if (value === undefined || value === null || value === "") return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    throw Error(`${label}格式不正确`);
  }
}

function parseSse(text) {
  const messages = [];
  let data = [];
  const flush = () => {
    if (!data.length) return;
    const raw = data.join("\n");
    data = [];
    try {
      messages.push(JSON.parse(raw));
    } catch {
      // 忽略无法解析的事件片段。
    }
  };
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) {
      flush();
      continue;
    }
    if (line.startsWith(":") || line.startsWith("event:")) continue;
    if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  flush();
  return messages;
}

function pickMessage(messages, id) {
  if (!messages.length) return null;
  const matched = messages.find((message) => message && message.id === id);
  return matched || messages[messages.length - 1];
}

function createHttpTransport({ url, headers }) {
  const target = assertSafeUrl(url);
  let sessionId = null;
  return {
    get sessionId() {
      return sessionId;
    },
    async send(message) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT);
      try {
        const response = await fetch(target, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
            ...headers,
          },
          body: JSON.stringify(message),
          signal: controller.signal,
        });
        const nextSession = response.headers.get("mcp-session-id");
        if (nextSession) sessionId = nextSession;
        if (!response.ok) {
          const text = await response.text().catch(() => "");
          const detail = text ? `：${text.slice(0, 300)}` : "";
          throw Error(`MCP 服务返回 ${response.status}${detail}`);
        }
        const contentType = response.headers.get("content-type") || "";
        const text = await response.text();
        if (Buffer.byteLength(text, "utf8") > MAX_BODY)
          throw Error("MCP 响应过大");
        if (!text.trim()) return null;
        if (contentType.includes("text/event-stream") || /^\s*data:/m.test(text))
          return pickMessage(parseSse(text), message.id);
        return JSON.parse(text);
      } catch (error) {
        if (error?.name === "AbortError") throw Error("MCP 请求超时");
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },
    close() {},
  };
}

function createStdioTransport({ command, args, env }) {
  const executable = plain(command);
  if (!executable) throw Error("stdio MCP 服务缺少启动命令");
  const child = spawn(executable, Array.isArray(args) ? args : [], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, ...(env || {}) },
  });
  const pending = new Map();
  const reader = readline.createInterface({ input: child.stdout });
  reader.on("line", (line) => {
    const text = line.trim();
    if (!text) return;
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (!message || message.id === undefined) return;
    const slot = pending.get(message.id);
    if (!slot) return;
    pending.delete(message.id);
    clearTimeout(slot.timer);
    if (message.error)
      slot.reject(
        Error(`MCP 错误：${message.error.message || "未知错误"}`),
      );
    else slot.resolve(message);
  });
  child.on("error", (error) => {
    for (const slot of pending.values()) {
      clearTimeout(slot.timer);
      slot.reject(error);
    }
    pending.clear();
  });
  return {
    send(message) {
      return new Promise((resolve, reject) => {
        const line = JSON.stringify(message) + "\n";
        if (message.id === undefined) {
          child.stdin.write(line, (error) => (error ? reject(error) : resolve(null)));
          return;
        }
        const timer = setTimeout(() => {
          pending.delete(message.id);
          reject(Error("MCP 请求超时"));
        }, TIMEOUT);
        pending.set(message.id, { resolve, reject, timer });
        child.stdin.write(line, (error) => {
          if (!error) return;
          clearTimeout(timer);
          pending.delete(message.id);
          reject(error);
        });
      });
    },
    close() {
      reader.close();
      for (const slot of pending.values()) clearTimeout(slot.timer);
      pending.clear();
      try {
        child.kill();
      } catch {
        // 子进程可能已经退出。
      }
    },
  };
}

export function createMcpClient({
  url,
  headers,
  transport = "http",
  command,
  args,
  env,
} = {}) {
  const channel =
    transport === "stdio"
      ? createStdioTransport({ command, args, env })
      : createHttpTransport({ url, headers: headers || {} });
  let nextId = 1;
  const request = async (method, params) => {
    const id = nextId;
    nextId += 1;
    const response = await channel.send({
      jsonrpc: "2.0",
      id,
      method,
      ...(params === undefined ? {} : { params }),
    });
    if (!response) throw Error("MCP 服务没有返回结果");
    if (response.error)
      throw Error(`MCP 错误：${response.error.message || "未知错误"}`);
    return response.result;
  };
  const notify = async (method, params) => {
    await channel.send({
      jsonrpc: "2.0",
      method,
      ...(params === undefined ? {} : { params }),
    });
  };
  return {
    async initialize() {
      const result = await request("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: CLIENT_INFO,
      });
      await notify("notifications/initialized");
      return result;
    },
    async listTools() {
      const result = await request("tools/list", {});
      return Array.isArray(result?.tools) ? result.tools : [];
    },
    async callTool(name, args) {
      return request("tools/call", {
        name,
        arguments: args && typeof args === "object" ? args : {},
      });
    },
    close() {
      channel.close();
    },
  };
}

function decryptSecret(secrets, secret) {
  if (!secret) return "";
  if (secrets?.decrypt) return secrets.decrypt(secret) || "";
  return String(secret);
}

function createServerClient(server, secrets) {
  const headers = parseJsonObject(
    decryptSecret(secrets, server.headersSecret),
    "Headers",
  );
  const env = parseJsonObject(decryptSecret(secrets, server.envSecret), "Env");
  return createMcpClient({
    transport: server.transport === "stdio" ? "stdio" : "http",
    url: server.url,
    command: server.command,
    args: server.args,
    headers,
    env,
  });
}

export async function loadMcpServerTools({ server, secrets } = {}) {
  if (!server) throw Error("MCP 服务不存在");
  const client = createServerClient(server, secrets);
  try {
    await client.initialize();
    const tools = await client.listTools();
    return tools
      .filter((tool) => tool && plain(tool.name))
      .map((tool) => ({
        name: `mcp__${server.id}__${tool.name}`,
        originalName: tool.name,
        serverId: server.id,
        description: String(tool.description || "").slice(0, 2000),
        inputSchema:
          tool.inputSchema && typeof tool.inputSchema === "object"
            ? tool.inputSchema
            : { type: "object", properties: {} },
        readOnly: tool.annotations?.readOnlyHint === true,
      }));
  } finally {
    client.close();
  }
}

export async function callServerTool({ server, secrets, tool, args } = {}) {
  if (!server) throw Error("MCP 服务不存在");
  if (!tool) throw Error("MCP 工具不存在");
  const originalName =
    plain(tool.originalName) || plain(tool.name).split("__").slice(2).join("__");
  if (!originalName) throw Error("MCP 工具名称无效");
  const client = createServerClient(server, secrets);
  try {
    await client.initialize();
    return await client.callTool(originalName, args);
  } finally {
    client.close();
  }
}
