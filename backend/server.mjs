import http from "node:http";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { atomic, safePath } from "./store.mjs";
import { createAccess, validateResource, within } from "./access.mjs";
import { Workspaces, isPublicShareRoute } from "./workspaces.mjs";
import { acceptsOrigin } from "./request-origin.mjs";
import { handleAiHttp } from "./ai/http.mjs";
import { handleMcpHttp, mcpPreflight } from "./ai/mcp-server.mjs";
import { handleKbHttp } from "./ai/kb-http.mjs";
const dataRoot = path.resolve(process.env.NOTESPACE_DATA_DIR || "data");
await fs.mkdir(dataRoot, { recursive: true });
let initialization;
const attempts = new Map();
let queue = Promise.resolve();
const hash = (value, salt = randomBytes(16).toString("hex")) => ({
  salt,
  hash: scryptSync(value, salt, 64).toString("hex"),
});
const verify = (value, record) => {
  if (!record || typeof value !== "string" || value.length > 128) return false;
  return timingSafeEqual(
    Buffer.from(record.hash, "hex"),
    scryptSync(value, record.salt, 64),
  );
};
const json = (res, status, value) => {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(value));
};
const MAX_ATTACHMENT_SIZE = 500 * 1024 * 1024;
async function receiveAttachment(req, target) {
  if (Number(req.headers["content-length"]) > MAX_ATTACHMENT_SIZE) throw Error("附件不能超过 500MB");
  const temporary = target + "." + randomUUID() + ".tmp";
  let handle, size = 0;
  try {
    handle = await fs.open(temporary, "wx");
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_ATTACHMENT_SIZE) throw Error("附件不能超过 500MB");
      let offset = 0;
      while (offset < chunk.length) {
        const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset);
        if (!bytesWritten) throw Error("附件写入失败");
        offset += bytesWritten;
      }
    }
    await handle.close();
    handle = null;
    await fs.rename(temporary, target);
    return size;
  } finally {
    await handle?.close();
    await fs.rm(temporary, { force: true });
  }
}
async function body(req) {
  let size = 0,
    chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 24 * 1024 * 1024) throw Error("请求超过 24MB");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString();
  return text ? JSON.parse(text) : {};
}
const publicDir = path.resolve(
  process.env.NOTESPACE_PUBLIC_DIR ||
    fileURLToPath(new URL("../dist", import.meta.url)),
);
const basePath = (process.env.NOTESPACE_BASE_PATH || "").replace(/\/+$/, "");
const socketPath = process.env.NOTESPACE_SOCKET_PATH || "";
const publicSocketPath = process.env.NOTESPACE_PUBLIC_SOCKET_PATH || "";
if (publicSocketPath && (!socketPath || publicSocketPath === socketPath))
  throw Error("分享 Socket 必须与飞牛管理 Socket 分开配置");
if ((process.env.NOTESPACE_REQUIRE_NAS_USER === "1" || process.env.TRIM_APPDEST) && !socketPath)
  throw Error("飞牛部署必须配置 NOTESPACE_SOCKET_PATH，禁止回退到本地 TCP 调试模式");
const workspaces = new Workspaces(dataRoot, !!socketPath);
const clientUrl = (value) => basePath && value?.startsWith("/") ? basePath + value : value;
const clientContent = (value) => typeof value === "string" && basePath
  ? value.replaceAll("/api/attachments/", basePath + "/api/attachments/")
  : value;
const storedContent = (value) => typeof value === "string" && basePath
  ? value.replaceAll(basePath + "/api/attachments/", "/api/attachments/")
  : value;
const noteTitleOf = (key) =>
  typeof key === "string" && key ? key.split("/").at(-1).replace(/\.md$/i, "") : "";
