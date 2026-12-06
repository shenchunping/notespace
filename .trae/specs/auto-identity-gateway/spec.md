# Gateway 自动身份 Spec

## Overview

* **Summary**：飞牛部署（gateway 模式）下，信任网关注入的 `x-trim-userid` header 作为唯一身份凭证，自动为每个 NAS 用户创建 workspace 内的用户记录和 session cookie，消除二次密码登录。本地 TCP 开发模式保持现有密码登录不变。
* **Purpose**：让部署到飞牛服务器的 NoteSpace 像飞牛其他应用一样——用户在飞牛桌面登录后直接打开应用就能看到自己的笔记，无需再设密码、再输密码。同时用户仍可选择设置密码加一层保护。
* **Target Users**：飞牛 NAS 上部署 NoteSpace 的用户（`socketPath` 存在的 gateway 模式）；本地开发/单机用户（`socketPath` 为空）不受影响。

## Goals

1. gateway 模式下，用户首次访问即自动进入应用，看到自己的笔记列表，无需任何密码交互。
2. 每个 NAS uid 有独立 workspace（已实现），自动身份不影响数据隔离。
3. 用户可选在「账号设置」里设置登录密码——设了之后强制校验，没设则自动免密。
4. 本地 TCP 模式保持现状（注册 + 登录），gateway 模式的行为对本地开发透明。

## Non-Goals

* 不改动前端（WorkspaceLayout.vue 的登录 UI 仍保留，gateway 模式下后端自动返回 valid session cookie 让前端跳过登录逻辑）。
* 不重构 `users` 表（保持 `CHECK(id=1)`、每个 workspace 单用户）、不引入多用户账号表（NAS 用户由 ws 目录隔离，数据库只需记录该 uid workspace 内的「可选密码」）。
* 不改动分享/阅读密码（`access_passwords` 表、`locks`/`lock_grants` 逻辑）。
* 不改动共享 socket（`NOTESPACE_PUBLIC_SOCKET_PATH`）的公开分享路径。

## Background & Context

### 现有认证链

1. **网关层**：飞牛 OS 通过 Unix Socket 反代请求，为每个已登录用户注入 `x-trim-userid` header（L94 `workspaces.requireUser`）。外部请求（前端直连 sock）无法伪造此 header——Linux 上 socket 权限 `0o660`、仅 root/fnos 用户可访问（L685 已设置）。
2. **workspace 隔离**：gateway 模式下数据目录为 `root/users/<uid>/notes` + `root/users/<uid>/.notespace`（L55），uid 0–9 位数字（L8 `validUid`），每个 uid 完全独立。
3. **应用层用户模型**：每个 workspace 的 SQLite 里 `users` 表 `CHECK(id=1)`，单个账号。首次打开时表为空 → `registrationOpen: true`（L202-203）→ 前端显示「保存密码并开始使用」（WorkspaceLayout L1657）。设完密码后 → `registrationOpen: false` → 前端显示「登录」。
4. **session**：`notespace=<token>` HttpOnly cookie，12 小时有效（L244），token 存 SHA-256 hash 到 `sessions` 表。所有 `/api/*` 路由在 L283-289 检查 session cookie——缺则 401。

### 冗余的一层

网关已经识别身份（uid），应用又强制设密码 + 输密码换 session。**session 在 gateway 模式下本质冗余**——每个请求都带 uid，session 只是个形式。

## Design

### 哨兵密码

gateway 模式下首次打开某 uid 的 workspace，若 `users` 表为空，自动 INSERT：

* `username` = `"nas-" + uid`
* `password_salt` = `""`（空字符串，NOT NULL）
* `password_hash` = `scryptSync("__gateway_auto__", "", 64).toString("hex")`

`verify(value, record)` 的签名是 `scryptSync(value, record.salt, 64)` 对比 hash。哨兵 salt 为空、哨兵字符串是固定常量，任何用户输入都不会命中。后续用户调用 `/api/account/password` 设密码时，gateway 模式下若检测到哨兵密码（通过 salt 是否为空判断），跳过 currentPassword 验证，直接覆盖。

### 自动 session

`server.mjs` L282-289 是 session 检查块。改写为：

```js
// gateway 模式 + 有有效 uid 时，尝试从 cookie 恢复 session；没有则自动建一个
const cookieToken = ...; // 现有逻辑
let token = cookieToken;
let user = cookieToken ? database.session(cookieToken) : null;
if (!user && socketPath) {
    const dbUser = database.getUser();
    if (dbUser) {
        token = randomBytes(32).toString("hex");
        database.createSession(token, Date.now() + 12 * 3600000);
        user = dbUser;
        res.setHeader("Set-Cookie", ...); // 和 login 一样
    }
}
if (!user) return json(res, 401, { error: "请先登录" });
```

确保 `/api/status`（L200-207）返回前先 ensure 用户存在——它不走 session 检查（在 L200-207 执行，L282 才开始 session 检查），但会经过 `workspaces.forRequest`（L198-199）。

### ensureGatewayUser

在 `database.mjs` 增加方法：若 gateway 模式 + 当前 workspace 的 `users` 表为空，自动 INSERT 哨兵用户。`server.mjs` 在 `/api/status` 和 session 自动创建前都调用一次——幂等（INSERT OR IGNORE 或检查后跳过）。

### registrationOpen 语义

gateway 模式下 `registrationOpen` 始终返回 `false`——用户永远不需要手动注册。但 `/api/setup` 和 `/api/register` 保留，对 gateway 模式下的请求直接 409（"gateway 模式已自动创建账号"），或改为调用 `ensureGatewayUser` 后返回 200。

### 前端

后端自动在每个首次 API 请求里 Set-Cookie notespace token，前端正常拿到 session cookie，现有 login UI 和 ready 逻辑（WorkspaceLayout L729、L743、L1576、L1609）完全无感——不需要改。

