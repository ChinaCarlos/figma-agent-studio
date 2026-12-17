import { buildDefines, buildId, builtAt } from "./build-id.js";
import { buildPreview } from "./build-preview.js";
import { build } from "esbuild";
import { build as viteBuild } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildMcp } from "./build-mcp.js";
import {
  PRODUCT_NAME,
  PRODUCT_VERSION,
} from "../packages/shared/src/product.js";

const root = resolve(import.meta.dirname, "..");
const config = JSON.parse(
  await readFile(resolve(root, "bridge.config.json"), "utf8"),
);
for (const port of [config.runtimePort, config.uiPort])
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Invalid port");
if (config.host !== "127.0.0.1" || config.runtimePort === config.uiPort)
  throw new Error("Use distinct loopback ports");
await mkdir(resolve(root, "dist/plugin"), { recursive: true });
await writeFile(
  resolve(
    root,
    "packages/figma-plugin/src/legacy/shared/bridge-port.generated.ts",
  ),
  `// Generated from bridge.config.json\nexport const DEFAULT_BRIDGE_PORT = ${config.runtimePort};\n`,
);
await viteBuild({
  configFile: false,
  root: resolve(root, "packages/figma-plugin/src/ui"),
  plugins: [react(), viteSingleFile()],
  define: {
    __RUNTIME_URL__: JSON.stringify(`http://localhost:${config.runtimePort}`),
  },
  build: {
    outDir: resolve(root, "dist/plugin"),
    emptyOutDir: false,
    target: "es2020",
  },
});
await build({
  entryPoints: [resolve(root, "packages/figma-plugin/src/main/index.ts")],
  outfile: resolve(root, "dist/plugin/code.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2018",
  define: {
    ...buildDefines,
    __PLUGIN_VERSION__: JSON.stringify(PRODUCT_VERSION),
  },
  logLevel: "info",
});
for (const name of ["runtime"])
  await build({
    entryPoints: [resolve(root, `packages/${name}/src/index.ts`)],
    outfile: resolve(root, `dist/${name}/index.js`),
    bundle: true,
    platform: "node",
    define: buildDefines,
    format: "esm",
    packages: "external",
    target: "node22",
    logLevel: "info",
  });
await buildPreview(root);
await buildMcp();
await writeFile(
  resolve(root, "dist/plugin/manifest.json"),
  JSON.stringify(
    {
      name: PRODUCT_NAME,
      id: "1712386332913413893",
      api: "1.0.0",
      main: "code.js",
      ui: "index.html",
      editorType: ["figma"],
      documentAccess: "dynamic-page",
      networkAccess: {
        allowedDomains: [
          `http://localhost:${config.runtimePort}`,
          `ws://localhost:${config.runtimePort}`,
        ],
        reasoning: "Connect to Figma Agent Studio on this computer.",
      },
    },
    null,
    2,
  ),
);
console.log("Plugin: dist/plugin/manifest.json");
await writeFile(
  resolve(root, "dist/plugin/build.json"),
  JSON.stringify({ version: PRODUCT_VERSION, buildId, builtAt }, null, 2) +
    "\n",
);
