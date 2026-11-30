# Tasks

- [x] Task 1: 创建本地 dev 分支：从当前 main 创建并切换到 dev，不推送 origin。
  - [x] SubTask 1.1: 确认当前处于 main 且工作区状态已知
  - [x] SubTask 1.2: 执行 `git checkout -b dev`，并用 `git branch --show-current` 校验

- [x] Task 2: 新增 `.vscode/launch.json` 调试配置：包含四个 debug 配置与一个组合配置。
  - [x] SubTask 2.1: 创建 `.vscode/launch.json`，`version` 为 `0.2.0`
  - [x] SubTask 2.2: 添加「dev: 全栈一键（npm run dev）」配置：`runtimeExecutable` 为 npm，`runtimeArgs` 为 `run dev`，`serverReadyAction` 匹配 Vite 的 Local 地址并 `openExternally`
  - [x] SubTask 2.3: 添加「dev: 后端 Node 调试」配置：`program` 指向 `backend/server.mjs`，`env.PORT` 为 `3210`，`console` 为 `integratedTerminal`
  - [x] SubTask 2.4: 添加「dev: 前端 Vite 服务」配置：`program` 指向 `node_modules/vite/bin/vite.js`，`args` 为 `--config frontend/vite.config.js`
  - [x] SubTask 2.5: 添加「dev: 前端 Chrome 调试」配置：`url` 为 `http://127.0.0.1:5173`，`webRoot` 为 `${workspaceFolder}/frontend`
  - [x] SubTask 2.6: 添加组合配置「dev: 前后端联调」，引用上述三个配置名并设置 `stopAll`

- [x] Task 3: 校验配置：`node -e` 解析 `.vscode/launch.json` 确认 JSON 合法，且组合配置引用的名称与 `configurations` 中的 `name` 完全一致（输出 `ok: 4 configs, 1 compound`）。

# Task Dependencies

- Task 2 与 Task 3 应在 Task 1 完成后执行，确保改动落在 `dev` 分支上；Task 3 依赖 Task 2。
