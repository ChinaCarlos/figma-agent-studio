import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { checkRelease } from "./release-metadata.js";
import { packagePlugin } from "./package-plugin.js";
import { pluginDownload } from "../packages/shared/src/updates.js";

const root = resolve(import.meta.dirname, "..");
const release = checkRelease(root)[0];
const local = await packagePlugin(root);
const url = pluginDownload(release);
if (!url) throw Error("This release has no plugin ZIP URL");
const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
if (!response.ok)
  throw Error(
    `Plugin ZIP is not available (${response.status}). Publish the GitHub release before npm.`,
  );
const bytes = Buffer.from(await response.arrayBuffer());
if (createHash("sha256").update(bytes).digest("hex") !== local.sha256)
  throw Error(
    "Published plugin ZIP differs from the verified local build. Do not overwrite the release.",
  );
console.log(
  `GitHub plugin ZIP verified: ${release.version} (${bytes.length} bytes)`,
);
