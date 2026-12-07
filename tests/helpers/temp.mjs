// 临时目录助手：每个测试使用独立目录，结束后统一清理。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export async function makeTempDir(prefix = "notespace-test-") {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  return {
    path: dir,
    async cleanup() {
      await fs.rm(dir, { recursive: true, force: true });
    },
  };
}

export async function withTempDir(fn, prefix = "notespace-test-") {
  const temp = await makeTempDir(prefix);
  try {
    return await fn(temp.path);
  } finally {
    await temp.cleanup();
  }
}
