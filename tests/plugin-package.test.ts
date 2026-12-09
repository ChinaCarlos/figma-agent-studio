import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { packagePlugin } from "../scripts/package-plugin.js";

test("plugin ZIP contains only runtime files, has valid checksums and never replaces a version with different bytes", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "studio-plugin-package-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const directory of ["packages/mcp", "dist/plugin", "docs"])
    await mkdir(join(root, directory), { recursive: true });
  for (const file of [
    "package.json",
    "packages/mcp/package.json",
    "packages/mcp/version.json",
    "packages/mcp/LICENSE",
    "docs/plugin-install.md",
  ])
    await writeFile(
      join(root, file),
      await readFile(join(process.cwd(), file)),
    );
  const version = JSON.parse(
    await readFile(join(root, "package.json"), "utf8"),
  ).version;
  await writeFile(
    join(root, "dist/plugin/manifest.json"),
    JSON.stringify({ main: "code.js", ui: "index.html" }),
  );
  await writeFile(join(root, "dist/plugin/code.js"), "test plugin");
  await writeFile(join(root, "dist/plugin/index.html"), "<html>test</html>");
  await writeFile(
    join(root, "dist/plugin/build.json"),
    JSON.stringify({ version }),
  );
  await writeFile(
    join(root, "dist/plugin/settings.json"),
    "must never publish",
  );
  const first = await packagePlugin(root);
  const bytes = await readFile(join(first.output, first.asset));
  const zip = await JSZip.loadAsync(bytes);
  assert.deepEqual(
    Object.keys(zip.files).sort(),
    [
      "LICENSE",
      "build.json",
      "code.js",
      "index.html",
      "manifest.json",
      "安装说明.md",
    ].sort(),
  );
  assert.equal(createHash("sha256").update(bytes).digest("hex"), first.sha256);
  const downloads = JSON.parse(
    await readFile(join(first.output, "downloads.json"), "utf8"),
  );
  assert.equal(downloads.plugin.sha256, first.sha256);
  assert.ok(downloads.plugin.url.endsWith(first.asset));
  assert.equal((await packagePlugin(root)).sha256, first.sha256);
  await writeFile(join(root, "dist/plugin/code.js"), "changed code");
  await assert.rejects(
    packagePlugin(root),
    /already exists with different content/,
  );
  assert.deepEqual(await readFile(join(first.output, first.asset)), bytes);
  await writeFile(
    join(root, "dist/plugin/build.json"),
    JSON.stringify({ version: "0.0.1" }),
  );
  await assert.rejects(packagePlugin(root), /Stale plugin build/);
});
