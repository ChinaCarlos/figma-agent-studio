import { stamp, buildDefines } from "./build-id.js";
import { build } from "esbuild";
import { mkdir, copyFile, chmod } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { prepareRelease } from "./release-metadata.js";

const root = resolve(import.meta.dirname, "..");
export async function buildMcp() {
  prepareRelease(root);
  const output = resolve(root, "packages/mcp/dist/index.js");
  await build({
    entryPoints: [resolve(root, "packages/mcp/src/cli.ts")],
    outfile: output,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    target: "node22",
    define: buildDefines,
    banner: { js: "#!/usr/bin/env node\n" + stamp },
    logLevel: "info",
  });
  await chmod(output, 0o755);
  await mkdir(resolve(root, "dist/mcp"), { recursive: true });
  await copyFile(output, resolve(root, "dist/mcp/index.js"));
  await chmod(resolve(root, "dist/mcp/index.js"), 0o755);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await buildMcp();
