import { buildPreview } from "./build-preview.js";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
const config = JSON.parse(
  await readFile(resolve(root, "bridge.config.json"), "utf8"),
);
await buildPreview(root);
const runtime = spawn(
  process.execPath,
  ["--import", "tsx", "packages/runtime/src/index.ts"],
  { cwd: root, stdio: "inherit" },
);
const server = await createServer({
  configFile: false,
  root: resolve(root, "packages/figma-plugin/src/ui"),
  plugins: [react()],
  define: {
    __RUNTIME_URL__: JSON.stringify(`http://localhost:${config.runtimePort}`),
  },
  server: { host: config.host, port: config.uiPort, strictPort: true },
});
await server.listen();
server.printUrls();
process.on("SIGINT", () => {
  runtime.kill();
  void server.close();
});
process.on("SIGTERM", () => {
  runtime.kill();
  void server.close();
});
