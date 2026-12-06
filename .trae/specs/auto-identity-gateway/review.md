# 独立 Review — Gateway 自动身份

> 改动范围：`backend/database.mjs`（哨兵方法）、`backend/server.mjs`（gateway 自动身份）。
> 所有 gateway 行为由 `if (socketPath)` 或等价条件保护，本地 TCP 模式零改动。

## 改动概览
| 文件 | 行 | 改动 |
|---|---|---|
| database.mjs L4 | import | 新增 `scryptSync` |
| database.mjs L89-112 | NoteDatabase 类 | 新增 `ensureGatewayUser(uid)`、`isGatewayAutoUser()` |
| server.mjs L200-209 | /api/status | gateway 模式下先 ensure，`registrationOpen` 强制 false，capabilities 加 `gateway-auto-identity` |
| server.mjs L215-218 | /api/setup + /api/register | gateway 模式下直接 409 |
| server.mjs L289-312 | session 检查 | gateway 模式 + 有 uid + 无有效 cookie → 自动建 session + Set-Cookie |
| server.mjs L488-494 | /api/account/password | gateway 哨兵用户跳过 currentPassword 校验 |

## 检查点

### RC-1: gateway 首次访问自动创建哨兵用户（AC-1 / FR-1）
- 验证：`ensureGatewayUser` 用 `SELECT id FROM users WHERE id=1` 检查存在性；空时 INSERT `username="nas-"+uid`、`password_salt=""`、`password_hash=scryptSync("__gateway_auto__", "", 64)`。幂等。
- 关键：database 层不知道 socketPath——调用方（server.mjs）负责决定何时调用；这样保证 database 单元可测试。
- 状态：待 reviewer 确认

### RC-2: 自动 session 正确工作（AC-1 / FR-1 / FR-2）
- 验证：L289-312。gateway 模式 + 有有效 uid + 无 cookie session → 自动 token、CREATE SESSION 表、Set-Cookie（HttpOnly / SameSite=Strict / Path 与 login 一致）。
- 关键：cookie token 先从 cookie 尝试恢复，只有无恢复时才自动建。避免覆盖老用户已有的 session。
- 状态：待 reviewer 确认

### RC-3: 哨兵密码安全（AC-6）
- 验证：scryptSync("__gateway_auto__", "", 64) 是确定性的；但 server.mjs `/api/login`（L240）仍强制 `b.password.length >= 6 && <= 20`——哨兵字符串只有 16 字符，登录会先在长度校验处返回 401，永远走不到 verify。
- 关键：即使哨兵字符串被用户猜到（虽然不可能），`/api/login` 的 length 校验（16 字串 OK）+ verify 也能挡住——因为用户不知道 salt（salt=""，但 scrypt 是单向 hash）。
- 状态：待 reviewer 确认

### RC-4: 本地 TCP 模式零回归（AC-4 / FR-5）
- 验证：所有新增 gateway 逻辑都有 `if (socketPath)` 保护：
  - /api/status registrationOpen：`socketPath ? false : !database.getUser()`
  - setup/register：先 `if (socketPath) return 409`
  - 自动 session：`if (!user && socketPath) { ... }`
  - changePassword 跳过：`const allowSkip = socketPath && database.isGatewayAutoUser()`
- 状态：待 reviewer 确认

### RC-5: 老用户兼容（AC-2 / AC-3 / FR-6）
- 验证：gateway 用户已手动设过密码 → password_salt 非空 → `isGatewayAutoUser()` 返回 false → changePassword 强制校验 currentPassword → 符合 spec。自动 session 仍会在无 cookie 时帮他新建 session（L296-312 块不管是不是哨兵用户，都能自动建）。
- 状态：待 reviewer 确认

### RC-6: 隔离性不回退（AC-5）
- 验证：`ensureGatewayUser` 写入的是**当前 uid workspace 的 database 文件**（由 `workspaces.forRequest(req, route)` 隔离），username 是 `"nas-" + uid`，不会跨 workspace。
- 状态：待 reviewer 确认