### 可选密码流程

用户首次进入 → 自动 session → 打开「账号设置」→ 设置登录密码 → 后端检测到当前是哨兵密码 → 跳过 currentPassword → 用 scrypt(newPassword, newSalt) 覆盖。之后登录走正常密码验证。

## Functional Requirements

* **FR-1**（gateway 自动身份）：当 `socketPath` 存在且 `x-trim-userid` 有效时，应用**首次**访问即自动在当前 uid 的 workspace 数据库创建哨兵用户记录，并自动创建 session cookie 写入浏览器。
* **FR-2**（gateway 零交互）：gateway 模式下前端不需要任何密码交互即可进入主界面，`/api/state` 等核心接口在首次请求就返回有效数据。
* **FR-3**（可选密码）：gateway 模式下用户可在「账号设置」中设置登录密码——设密码时若当前为哨兵密码则跳过 currentPassword 校验；设完后强制校验。
* **FR-4**（registrationOpen 语义）：gateway 模式下 `/api/status.registrationOpen` 始终为 `false`。
* **FR-5**（本地模式不变）：`socketPath` 为空（TCP 模式）时行为与现在完全一致——强制注册密码、强制登录、自动身份不触发。
* **FR-6**（老用户兼容）：已经手动设过密码的 gateway 用户（`users` 表已存在、password\_hash 非哨兵值），自动 session 逻辑仍生效（无 cookie 时自动建），但设密码接口保留 currentPassword 校验。

## Non-Functional Requirements

* **NFR-1**：安全——自动身份只在 gateway 模式（socketPath 存在且权限 0o660）下生效，哨兵密码不可被外部匹配。
* **NFR-2**：向后兼容——本地 TCP 模式、已有 gateway 用户（已设密码）、分享/阅读密码逻辑均不受影响。
* **NFR-3**：无新增依赖。

## Constraints & Assumptions

* 哨兵密码的 `password_salt = ""`（空字符串）用于检测——现有代码中 `password_salt` 为 `NOT NULL`，用空字符串安全且可检测。
* `socketPath` 存在 = gateway 模式；不存在 = 本地模式。检测入口 `server.mjs` L87 `workspaces.forRequest` 的 `this.gateway` 标志。
* 前端不会发送伪造 `x-trim-userid` header——网关反代时会去掉非可信来源的 header（`notespace-public.conf` 用 `proxy_pass_request_headers off`，只 set 白名单）。
* Node 22（fpk 依赖项 `nodejs_v22`），`scryptSync` 行为稳定。

## Acceptance Criteria

### AC-1: gateway 首次访问自动登录

* **Type**: `rule`
* **Given**: 飞牛部署（`socketPath` 存在）、某用户 uid 首次打开应用（workspace 数据库空、浏览器无 notespace cookie）
* **When**: 浏览器 GET / → GET /api/status → GET /api/state
* **Then**: 后端自动为该 uid 建哨兵用户 + session → `/api/state` 正常返回 → 浏览器 Set-Cookie notespace token → 前端直接显示笔记列表（无登录页）
* **Pass Condition**: 后端日志无 401；首次 `/api/state` 返回 200；浏览器 DevTools 看到 Set-Cookie notespace token
* **Evidence**: 隔离测试或用户在飞牛上首次访问

### AC-2: gateway 无密码用户可设密码

* **Type**: `rule`
* **Given**: gateway 模式下、哨兵密码用户
* **When**: POST `/api/account/password` 只带 `newPassword`（不带 `currentPassword`）
* **Then**: 跳过 currentPassword 校验，直接覆盖为真实 scrypt hash
* **Pass Condition**: `/api/account/password` 返回 200；后续 `/api/login` 用新密码成功；哨兵校验 `verify("__gateway_auto__", newRecord.password)` 返回 false
* **Evidence**: 单元测试或手动验证

### AC-3: gateway 有密码用户强制校验

* **Type**: `rule`
* **Given**: gateway 模式下、已设真实密码的用户
* **When**: POST `/api/account/password` 带错误的 `currentPassword`
* **Then**: 返回 403「当前密码错误」
* **Pass Condition**: 403 响应
* **Evidence**: 手动验证

### AC-4: 本地模式完全不变

* **Type**: `rule`
* **Given**: `socketPath` 为空（TCP 模式，开发服务器）
* **When**: 所有 API 请求
* **Then**: `registrationOpen`、登录、session 创建逻辑与改动前完全一致；自动身份代码路径不被触发
* **Pass Condition**: 代码审查确认 `if (!socketPath)` 保护所有自动身份分支；本地回归 OK
* **Evidence**: 代码 diff 审查

### AC-5: 隔离性不回退

* **Type**: `rule`
* **Given**: 两个不同的 NAS uid（例如 1000 和 1001）都打开 NoteSpace
* **When**: uid 1000 创建笔记 A，uid 1001 创建笔记 B
* **Then**: 两个 workspace 完全隔离，互不可见
* **Pass Condition**: `data/users/1000/notes` 下只有 A，`data/users/1001/notes` 下只有 B
* **Evidence**: 目录结构验证

### AC-6: 安全——哨兵不可被伪造

* **Type**: `rule`
* **Given**: gateway 模式、哨兵密码用户
* **When**: 攻击者尝试用任意字符串（含 `"__gateway_auto__"`）通过 `/api/login`
* **Then**: 登录失败（401）
* **Pass Condition**: scryptSync("__gateway\_auto__", "", 64) != scryptSync(anyInput, "", 64) 恒成立（salt 相同时 scrypt 是确定性的）
* **Evidence**: 代码审查；verify 函数对哨兵 salt 能正确拒绝非哨兵字符串
