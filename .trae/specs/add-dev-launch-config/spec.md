# 开发分支与 launch.json 调试配置 Spec

## Why

项目当前只有 `main` 分支，日常开发缺少隔离分支；同时仓库没有 `.vscode` 目录，无法在 IDE 中直接对 Node 后端（3210）和 Vue 前端（5173）下断点调试，只能依赖终端加浏览器开发者工具。

## What Changes

- 从当前 `main` 创建并切换到本地 `dev` 分支（不推送 origin）。
- 新增 `.vscode/launch.json`，提供四类启动/调试配置与一个组合配置：
  - 全栈一键：`npm run dev` 启动前后端，并在 Vite 就绪后自动用浏览器打开前端地址。
  - 后端 Node 调试：直接以调试模式启动 `backend/server.mjs`，端口 3210，可下断点。
  - 前端 Vite 服务：仅启动 Vite 开发服务器，供前端调试场景配合使用。
  - 前端 Chrome 调试：以 Chrome 打开 `http://127.0.0.1:5173`，`webRoot` 指向 `frontend`，支持 Vue 源码断点。
  - 组合配置：同时启动「前端 Vite 服务 + 后端 Node 调试 + 前端 Chrome 调试」，实现前后端联调断点。
- 不改动任何业务代码、构建脚本和现有文档。

## Impact

- Affected specs: 本地开发调试工作流
- Affected code: `.vscode/launch.json`（新增）；`.gitignore` 已不忽略 `.vscode`，无需调整

## ADDED Requirements

### Requirement: 本地 dev 分支

系统仓库 SHALL 提供一个基于 `main` 的本地 `dev` 分支，用于承载日常开发改动。

#### Scenario: 创建并切换 dev 分支
- **WHEN** 执行 `git checkout -b dev`（在 `main` 上）
- **THEN** 当前分支为 `dev`，本地 `main` 保持指向原提交，且不向 origin 推送

### Requirement: launch.json 调试配置

系统 SHALL 在 `.vscode/launch.json` 中提供可用的调试配置，配置项名称与端口须与实际开发脚本一致（后端 3210，前端 5173）。

#### Scenario: 全栈一键启动
- **WHEN** 运行「dev: 全栈一键（npm run dev）」配置
- **THEN** 通过 `npm run dev` 启动后端与 Vite 前端，识别到 Vite 输出的本地地址后用浏览器打开前端页面

#### Scenario: 后端断点调试
- **WHEN** 运行「dev: 后端 Node 调试」配置（前端 Vite 服务已由另一配置启动）
- **THEN** `backend/server.mjs` 以调试模式启动并监听 3210，可在源码中断点

#### Scenario: 前端断点调试
- **WHEN** 运行「dev: 前端 Chrome 调试」配置且 Vite 服务已启动
- **THEN** Chrome 打开 `http://127.0.0.1:5173`，可在 `frontend/src` 下的 Vue 源码中断点

#### Scenario: 前后端联调
- **WHEN** 运行组合配置「dev: 前后端联调」
- **THEN** 同时启动 Vite 服务、后端调试进程与 Chrome 调试会话，停止组合配置时全部结束

## MODIFIED Requirements

无。

## REMOVED Requirements

无。