// 引用目标可能落在加锁笔记中，隐藏不可读目标的路径与标题。
const sanitizeReferenceTarget = (target, access) => {
  if (!target) return target;
  const result = { ...target };
  if (result.path && !access.canRead(result.path))
    Object.assign(result, { path: null, title: null, locked: true });
  if (result.replacedBy) {
    result.replacedBy = { ...result.replacedBy };
    if (result.replacedBy.path && !access.canRead(result.replacedBy.path))
      Object.assign(result.replacedBy, { path: null, title: null, locked: true });
  }
  return result;
};
async function file(res, target, type = "application/octet-stream", download, cache, req) {
  const { size } = await fs.stat(target);
  const headers = {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": cache || "no-store",
    "Accept-Ranges": "bytes",
    ...(download
      ? {
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(download)}`,
        }
      : {}),
  };
  if (req?.method === "HEAD") {
    res.writeHead(200, { ...headers, "Content-Length": size });
    return res.end();
  }
  const send = (status, start, end, extra) => {
    res.writeHead(status, {
      ...headers,
      ...extra,
      "Content-Length": end - start + 1,
    });
    const stream = createReadStream(target, { start, end });
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  };
  const range = req?.headers?.range;
  if (!range) {
    if (!size) {
      res.writeHead(200, { ...headers, "Content-Length": 0 });
      return res.end();
    }
    return send(200, 0, size - 1);
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim()),
    invalid = () => {
      res.writeHead(416, { ...headers, "Content-Range": `bytes */${size}` });
      return res.end();
    };
  if (!match || (!match[1] && !match[2])) return invalid();
  let start, end;
  if (!match[1]) {
    start = Math.max(size - Number(match[2]), 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (start >= size || start > end) return invalid();
  return send(206, start, end, { "Content-Range": `bytes ${start}-${end}/${size}` });
}
function limited(req, bucket = "login", limit = 15) {
  const key = bucket + ":" + (socketPath ? (req.headers["x-trim-userid"] || "public") : req.socket.remoteAddress),
    now = Date.now();
  let v = attempts.get(key);
  if (!v || v.until < now) {
    v = { count: 0, until: now + 60000 };
    attempts.set(key, v);
  }
  if (++v.count > limit) {
    const error = Error("尝试过于频繁，请一分钟后重试");
    error.status = 429;
    throw error;
  }
  if (attempts.size > 1000)
    for (const [key, value] of attempts)
      if (value.until < now) attempts.delete(key);
}
async function handle(req, res, publicOnly = false) {
  const url = new URL(req.url, "http://localhost");
  let route = url.pathname;
  if (basePath) {
    if (route !== basePath && !route.startsWith(basePath + "/"))
      return json(res, 404, { error: "页面不存在" });
    route = route.slice(basePath.length) || "/";
  }
  if (publicOnly) {
    const allowed = /^\/s\/[a-f0-9]{48}\/?$/.test(route) || isPublicShareRoute(route) || /^\/assets\/[A-Za-z0-9_.-]+$/.test(route);
    if (!allowed) return json(res, 404, { error: "分享入口不提供此功能" });
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "分享入口仅允许只读访问" });
    for (const name of Object.keys(req.headers))
      if (name.startsWith("x-trim-") || ["cookie", "authorization", "x-notespace-health"].includes(name)) delete req.headers[name];
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (route !== "/api/mcp" && !acceptsOrigin(req, !!socketPath))
    return json(res, 403, { error: "跨站请求被拒绝" });
  if (route === "/health" && req.method === "GET") {
    if (socketPath && !(process.env.NOTESPACE_HEALTH_TOKEN && req.headers["x-notespace-health"] === process.env.NOTESPACE_HEALTH_TOKEN))
      workspaces.requireUser(req);
    return json(res, 200, { ok: true });
  }
  // Share pages need their compiled assets without a NAS login. All other
  // application pages and APIs require the gateway's trusted user identity.
  if (socketPath && !route.startsWith("/api/")) {
    const sharePage = /^\/s\/[a-f0-9]{48}\/?$/.test(route);
    const staticAsset = route.startsWith("/assets/");
    if (!sharePage && !staticAsset) workspaces.requireUser(req);
  }
  if (isPublicShareRoute(route) && req.method !== "GET" && req.method !== "HEAD")
    return json(res, 405, { error: "分享接口仅允许只读访问" });
  // MCP 预检不依赖工作空间与用户身份，必须在解析 workspace 之前返回。
  if (route === "/api/mcp" && req.method === "OPTIONS")
    return mcpPreflight(res);
  const { uid, root, notes, meta, trash, assets, database, config, resources, save, shareSecrets, aiSecrets } =
    await workspaces.forRequest(req, route);
  if (route === "/api/mcp")
    return handleMcpHttp({ req, res, url, route, json, body, limited, database, resources });
  if (route === "/api/status") {
    // gateway 模式首次访问：自动确保当前 uid 的 workspace 有哨兵用户
    if (socketPath) database.ensureGatewayUser(uid);
    return json(res, 200, {
      initialized: !!database.getUser(),
      registrationOpen: socketPath ? false : !database.getUser(),
      apiVersion: 4,
      capabilities: ["account-reading-password", "nas-user-isolation", "gateway-auto-identity", "note-references", "ai-providers", "ai-agent", "knowledge-base", "mcp-server", "mcp-client"],
      ...(socketPath ? { nasUserId: uid } : {}),
    });
  }
  if (
    (route === "/api/setup" || route === "/api/register") &&
    req.method === "POST"
  ) {
    if (socketPath) {
      // gateway 模式：账号由网关自动创建，手动注册没有意义
      return json(res, 409, { error: "飞牛部署已自动创建账号，如需设置登录密码请前往账号设置" });
    }
    limited(req, "register");
    if (database.getUser())
      return json(res, 409, { error: "登录密码已设置，请直接登录" });
    const b = await body(req);
    if (
      typeof b.password !== "string" ||
      b.password.length < 6 ||
      b.password.length > 20
    )
      throw Error("登录密码须为 6 至 20 位");
    // The trusted workspace UID identifies the account. Keep the existing
    // database column as an internal identifier, without accepting a username.
    database.createUser(uid === "local" ? "local" : `nas-${uid}`, hash(b.password));
    return json(res, 200, { ok: true });
  }
  if (route === "/api/login" && req.method === "POST") {
    limited(req);
    // gateway 模式下哨兵用户禁止手动登录：身份由网关 + 自动 session 保证。
    // （哨兵密码 salt=""，任意字符串的 scryptSync(value, "", 64) 都会与哨兵 hash 冲突——
    //   必须在入口拦截，保证哨兵用户无法通过 /api/login 验证）
    if (socketPath && database.isGatewayAutoUser())
      return json(res, 401, { error: "账号未设置登录密码，请前往账号设置" });
    const b = await body(req);
    // Resolve only the account in the current UID's workspace. A client-supplied
    // username cannot select another account or another NAS user's data.
    const user = database.getUser();
    if (
      typeof b.password !== "string" ||
      b.password.length < 6 ||
      b.password.length > 20 ||
      !verify(b.password, user?.password)
    )
      return json(res, 401, { error: "登录密码错误" });
    const token = randomBytes(32).toString("hex");
    database.createSession(token, Date.now() + 12 * 3600000);
    res.setHeader(
      "Set-Cookie",
      `notespace=${token}; HttpOnly; SameSite=Strict; Path=${basePath ? basePath + "/" : "/"}; Max-Age=43200${process.env.NOTESPACE_SECURE_COOKIE === "1" ? "; Secure" : ""}`,
    );
    return json(res, 200, { ok: true });
  }
  if (isPublicShareRoute(route)) {
    const token = route.split("/")[3],
      share = database.findShare(token);
    if (!share) {
      limited(req, "public-invalid", 60);
      return json(res, 404, { error: "分享不存在或已过期" });
    }
    if (
      share.password &&
      !verify(req.headers["x-share-password"] || "", share.password)
    ) {
      limited(req, "share-password:" + token, 10);
      return json(res, 401, { error: "请输入分享密码" });
    }
    if (createAccess(database).protected(share.path))
      return json(res, 404, { error: "分享已关闭" });
    const content = await fs.readFile(
      await safePath(notes, share.path),
      "utf8",
    );
    if (route.endsWith("/attachment")) {
      const name = url.searchParams.get("name");
      if (
        !/^[a-f0-9-]+\.[a-z0-9]+$/i.test(name || "") ||
        !content.includes(`/api/attachments/${name}`)
      )
        return json(res, 403, { error: "附件未授权" });
      const original =
        config.attachments.find((a) => a.url === "/api/attachments/" + name)
          ?.name || name;
      return file(res, await safePath(assets, name), mime(name), original, undefined, req);
    }
    return json(res, 200, { path: share.path, content: clientContent(content) });
  }
  if (route.startsWith("/api/")) {
    const cookieToken = (req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("notespace="))
      ?.slice(10);
    let token = cookieToken;
    let user = cookieToken ? database.session(cookieToken) : null;
    // gateway 模式 + 有有效 uid + 无有效 cookie session → 自动建 session
    // （网关注入的 x-trim-userid 已在 workspaces.requireUser 中校验为可信）
    if (!user && socketPath) {
      database.ensureGatewayUser(uid);
      const dbUser = database.getUser();
      if (dbUser) {
        token = randomBytes(32).toString("hex");
        database.createSession(token, Date.now() + 12 * 3600000);
        user = dbUser;
        res.setHeader(
          "Set-Cookie",
          `notespace=${token}; HttpOnly; SameSite=Strict; Path=${basePath ? basePath + "/" : "/"}; Max-Age=43200${process.env.NOTESPACE_SECURE_COOKIE === "1" ? "; Secure" : ""}`,
        );
      }
    }
    if (!user) return json(res, 401, { error: "请先登录" });
    // AI 路由自行读取请求体（含 SSE 聊天），必须在通用 body 读取之前处理。
    if (
      await handleAiHttp({
        req,
        res,
        url,
        route,
        token,
        user,
        database,
        resources,
        config,
        save,
        json,
        body,
        limited,
        basePath,
        aiSecrets,
      })
    )
      return;
    if (
      await handleKbHttp({
        req,
        res,
        url,
        route,
        token,
        user,
        uid,
        workspaces,
        root,
        aiSecrets,
        database,
        resources,
        config,
        save,
        json,
        body,
        limited,
        basePath,
      })
    )
      return;
    if (route === "/api/shares" && req.method === "GET") {
      const access = resources.access(token);
      return json(res, 200, {
        shares: config.shares.filter((share) => !access.protected(share.path)).map((share) => ({
          token: share.token,
          path: share.path,
          expires: share.expires,
          hasPassword: !!share.password,
          password: share.password ? shareSecrets.decrypt(share.passwordSecret) : null,
        })),
      });
    }
    if (route === "/api/logout" && req.method === "POST") {
      database.revokeSession(token);
      res.setHeader(
        "Set-Cookie",
        `notespace=; HttpOnly; SameSite=Strict; Path=${basePath ? basePath + "/" : "/"}; Max-Age=0`,
      );
      return json(res, 200, { ok: true });
    }
    if (route === "/api/state") {
      const state = await resources.state(token);
      return json(res, 200, {
        ...state,
        attachments: (state.attachments || []).map((item) => ({ ...item, url: clientUrl(item.url) })),
        dataDir: root,
        ...(socketPath ? { nasUserId: uid } : {}),
        user: {
          username: user.username,
          accessPasswordConfigured: !!database.getAccessPassword(user.id),
          loginPasswordConfigured: !database.isGatewayAutoUser(),
        },
      });
    }
    if (route === "/api/trash-preview" && req.method === "GET") {
      const item = await resources.getTrash(url.searchParams.get("id"), token);
      return json(res, 200, { ...item, content: clientContent(item.content) });
    }
    if (route === "/api/account/access-password" && req.method === "GET")
      return json(res, 200, {
        configured: !!database.getAccessPassword(user.id),
      });
    if (route === "/api/note" && req.method === "GET") {
      const note = await resources.getNote(url.searchParams.get("path"), token);
      return json(res, 200, { ...note, content: clientContent(note.content) });
    }
    if (route === "/api/access" && req.method === "GET") {
      const { key, stat } = await resources.check(
        url.searchParams.get("path") || "",
        token,
      );
      return json(res, 200, {
        path: key,
        type: stat.isDirectory() ? "folder" : "note",
        ...resources.access(token).describe(key),
      });
    }
    if (route === "/api/references" && req.method === "GET") {
      // resources.check 同时校验来源路径权限，加锁笔记按现有 access 返回 423。
      const { key } = await resources.check(
        url.searchParams.get("note"),
        token,
        { note: true },
      );
      const noteId = database.noteId(key);
      const access = resources.access(token);
      const visible = (targetPath) => !targetPath || access.canRead(targetPath);
      const references = database.referenceList(noteId);
      const targets = database.referenceTargets(
        references.map((item) => item.toNoteId),
      );
      return json(res, 200, {
        note: { id: noteId, path: key, title: noteTitleOf(key) },
        references: references.map((item) => ({
          ...item,
          target: sanitizeReferenceTarget(targets[item.toNoteId] || null, access),
        })),
        backlinks: database.backlinks(noteId).map((item) =>
          item.fromNotePath && !visible(item.fromNotePath)
            ? { ...item, fromNotePath: null, fromTitle: null, locked: true }
            : item,
        ),
      });
    }
    if (route === "/api/versions" && req.method === "GET")
      return json(res, 200, {
        versions: await resources.versions(url.searchParams.get("path"), token),
      });
    if (/^\/api\/versions\/\d+$/.test(route) && req.method === "GET") {
      const version = await resources.version(
          url.searchParams.get("path"),
          Number(route.split("/").at(-1)),
          token,
        );
      return json(res, 200, { ...version, content: clientContent(version.content) });
    }
    if (route.startsWith("/api/attachments/") && (req.method === "GET" || req.method === "HEAD")) {
      const name = decodeURIComponent(route.split("/").at(-1));
      resources.requireAttachment("/api/attachments/" + name, token);
      const original =
        config.attachments.find((a) => a.url === "/api/attachments/" + name)
          ?.name || name;
      return file(
        res,
        await safePath(assets, name),
        mime(name),
        url.searchParams.get("download") === "1" ? original : undefined,
        undefined,
        req,
      );
    }
    const binaryUpload = route === "/api/attachment" && req.method === "POST" && req.headers["content-type"] === "application/octet-stream";
    const b = binaryUpload ? {
      name: decodeURIComponent(req.headers["x-notespace-filename"] || ""),
      path: decodeURIComponent(req.headers["x-notespace-path"] || ""),
    } : await body(req);
    if (route === "/api/references/check" && req.method === "POST") {
      if (!Array.isArray(b.items) || b.items.length > 1000)
        throw Error("无效的引用检查请求");
      const ids = [];
      for (const item of b.items) {
        if (!item || typeof item.toId !== "string" || !item.toId || item.toId.length > 128)
          throw Error("无效的引用目标");
        ids.push(item.toId);
      }
      const targets = database.referenceTargets(ids);
      const access = resources.access(token);
      return json(res, 200, {
        items: b.items.map(({ toId }) => {
          const target = sanitizeReferenceTarget(
            targets[toId] || { id: toId, path: null, exists: false, title: null },
            access,
          );
          return {
            toId,
            exists: target.exists,
            path: target.path,
            title: target.title,
            ...(target.replacedBy ? { replacedBy: target.replacedBy } : {}),
            ...(target.locked ? { locked: true } : {}),
          };
        }),
      });
    }
    if (route === "/api/account/access-password" && req.method === "POST") {
      const existing = database.getAccessPassword(user.id);
      if (existing) {
        limited(req, "access-password-update", 10);
        const valid =
          b.reset === true
            ? verify(b.loginPassword, database.getUser(user.username)?.password)
            : verify(b.currentPassword, existing);
        if (!valid)
          return json(res, 403, {
            error: b.reset === true ? "登录密码错误" : "当前阅读密码错误",
          });
      }
      if (
        typeof b.newPassword !== "string" ||
        b.newPassword.length < 6 ||
        b.newPassword.length > 20
      )
        throw Error("阅读密码须为 6 至 20 位");
      database.setAccessPassword(hash(b.newPassword), user.id);
      return json(res, 200, { ok: true });
    }
    if (route.startsWith("/api/locks/") && req.method === "POST") {
      let key;
      if (typeof b.path === "string" && b.path.startsWith("@trash/")) {
        validateResource(b.path, { internal: true });
        if (
          !config.trash.some(
            (item) =>
              b.path === "@trash/" + item.id ||
              b.path.startsWith("@trash/" + item.id + "/"),
          )
        )
          throw Object.assign(Error("回收记录不存在"), { status: 404 });
        key = b.path;
      } else key = await resources.key(b.path);
      const access = resources.access(token);
      if (route === "/api/locks/unlock") {
        const scopes = access.paths(key);
        if (!scopes.length)
          throw Object.assign(Error("锁不存在"), { status: 404 });
        if (!verify(b.password, database.getAccessPassword(user.id))) {
          limited(req, "reading-password:" + user.id, 10);
          return json(res, 403, { error: "阅读密码错误" });
        }
        // One account password also unlocks all ancestors of the selected resource.
        for (const scope of scopes) database.unlock(token, scope);
        return json(res, 200, { ok: true, expires: Date.now() + 30 * 60000 });
      }
      if (route === "/api/locks/relock") {
        const scopes = access.paths(key);
        database.relock(token, scopes);
        return json(res, 200, { ok: true, scopes });
      }
      if (route === "/api/locks/remove") {
        access.require(key);
        if (!database.getLock(key)) throw Error("该内容没有独立加锁标记");
        database.removeLock(key);
        return json(res, 200, { ok: true });
      }
      if (route === "/api/locks/set") {
        if (key.startsWith("@trash/")) throw Error("请恢复内容后再设置密码");
        await resources.check(key, token, { tree: true });
        if (!database.getAccessPassword(user.id))
          return json(res, 409, {
            error: "请先为当前账号设置阅读密码",
            code: "ACCESS_PASSWORD_REQUIRED",
          });
        if (b.password !== undefined)
          throw Error("加锁仅设置标记，阅读密码请在账号设置中管理");
        // Refresh references before hiding the subtree, including externally edited notes.
        await resources.indexAll();
        database.setLock(key, user.id);
        config.shares = config.shares.filter(
          (share) => !within(share.path, key),
        );
        await save();
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: "接口不存在" });
    }
    if (route === "/api/versions/snapshot" && req.method === "POST") {
      await resources.snapshot(b, token);
      return json(res, 200, { ok: true });
    }
    if (route === "/api/versions/restore" && req.method === "POST")
      return json(res, 200, await resources.restore(b, token));
    if (route === "/api/account/password" && req.method === "POST") {
      limited(req, "change-password", 10);
      // gateway 模式下哨兵用户首次设密码：跳过 currentPassword 校验
      // （哨兵密码是系统占位，用户不可能知道；要求输入会让他们陷入"没密码也设不了密码"的死循环）
      const allowSkip = socketPath && database.isGatewayAutoUser();
      if (b.remove === true) {
        // 取消登录密码仅在网关模式有意义：本地模式必须有密码才能登录，移除会导致无法进入。
        if (!socketPath) return json(res, 400, { error: "当前部署模式不支持取消登录密码" });
        if (allowSkip) return json(res, 400, { error: "当前未设置登录密码" });
        if (!verify(b.currentPassword, database.getUser()?.password))
          return json(res, 400, { error: "当前密码错误" });
        database.resetToGatewayAuto();
        res.setHeader(
          "Set-Cookie",
          `notespace=; HttpOnly; SameSite=Strict; Path=${basePath ? basePath + "/" : "/"}; Max-Age=0`,
        );
        return json(res, 200, { ok: true });
      }
      if (!allowSkip && !verify(b.currentPassword, database.getUser()?.password))
        return json(res, 400, { error: "当前密码错误" });
      if (
        typeof b.newPassword !== "string" ||
        b.newPassword.length < 6 ||
        b.newPassword.length > 20
      )
        throw Error("新登录密码须为 6 至 20 位");
      database.changePassword(hash(b.newPassword));
      res.setHeader(
        "Set-Cookie",
        `notespace=; HttpOnly; SameSite=Strict; Path=${basePath ? basePath + "/" : "/"}; Max-Age=0`,
      );
      return json(res, 200, { ok: true });
    }
    if (route === "/api/note" && req.method === "PUT") {
      b.content = storedContent(b.content);
      return json(res, 200, await resources.writeNote(b, token));
    }
    if (route === "/api/folder" && req.method === "POST") {
      const key = await resources.key(b.path, { keepLeaf: true });
      resources.access(token).require(key);
      await fs.mkdir(await safePath(notes, key), { recursive: true });
    } else if (route === "/api/move" && req.method === "POST") {
      await resources.move(b, token);
    } else if (route === "/api/delete" && req.method === "POST") {
      await resources.remove(b.path, token);
    } else if (route === "/api/restore" && req.method === "POST") {
      await resources.recycle(b, token);
    } else if (route === "/api/purge" && req.method === "POST") {
      await resources.recycle(b, token, true);
    } else if (route === "/api/favorite" && req.method === "POST") {
      const { key } = await resources.check(b.path, token, { note: true });
      config.favorites = config.favorites.includes(key)
        ? config.favorites.filter((path) => path !== key)
        : [...config.favorites, key];
      await save();
    } else if (route === "/api/attachment" && req.method === "POST") {
      const { key } = await resources.check(b.path, token, { note: true });
      if (
        (!binaryUpload && typeof b.data !== "string") ||
        typeof b.name !== "string" ||
        !b.name ||
        b.name.length > 255 ||
        /[\r\n\0]/.test(b.name)
      )
        throw Error("无效附件");
      const ext =
          path
            .extname(b.name)
            .slice(1)
            .replace(/[^a-z0-9]/gi, "")
            .slice(0, 12)
            .toLowerCase() || "bin",
        name = randomUUID() + "." + ext;
      let size;
      if (binaryUpload) {
        size = await receiveAttachment(req, path.join(assets, name));
      } else {
        const data = Buffer.from(b.data, "base64");
        if (data.length > MAX_ATTACHMENT_SIZE) throw Error("附件不能超过 500MB");
        await atomic(path.join(assets, name), data);
        size = data.length;
      }
      const record = {
        url: "/api/attachments/" + name,
        name: b.name,
        size,
        created: Date.now(),
      };
      config.attachments.push(record);
      await save();
      database.ownUpload(record.url, token, key);
      return json(res, 200, { ...record, url: clientUrl(record.url) });
    } else if (route === "/api/share" && req.method === "POST") {
      if (
        b.password !== undefined &&
        (typeof b.password !== "string" || b.password.length > 128)
      )
        throw Error("分享密码不能超过 128 位");
      const { key } = await resources.check(b.path, token, { note: true });
      if (resources.access(token).protected(key))
        throw Error("加锁内容不能分享，请先取消笔记及上级文件夹的访问密码");
      const hours = Number(b.hours);
      if (b.hours === null || b.hours === undefined || b.hours === "" || !Number.isInteger(hours) || hours < 0 || hours > 8760)
        throw Error("有效期须为 0 至 8760 的整数小时，0 表示长期有效");
      const share = {
        // The note's permanent share ID is independent of active share settings.
        // Revocation, expiration and password changes never replace this ID.
        token: database.shareToken(key),
        path: key,
        expires: hours === 0 ? 0 : Date.now() + hours * 3600000,
        ...(b.password ? { password: hash(b.password), passwordSecret: shareSecrets.encrypt(b.password) } : {}),
      };
      // Replace rather than append; also collapse older duplicate shares.
      config.shares = config.shares.filter((item) => item.path !== key);
      config.shares.push(share);
      await save();
      return json(res, 200, { token: share.token });
    } else if (route === "/api/revoke" && req.method === "POST") {
      config.shares = config.shares.filter((s) => s.token !== b.token);
      await save();
    } else if (route === "/api/backup" && req.method === "POST") {
      resources.access(token).require("", { tree: true });
      const id = new Date().toISOString().replace(/[:.]/g, "-"),
        to = path.join(root, "backups", id);
      await fs.mkdir(to, { recursive: true });
      for (const dir of ["notes", "attachments", "trash"])
        await fs.cp(path.join(root, dir), path.join(to, dir), {
          recursive: true,
          dereference: false,
        });
      await fs.mkdir(path.join(to, ".notespace"), { recursive: true });
      // SQLite online backup includes committed WAL data in a consistent database snapshot.
      await database.backupTo(path.join(to, ".notespace", "notespace.sqlite"));
      await fs.copyFile(shareSecrets.file, path.join(to, ".notespace", "share-password.key"));
      try {
        await fs.copyFile(aiSecrets.file, path.join(to, ".notespace", "ai-secrets.key"));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      return json(res, 200, { path: to });
    } else if (!(route === "/api/folder" && req.method === "POST"))
      return json(res, 404, { error: "接口不存在" });
    return json(res, 200, { ok: true });
  }
  const relative = decodeURIComponent(route).replace(/^\/+/, ""),
    target = await safePath(publicDir, relative || "index.html"),
    cache = relative.startsWith("assets/")
      ? "public, max-age=31536000, immutable"
      : undefined;
  try {
    return await file(res, target, mime(target), undefined, cache, req);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    if (path.extname(relative)) return json(res, 404, { error: "文件不存在" });
    return file(
      res,
      path.join(publicDir, "index.html"),
      "text/html; charset=utf-8",
      undefined,
      undefined,
      req,
    );
  }
}
function mime(name) {
  return (
    {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript",
      ".css": "text/css",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".ico": "image/x-icon",
      ".svg": "image/svg+xml",
      ".mp3": "audio/mpeg",
      ".wav": "audio/wav",
      ".ogg": "audio/ogg",
      ".oga": "audio/ogg",
      ".m4a": "audio/mp4",
      ".aac": "audio/aac",
      ".flac": "audio/flac",
      ".opus": "audio/opus",
      ".mp4": "video/mp4",
      ".webm": "video/webm",
      ".mov": "video/quicktime",
      ".ogv": "video/ogg",
      ".m4v": "video/x-m4v",
      ".pdf": "application/pdf",
      ".txt": "text/plain; charset=utf-8",
      ".md": "text/markdown; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".csv": "text/csv; charset=utf-8",
      ".zip": "application/zip",
    }[path.extname(name)] || "application/octet-stream"
  );
}
function createServer(publicOnly = false) {
  return http.createServer((req, res) => {
  const run = () =>
    Promise.resolve(initialization)
      .then(() => handle(req, res, publicOnly))
      .catch((e) => {
        if (!res.headersSent)
          json(res, e.status || (e.code === "ENOENT" ? 404 : 400), {
            error: e.code === "ENOENT" ? "内容不存在" : e.message,
            ...(e.code === "LOCKED"
              ? { code: "LOCKED", lockPath: e.lockPath }
              : {}),
          });
        else res.end();
      });
  // SSE 聊天不能被全局串行队列阻塞，其余请求继续排队。
  const chatPath = basePath ? basePath + "/api/ai/chat" : "/api/ai/chat";
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (req.method === "POST" && pathname === chatPath) {
    run();
    return;
  }
  queue = queue.then(run, run);
  });
}
const server = createServer();
const publicServer = publicSocketPath ? createServer(true) : null;
function closeServers(done) {
  let remaining = publicServer ? 2 : 1;
  const closed = () => { if (--remaining === 0) done(); };
  server.close(closed);
  publicServer?.close(closed);
}
server.requestTimeout = 30 * 60 * 1000;
const port = Number(process.env.PORT || 3210);
const host = process.env.HOST || "127.0.0.1";
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`NoteSpace 启动失败：${host}:${port} 已被其他进程占用。`);
    console.error(
      "若已有 NoteSpace 实例，请直接访问其地址，或停止旧服务后重启。若端口被其他应用占用，可使用其他端口：",
    );
    console.error(`$env:PORT = '${port + 1}'; npm start`);
  } else console.error(`NoteSpace 启动失败：${error.message}`);
  process.exitCode = 1;
});
const onListening = () => {
  // Open SQLite only after acquiring the socket/port, so a second instance cannot touch it.
  initialization = (async () => {
    if (socketPath && process.platform !== "win32") await fs.chmod(socketPath, 0o660);
    await workspaces.initialize();
    if (publicServer) {
      await fs.rm(publicSocketPath, { force: true });
      await new Promise((resolve, reject) => {
        publicServer.once("error", reject);
        publicServer.listen(publicSocketPath, resolve);
      });
      if (process.platform !== "win32") await fs.chmod(publicSocketPath, 0o660);
    }
    const address = server.address();
    const listenTarget = socketPath || `${typeof address === "object" ? address.port : port}`;
    console.log(`NoteSpace listening on ${listenTarget}; base: ${basePath || "/"}; data: ${dataRoot}`);
  })();
  initialization.catch((error) => {
    console.error("NoteSpace 数据初始化失败：" + error.message);
    process.exitCode = 1;
    closeServers(() => {
      workspaces.close();
      if (socketPath) fs.rm(socketPath, { force: true }).catch(() => {});
      if (publicSocketPath) fs.rm(publicSocketPath, { force: true }).catch(() => {});
    });
  });
};
if (socketPath) {
  await fs.rm(socketPath, { force: true });
  server.listen(socketPath, onListening);
} else server.listen(port, host, onListening);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    closeServers(() => {
      workspaces.close();
      if (socketPath) fs.rm(socketPath, { force: true }).catch(() => {});
      if (publicSocketPath) fs.rm(publicSocketPath, { force: true }).catch(() => {});
      process.exit(0);
    });
  });
process.on("exit", () => workspaces.close());
