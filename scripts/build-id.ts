import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
function fingerprint() {
  const hash = createHash("sha256");
  for (const dir of ["scripts", "packages"]) {
    for (const name of readdirSync(resolve(root, dir), {
      recursive: true,
      encoding: "utf8",
    }).sort()) {
      const file = name.replaceAll("\\", "/");
      if (dir === "packages" && !/^[^/]+\/src\//.test(file)) continue;
      if (
        /(^|\/)(node_modules|dist)\//.test(file) ||
        !/\.(tsx?|css|html|json)$/.test(file) ||
        file.endsWith(".generated.ts")
      )
        continue;
      hash.update(file).update(readFileSync(resolve(root, dir, name)));
    }
  }
  for (const name of ["package.json", "pnpm-lock.yaml", "bridge.config.json"])
    hash.update(readFileSync(resolve(root, name)));
  let revision = "local";
  try {
    revision = execFileSync("git", ["rev-parse", "--short=9", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {}
  return revision + "-" + hash.digest("hex").slice(0, 10);
}
export const buildId = fingerprint();
const epoch = process.env.SOURCE_DATE_EPOCH;
export const builtAt = (
  epoch === undefined ? new Date() : new Date(Number(epoch) * 1000)
).toISOString();
export const stamp = "// studio-build " + buildId + " " + builtAt;
export const buildDefines = {
  __STUDIO_BUILD__: JSON.stringify(buildId),
  __STUDIO_TIME__: JSON.stringify(builtAt),
};
