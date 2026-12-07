import { spawn } from "node:child_process";
import net from "node:net";
const port = Number(process.env.PORT || 3210),
  host = process.env.HOST || "127.0.0.1";
// Watch mode remains alive after startup failures; reject an occupied port first
// so Vite cannot silently connect to a different, older backend process.
const probe = net.createServer();
try {
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(port, host, resolve);
  });
  await new Promise((resolve) => probe.close(resolve));
} catch (error) {
  console.error(
    error.code === "EADDRINUSE"
      ? `NoteSpace 开发启动失败：${host}:${port} 已被占用。请先在旧服务终端按 Ctrl+C 停止，再运行 npm run dev。`
      : error.message,
  );
  process.exit(1);
}
const children = [
  spawn(process.execPath, ["--watch", "backend/server.mjs"], {
    stdio: "inherit",
  }),
  spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--config", "frontend/vite.config.js"],
    { stdio: ["inherit", "pipe", "pipe"] },
  ),
];

let opened = false;
let viteOutput = "";
function openBrowser(url) {
  const command =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "cmd"
        : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.unref();
}
function watchViteOutput(chunk, target) {
  target.write(chunk);
  viteOutput += chunk.toString();
  // Vite 输出可能带 ANSI 颜色，先去掉控制码再匹配实际监听地址。
  const clean = viteOutput.replace(/\x1b\[[0-9;]*m/g, "");
  const match = /Local:\s+(https?:\/\/\S+)/.exec(clean);
  if (!match || opened) return;
  opened = true;
  const url = match[1];
  console.log(`\nNoteSpace 开发地址：${url}\n`);
  if (process.env.NOTESPACE_OPEN_BROWSER === "1") openBrowser(url);
}
children[1].stdout.on("data", (chunk) => watchViteOutput(chunk, process.stdout));
children[1].stderr.on("data", (chunk) => watchViteOutput(chunk, process.stderr));
for (const child of children)
  child.on("exit", (code) => {
    children.forEach((c) => c.kill());
    process.exit(code || 0);
  });
process.on("SIGINT", () => {
  children.forEach((c) => c.kill());
  process.exit(0);
});
