// 生成符合 fnOS 规范的 FPK：外层 tar.gz 内含 app.tgz + manifest（含 md5 checksum）+ cmd/config/wizard。
// 用法：npm run pack:fpk
import fs from "node:fs/promises";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const fpk = path.join(root, "fpk");
const stage = path.join(fpk, ".stage");

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} 执行失败，退出码 ${result.status}`);
  return result;
}

// vite 7 需要 Node 20.19+ / 22.12+；当前 node 不满足时自动在 ~/.nvm 里找可用的 node
function resolveBuildNode() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  const ok = major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19);
  if (ok) return process.execPath;
  const nvmRoot = path.join(os.homedir(), ".nvm", "versions", "node");
  const candidates = fsSync.existsSync(nvmRoot)
    ? fsSync.readdirSync(nvmRoot).filter((name) => /^v2[02]\./.test(name)).sort().reverse()
    : [];
  for (const name of candidates) {
    const candidate = path.join(nvmRoot, name, "bin", "node");
    if (fsSync.existsSync(candidate)) return candidate;
  }
  throw new Error(`当前 Node.js ${process.versions.node} 无法构建前端，请改用 Node 20.19+ 或 22.12+ 后重试。`);
}

function normalizeShellScript(file) {
  const content = fsSync.readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  fsSync.writeFileSync(file, content);
  fsSync.chmodSync(file, 0o755);
}

function tarName(header) {
  const read = (start, length) => header.subarray(start, start + length).toString().replace(/\0.*$/, "");
  const name = read(0, 100), prefix = read(345, 155);
  return (prefix ? `${prefix}/${name}` : name).replace(/^\.\//, "");
}

function setTarMode(header, mode) {
  header.write(mode.toString(8).padStart(6, "0") + "\0", 100, 8, "ascii");
  header.fill(32, 148, 156);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
}

function rewriteTar(tar, transform) {
  const parts = [];
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = Buffer.from(tar.subarray(offset, offset + 512));
    if (header.every((byte) => byte === 0)) {
      parts.push(tar.subarray(offset));
      break;
    }
    const name = tarName(header);
    const oldSize = parseInt(header.subarray(124, 136).toString().replace(/\0.*$/, "").trim(), 8) || 0;
    const start = offset + 512, end = start + oldSize;
    if (end > tar.length) throw new Error(`FPK TAR 条目损坏：${name}`);
    const original = tar.subarray(start, end);
    transform(name, header);
    parts.push(header, original);
    const paddedSize = Math.ceil(oldSize / 512) * 512;
    if (paddedSize > oldSize) parts.push(tar.subarray(end, end + paddedSize - oldSize));
    offset = start + Math.ceil(oldSize / 512) * 512;
  }
  return Buffer.concat(parts);
}

// 生命周期脚本必须 0755，且不能对应用账号可写；其它文件 0644。
// app.tgz 只改外层条目属性，内容不变，checksum 仍然有效。
function repairFpkPermissions(file) {
  const outer = rewriteTar(gunzipSync(fsSync.readFileSync(file)), (name, header) => {
    setTarMode(header, header[156] === 53 || name.startsWith("cmd/") ? 0o755 : 0o644);
  });
  fsSync.writeFileSync(file, gzipSync(outer));
}

async function main() {
  // 1. 前端构建（base path 必须是网关前缀 /app/node-space/）
  const buildNode = resolveBuildNode();
  run(buildNode, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build", "--config", path.join(root, "frontend", "vite.config.js")], {
    env: { ...process.env, VITE_BASE_PATH: "/app/node-space/" },
  });

  // 2. 应用负载：backend + 前端产物 + 网关配置
  const appDir = path.join(fpk, "app");
  await fs.rm(path.join(appDir, "server"), { recursive: true, force: true });
  await fs.rm(path.join(appDir, "public"), { recursive: true, force: true });
  await fs.cp(path.join(root, "backend"), path.join(appDir, "server"), {
    recursive: true,
    filter: (source) => !source.endsWith(".test.mjs"),
  });
  await fs.cp(path.join(root, "dist"), path.join(appDir, "public"), { recursive: true });
  // 网关配置以 fpk/app/notespace-public.conf 为源；docs 下若存在同名校验副本则以它为准
  const publicConfSource = path.join(root, "docs", "nginx", "notespace-public.conf");
  if (fsSync.existsSync(publicConfSource)) {
    await fs.copyFile(publicConfSource, path.join(appDir, "notespace-public.conf"));
  }
  await fs.rm(path.join(appDir, "runtime"), { recursive: true, force: true });

  // 3. 图标：保留原文件，同时写入带内容指纹的目录，避免桌面端缓存旧图标
  const icon64 = await fs.readFile(path.join(fpk, "ICON.PNG"));
  const icon256 = await fs.readFile(path.join(fpk, "ICON_256.PNG"));
  await fs.mkdir(path.join(appDir, "ui", "images"), { recursive: true });
  await fs.writeFile(path.join(appDir, "ui", "images", "icon_64.png"), icon64);
  await fs.writeFile(path.join(appDir, "ui", "images", "icon_256.png"), icon256);
  const iconRevision = createHash("sha256").update(icon64).update(icon256).digest("hex").slice(0, 12);
  const revisionDirectory = path.join(appDir, "ui", "images", `v-${iconRevision}`);
  await fs.mkdir(revisionDirectory, { recursive: true });
  await fs.writeFile(path.join(revisionDirectory, "icon_64.png"), icon64);
  await fs.writeFile(path.join(revisionDirectory, "icon_256.png"), icon256);
  const uiConfigPath = path.join(appDir, "ui", "config");
  const uiConfig = JSON.parse(await fs.readFile(uiConfigPath, "utf8"));
  const iconLaunchName = (await fs.readFile(path.join(fpk, "manifest"), "utf8")).match(/^desktop_applaunchname\s*=\s*(\S+)/m)?.[1];
  if (!uiConfig[".url"]?.[iconLaunchName]) throw new Error("找不到桌面图标对应的应用入口。");
  uiConfig[".url"][iconLaunchName].icon = `images/v-${iconRevision}/icon_{0}.png`;
  await fs.writeFile(uiConfigPath, JSON.stringify(uiConfig, null, 4) + "\n");

  // 4. 生命周期脚本规范化（LF + 0755）
  for (const name of await fs.readdir(path.join(fpk, "cmd"))) normalizeShellScript(path.join(fpk, "cmd", name));
  normalizeShellScript(path.join(appDir, "check-data-directory"));

  // 5. 读取并校验 manifest / 桌面入口
  const manifestSrc = await fs.readFile(path.join(fpk, "manifest"), "utf8");
  const manifestValue = (key) => manifestSrc.match(new RegExp(`^${key}\\s*=\\s*(.+)$`, "m"))?.[1]?.trim();
  const appName = manifestValue("appname");
  const version = manifestValue("version");
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version || ""))
    throw new Error("fpk/manifest 中的版本号无效，请使用例如 1.2.3 的格式。");
  const launchName = manifestValue("desktop_applaunchname");
  const entry = JSON.parse(await fs.readFile(uiConfigPath, "utf8"))[".url"]?.[launchName];
  if (appName !== "node-space" || entry?.gatewayPrefix !== `/app/${appName}` || entry?.gatewaySocket !== "app.sock")
    throw new Error("FPK 应用标识、桌面入口和统一网关路径不一致。");

  // 6. 组装外层目录：app.tgz + cmd/config/wizard + 图标 + manifest
  await fs.rm(stage, { recursive: true, force: true });
  await fs.mkdir(stage, { recursive: true });
  const appEntries = (await fs.readdir(appDir)).filter((name) => !name.startsWith("."));
  const appTgz = path.join(stage, "app.tgz");
  // 条目不带 ./ 前缀，与 fnpack 产物保持一致
  run("tar", ["-czf", appTgz, "-C", appDir, ...appEntries]);
  for (const name of ["cmd", "config", "wizard", "ICON.PNG", "ICON_256.PNG"]) {
    await fs.cp(path.join(fpk, name), path.join(stage, name), { recursive: true });
  }
  const checksum = createHash("md5").update(await fs.readFile(appTgz)).digest("hex");
  const manifestLines = manifestSrc
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line && !/^checksum\s*=/.test(line))
    .map((line) => {
      const matched = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      return matched ? `${matched[1].padEnd(22)} = ${matched[2]}` : line;
    });
  manifestLines.push(`${"checksum".padEnd(22)} = ${checksum}`);
  await fs.writeFile(path.join(stage, "manifest"), manifestLines.join("\n") + "\n");

  // 7. 打外层包（不包含 README、旧的 .fpk 文件）
  const artifact = path.join(fpk, `${appName}-${version}.fpk`);
  await fs.rm(artifact, { force: true });
  const stageEntries = ["app.tgz", "cmd", "config", "wizard", "ICON.PNG", "ICON_256.PNG", "manifest"];
  run("tar", ["-czf", artifact, "-C", stage, ...stageEntries]);
  const packed = await fs.stat(artifact);
  if (!packed?.size) throw new Error("打包失败：未生成 fpk 文件。");
  repairFpkPermissions(artifact);
  await fs.rm(stage, { recursive: true, force: true });

  console.log(`✅ FPK 构建完成：${artifact}`);
  console.log(`   版本 ${version} · ${(packed.size / 1024 / 1024).toFixed(2)} MB · app.tgz md5 ${checksum}`);
  console.log(`   网关入口 /app/${appName}，数据目录默认使用 fnOS 分配的 TRIM_PKGVAR/data。`);
}

main().catch((error) => {
  console.error("❌ 打包失败：", error);
  process.exit(1);
});
