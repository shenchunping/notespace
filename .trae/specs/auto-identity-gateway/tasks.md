# Gateway 自动身份 - 实现计划

## Task 1: database.mjs 增加哨兵用户工具方法
- **Status**: `pending`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 在 NoteDatabase 类中新增 `ensureGatewayUser(uid)`：若 `users` 表为空，INSERT `username = "nas-" + uid`、`password_salt = ""`、`password_hash = scryptSync("__gateway_auto__", "", 64).toString("hex")`。幂等（检查后跳过）。无 gateway 模式无关（数据库本身不知道是否 gateway，由调用方决定是否调用）。
  - 新增 `isGatewayAutoUser()`：检查当前用户的 `password_salt === ""`，用于 server.mjs 判断是否允许跳过 currentPassword。
  - `changePassword` 方法扩展：gateway 调用方可传入 `skipCurrent = true`，此时允许从哨兵密码直接切换到真实密码。
  - 保留 `passwordFrom`、`hash`、`verify`、`createUser` 等现有方法不变。
- **Acceptance Criteria Addressed**: AC-2, AC-3
- **Test Requirements**:
  - `rule` TR-1.1: `ensureGatewayUser("1000")` 第一次调用 INSERT 哨兵用户，第二次调用 INSERT OR IGNORE 不报错。数据库文件验证 users 表有一行、password_salt 为空串。
  - `rule` TR-1.2: `isGatewayAutoUser()` 对哨兵用户返回 true，对已设密码（password_salt 非空）用户返回 false。
  - `rule` TR-1.3: scryptSync("任何用户输入", "", 64).toString("hex") != 哨兵 password_hash（盐相同但密码不同，输出必不同）。

## Task 2: server.mjs gateway 自动身份
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Task 1
- **Description**:
  - **ensure 调用点**：在 `/api/status` 处理函数入口（L200 之后、L202 之前），以及 session 自动创建之前，调用 `database.ensureGatewayUser(uid)`（仅 gateway 模式）。
  - **registrationOpen 强制 false**：L202-203 gateway 模式下硬返回 `registrationOpen: false`。
  - **自动 session**：改写 L283-289 的 session 检查块——若 gateway 模式 + 有有效 uid + 无 cookie session → 调 `database.createSession` 并 `res.setHeader("Set-Cookie", ...)`（格式与 L243-245 login 成功时一致）。
  - **changePassword 跳过 currentPassword**：L465-481 中，gateway 模式下若 `database.isGatewayAutoUser()` 为 true，跳过 `verify(b.currentPassword, ...)` 检查（currentPassword 可为空或完全忽略），直接执行 `database.changePassword(hash(b.newPassword))`。
  - **setup/register 接口**：L208-226 gateway 模式下直接返回 409（"飞牛部署已自动创建账号，如需设置登录密码请前往账号设置"），不走注册流程。
  - 全部 gateway 行为用 `if (socketPath)` 或等价条件保护，本地模式完全不变。
- **Acceptance Criteria Addressed**: AC-1, AC-2, AC-3, AC-4
- **Test Requirements**:
  - `rule` TR-2.1: 隔离测试（模拟 socketPath 存在 + x-trim-userid 有效 + 空数据库 + 无 cookie）→ 首次 GET /api/status 返回 initialized:true → 首次 GET /api/state 返回 200 + Set-Cookie notespace token 响应头 → 后续带 cookie 请求正常。
  - `rule` TR-2.2: 本地模式（socketPath 空）下自动身份分支不被触发（代码审查确认每个分支都有 socketPath 保护），手动验证注册+登录仍工作。
  - `rule` TR-2.3: gateway 已设密码用户，POST `/api/account/password` 带错误 currentPassword → 403。
  - `rule` TR-2.4: gateway 哨兵密码用户，POST `/api/account/password` 带 newPassword + 不带 currentPassword → 200。

## Task 3: 独立 Review + 清理
- **Status**: `pending`
- **Priority**: high
- **Depends On**: Task 1, Task 2
- **Description**:
  - 创建 review.md，委派独立审查 agent 核对所有 AC。
  - 无临时文件需要清理（本次不涉及隔离复现页）。
- **Test Requirements**:
  - `rule` TR-3.1: 独立 Review 结论为 PASS。Evidence：review.md 记录。

## 改动文件
- `backend/database.mjs`（哨兵方法 + 可选 skipCurrent）
- `backend/server.mjs`（ensure 调用、自动 session、registrationOpen 强制 false、changePassword 跳过、setup/register 保护）
