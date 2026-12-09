import { readFile, mkdir, writeFile, lstat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { checkRelease } from "./release-metadata.js";
import {
  pluginAssetName,
  pluginDownload,
  releasePage,
} from "../packages/shared/src/updates.js";

export async function packagePlugin(root: string) {
  const history = checkRelease(root),
    release = history[0];
  const zip = new JSZip();
  const date = new Date(`${release.releasedAt}T00:00:00Z`);
  const files: Record<string, string> = {
    "manifest.json": "dist/plugin/manifest.json",
    "code.js": "dist/plugin/code.js",
    "index.html": "dist/plugin/index.html",
    "安装说明.md": "docs/plugin-install.md",
    LICENSE: "packages/mcp/LICENSE",
  };
  for (const [name, source] of Object.entries(files)) {
    const path = resolve(root, source);
    if (!(await lstat(path)).isFile())
      throw Error(`Expected regular file: ${source}`);
    zip.file(name, await readFile(path), { date });
  }
  const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
  if (manifest.main !== "code.js" || manifest.ui !== "index.html")
    throw Error("Plugin entry points differ from the ZIP allowlist");
  const build = JSON.parse(
    await readFile(join(root, "dist/plugin/build.json"), "utf8"),
  );
  if (build.version !== release.version)
    throw Error("Stale plugin build; rebuild before packaging");
  zip.file("build.json", JSON.stringify(build, null, 2) + "\n", { date });
  const bytes = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });
  const asset = pluginAssetName(release.version);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // All published assets are whitelisted; no source, credentials or settings.
  const output = join(root, "dist/releases", release.version);
  await mkdir(output, { recursive: true });
  const artifacts: Record<string, string | Buffer> = {
    [asset]: bytes,
    "version.json": JSON.stringify(history, null, 2) + "\n",
    SHA256SUMS: `${sha256}  ${asset}\n`,
    "downloads.json":
      JSON.stringify(
        {
          version: release.version,
          releaseUrl: releasePage(release.version),
          plugin: {
            url: pluginDownload(release),
            filename: asset,
            sha256,
            size: bytes.length,
          },
        },
        null,
        2,
      ) + "\n",
  };
  // Rebuilding identical bytes is safe; changing a versioned artifact is not.
  for (const [name, data] of Object.entries(artifacts)) {
    const path = join(output, name);
    try {
      const previous = await readFile(path);
      if (!previous.equals(Buffer.from(data)))
        throw Error(
          `Release asset already exists with different content: ${name}. Bump the version.`,
        );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  for (const [name, data] of Object.entries(artifacts)) {
    try {
      await writeFile(join(output, name), data, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  return { output, asset, sha256, size: bytes.length };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  console.log(
    JSON.stringify(
      await packagePlugin(resolve(import.meta.dirname, "..")),
      null,
      2,
    ),
  );