### RC-7: 代码质量 / 诊断
- 验证：GetDiagnostics 对两文件均返回 0。注释清晰，gateway 条件集中，不影响本地路径。
- 状态：待 reviewer 确认

### RC-8: 前端零改动（Non-Goal）
- 验证：spec 明确不改动前端。后端自动在首次 `/api/*` 调用时 Set-Cookie notespace token，前端拿到 cookie 后现有 ready/session 逻辑无感通过。
- 状态：待 reviewer 确认

## Review History

### 2026-12-01 独立复审（RC-3 修复后）

**修复代码**：`backend/server.mjs` `/api/login` POST 处理块（L234-259）入口，在 `limited(req)` 之后、`body(req)` 之前，插入 3 行拦截：

```js
if (socketPath && database.isGatewayAutoUser())
  return json(res, 401, { error: "账号未设置登录密码，请前往账号设置" });
```

**复审结论：PASS**

RC-3 修复分析：
- 拦截位置正确：在 body 解析之前、限频之后，哨兵用户请求被双重覆盖（即使后续移除哨兵登录，限频仍有效）。
- 条件精确：`socketPath && database.isGatewayAutoUser()` 三重保护——只在 gateway 模式、只对哨兵用户、只针对 `/api/login` 路由。
- 哨兵用户（RC-3 漏洞场景）：`database.isGatewayAutoUser()` 读 `users.password_salt === ""`，哨兵用户满足 → 拦截返回 401，永远走不到 `verify(b.password, user?.password)`。**AC-6 契约恢复**。
- 已设密码的 gateway 用户：设密码时 `changePassword` 会把 `password_salt` 改成 `randomBytes(16).toString("hex")` → `isGatewayAutoUser()` 返回 false → 跳过拦截 → 正常走 L241-258 登录流程（长度校验 + verify + session）。**RC-5 兼容不变**。
- 本地 TCP 模式：`socketPath` 为空字符串 → 短路求值，整个 if 不成立 → 完全不影响。**RC-4 零回归不变**。
- 哨兵用户改密码路径 `/api/account/password`（L488-505）独立，不受此次拦截影响；哨兵用户仍可通过该路径设置真实密码后登录——**AC-2 契约不变**。
- 其他 RC（RC-1/RC-2/RC-6/RC-7/RC-8）：本次修复仅在 L239-240 加 2 行，未修改任何 database.mjs 逻辑或其他 server.mjs 路由分支，结论沿用 PASS。

#### 本复审 RC 结论速查

| RC | 内容 | 结论 | 备注 |
|---|---|---|---|
| RC-1 | gateway 首次访问自动创建哨兵用户 | PASS（沿用） | ensureGatewayUser 未被修改 |
| RC-2 | 自动 session 正确工作 | PASS（沿用） | L289-312 未被修改 |
| RC-3 | 哨兵密码安全 | **PASS（修复生效）** | `/api/login` 入口拦截哨兵用户 |
| RC-4 | 本地 TCP 模式零回归 | PASS（沿用） | socketPath 空时短路 |
| RC-5 | 老用户兼容 | PASS（沿用） | isGatewayAutoUser() 精准区分 |
| RC-6 | 隔离性不回退 | PASS（沿用） | database 路径隔离未变 |
| RC-7 | 代码质量 / 诊断 | PASS（沿用） | 新增 2 行条件分支，无诊断问题 |
| RC-8 | 前端零改动 | PASS（沿用） | 后端行为，前端无感 |

### 2026-12-01 独立审查

**最终结论：FAIL —— 哨兵用户可通过 `/api/login` 被登录，与 AC-6 冲突**

