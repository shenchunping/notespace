// 启动临时后端：独立数据目录 + 随机端口，并完成 setup/login。

import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeTempDir } from "./temp.mjs";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const serverFile = path.join(root, "backend", "server.mjs");

export async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function waitForListening(child) {
  return new Promise((resolve, reject) => {
    let output = "";
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(
      () => finish(Error(`后端启动超时：\n${output}`)),
      20000,
    );
    const onData = (chunk) => {
      output += chunk.toString();
      if (output.includes("NoteSpace listening")) finish();
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.once("exit", (code) => {
      finish(Error(`后端提前退出（code=${code}）：\n${output}`));
    });
  });
}

function cookieOf(response) {
  const values =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") || ""];
  const first = values.find((value) => value && value.startsWith("notespace="));
  return first ? first.split(";")[0] : "";
}

export async function startBackend({ password = "test123456" } = {}) {
  const temp = await makeTempDir("notespace-backend-");
  const port = await freePort();
  const child = spawn(process.execPath, [serverFile], {
    cwd: root,
    env: {
      ...process.env,
      NOTESPACE_DATA_DIR: temp.path,
      PORT: String(port),
      HOST: "127.0.0.1",
      NOTESPACE_PUBLIC_DIR: path.join(temp.path, "public"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForListening(child);
    const setup = await fetch(`${baseUrl}/api/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!setup.ok && setup.status !== 409)
      throw Error(`setup 失败：${setup.status} ${await setup.text()}`);
    const login = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!login.ok)
      throw Error(`login 失败：${login.status} ${await login.text()}`);
    const cookie = cookieOf(login);
    if (!cookie) throw Error("login 没有返回 notespace cookie");

    const request = (route, options = {}) => {
      const { method = "GET", body, headers = {} } = options;
      return fetch(`${baseUrl}${route}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          Cookie: cookie,
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    };
    const jsonRequest = async (route, options = {}) => {
      const response = await request(route, options);
      const text = await response.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { status: response.status, data, headers: response.headers };
    };
    return {
      baseUrl,
      cookie,
      dataDir: temp.path,
      request,
      jsonRequest,
      async close() {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGTERM");
          await new Promise((resolve) => {
            const timer = setTimeout(() => {
              child.kill("SIGKILL");
              resolve();
            }, 5000);
            child.once("exit", () => {
              clearTimeout(timer);
              resolve();
            });
          });
        }
        await temp.cleanup();
      },
    };
  } catch (error) {
    child.kill("SIGKILL");
    await temp.cleanup();
    throw error;
  }
}
