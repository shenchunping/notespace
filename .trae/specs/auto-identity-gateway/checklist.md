# Checklist

- [ ] `database.mjs` 新增 `ensureGatewayUser(uid)`、`isGatewayAutoUser()`；哨兵密码 salt 为空字符串、hash 为 scryptSync("__gateway_auto__", "", 64).toString("hex")。
- [ ] `server.mjs` `/api/status` gateway 模式下 `registrationOpen` 强制 false + 调用 ensure。
- [ ] `server.mjs` session 检查块改写：gateway 模式 + 有效 uid + 无 cookie → 自动建 session + Set-Cookie。
- [ ] `server.mjs` `/api/account/password` gateway 哨兵密码用户跳过 currentPassword 校验。
- [ ] `server.mjs` `/api/setup` / `/api/register` gateway 模式下返回 409 或 ensure 后 200（不再走手动设置流程）。
- [ ] 所有 gateway 行为有 `if (socketPath)` 或等价保护，本地模式零影响。
- [ ] 两个不同 uid 各自打开应用 → 数据目录完全隔离。
- [ ] 哨兵密码不可被任何用户输入匹配（scrypt 确定性）。
- [ ] `GetDiagnostics` 对 database.mjs / server.mjs 返回 0 错误。
