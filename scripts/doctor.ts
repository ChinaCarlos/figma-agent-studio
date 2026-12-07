import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
console.log("Node:", process.version);
try {
  console.log(
    "Codex:",
    execFileSync(process.env.CODEX_BIN ?? "codex", ["--version"], {
      encoding: "utf8",
    }).trim(),
  );
} catch {
  console.error("未找到 Codex CLI，请先安装并登录。");
  process.exitCode = 1;
}
console.log(
  "构建产物:",
  existsSync(resolve(root, "dist/plugin/manifest.json"))
    ? "就绪"
    : "请运行 pnpm build",
);
const c = JSON.parse(readFileSync(resolve(root, "bridge.config.json"), "utf8"));
try {
  const r = await fetch(`http://${c.host}:${c.runtimePort}/health`);
  console.log("本地服务:", await r.text());
} catch {
  console.log("本地服务: 未启动，请运行 pnpm start");
}
