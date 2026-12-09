import { resolve, join } from "node:path";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { checkRelease } from "./release-metadata.js";
import { packagePlugin } from "./package-plugin.js";
import { releaseTag } from "../packages/shared/src/updates.js";

const root = resolve(import.meta.dirname, "..");
const release = checkRelease(root)[0];
const local = await packagePlugin(root);
const directory = await mkdtemp(join(tmpdir(), "studio-release-check-"));
try {
  // Private downloads use the release operator's gh login (GH_TOKEN in CI).
  // Credentials are never passed to plugin UI, download URLs or release assets.
  await promisify(execFile)(
    "gh",
    [
      "release",
      "download",
      releaseTag(release.version),
      "--repo",
      "ChinaCarlos/figma-agent-studio",
      "--pattern",
      local.asset,
      "--dir",
      directory,
    ],
    { timeout: 60000, maxBuffer: 1024 * 1024 },
  );
  const bytes = await readFile(join(directory, local.asset));
  if (createHash("sha256").update(bytes).digest("hex") !== local.sha256)
    throw Error(
      "Published plugin ZIP differs from the verified local build. Do not overwrite the release.",
    );
  console.log(
    `Authorized GitHub plugin ZIP verified: ${release.version} (${bytes.length} bytes)`,
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