#### RC-1: gateway 首次访问自动创建哨兵用户 —— PASS
- ensureGatewayUser 逻辑正确：SELECT id FROM users WHERE id=1 检查存在性 → 空则 INSERT username="nas-"+uid、password_salt=""、password_hash=scryptSync("__gateway_auto__","",64).toString("hex")。幂等（有 existing 时返回 false 跳过）。
- 调用点两处：`/api/status`（L202）和 session 自动创建（L300）。/api/status 先于 session 检查执行，确保前端第一次 GET /api/status 时数据库已就绪。
- Race condition 分析：Node http server 通过 `queue = queue.then(run, run)`（L684）串行化所有请求，DatabaseSync 是同步阻塞 API，SELECT+INSERT 原子性在单进程内天然满足。多进程共享数据库被 socket 绑定单实例排除（L709-710 注释）。**但建议后续改为 INSERT OR IGNORE 更健壮**（非阻塞）。

#### RC-2: 自动 session 正确工作 —— PASS
- L289-312 逻辑清晰：先从 cookie 尝试恢复（L296），只有 `!user && socketPath` 时才自动建（L299）。不会覆盖已有的有效 session。
- Set-Cookie 格式（L306-309）与 login 成功（L249-252）完全一致：HttpOnly、SameSite=Strict、Path 拼接 basePath、Max-Age=43200（12h）、可选 Secure。
- edge case 全覆盖：
  - **公开分享路径** `/api/public/xxx`（isPublicShareRoute）在 L255-287 处理，先于 session 检查 L289，不走 gateway 自动身份——正确。
  - **静态分享页** `/s/xxx` 和 `/assets/*`：L191-195 socketPath 模式下豁免 requireUser，可直接访问。
  - **publicOnly 共享 socket**：L173-179 删 x-trim-* 头 + cookie + authorization + x-notespace-health，防止伪造；L191 requireUser 在 publicOnly 调用时跳过（因为 !socketPath 在 publicOnly 处理链外）——实际上 publicServer 也是 socketPath 吗？不，server.mjs L687 publicServer = createServer(true)，共用 socketPath 的 gateway 模式。但 L173 publicOnly=true 时先删头，L198 forRequest → requireUser(req) 检查 x-trim-userid 已被删掉 → 抛 401。**这导致 publicOnly 模式完全无法工作？不对——publicOnly 模式下 isPublicShareRoute(route) 在 forRequest L82 检测到后走特殊分支，不调 requireUser**。确认 public share 路径是安全的。
  - **/health** L184-188：不走 session 检查，正确。

#### RC-3: 哨兵密码安全 —— **FAIL**（关键漏洞）
- **实测验证**：`scryptSync("__gateway_auto__", "", 64)` 是确定性函数，用户输入恰好为 `"__gateway_auto__"` 且 salt="" 时 verify 返回 true。
- `/api/login` 对哨兵用户的处理（L240-245）：长度校验 `"__gateway_auto__"` 是 16 字符（6<=16<=20）通过，verify 匹配——**攻击者知道哨兵字符串即可成功登录哨兵用户账号**。
- **AC-6 明确要求**："攻击者尝试用任意字符串（含 `"__gateway_auto__"`）通过 `/api/login` → 登录失败"，但实现违反此契约。
- **修复方案**（任一）：
  1. 在 `/api/login`（L234）入口加 gateway 哨兵用户检查：`if (socketPath && database.isGatewayAutoUser()) return 401 "账号未设置登录密码，请前往账号设置"`——语义最正确。
  2. 哨兵密码 hash 使用固定非空 salt（如 "gateway-auto-sentinel-v1"），同时 ensureGatewayUser 和 verify 都用此 salt。

#### RC-4: 本地 TCP 模式零回归 —— PASS
- grep 确认所有 gateway 专属逻辑（共 ~12 处有语义的 socketPath 保护）：
  - L149 限流 key、L182 acceptsOrigin、L191 非 API 路由 requireUser、
  - L202 ensureGatewayUser、L205 registrationOpen 强制 false、L208 nasUserId、
  - L215 setup/register 409、L299 自动 session、L306 Set-Cookie、L339 nasUserId、
  - L492 changePassword allowSkip、L711 socketPath chmod、L735 socket 绑定。
