import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EngineRegistry } from "../packages/runtime/src/engines/registry.js";
const root = resolve(import.meta.dirname, "..");
const config = JSON.parse(
  readFileSync(resolve(root, "bridge.config.json"), "utf8"),
);
console.log("Node:", process.version);
const registry = new EngineRegistry(
  root,
  resolve(root, ".local"),
  config.runtimePort,
);
const statuses = await registry.statuses(true);
for (const status of statuses)
  console.log(
    `${status.name}: ${status.version ?? status.status} · 登录 ${status.auth}`,
  );
if (!statuses.some((status) => status.status === "available")) {
  console.error("请先安装并配置至少一种受支持的 CLI。");
  process.exitCode = 1;
}
console.log(
  "构建产物:",
  existsSync(resolve(root, "dist/plugin/manifest.json"))
    ? "就绪"
    : "请运行 pnpm build",
);
try {
  const response = await fetch(
    `http://${config.host}:${config.runtimePort}/health`,
    { signal: AbortSignal.timeout(3000) },
  );
  console.log("本地服务:", response.ok ? "已连接" : `HTTP ${response.status}`);
} catch {
  console.log("本地服务: 未启动，请运行 pnpm start");
}
console.log(
  "安装和登录检查不代表模型请求已通过；请在插件里发起一轮规划任务验证。",
);
