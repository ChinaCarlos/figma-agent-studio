import { openSync, readSync, closeSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildId, builtAt, type Builds } from "../../shared/src/build.js";
function stamp(file: string) {
  try {
    const fd = openSync(file, "r");
    try {
      const head = Buffer.alloc(192);
      readSync(fd, head);
      return head.toString().match(/\/\/ studio-build ([\w-]+)/)?.[1];
    } finally {
      closeSync(fd);
    }
  } catch {
    return;
  }
}
export function builds(root: string): Builds {
  const path = (p: string) => join(root, "dist", p);
  let plugin: string | undefined;
  try {
    plugin = JSON.parse(
      readFileSync(path("plugin/build.json"), "utf8"),
    ).buildId;
  } catch {}
  return {
    runtime: buildId,
    builtAt,
    mcp: stamp(path("mcp/index.js")),
    preview: stamp(path("preview/index.js")),
    plugin,
  };
}
