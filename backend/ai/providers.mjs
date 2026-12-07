// AI 服务商预设、字段校验与对外脱敏。
// 约定：本模块只处理配置形状，不发起任何上游请求，也不记录 API Key。

export const PROVIDER_KINDS = ["openai-compatible", "anthropic", "gemini"];

export const PRESETS = [
  {
    id: "openai",
    label: "OpenAI",
    kind: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    kind: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
  },
  {
    id: "dashscope",
    label: "通义千问",
    kind: "openai-compatible",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: ["qwen-plus", "qwen-turbo", "qwen-max"],
  },
  {
    id: "zhipu",
    label: "智谱清言",
    kind: "openai-compatible",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-4-flash", "glm-4-plus", "glm-4-air"],
  },
  {
    id: "moonshot",
    label: "Moonshot",
    kind: "openai-compatible",
    baseUrl: "https://api.moonshot.cn/v1",
    models: ["moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"],
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    kind: "openai-compatible",
    baseUrl: "https://api.siliconflow.cn/v1",
    models: ["Qwen/Qwen2.5-7B-Instruct", "deepseek-ai/DeepSeek-V3"],
  },
  {
    id: "ollama",
    label: "Ollama（本地）",
    kind: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    models: ["qwen2.5", "llama3.2"],
  },
];

// 云厂商元数据服务地址：即使看起来像内网也不允许作为自定义 Base URL。
const BLOCKED_HOSTS = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "metadata.azure.com",
  "metadata.tencentyun.com",
  "metadata.packet.net",
  "metadata.platformequinix.com",
  "instance-data",
]);
const BLOCKED_IPS = new Set(["100.100.100.200", "169.254.169.254", "fd00:ec2::254"]);

const trimmed = (value) => (typeof value === "string" ? value.trim() : "");

// 允许 localhost、局域网 IP 与常见私有域名，拒绝云元数据地址与带账号密码的 URL。
export function assertSafeUrl(value) {
  const text = trimmed(value);
  if (!text) throw Error("Base URL 不能为空");
  if (text.length > 2048) throw Error("Base URL 过长");
  let url;
  try {
    url = new URL(text);
  } catch {
    throw Error("Base URL 格式不正确");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw Error("Base URL 只支持 http 或 https");
  if (url.username || url.password)
    throw Error("Base URL 不能包含用户名或密码");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) throw Error("Base URL 缺少主机名");
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".metadata.google.internal"))
    throw Error("不允许使用云元数据地址");
  if (BLOCKED_IPS.has(host)) throw Error("不允许使用云元数据地址");
  if (/^169\.254\./.test(host)) throw Error("不允许使用云元数据地址");
  if (/^::ffff:169\.254\./.test(host)) throw Error("不允许使用云元数据地址");
  if (host === "metadata" || host.endsWith(".internal.metadata"))
    throw Error("不允许使用云元数据地址");
  return url.toString().replace(/\/+$/, "");
}

function stringList(value, label, max = 100) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw Error(`${label}格式不正确`);
  const result = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string") throw Error(`${label}格式不正确`);
    const text = item.trim();
    if (!text) continue;
    if (text.length > 200) throw Error(`${label}中的名称过长`);
    if (seen.has(text)) continue;
    seen.add(text);
    result.push(text);
    if (result.length > max) throw Error(`${label}不能超过 ${max} 个`);
  }
  return result;
}

const flag = (value, fallback) =>
  value === undefined ? fallback : value === true || value === 1 || value === "1";

// 校验并规范化服务商配置。put 场景由调用方先合并原值，这里只做严格校验。
export function normalizeProvider(input = {}) {
  const obj = input && typeof input === "object" ? input : {};
  const name = trimmed(obj.name);
  if (!name) throw Error("服务商名称不能为空");
  if (name.length > 60) throw Error("服务商名称不能超过 60 个字符");
  const kind = trimmed(obj.kind);
  if (!PROVIDER_KINDS.includes(kind))
    throw Error("服务协议只支持 openai-compatible、anthropic 或 gemini");
  const baseUrl = assertSafeUrl(obj.baseUrl);
  const models = stringList(obj.models, "模型列表");
  return {
    name,
    kind,
    baseUrl,
    models,
    enabled: flag(obj.enabled, true),
    vision: flag(obj.vision, false),
    tools: flag(obj.tools, false),
  };
}

// 供接口层返回：只暴露掩码与是否存在 Key，绝不返回 api_key_secret。
export function publicProvider(row, secrets) {
  if (!row) return null;
  const hasKey = !!row.apiKeySecret;
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    baseUrl: row.baseUrl,
    models: Array.isArray(row.models) ? row.models : [],
    enabled: !!row.enabled,
    vision: !!row.vision,
    tools: !!row.tools,
    hasKey,
    keyMasked: hasKey
      ? (secrets?.mask?.(row.apiKeySecret) ?? "****")
      : "未设置 Key",
    created: row.created,
    updated: row.updated,
  };
}
