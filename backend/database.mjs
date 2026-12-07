import { DatabaseSync, backup } from "node:sqlite";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { within } from "./access.mjs";

const tokenHash = (token) => createHash("sha256").update(token).digest("hex");
const passwordFrom = (row) =>
  row?.password_hash
    ? { salt: row.password_salt, hash: row.password_hash }
    : undefined;
const titleOf = (key) =>
  typeof key === "string" && key
    ? key.split("/").at(-1).replace(/\.md$/i, "")
    : "";
const parseJson = (value, fallback) => {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};
const jsonList = (value) => {
  const parsed = parseJson(value, []);
  return Array.isArray(parsed) ? parsed : [];
};
const decodeSetting = (value) => {
  if (value === null || value === undefined) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};
const requireObject = (value, label) => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error(`${label}格式不正确`);
  return value;
};
const requireId = (value, label = "ID") => {
  if (typeof value !== "string" || !value.trim() || value.length > 128)
    throw Error(`${label}无效`);
  return value;
};
const requireText = (value, label, max = 2048) => {
  if (typeof value !== "string" || !value.trim()) throw Error(`${label}不能为空`);
  if (value.length > max) throw Error(`${label}过长`);
  return value;
};
const optionalText = (value, label, max = 4096) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw Error(`${label}格式不正确`);
  if (value.length > max) throw Error(`${label}过长`);
  return value;
};
const stringList = (value, label, max = 512) => {
  const parsed = typeof value === "string" ? parseJson(value, null) : value;
  if (!Array.isArray(parsed)) throw Error(`${label}格式不正确`);
  if (parsed.length > 1000) throw Error(`${label}过多`);
  return parsed.map((item) => {
    if (typeof item !== "string" || item.length > max)
      throw Error(`${label}格式不正确`);
    return item;
  });
};
const optionalInteger = (value, label) => {
  if (value === undefined || value === null) return null;
  const num = Number(value);
  if (!Number.isFinite(num)) throw Error(`${label}必须为数字`);
  return Math.trunc(num);
};
const flagValue = (value, existing, fallback) =>
  value === undefined
    ? existing === undefined || existing === null
      ? fallback
      : existing
    : value
      ? 1
      : 0;
const RESOURCE_TABLES = {
  locks: "path",
  note_versions: "path",
  note_share_ids: "path",
  note_metadata: "path",
  attachment_refs: "resource",
  upload_owners: "resource",
  note_ids: "path",
  note_references: "from_note_path",
  kb_notes: "note_path",
};
const providerFromRow = (row) =>
  row
    ? {
        id: row.id,
        name: row.name,
        kind: row.kind,
        baseUrl: row.base_url,
        apiKeySecret: row.api_key_secret,
        models: jsonList(row.models),
        enabled: !!row.enabled,
        vision: !!row.vision,
        tools: !!row.tools,
        created: row.created,
        updated: row.updated,
      }
    : null;
const skillFromRow = (row) =>
  row
    ? {
        id: row.id,
        name: row.name,
        description: row.description,
        source: row.source,
        enabled: !!row.enabled,
        tools: jsonList(row.tools),
        content: row.content,
        created: row.created,
        updated: row.updated,
      }
    : null;
const mcpServerFromRow = (row) =>
  row
    ? {
        id: row.id,
        name: row.name,
        transport: row.transport,
        url: row.url,
        command: row.command,
        args: jsonList(row.args),
        headersSecret: row.headers_secret,
        envSecret: row.env_secret,
        enabled: !!row.enabled,
        created: row.created,
        updated: row.updated,
      }
    : null;
const mcpTokenFromRow = (row) =>
  row
    ? {
        id: row.id,
        name: row.name,
        kbIds: row.kb_ids ? jsonList(row.kb_ids) : null,
        created: row.created,
        lastUsed: row.last_used,
        revoked: !!row.revoked,
      }
    : null;
const kbFromRow = (row) =>
  row
    ? {
        id: row.id,
        slug: row.slug,
        name: row.name,
        description: row.description,
        published: !!row.published,
        created: row.created,
        updated: row.updated,
        ...(row.note_count === undefined ? {} : { noteCount: row.note_count }),
      }
    : null;
const kbNoteFromRow = (row) =>
  row
    ? {
        kbId: row.kb_id,
        noteId: row.note_id,
        notePath: row.note_path,
        status: row.status,
        versionLabel: row.version_label,
        validUntil: row.valid_until,
        replacesNoteId: row.replaces_note_id,
        replacedByNoteId: row.replaced_by_note_id,
        addedAt: row.added_at,
        updatedAt: row.updated_at,
      }
    : null;
const conversationFromRow = (row) =>
  row
    ? {
        id: row.id,
        notePath: row.note_path,
        title: row.title,
        // 旧会话没有来源标记时按手动标题处理，避免被 AI 标题覆盖。
        titleSource: row.title_source || "manual",
        created: row.created,
        updated: row.updated,
        summary: row.summary || "",
        summaryMessageId: row.summary_message_id || null,
        summaryUpdated: row.summary_updated || null,
        specState: row.spec_state ? parseJson(row.spec_state, null) : null,
      }
    : null;
const messageFromRow = (row) =>
  row
    ? {
        id: row.id,
        conversationId: row.conversation_id,
        role: row.role,
        content: row.content,
        reasoning: row.reasoning || "",
        toolCalls: row.tool_calls ? parseJson(row.tool_calls, null) : null,
        parts: row.parts ? parseJson(row.parts, null) : null,
        created: row.created,
      }
    : null;
const memoryFromRow = (row) =>
  row
    ? {
        id: row.id,
        userId: row.user_id,
        kind: row.kind,
        content: row.content,
        tags: jsonList(row.tags),
        confidence: Number(row.confidence) || 0,
        sourceConversationId: row.source_conversation_id || null,
        created: row.created,
        updated: row.updated,
        lastUsed: row.last_used || null,
        disabled: !!row.disabled,
      }
    : null;
