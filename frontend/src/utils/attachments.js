const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "heic", "avif"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "ogv", "m4v"]);

const ATTACHMENT_URL_PATTERN =
  /^(.*\/api\/attachments\/[A-Za-z0-9_-]+)\.([A-Za-z0-9]+)(?:\?[^#]*)?(?:#.*)?$/;

function decode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function fileExtOf(value) {
  if (typeof value !== "string") return "";
  const path = value.split(/[?#]/)[0];
  const match = /\.([A-Za-z0-9]+)$/.exec(path);
  return match ? match[1].toLowerCase() : "";
}

function baseOf(value) {
  if (typeof value !== "string") return "";
  return value.split("#")[0].split("?")[0];
}

function kindOf(ext) {
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  return "file";
}

function parseNsFile(url) {
  const info = { size: null, name: "" };
  if (typeof url !== "string") return info;
  const match = /[#&?]ns-file=([^&#]*)/.exec(url);
  if (!match) return info;
  match[1].split(";").forEach((raw) => {
    const token = raw.trim();
    if (token.startsWith("size-")) {
      const size = Number(token.slice(5));
      if (Number.isFinite(size) && size > 0) info.size = Math.round(size);
    } else if (token.startsWith("name-")) {
      info.name = decode(token.slice(5));
    }
  });
  return info;
}

export function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024) return `${Math.round(size)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = size / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[index]}`;
}

export function parseAttachmentUrl(url, fallbackName = "") {
  if (typeof url !== "string" || !url) return null;
  const fileInfo = parseNsFile(url);
  const fallback = typeof fallbackName === "string" ? fallbackName.trim() : "";

  if (/^blob:/i.test(url)) {
    const name = fileInfo.name || fallback;
    const ext = fileExtOf(name) || fileExtOf(url);
    return {
      base: baseOf(url),
      ext,
      kind: kindOf(ext),
      name,
      size: fileInfo.size,
      downloadUrl: baseOf(url),
    };
  }

  const match = ATTACHMENT_URL_PATTERN.exec(url);
  if (!match) return null;
  const base = match[1];
  const ext = match[2].toLowerCase();
  const fallbackIsUrl = !fallback || fallback === url || /^(?:https?:|blob:|\/)/i.test(fallback);
  const filename = decode(base.slice(base.lastIndexOf("/") + 1));
  const name = fileInfo.name || (fallbackIsUrl ? filename : fallback) || filename;
  return {
    base,
    ext,
    kind: kindOf(ext),
    name,
    size: fileInfo.size,
    downloadUrl: `${base}?download=1`,
  };
}

export function withFileSize(url, size) {
  if (typeof url !== "string" || !url) return url;
  const value = Number(size);
  if (!Number.isFinite(value) || value <= 0) return url;
  if (/[#&?]ns-img=/.test(url)) return url;
  if (kindOf(fileExtOf(url)) === "image") return url;
  const hashIndex = url.indexOf("#");
  const head = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const fragment = hashIndex >= 0 ? url.slice(hashIndex + 1) : "";
  const kept = fragment
    .split("&")
    .filter((part) => part && !part.startsWith("ns-file="))
    .join("&");
  const sizeToken = `ns-file=size-${Math.round(value)}`;
  return `${head}#${kept ? `${kept}&${sizeToken}` : sizeToken}`;
}

export function extractAttachments(markdown, assets = []) {
  const base = (import.meta.env?.BASE_URL || "/").replace(/\/$/, "");
  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefix = escapedBase ? `(?:${escapedBase})?` : "";
  const pattern = new RegExp(
    `(!?)\\[([^\\]]*)\\]\\((${prefix}\\/api\\/attachments\\/[a-f0-9-]+\\.[a-z0-9]+(?:\\?[^)\\s#]*)?(?:#[^)\\s]*)?)(?:\\s+(?:"[^"]*"|'[^']*'|\\([^)]*\\)))?\\)`,
    "gi",
  );
  const matches = markdown.matchAll(pattern);
  return [
    ...new Map(
      [...matches].map((match) => {
        const url = match[3];
        const asset = assets.find((item) => item.url === url || baseOf(item.url) === baseOf(url));
        return [
          url,
          {
            url,
            name: asset?.name || match[2] || "附件",
            image: !!match[1],
            size: asset?.size ?? parseNsFile(url).size,
          },
        ];
      }),
    ).values(),
  ];
}
