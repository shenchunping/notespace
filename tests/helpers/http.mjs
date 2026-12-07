// 最小 HTTP mock 服务与请求/响应工具。

import http from "node:http";

export async function readTextBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export async function readJsonBody(req) {
  const text = await readTextBody(req);
  return text ? JSON.parse(text) : {};
}

export function jsonResponse(res, status, value, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(JSON.stringify(value));
}

export async function startMockHttp(handler) {
  const server = http.createServer(async (req, res) => {
    try {
      const body = await readTextBody(req);
      await handler(req, res, body);
    } catch (error) {
      if (!res.headersSent) jsonResponse(res, 500, { error: error.message });
      else res.destroy();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}`,
    port: address.port,
    async close() {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}