const MEMORY_KINDS = new Set(["preference", "habit", "fact"]);
const memoryFingerprint = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
export class NoteDatabase {
  constructor(file) {
    this.file = file;
    this.connection = new DatabaseSync(file, { timeout: 5000 });
    this.connection
      .exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL) STRICT;
   CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
   CREATE TABLE IF NOT EXISTS shares (token TEXT PRIMARY KEY, path TEXT NOT NULL, expires INTEGER NOT NULL, password_salt TEXT, password_hash TEXT) STRICT;
   CREATE INDEX IF NOT EXISTS shares_expiry ON shares(expires);
   CREATE TABLE IF NOT EXISTS note_share_ids (path TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE) STRICT;
   CREATE TABLE IF NOT EXISTS note_metadata (path TEXT PRIMARY KEY, created INTEGER NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS favorites (path TEXT PRIMARY KEY) STRICT;
   CREATE TABLE IF NOT EXISTS trash (id TEXT PRIMARY KEY, path TEXT NOT NULL, deleted INTEGER NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS attachments (url TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS note_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL, content TEXT NOT NULL, created INTEGER NOT NULL, reason TEXT NOT NULL) STRICT;
   CREATE INDEX IF NOT EXISTS versions_path ON note_versions(path,id DESC);
   CREATE TABLE IF NOT EXISTS attachment_refs (url TEXT NOT NULL, resource TEXT NOT NULL, PRIMARY KEY(url,resource)) STRICT;
   CREATE TABLE IF NOT EXISTS upload_owners (url TEXT PRIMARY KEY, token_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE, resource TEXT NOT NULL, expires INTEGER NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS access_passwords (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, password_salt TEXT NOT NULL, password_hash TEXT NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS note_ids (note_id TEXT PRIMARY KEY, path TEXT UNIQUE NOT NULL, created INTEGER NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS note_references (id INTEGER PRIMARY KEY AUTOINCREMENT, from_note_id TEXT NOT NULL, from_note_path TEXT NOT NULL, to_note_id TEXT NOT NULL, anchor TEXT, label TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
   CREATE INDEX IF NOT EXISTS note_references_from ON note_references(from_note_id);
   CREATE INDEX IF NOT EXISTS note_references_to ON note_references(to_note_id);
   CREATE TABLE IF NOT EXISTS ai_providers (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, base_url TEXT NOT NULL, api_key_secret TEXT, models TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, vision INTEGER NOT NULL DEFAULT 0, tools INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS ai_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS ai_conversations (id TEXT PRIMARY KEY, note_path TEXT, title TEXT, title_source TEXT, created INTEGER, updated INTEGER, spec_state TEXT) STRICT;
   CREATE INDEX IF NOT EXISTS ai_conversations_note ON ai_conversations(note_path);
   CREATE TABLE IF NOT EXISTS ai_messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, reasoning TEXT, tool_calls TEXT, parts TEXT, created INTEGER) STRICT;
   CREATE INDEX IF NOT EXISTS ai_messages_conversation ON ai_messages(conversation_id);
   CREATE TABLE IF NOT EXISTS ai_memories (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, kind TEXT NOT NULL, content TEXT NOT NULL, tags TEXT, confidence REAL NOT NULL DEFAULT 0.5, fingerprint TEXT NOT NULL, source_conversation_id TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, last_used INTEGER, disabled INTEGER NOT NULL DEFAULT 0) STRICT;
   CREATE UNIQUE INDEX IF NOT EXISTS ai_memories_owner_fingerprint ON ai_memories(user_id,fingerprint);
   CREATE INDEX IF NOT EXISTS ai_memories_owner_updated ON ai_memories(user_id,disabled,updated);
   CREATE TABLE IF NOT EXISTS skills (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT, source TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, tools TEXT, content TEXT NOT NULL, created INTEGER, updated INTEGER) STRICT;
   CREATE TABLE IF NOT EXISTS mcp_servers (id TEXT PRIMARY KEY, name TEXT NOT NULL, transport TEXT NOT NULL, url TEXT, command TEXT, args TEXT, headers_secret TEXT, env_secret TEXT, enabled INTEGER NOT NULL DEFAULT 1, created INTEGER, updated INTEGER) STRICT;
   CREATE TABLE IF NOT EXISTS mcp_tokens (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, kb_ids TEXT, created INTEGER, last_used INTEGER, revoked INTEGER NOT NULL DEFAULT 0) STRICT;
   CREATE TABLE IF NOT EXISTS knowledge_bases (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT, published INTEGER NOT NULL DEFAULT 1, created INTEGER, updated INTEGER) STRICT;
   CREATE TABLE IF NOT EXISTS kb_notes (kb_id TEXT NOT NULL, note_id TEXT NOT NULL, note_path TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', version_label TEXT, valid_until INTEGER, replaces_note_id TEXT, replaced_by_note_id TEXT, added_at INTEGER, updated_at INTEGER, PRIMARY KEY(kb_id,note_id)) STRICT;
   CREATE INDEX IF NOT EXISTS kb_notes_note ON kb_notes(note_id);`);
    if (!this.connection.prepare("PRAGMA table_info(shares)").all().some((column) => column.name === "password_secret"))
      this.connection.exec("ALTER TABLE shares ADD COLUMN password_secret TEXT");
    // Older databases need the reasoning column added without dropping chat history.
    if (!this.connection.prepare("PRAGMA table_info(ai_messages)").all().some((column) => column.name === "reasoning"))
      this.connection.exec("ALTER TABLE ai_messages ADD COLUMN reasoning TEXT");
    // Older databases also need ordered message fragments without losing history.
    if (!this.connection.prepare("PRAGMA table_info(ai_messages)").all().some((column) => column.name === "parts"))
      this.connection.exec("ALTER TABLE ai_messages ADD COLUMN parts TEXT");
    // Conversation summaries are additive: old conversations keep their messages.
    const conversationColumns = this.connection
      .prepare("PRAGMA table_info(ai_conversations)")
      .all()
      .map((column) => column.name);
    for (const [name, type] of [
      ["summary", "TEXT"],
      ["summary_message_id", "TEXT"],
      ["summary_updated", "INTEGER"],
      ["spec_state", "TEXT"],
      ["title_source", "TEXT"],
    ])
      if (!conversationColumns.includes(name))
        this.connection.exec(`ALTER TABLE ai_conversations ADD COLUMN ${name} ${type}`);
    // 旧知识库默认保持 MCP 可访问；新建知识库由 saveKb 显式写入未发布。
    if (
      !this.connection
        .prepare("PRAGMA table_info(knowledge_bases)")
        .all()
        .some((column) => column.name === "published")
    )
      this.connection.exec(
        "ALTER TABLE knowledge_bases ADD COLUMN published INTEGER NOT NULL DEFAULT 1",
      );
    // Preserve the first existing link for each note when introducing stable IDs.
    this.connection.exec(`INSERT OR IGNORE INTO note_share_ids(path,token)
      SELECT s.path,s.token FROM shares s
      WHERE s.rowid=(SELECT MIN(other.rowid) FROM shares other WHERE other.path=s.path)`);
    // Replace per-resource secrets with account-owned lock flags; preserve only paths.
    if (
      this.connection
        .prepare("PRAGMA table_info(locks)")
        .all()
        .some((column) => column.name === "password_hash")
    ) {
      this.transaction(() =>
        this.connection.exec(`DROP TABLE IF EXISTS lock_grants;
        ALTER TABLE locks RENAME TO old_resource_locks;
        CREATE TABLE locks (path TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE) STRICT;
        INSERT INTO locks SELECT path,1 FROM old_resource_locks WHERE EXISTS(SELECT 1 FROM users WHERE id=1);
        DROP TABLE old_resource_locks;`),
      );
    }
    this.connection
      .exec(`CREATE TABLE IF NOT EXISTS locks (path TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE) STRICT;
      CREATE TABLE IF NOT EXISTS lock_grants (token_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE, path TEXT NOT NULL REFERENCES locks(path) ON UPDATE CASCADE ON DELETE CASCADE, expires INTEGER NOT NULL, PRIMARY KEY(token_hash,path)) STRICT;
      PRAGMA user_version=4;`);
  }
  transaction(fn) {
    this.connection.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.connection.exec("COMMIT");
      return value;
    } catch (error) {
      this.connection.exec("ROLLBACK");
      throw error;
    }
  }
  getUser(username) {
    const row =
      username === undefined
        ? this.connection.prepare("SELECT * FROM users WHERE id=1").get()
        : this.connection
            .prepare("SELECT * FROM users WHERE username=? COLLATE NOCASE")
            .get(username);
    return row
      ? { id: row.id, username: row.username, password: passwordFrom(row) }
      : null;
  }
  createUser(username, password) {
    this.connection
      .prepare(
        "INSERT INTO users (id,username,password_salt,password_hash,created) VALUES (1,?,?,?,?)",
      )
      .run(username, password.salt, password.hash, Date.now());
  }
  // gateway 模式首次打开 workspace 时自动注入哨兵用户，
  // 让每个 NAS uid 的 workspace 在 database 里都有一行 users 记录，
  // 后续 session 创建 / 状态查询都能正常工作。幂等（有则跳过）。
  // 哨兵 password_salt="" 用于后续 isGatewayAutoUser 检测。
  ensureGatewayUser(uid) {
    const existing = this.connection
      .prepare("SELECT id FROM users WHERE id=1").get();
    if (existing) return false;
    const salt = "";
    const hash = scryptSync("__gateway_auto__", "", 64).toString("hex");
    this.connection
      .prepare(
        "INSERT INTO users (id,username,password_salt,password_hash,created) VALUES (1,?,?,?,?)",
      )
      .run(`nas-${uid}`, salt, hash, Date.now());
    return true;
  }
  // 当前 workspace 的 users 记录是否是 gateway 自动注入的哨兵用户
  // （password_salt 为空字符串——真实密码的 salt 是 randomBytes(16).toString("hex")）
  isGatewayAutoUser() {
    const row = this.connection
      .prepare("SELECT password_salt FROM users WHERE id=1").get();
    return row?.password_salt === "";
  }
  changePassword(password) {
    this.transaction(() => {
      this.connection
        .prepare("UPDATE users SET password_salt=?,password_hash=? WHERE id=1")
        .run(password.salt, password.hash);
      this.connection.exec("DELETE FROM sessions");
    });
  }
  // 取消登录密码：将当前 workspace 的账号还原为 gateway 自动注入的哨兵状态
  // （password_salt=""），身份重新完全由网关（NAS 登录）保证，本地不再保留
  // 可校验的登录密码。仅在网关模式下有意义。
  resetToGatewayAuto() {
    this.transaction(() => {
      this.connection
        .prepare("UPDATE users SET password_salt=?,password_hash=? WHERE id=1")
        .run("", scryptSync("__gateway_auto__", "", 64).toString("hex"));
      this.connection.exec("DELETE FROM sessions");
    });
  }
  createSession(token, expires) {
    this.connection
      .prepare("DELETE FROM sessions WHERE expires<=?")
      .run(Date.now());
    this.connection
      .prepare(
        "INSERT INTO sessions(token_hash,user_id,expires) VALUES (?,1,?)",
      )
      .run(tokenHash(token), expires);
  }
  session(token) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
    return (
      this.connection
        .prepare(
          "SELECT u.username,u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?",
        )
        .get(tokenHash(token), Date.now()) || null
    );
  }
  revokeSession(token) {
    this.connection
      .prepare("DELETE FROM sessions WHERE token_hash=?")
      .run(tokenHash(token));
  }
  noteCreated(path, observed) {
    const row = this.connection.prepare("SELECT created FROM note_metadata WHERE path=?").get(path);
    if (row) return row.created;
    const created = Math.trunc(Number.isFinite(observed) && observed > 0 ? observed : Date.now());
    this.connection.prepare("INSERT INTO note_metadata(path,created) VALUES(?,?)").run(path, created);
    return created;
  }
  // 每篇笔记分配一个在重命名/移动/回收站恢复后保持不变的稳定 ID。
  noteId(path) {
    if (typeof path !== "string" || !path) throw Error("无效路径");
    const existing = this.connection
      .prepare("SELECT note_id FROM note_ids WHERE path=?")
      .get(path);
    if (existing) return existing.note_id;
    const noteId = "n_" + randomUUID();
    this.connection
      .prepare("INSERT INTO note_ids(note_id,path,created) VALUES(?,?,?)")
      .run(noteId, path, Date.now());
    return noteId;
  }
  // 回收站中的笔记不可跳转，返回 null。
  notePath(noteId) {
    if (typeof noteId !== "string" || !noteId) return null;
    const row = this.connection
      .prepare("SELECT path FROM note_ids WHERE note_id=?")
      .get(noteId);
    if (!row || row.path.startsWith("@trash/")) return null;
    return row.path;
  }
  ensureNoteIds(paths) {
    const ids = new Map();
    if (!Array.isArray(paths) || !paths.length) return ids;
    this.transaction(() => {
      for (const item of paths) {
        const path = typeof item === "string" ? item : item?.path;
        if (typeof path !== "string" || !path) continue;
        ids.set(path, this.noteId(path));
      }
    });
    return ids;
  }
  // 解析 Markdown 中的 #notespace-note/<id> 或旧 notespace://note/<id> 引用，重建该来源笔记的索引。
  indexNoteReferences(fromNoteId, fromNotePath, content) {
    if (typeof fromNoteId !== "string" || !fromNoteId) return;
    if (typeof fromNotePath !== "string" || !fromNotePath) return;
    const text = typeof content === "string" ? content : "";
    const pattern =
      /\[([^\]]*)\]\((?:notespace:\/\/note\/|#notespace-note\/)([A-Za-z0-9_-]+)(?:\?([^)\s]*))?\)/g;
    const rows = [];
    for (const match of text.matchAll(pattern)) {
      const query = match[3] || "";
      const anchor = query ? new URLSearchParams(query).get("a") || "" : "";
      rows.push({ toNoteId: match[2], label: match[1] || "", anchor });
    }
    const created = Date.now();
    this.transaction(() => {
      this.connection
        .prepare("DELETE FROM note_references WHERE from_note_id=?")
        .run(fromNoteId);
      const insert = this.connection.prepare(
        "INSERT INTO note_references(from_note_id,from_note_path,to_note_id,anchor,label,created) VALUES(?,?,?,?,?,?)",
      );
      for (const row of rows)
        insert.run(fromNoteId, fromNotePath, row.toNoteId, row.anchor || null, row.label, created);
    });
  }
  referenceList(fromNoteId) {
    if (typeof fromNoteId !== "string" || !fromNoteId) return [];
    return this.connection
      .prepare("SELECT * FROM note_references WHERE from_note_id=? ORDER BY id")
      .all(fromNoteId)
      .map((row) => ({
        id: row.id,
        fromNoteId: row.from_note_id,
        fromNotePath: row.from_note_path,
        toNoteId: row.to_note_id,
        anchor: row.anchor || "",
        label: row.label,
        created: row.created,
      }));
  }
  backlinks(toNoteId) {
    if (typeof toNoteId !== "string" || !toNoteId) return [];
    return this.connection
      .prepare("SELECT * FROM note_references WHERE to_note_id=? ORDER BY id")
      .all(toNoteId)
      .map((row) => {
        const trashed = row.from_note_path.startsWith("@trash/");
        return {
          id: row.id,
          fromNoteId: row.from_note_id,
          fromNotePath: trashed ? null : row.from_note_path,
          fromTitle: trashed ? null : titleOf(row.from_note_path),
          anchor: row.anchor || "",
          label: row.label,
          created: row.created,
        };
      });
  }
  referenceTargets(ids) {
    const result = {};
    if (!Array.isArray(ids) || !ids.length) return result;
    const query = this.connection.prepare(
      "SELECT n.path, k.replaced_by_note_id AS replaced_by FROM note_ids n LEFT JOIN kb_notes k ON k.note_id=n.note_id AND k.replaced_by_note_id IS NOT NULL WHERE n.note_id=?",
    );
    const replacement = this.connection.prepare(
      "SELECT path FROM note_ids WHERE note_id=?",
    );
    for (const id of new Set(ids)) {
      if (typeof id !== "string" || !id) {
        result[id] = { id, path: null, exists: false, title: null };
        continue;
      }
      const row = query.get(id);
      if (!row) {
        result[id] = { id, path: null, exists: false, title: null };
        continue;
      }
      const trashed = row.path.startsWith("@trash/");
      const target = {
        id,
        path: trashed ? null : row.path,
        exists: !trashed,
        title: trashed ? null : titleOf(row.path),
      };
      if (row.replaced_by) {
        const next = replacement.get(row.replaced_by);
        const nextTrashed = !next || next.path.startsWith("@trash/");
        target.replacedBy = {
          id: row.replaced_by,
          path: nextTrashed ? null : next.path,
          title: nextTrashed ? null : titleOf(next.path),
        };
      }
      result[id] = target;
    }
    return result;
  }
  // 清理被外部删除的笔记 ID，回收站记录（@trash/...）保持不动。
  // 引用与知识库关系保留，便于恢复外部误删的笔记后重新关联。
  pruneNoteIds(validPaths) {
    const valid = new Set(Array.isArray(validPaths) ? validPaths : []);
    const stale = this.connection
      .prepare("SELECT note_id,path FROM note_ids")
      .all()
      .filter((row) => !row.path.startsWith("@trash/") && !valid.has(row.path));
    if (!stale.length) return 0;
    const remove = this.connection.prepare(
      "DELETE FROM note_ids WHERE note_id=?",
    );
    this.transaction(() => {
      for (const row of stale) remove.run(row.note_id);
    });
    return stale.length;
  }
  shareToken(path) {
    const existing = this.connection.prepare("SELECT token FROM note_share_ids WHERE path=?").get(path);
    if (existing) return existing.token;
    const token = randomBytes(24).toString("hex");
    this.connection.prepare("INSERT INTO note_share_ids(path,token) VALUES(?,?)").run(path, token);
    return token;
  }
  findShare(token) {
    const row = this.connection
      .prepare("SELECT * FROM shares WHERE token=? AND (expires=0 OR expires>?)")
      .get(token, Date.now());
    return row
      ? {
          token: row.token,
          path: row.path,
          expires: row.expires,
          password: passwordFrom(row),
        }
      : null;
  }
  loadState() {
    return {
      favorites: this.connection
        .prepare("SELECT path FROM favorites ORDER BY rowid")
        .all()
        .map((row) => row.path),
      trash: this.connection
        .prepare("SELECT * FROM trash ORDER BY deleted DESC")
        .all(),
      attachments: this.connection
        .prepare("SELECT * FROM attachments ORDER BY created")
        .all(),
      shares: this.connection
        .prepare("SELECT * FROM shares ORDER BY rowid")
        .all()
        .map((row) => ({
          token: row.token,
          path: row.path,
          expires: row.expires,
          ...(row.password_secret ? { passwordSecret: row.password_secret } : {}),
          ...(row.password_hash ? { password: passwordFrom(row) } : {}),
        })),
    };
  }
  replaceState(state) {
    this.connection.exec(
      "DELETE FROM favorites; DELETE FROM trash; DELETE FROM attachments; DELETE FROM shares;",
    );
    const favorite = this.connection.prepare(
      "INSERT OR IGNORE INTO favorites(path) VALUES (?)",
    );
    for (const item of state.favorites || []) favorite.run(item);
    const trash = this.connection.prepare(
      "INSERT INTO trash(id,path,deleted) VALUES (?,?,?)",
    );
    for (const item of state.trash || [])
      trash.run(item.id, item.path, Math.trunc(item.deleted));
    const attachment = this.connection.prepare(
      "INSERT OR REPLACE INTO attachments(url,name,size,created) VALUES (?,?,?,?)",
    );
    for (const item of state.attachments || [])
      attachment.run(
        item.url,
        item.name,
        Math.trunc(item.size || 0),
        Math.trunc(item.created || Date.now()),
      );
    const share = this.connection.prepare(
      "INSERT INTO shares(token,path,expires,password_salt,password_hash,password_secret) VALUES (?,?,?,?,?,?)",
    );
    for (const item of state.shares || [])
      share.run(
        item.token,
        item.path,
        Math.trunc(item.expires),
        item.password?.salt ?? null,
        item.password?.hash ?? null,
        item.passwordSecret ?? null,
      );
  }
  saveState(state) {
    this.transaction(() => this.replaceState(state));
  }
  listLocks() {
    return this.connection
      .prepare("SELECT path FROM locks ORDER BY path")
      .all();
  }
  getLock(path) {
    const row = this.connection
      .prepare("SELECT * FROM locks WHERE path=?")
      .get(path);
    return row ? { path: row.path, userId: row.user_id } : null;
  }
  getAccessPassword(userId = 1) {
    return passwordFrom(
      this.connection
        .prepare("SELECT * FROM access_passwords WHERE user_id=?")
        .get(userId),
    );
  }
  setAccessPassword(password, userId = 1) {
    this.transaction(() => {
      this.connection
        .prepare(
          "INSERT INTO access_passwords(user_id,password_salt,password_hash) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET password_salt=excluded.password_salt,password_hash=excluded.password_hash",
        )
        .run(userId, password.salt, password.hash);
      this.connection
        .prepare(
          "DELETE FROM lock_grants WHERE token_hash IN (SELECT token_hash FROM sessions WHERE user_id=?)",
        )
        .run(userId);
    });
  }
  setLock(path, userId = 1) {
    this.transaction(() => {
      this.connection.prepare("DELETE FROM lock_grants WHERE path=?").run(path);
      this.connection
        .prepare(
          "INSERT INTO locks(path,user_id) VALUES (?,?) ON CONFLICT(path) DO UPDATE SET user_id=excluded.user_id",
        )
        .run(path, userId);
    });
  }
  removeLock(path) {
    this.connection.prepare("DELETE FROM locks WHERE path=?").run(path);
  }
  grantedLocks(token) {
    if (typeof token !== "string") return [];
    return this.connection
      .prepare("SELECT path FROM lock_grants WHERE token_hash=? AND expires>?")
      .all(tokenHash(token), Date.now())
      .map((row) => row.path);
  }
  unlock(token, path) {
    this.connection
      .prepare(
        "INSERT INTO lock_grants(token_hash,path,expires) VALUES (?,?,?) ON CONFLICT(token_hash,path) DO UPDATE SET expires=excluded.expires",
      )
      .run(tokenHash(token), path, Date.now() + 30 * 60000);
  }
  relock(token, paths) {
    const remove = this.connection.prepare(
      "DELETE FROM lock_grants WHERE token_hash=? AND path=?",
    );
    for (const path of paths) remove.run(tokenHash(token), path);
  }
  addVersion(path, content, reason = "自动保存前", { force = false } = {}) {
    const latest = this.connection
      .prepare(
        "SELECT * FROM note_versions WHERE path=? ORDER BY id DESC LIMIT 1",
      )
      .get(path);
    if (latest?.content === content) return;
    if (
      !force &&
      reason === "自动保存前" &&
      latest?.reason === "自动保存前" &&
      latest.created > Date.now() - 60000
    )
      return;
    this.transaction(() => {
      this.connection
        .prepare(
          "INSERT INTO note_versions(path,content,created,reason) VALUES (?,?,?,?)",
        )
        .run(path, content, Date.now(), reason);
      this.connection
        .prepare(
          "DELETE FROM note_versions WHERE path=? AND id NOT IN (SELECT id FROM note_versions WHERE path=? ORDER BY id DESC LIMIT 50)",
        )
        .run(path, path);
    });
  }
  versions(path) {
    return this.connection
      .prepare(
        "SELECT id,created,reason,length(content) AS characters FROM note_versions WHERE path=? ORDER BY id DESC",
      )
      .all(path);
  }
  version(path, id) {
    return (
      this.connection
        .prepare("SELECT * FROM note_versions WHERE path=? AND id=?")
        .get(path, id) || null
    );
  }
  indexReferences(resource, currentContent) {
    const texts = [
      currentContent,
      ...this.connection
        .prepare("SELECT content FROM note_versions WHERE path=?")
        .all(resource)
        .map((row) => row.content),
    ];
    const urls = new Set(
      texts.flatMap(
        (text) =>
          text.match(/\/api\/attachments\/[a-f0-9-]+\.[a-z0-9]+/gi) || [],
      ),
    );
    this.transaction(() => {
      this.connection
        .prepare("DELETE FROM attachment_refs WHERE resource=?")
        .run(resource);
      const insert = this.connection.prepare(
        "INSERT OR IGNORE INTO attachment_refs(url,resource) VALUES (?,?)",
      );
      for (const url of urls) insert.run(url, resource);
    });
  }
  ownUpload(url, token, resource) {
    this.connection
      .prepare(
        "INSERT INTO upload_owners(url,token_hash,resource,expires) VALUES (?,?,?,?)",
      )
      .run(url, tokenHash(token), resource, Date.now() + 30 * 60000);
  }
  references(url, token) {
    return [
      ...new Set(
        [
          ...this.connection
            .prepare("SELECT resource FROM attachment_refs WHERE url=?")
            .all(url),
          ...(typeof token === "string"
            ? this.connection
                .prepare(
                  "SELECT resource FROM upload_owners WHERE url=? AND token_hash=? AND expires>?",
                )
                .all(url, tokenHash(token), Date.now())
            : []),
        ].map((row) => row.resource),
      ),
    ];
  }
  listAiProviders() {
    return this.connection
      .prepare("SELECT * FROM ai_providers ORDER BY created,id")
      .all()
      .map(providerFromRow);
  }
  getAiProvider(id) {
    if (typeof id !== "string" || !id) return null;
    return providerFromRow(
      this.connection.prepare("SELECT * FROM ai_providers WHERE id=?").get(id),
    );
  }
  saveAiProvider(input) {
    const obj = requireObject(input, "AI 服务商");
    const id = requireId(obj.id);
    const name = requireText(obj.name, "服务商名称", 100);
    const kind = requireText(obj.kind, "服务协议", 40);
    const baseUrl = requireText(obj.baseUrl, "Base URL", 2048);
    const models = stringList(obj.models, "模型列表", 200);
    const existing = this.connection
      .prepare("SELECT * FROM ai_providers WHERE id=?")
      .get(id);
    // 未显式传入密钥时保留原值，避免修改其他字段导致 Key 被清空。
    const apiKeySecret =
      obj.apiKeySecret === undefined
        ? existing?.api_key_secret ?? null
        : optionalText(obj.apiKeySecret, "API Key", 8192);
    const enabled = flagValue(obj.enabled, existing?.enabled, 1);
    const vision = flagValue(obj.vision, existing?.vision, 0);
    const tools = flagValue(obj.tools, existing?.tools, 0);
    const created = existing?.created ?? Date.now();
    const updated = Date.now();
    this.connection
      .prepare(
        `INSERT INTO ai_providers(id,name,kind,base_url,api_key_secret,models,enabled,vision,tools,created,updated)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,kind=excluded.kind,base_url=excluded.base_url,api_key_secret=excluded.api_key_secret,models=excluded.models,enabled=excluded.enabled,vision=excluded.vision,tools=excluded.tools,updated=excluded.updated`,
      )
      .run(
        id,
        name,
        kind,
        baseUrl,
        apiKeySecret,
        JSON.stringify(models),
        enabled,
        vision,
        tools,
        created,
        updated,
      );
    return this.getAiProvider(id);
  }
  deleteAiProvider(id) {
    if (typeof id !== "string" || !id) return false;
    return (
      this.connection.prepare("DELETE FROM ai_providers WHERE id=?").run(id)
        .changes > 0
    );
  }
  getAiSetting(key) {
    if (typeof key !== "string" || !key) return null;
    const row = this.connection
      .prepare("SELECT value FROM ai_settings WHERE key=?")
      .get(key);
    return row ? decodeSetting(row.value) : null;
  }
  setAiSetting(key, value) {
    const settingKey = requireText(key, "设置项", 200);
    const stored =
      typeof value === "string" ? value : JSON.stringify(value ?? null);
    if (stored.length > 100 * 1024) throw Error("设置值过长");
    this.connection
      .prepare(
        "INSERT INTO ai_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(settingKey, stored);
    return decodeSetting(stored);
  }
  allAiSettings() {
    const result = {};
    for (const row of this.connection
      .prepare("SELECT key,value FROM ai_settings ORDER BY key")
      .all())
      result[row.key] = decodeSetting(row.value);
    return result;
  }
  listSkills() {
    return this.connection
      .prepare("SELECT * FROM skills ORDER BY created,id")
      .all()
      .map(skillFromRow);
  }
  getSkill(id) {
    if (typeof id !== "string" || !id) return null;
    return skillFromRow(
      this.connection.prepare("SELECT * FROM skills WHERE id=?").get(id),
    );
  }
  saveSkill(input) {
    const obj = requireObject(input, "技能");
    const id = requireId(obj.id);
    const name = requireText(obj.name, "技能名称", 100);
    const existing = this.connection
      .prepare("SELECT * FROM skills WHERE id=?")
      .get(id);
    const source =
      obj.source === undefined && existing
        ? existing.source
        : requireText(obj.source, "技能来源", 20);
    const description =
      obj.description === undefined
        ? existing?.description ?? null
        : optionalText(obj.description, "技能描述", 2000);
    const tools =
      obj.tools === undefined
        ? existing?.tools ?? "[]"
        : JSON.stringify(stringList(obj.tools, "技能工具", 200));
    const content =
      obj.content === undefined && existing
        ? existing.content
        : requireText(obj.content, "技能内容", 512 * 1024);
    const enabled = flagValue(obj.enabled, existing?.enabled, 1);
    const created = existing?.created ?? Date.now();
    const updated = Date.now();
    try {
      this.connection
        .prepare(
          `INSERT INTO skills(id,name,description,source,enabled,tools,content,created,updated)
           VALUES (?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,source=excluded.source,enabled=excluded.enabled,tools=excluded.tools,content=excluded.content,updated=excluded.updated`,
        )
        .run(id, name, description, source, enabled, tools, content, created, updated);
    } catch (error) {
      if (/UNIQUE/i.test(error.message)) throw Error("技能名称已存在");
      throw error;
    }
    return this.getSkill(id);
  }
  deleteSkill(id) {
    if (typeof id !== "string" || !id) return false;
    return (
      this.connection.prepare("DELETE FROM skills WHERE id=?").run(id).changes > 0
    );
  }
  listMcpServers() {
    return this.connection
      .prepare("SELECT * FROM mcp_servers ORDER BY created,id")
      .all()
      .map(mcpServerFromRow);
  }
  getMcpServer(id) {
    if (typeof id !== "string" || !id) return null;
    return mcpServerFromRow(
      this.connection.prepare("SELECT * FROM mcp_servers WHERE id=?").get(id),
    );
  }
  saveMcpServer(input) {
    const obj = requireObject(input, "MCP 服务");
    const id = requireId(obj.id);
    const name = requireText(obj.name, "服务名称", 100);
    const transport = requireText(obj.transport, "连接方式", 32);
    const existing = this.connection
      .prepare("SELECT * FROM mcp_servers WHERE id=?")
      .get(id);
    const url =
      obj.url === undefined
        ? existing?.url ?? null
        : optionalText(obj.url, "服务地址", 2048);
    const command =
      obj.command === undefined
        ? existing?.command ?? null
        : optionalText(obj.command, "启动命令", 2048);
    const args =
      obj.args === undefined
        ? existing?.args ?? "[]"
        : JSON.stringify(stringList(obj.args, "启动参数", 2048));
    // 凭证未显式传入时保留原密文，掩码展示由接口层负责。
    const headersSecret =
      obj.headersSecret === undefined
        ? existing?.headers_secret ?? null
        : optionalText(obj.headersSecret, "Headers", 65536);
    const envSecret =
      obj.envSecret === undefined
        ? existing?.env_secret ?? null
        : optionalText(obj.envSecret, "Env", 65536);
    const enabled = flagValue(obj.enabled, existing?.enabled, 1);
    const created = existing?.created ?? Date.now();
    const updated = Date.now();
    this.connection
      .prepare(
        `INSERT INTO mcp_servers(id,name,transport,url,command,args,headers_secret,env_secret,enabled,created,updated)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,transport=excluded.transport,url=excluded.url,command=excluded.command,args=excluded.args,headers_secret=excluded.headers_secret,env_secret=excluded.env_secret,enabled=excluded.enabled,updated=excluded.updated`,
      )
      .run(
        id,
        name,
        transport,
        url,
        command,
        args,
        headersSecret,
        envSecret,
        enabled,
        created,
        updated,
      );
    return this.getMcpServer(id);
  }
  deleteMcpServer(id) {
    if (typeof id !== "string" || !id) return false;
    return (
      this.connection.prepare("DELETE FROM mcp_servers WHERE id=?").run(id)
        .changes > 0
    );
  }
  listMcpTokens() {
    return this.connection
      .prepare("SELECT * FROM mcp_tokens ORDER BY created DESC,id")
      .all()
      .map(mcpTokenFromRow);
  }
  createMcpToken({ id, name, tokenHash, kbIds } = {}) {
    const tokenId = requireId(id);
    const tokenName = requireText(name, "令牌名称", 100);
    const hash = requireText(tokenHash, "令牌哈希", 128);
    const scope =
      kbIds === undefined || kbIds === null
        ? null
        : JSON.stringify(stringList(kbIds, "知识库范围", 128));
    try {
      this.connection
        .prepare(
          "INSERT INTO mcp_tokens(id,name,token_hash,kb_ids,created,last_used,revoked) VALUES(?,?,?,?,?,?,0)",
        )
        .run(tokenId, tokenName, hash, scope, Date.now(), null);
    } catch (error) {
      if (/UNIQUE/i.test(error.message)) throw Error("令牌已存在");
      throw error;
    }
    return this.findMcpToken(hash);
  }
  getMcpToken(id) {
    if (typeof id !== "string" || !id) return null;
    const row = this.connection
      .prepare("SELECT * FROM mcp_tokens WHERE id=?")
      .get(id);
    return row ? { ...mcpTokenFromRow(row), tokenHash: row.token_hash } : null;
  }
  revokeMcpToken(id) {
    if (typeof id !== "string" || !id) return false;
    return (
      this.connection
        .prepare("UPDATE mcp_tokens SET revoked=1 WHERE id=?")
        .run(id).changes > 0
    );
  }
  findMcpToken(hash) {
    if (typeof hash !== "string" || !hash) return null;
    const row = this.connection
      .prepare("SELECT * FROM mcp_tokens WHERE token_hash=? AND revoked=0")
      .get(hash);
    return row ? { ...mcpTokenFromRow(row), tokenHash: row.token_hash } : null;
  }
  touchMcpToken(id) {
    if (typeof id !== "string" || !id) return false;
    return (
      this.connection
        .prepare("UPDATE mcp_tokens SET last_used=? WHERE id=?")
        .run(Date.now(), id).changes > 0
    );
  }
  listKbs() {
    return this.connection
      .prepare(
        "SELECT k.*, (SELECT COUNT(*) FROM kb_notes n WHERE n.kb_id=k.id) AS note_count FROM knowledge_bases k ORDER BY k.created,k.id",
      )
      .all()
      .map(kbFromRow);
  }
  getKb(idOrSlug) {
    if (typeof idOrSlug !== "string" || !idOrSlug) return null;
    return kbFromRow(
      this.connection
        .prepare(
          "SELECT k.*, (SELECT COUNT(*) FROM kb_notes n WHERE n.kb_id=k.id) AS note_count FROM knowledge_bases k WHERE k.id=? OR k.slug=? LIMIT 1",
        )
        .get(idOrSlug, idOrSlug),
    );
  }
  saveKb(input) {
    const obj = requireObject(input, "知识库");
    const id = requireId(obj.id);
    const slug = requireText(obj.slug, "知识库标识", 64);
    if (!/^[A-Za-z0-9_-]+$/.test(slug))
      throw Error("知识库标识只能包含字母、数字、短横线和下划线");
    const name = requireText(obj.name, "知识库名称", 200);
    const existing = this.connection
      .prepare("SELECT * FROM knowledge_bases WHERE id=?")
      .get(id);
    const description =
      obj.description === undefined
        ? existing?.description ?? null
        : optionalText(obj.description, "知识库描述", 2000);
    const published =
      obj.published === undefined
        ? existing
          ? Number(existing.published)
            ? 1
            : 0
          : 0
        : obj.published === true || obj.published === 1
          ? 1
          : 0;
    const created = existing?.created ?? Date.now();
    const updated = Date.now();
    try {
      this.connection
        .prepare(
          `INSERT INTO knowledge_bases(id,slug,name,description,published,created,updated)
           VALUES (?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,name=excluded.name,description=excluded.description,published=excluded.published,updated=excluded.updated`,
        )
        .run(id, slug, name, description, published, created, updated);
    } catch (error) {
      if (/UNIQUE/i.test(error.message)) throw Error("知识库标识已存在");
      throw error;
    }
    return this.getKb(id);
  }
  setKbPublished(id, published) {
    const existing = typeof id === "string" && id ? this.getKb(id) : null;
    if (!existing) return null;
    return this.saveKb({
      id: existing.id,
      slug: existing.slug,
      name: existing.name,
      description: existing.description,
      published: published === true || published === 1,
    });
  }
  deleteKb(id) {
    if (typeof id !== "string" || !id) return false;
    return this.transaction(() => {
      this.connection.prepare("DELETE FROM kb_notes WHERE kb_id=?").run(id);
      return (
        this.connection.prepare("DELETE FROM knowledge_bases WHERE id=?").run(id)
          .changes > 0
      );
    });
  }
  listKbNotes(kbId) {
    if (typeof kbId !== "string" || !kbId) return [];
    return this.connection
      .prepare("SELECT * FROM kb_notes WHERE kb_id=? ORDER BY added_at,note_id")
      .all(kbId)
      .map(kbNoteFromRow);
  }
  addKbNotes(kbId, notes) {
    const id = requireId(kbId);
    if (!Array.isArray(notes)) throw Error("笔记列表格式不正确");
    const now = Date.now();
    this.transaction(() => {
      const insert = this.connection.prepare(
        `INSERT INTO kb_notes(kb_id,note_id,note_path,status,version_label,valid_until,replaces_note_id,replaced_by_note_id,added_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(kb_id,note_id) DO UPDATE SET note_path=excluded.note_path,updated_at=excluded.updated_at`,
      );
      for (const note of notes) {
        const item = requireObject(note, "知识库成员");
        const noteId = requireText(item.noteId, "笔记 ID", 128);
        const notePath = requireText(item.notePath, "笔记路径", 1024);
        if (
          notePath.startsWith("/") ||
          notePath.split("/").includes("..") ||
          notePath.includes("\\")
        )
          throw Error("笔记路径无效");
        const status =
          item.status === undefined
            ? "active"
            : requireText(item.status, "成员状态", 32);
        const versionLabel = optionalText(item.versionLabel, "版本标签", 128);
        const validUntil = optionalInteger(item.validUntil, "有效期");
        const replaces = optionalText(item.replacesNoteId, "替代笔记 ID", 128);
        const replacedBy = optionalText(
          item.replacedByNoteId,
          "被替代笔记 ID",
          128,
        );
        insert.run(
          id,
          noteId,
          notePath,
          status,
          versionLabel,
          validUntil,
          replaces,
          replacedBy,
          now,
          now,
        );
      }
    });
    return this.listKbNotes(id);
  }
  removeKbNotes(kbId, noteIds) {
    const id = requireId(kbId);
    if (!Array.isArray(noteIds)) throw Error("笔记列表格式不正确");
    let removed = 0;
    this.transaction(() => {
      const remove = this.connection.prepare(
        "DELETE FROM kb_notes WHERE kb_id=? AND note_id=?",
      );
      for (const noteId of noteIds) {
        if (typeof noteId !== "string" || !noteId) continue;
        removed += remove.run(id, noteId).changes;
      }
    });
    return removed;
  }
  updateKbNote(kbId, noteId, patch) {
    const kb = requireId(kbId);
    const note = requireId(noteId);
    const obj = requireObject(patch, "成员更新");
    const sets = [];
    const values = [];
    if (obj.status !== undefined) {
      sets.push("status=?");
      values.push(requireText(obj.status, "成员状态", 32));
    }
    if (obj.versionLabel !== undefined) {
      sets.push("version_label=?");
      values.push(optionalText(obj.versionLabel, "版本标签", 128));
    }
    if (obj.validUntil !== undefined) {
      sets.push("valid_until=?");
      values.push(optionalInteger(obj.validUntil, "有效期"));
    }
    if (obj.replacesNoteId !== undefined) {
      sets.push("replaces_note_id=?");
      values.push(optionalText(obj.replacesNoteId, "替代笔记 ID", 128));
    }
    if (obj.replacedByNoteId !== undefined) {
      sets.push("replaced_by_note_id=?");
      values.push(optionalText(obj.replacedByNoteId, "被替代笔记 ID", 128));
    }
    sets.push("updated_at=?");
    values.push(Date.now(), kb, note);
    this.connection
      .prepare(
        `UPDATE kb_notes SET ${sets.join(",")} WHERE kb_id=? AND note_id=?`,
      )
      .run(...values);
    return (
      kbNoteFromRow(
        this.connection
          .prepare("SELECT * FROM kb_notes WHERE kb_id=? AND note_id=?")
          .get(kb, note),
      ) || null
    );
  }
  kbMembershipForNote(noteId) {
    if (typeof noteId !== "string" || !noteId) return [];
    return this.connection
      .prepare(
        "SELECT n.*, k.name AS kb_name, k.slug AS kb_slug FROM kb_notes n JOIN knowledge_bases k ON k.id=n.kb_id WHERE n.note_id=? ORDER BY k.created,k.id",
      )
      .all(noteId)
      .map((row) => ({
        ...kbNoteFromRow(row),
        kbName: row.kb_name,
        kbSlug: row.kb_slug,
      }));
  }
  cleanupKbForPath(pathOrPrefix) {
    if (typeof pathOrPrefix !== "string" || !pathOrPrefix)
      throw Error("无效路径");
    const rows = this.connection
      .prepare("SELECT kb_id,note_id,note_path FROM kb_notes")
      .all();
    let removed = 0;
    this.transaction(() => {
      const remove = this.connection.prepare(
        "DELETE FROM kb_notes WHERE kb_id=? AND note_id=?",
      );
      for (const row of rows)
        if (within(row.note_path, pathOrPrefix))
          removed += remove.run(row.kb_id, row.note_id).changes;
    });
    return removed;
  }
  // 会话列表支持按笔记隔离，并按标题或消息内容搜索。
  listConversations(notePath, query) {
    const conditions = [];
    const params = [];
    if (typeof notePath === "string" && notePath) {
      conditions.push("c.note_path=?");
      params.push(notePath);
    }
    const text = typeof query === "string" ? query.trim() : "";
    if (text) {
      const like = `%${text.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
      conditions.push(
        "(c.title LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM ai_messages m WHERE m.conversation_id=c.id AND m.content LIKE ? ESCAPE '\\'))",
      );
      params.push(like, like);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    return this.connection
      .prepare(`SELECT c.* FROM ai_conversations c ${where} ORDER BY c.updated DESC`)
      .all(...params)
      .map(conversationFromRow);
  }
  getConversation(id) {
    if (typeof id !== "string" || !id) return null;
    return conversationFromRow(
      this.connection
        .prepare("SELECT * FROM ai_conversations WHERE id=?")
        .get(id),
    );
  }
  // 重命名只更新标题，不改变会话的最近更新时间与消息内容。
  renameConversation(id, title) {
    if (typeof id !== "string" || !id) return null;
    const text = requireText(title, "会话标题", 200).trim();
    return this.connection
      .prepare(
        "UPDATE ai_conversations SET title=?,title_source='manual' WHERE id=?",
      )
      .run(text, id).changes > 0
      ? this.getConversation(id)
      : null;
  }
  // AI 标题不得覆盖用户手动标题；title_source 用于区分三种标题来源。
  setConversationTitle(id, title, source = "ai") {
    if (typeof id !== "string" || !id) return null;
    if (!["first_message", "ai", "manual"].includes(source))
      throw Error("会话标题来源不正确");
    const existing = this.getConversation(id);
    if (!existing) return null;
    if (source === "ai" && existing.titleSource === "manual") return existing;
    const text = requireText(title, "会话标题", 200).trim();
    this.connection
      .prepare("UPDATE ai_conversations SET title=?,title_source=? WHERE id=?")
      .run(text, source, id);
    return this.getConversation(id);
  }
  deleteConversation(id) {
    if (typeof id !== "string" || !id) return false;
    return this.transaction(() => {
      this.connection
        .prepare("DELETE FROM ai_messages WHERE conversation_id=?")
        .run(id);
      return (
        this.connection.prepare("DELETE FROM ai_conversations WHERE id=?").run(id)
          .changes > 0
      );
    });
  }
  listMessages(conversationId) {
    if (typeof conversationId !== "string" || !conversationId) return [];
    return this.connection
      .prepare(
        "SELECT * FROM ai_messages WHERE conversation_id=? ORDER BY created,rowid",
      )
      .all(conversationId)
      .map(messageFromRow);
  }
  // 首次写入消息时自动创建会话，避免调用方额外维护会话表。
  addMessage(input) {
    const obj = requireObject(input, "消息");
    const conversationId = requireText(obj.conversationId, "对话 ID", 128);
    const role = requireText(obj.role, "消息角色", 32);
    if (typeof obj.content !== "string") throw Error("消息内容格式不正确");
    if (obj.content.length > 1024 * 1024) throw Error("消息内容过长");
    const reasoning = typeof obj.reasoning === "string" ? obj.reasoning.slice(0, 1024 * 1024) : null;
    const id = obj.id === undefined ? randomUUID() : requireId(obj.id);
    const created =
      obj.created === undefined
        ? Date.now()
        : optionalInteger(obj.created, "消息时间") ?? Date.now();
    const toolCalls =
      obj.toolCalls === undefined || obj.toolCalls === null
        ? null
        : JSON.stringify(obj.toolCalls);
    let parts = null;
    if (obj.parts !== undefined && obj.parts !== null) {
      if (!Array.isArray(obj.parts)) throw Error("消息片段格式不正确");
      parts = JSON.stringify(obj.parts);
      if (parts.length > 1024 * 1024) throw Error("消息片段过长");
    }
    const notePath = optionalText(obj.notePath, "笔记路径", 1024);
    const title = optionalText(obj.title, "对话标题", 200);
    this.transaction(() => {
      const conversation = this.connection
        .prepare("SELECT id FROM ai_conversations WHERE id=?")
        .get(conversationId);
      if (conversation)
        this.connection
          .prepare("UPDATE ai_conversations SET updated=? WHERE id=?")
          .run(created, conversationId);
      else
        this.connection
          .prepare(
            "INSERT INTO ai_conversations(id,note_path,title,title_source,created,updated) VALUES(?,?,?,?,?,?)",
          )
          .run(
            conversationId,
            notePath,
            title,
            obj.titleSource === "ai" || obj.titleSource === "manual"
              ? obj.titleSource
              : "first_message",
            created,
            created,
          );
      this.connection
        .prepare(
          "INSERT INTO ai_messages(id,conversation_id,role,content,reasoning,tool_calls,parts,created) VALUES(?,?,?,?,?,?,?,?)",
        )
        .run(
          id,
          conversationId,
          role,
          obj.content,
          reasoning,
          toolCalls,
          parts,
          created,
        );
    });
    return messageFromRow(
      this.connection.prepare("SELECT * FROM ai_messages WHERE id=?").get(id),
    );
  }
  updateConversationSummary(id, { summary, summaryMessageId, summaryUpdated } = {}) {
    if (typeof id !== "string" || !id) return false;
    const text = optionalText(summary, "对话摘要", 64 * 1024) || "";
    const messageId = optionalText(summaryMessageId, "摘要覆盖位置", 128);
    const updated = optionalInteger(summaryUpdated, "摘要时间") ?? Date.now();
    return (
      this.connection
        .prepare(
          "UPDATE ai_conversations SET summary=?,summary_message_id=?,summary_updated=? WHERE id=?",
        )
        .run(text, messageId, updated, id).changes > 0
    );
  }
  // Spec 状态跟随会话保存，历史加载时可恢复阶段、需求、问题与任务。
  updateConversationSpecState(id, state) {
    if (typeof id !== "string" || !id) return false;
    let stored = null;
    if (state !== null && state !== undefined) {
      if (typeof state !== "object" || Array.isArray(state))
        throw Error("Spec 状态格式不正确");
      stored = JSON.stringify(state);
      if (stored.length > 64 * 1024) throw Error("Spec 状态过长");
    }
    return (
      this.connection
        .prepare("UPDATE ai_conversations SET spec_state=?,updated=? WHERE id=?")
        .run(stored, Date.now(), id).changes > 0
    );
  }
  clearConversationSummary(id) {
    if (typeof id !== "string" || !id) return false;
    return (
      this.connection
        .prepare(
          "UPDATE ai_conversations SET summary=NULL,summary_message_id=NULL,summary_updated=NULL WHERE id=?",
        )
        .run(id).changes > 0
    );
  }
  listMemories(userId = 1, { includeDisabled = false } = {}) {
    const owner = Number.isInteger(Number(userId)) ? Number(userId) : 1;
    return this.connection
      .prepare(
        `SELECT * FROM ai_memories WHERE user_id=?${
          includeDisabled ? "" : " AND disabled=0"
        } ORDER BY updated DESC,id`,
      )
      .all(owner)
      .map(memoryFromRow);
  }
  getMemory(id, userId = 1) {
    if (typeof id !== "string" || !id) return null;
    const owner = Number.isInteger(Number(userId)) ? Number(userId) : 1;
    return memoryFromRow(
      this.connection
        .prepare("SELECT * FROM ai_memories WHERE id=? AND user_id=?")
        .get(id, owner),
    );
  }
  // 同一用户下按内容去重：重复内容合并标签与置信度，保留原 ID。
  saveMemory(input) {
    const obj = requireObject(input, "长期记忆");
    const owner = Number.isInteger(Number(obj.userId)) ? Number(obj.userId) : 1;
    const kind = requireText(obj.kind, "记忆类型", 32);
    if (!MEMORY_KINDS.has(kind)) throw Error("记忆类型无效");
    const content = requireText(obj.content, "记忆内容", 500);
    const fingerprint = memoryFingerprint(content);
    const tags = Array.isArray(obj.tags) ? stringList(obj.tags, "记忆标签", 40) : [];
    const confidence = Math.min(
      1,
      Math.max(0, Number.isFinite(Number(obj.confidence)) ? Number(obj.confidence) : 0.5),
    );
    const sourceConversationId = optionalText(
      obj.sourceConversationId,
      "来源会话",
      128,
    );
    const now = Date.now();
    const existing = this.connection
      .prepare(
        "SELECT * FROM ai_memories WHERE user_id=? AND fingerprint=?",
      )
      .get(owner, fingerprint);
    if (existing) {
      const mergedTags = [
        ...new Set([...jsonList(existing.tags), ...tags]),
      ].slice(0, 12);
      this.connection
        .prepare(
          "UPDATE ai_memories SET tags=?,confidence=?,updated=?,disabled=0,source_conversation_id=COALESCE(source_conversation_id,?) WHERE id=?",
        )
        .run(
          JSON.stringify(mergedTags),
          Math.max(Number(existing.confidence) || 0, confidence),
          now,
          sourceConversationId,
          existing.id,
        );
      return memoryFromRow(
        this.connection
          .prepare("SELECT * FROM ai_memories WHERE id=?")
          .get(existing.id),
      );
    }
    const id = requireId(obj.id || `mem_${randomUUID()}`);
    const created = optionalInteger(obj.created, "记忆时间") ?? now;
    try {
      this.connection
        .prepare(
          "INSERT INTO ai_memories(id,user_id,kind,content,tags,confidence,fingerprint,source_conversation_id,created,updated,last_used,disabled) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          id,
          owner,
          kind,
          content,
          JSON.stringify(tags),
          confidence,
          fingerprint,
          sourceConversationId,
          created,
          now,
          null,
          0,
        );
    } catch (error) {
      // 并发写入相同记忆时回退到合并已有记录。
      if (/UNIQUE/i.test(error.message)) return this.saveMemory(input);
      throw error;
    }
    return this.getMemory(id, owner);
  }
  updateMemory(id, patch = {}, userId = 1) {
    const owner = Number.isInteger(Number(userId)) ? Number(userId) : 1;
    const existing = this.getMemory(id, owner);
    if (!existing) return null;
    const obj = requireObject(patch, "记忆更新");
    const kind =
      obj.kind === undefined ? existing.kind : requireText(obj.kind, "记忆类型", 32);
    if (!MEMORY_KINDS.has(kind)) throw Error("记忆类型无效");
    const content =
      obj.content === undefined
        ? existing.content
        : requireText(obj.content, "记忆内容", 500);
    const tags =
      obj.tags === undefined
        ? existing.tags
        : stringList(obj.tags, "记忆标签", 40);
    const confidence =
      obj.confidence === undefined
        ? existing.confidence
        : Math.min(1, Math.max(0, Number(obj.confidence) || 0));
    const disabled =
      obj.disabled === undefined ? (existing.disabled ? 1 : 0) : obj.disabled ? 1 : 0;
    try {
      this.connection
        .prepare(
          "UPDATE ai_memories SET kind=?,content=?,tags=?,confidence=?,fingerprint=?,disabled=?,updated=? WHERE id=? AND user_id=?",
        )
        .run(
          kind,
          content,
          JSON.stringify(tags),
          confidence,
          memoryFingerprint(content),
          disabled,
          Date.now(),
          id,
          owner,
        );
    } catch (error) {
      if (/UNIQUE/i.test(error.message)) throw Error("已存在相同记忆");
      throw error;
    }
    return this.getMemory(id, owner);
  }
  deleteMemory(id, userId = 1) {
    if (typeof id !== "string" || !id) return false;
    const owner = Number.isInteger(Number(userId)) ? Number(userId) : 1;
    return (
      this.connection
        .prepare("DELETE FROM ai_memories WHERE id=? AND user_id=?")
        .run(id, owner).changes > 0
    );
  }
  clearMemories(userId = 1) {
    const owner = Number.isInteger(Number(userId)) ? Number(userId) : 1;
    return this.connection
      .prepare("DELETE FROM ai_memories WHERE user_id=?")
      .run(owner).changes;
  }
  touchMemories(ids, userId = 1) {
    if (!Array.isArray(ids) || !ids.length) return 0;
    const owner = Number.isInteger(Number(userId)) ? Number(userId) : 1;
    const now = Date.now();
    const update = this.connection.prepare(
      "UPDATE ai_memories SET last_used=? WHERE id=? AND user_id=?",
    );
    let touched = 0;
    this.transaction(() => {
      for (const id of ids)
        if (typeof id === "string" && id) touched += update.run(now, id, owner).changes;
    });
    return touched;
  }
  moveResources(from, to) {
    this.transaction(() => {
      for (const [table, column] of Object.entries(RESOURCE_TABLES)) {
        const rows = this.connection
          .prepare(`SELECT DISTINCT ${column} AS path FROM ${table}`)
          .all();
        const update = this.connection.prepare(
          `UPDATE ${table} SET ${column}=? WHERE ${column}=?`,
        );
        for (const row of rows
          .filter((row) => within(row.path, from))
          .sort((a, b) => b.path.length - a.path.length))
          update.run(to + row.path.slice(from.length), row.path);
      }
    });
  }
  deleteResources(resource) {
    this.transaction(() => {
      for (const [table, column] of Object.entries(RESOURCE_TABLES)) {
        const rows = this.connection
          .prepare(`SELECT DISTINCT ${column} AS path FROM ${table}`)
          .all();
        const remove = this.connection.prepare(
          `DELETE FROM ${table} WHERE ${column}=?`,
        );
        for (const row of rows)
          if (within(row.path, resource)) remove.run(row.path);
      }
    });
  }
  async backupTo(file) {
    await backup(this.connection, file);
    const snapshot = new DatabaseSync(file);
    try {
      snapshot.exec(
        "PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; DELETE FROM sessions;",
      );
    } finally {
      snapshot.close();
    }
  }
  close() {
    if (this.connection.isOpen) this.connection.close();
  }
}

export async function openDatabase(meta) {
  await fs.mkdir(meta, { recursive: true });
  const db = new NoteDatabase(path.join(meta, "notespace.sqlite"));
  return db;
}
