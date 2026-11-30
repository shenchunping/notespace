# Checklist

- [x] 当前分支为 `dev`，且由本地 `main` 创建，未推送 origin
- [x] `.vscode/launch.json` 已创建且为合法 JSON，`version` 为 `0.2.0`
- [x] 包含「dev: 全栈一键（npm run dev）」配置，使用 npm 执行 `run dev` 并自动打开前端地址
- [x] 包含「dev: 后端 Node 调试」配置，启动 `backend/server.mjs` 且端口为 3210
- [x] 包含「dev: 前端 Vite 服务」配置，使用 `--config frontend/vite.config.js` 启动 Vite
- [x] 包含「dev: 前端 Chrome 调试」配置，URL 为 `http://127.0.0.1:5173`，`webRoot` 指向 `frontend`
- [x] 组合配置「dev: 前后端联调」引用的配置名与各 `configurations[].name` 完全一致
- [x] 未修改业务代码、构建脚本、`package.json` 及现有文档