- socketPath="" 时这些分支全部不执行，本地行为完全保持原样。

#### RC-5: 老用户兼容 —— PASS
- 已设密码 gateway 用户 password_salt 非空 → isGatewayAutoUser() 返回 false → changePassword L492 allowSkip=false → 强制校验 currentPassword（符合 AC-3）。
- 哨兵用户 allowSkip=true → 跳过 currentPassword → 直接覆盖新密码（符合 AC-2）。
- 自动 session（L299-311）不区分哨兵/非哨兵，对老用户也自动建 session——加分项，方便老用户 cookie 过期后无感恢复。

#### RC-6: 隔离性不回退 —— PASS
- database 由 workspaces.forRequest → get(uid) → open(uid) 创建，路径 dataRoot/users/uid/.notespace/notespace.sqlite，每个 uid 完全独立。
- uid 经 validUid 校验 `/^(0|[1-9]\d{0,9})$/`（L8 workspaces.mjs），只能是数字 0-9999999999。
- ensureGatewayUser 用的 database 对象由 forRequest 返回，天然绑定当前 workspace。

#### RC-7: 代码质量 / 诊断 —— PASS
- GetDiagnostics 对 database.mjs 和 server.mjs 均返回 0 诊断。
- 注释清晰（database.mjs L89-92、L106-107；server.mjs L201-202、L216、L297-298、L490-491 都有 gateway 逻辑的意图说明）。
- 改动集中，database.mjs 只加了 2 个方法（ensureGatewayUser / isGatewayAutoUser）且没修改现有方法签名；server.mjs 所有 gateway 改动都在已有路由处理块内加条件分支，没有破坏本地路径。
- 唯一瑕疵：ensureGatewayUser 没使用 INSERT OR IGNORE，有 check-then-insert 的理论窗口（虽然在当前架构下被 queue 串行化 + SQLite 单实例约束消弭）。

#### RC-8: 前端零改动 —— PASS
- spec 明确 Non-Goal。后端在首次 `/api/*` 调用时自动 Set-Cookie notespace token，前端现有 ready/session 逻辑无感通过，零前端改动。

### Edge Case 补充检查

| 路径 | 是否走 session 检查 | 是否走 gateway 自动身份 | 结论 |
|---|---|---|---|
| `/api/status` | ❌（L200 先于 L289） | ✅ ensure + registrationOpen=false | 正确——前端初始化必须在 session 检查前拿到 |
| `/api/public/*` (share) | ❌（L255 先于 L289） | ❌ | 正确——分享不触发网关身份 |
| `/s/xxx` (share page) | ❌ 静态页面 | ❌（L191-195 豁免） | 正确 |
| `/assets/*` | ❌ 静态资源 | ❌（L191-195 豁免） | 正确 |
| `/health` | ❌（L184-188） | ❌ | 正确 |
| publicOnly 共享 socket | 删 x-trim-* 头 | ❌（forRequest 对 share 路径走 share_owners 分支，不调 requireUser） | 正确隔离 |
| `/api/login` | ✅ 有 token 检查（但 L234 在 L289 之前！） | ❌ 但可被哨兵用户误用——**漏洞来源** | 需修复 |

### Verdict: **FAIL**

RC-3 哨兵密码安全不达标——哨兵字符串 `"__gateway_auto__"` 可通过 `/api/login` 成功登录哨兵用户。这是 AC-6 明确禁止的行为。修复方案：在 `/api/login` 入口加哨兵用户拦截（`socketPath && database.isGatewayAutoUser() → 401 "请先在账号设置中设置登录密码"`），语义清晰且实现简单。修复后可重新审查。
