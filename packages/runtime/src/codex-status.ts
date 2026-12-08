import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { CodexStatus } from "../../shared/src/index.js";
const execute = promisify(execFile);
export async function detectCodex(
  binary = process.env.CODEX_BIN || "codex",
): Promise<CodexStatus> {
  try {
    const { stdout } = await execute(binary, ["--version"], {
      timeout: 4000,
      maxBuffer: 16384,
    });
    if (!stdout.trim())
      return {
        status: "error",
        message: "Codex CLI 未返回版本信息，请检查安装。",
      };
    return { status: "available", version: stdout.trim().slice(0, 120) };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT"
      ? {
          status: "missing",
          message: "未安装 Codex CLI，或本地服务的 PATH 中找不到 codex。",
        }
      : {
          status: "error",
          message: "Codex CLI 启动检查失败，请检查安装或执行权限。",
        };
  }
}
