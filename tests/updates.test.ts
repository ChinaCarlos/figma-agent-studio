import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createSync, WriteEntry } from "tar";
import {
  UpdateChecker,
  readReleaseArchive,
} from "../packages/runtime/src/updates.js";
import { SettingsStore } from "../packages/runtime/src/settings.js";
import {
  releaseHistorySchema,
  releaseUpdates,
  selectPublishedVersion,
  type Release,
} from "../packages/shared/src/updates.js";
import { checkRelease } from "../scripts/release-metadata.js";

const release = (version = "0.1.0-beta.10"): Release => ({
  version,
  channel: version.includes("-") ? "beta" : "stable",
  releasedAt: "2026-12-09",
  components: { plugin: version, runtime: version, mcp: version },
  notes: { en: ["Test release"], "zh-CN": ["测试更新"] },
});
function archive(history: unknown, extra: WriteEntry[] = []) {
  const data = createSync({ gzip: true }, [
    new WriteEntry({ path: "package/version.json" }, JSON.stringify(history)),
    ...extra,
  ]);
  assert.ok(data);
  const bytes = Buffer.concat([...data]);
  return {
    bytes,
    integrity: `sha512-${createHash("sha512").update(bytes).digest("base64")}`,
  };
}
function folder(t: test.TestContext) {
  const root = mkdtempSync(join(tmpdir(), "studio-updates-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function metadata(item: Release, integrity: string) {
  return {
    "dist-tags": { beta: item.version, latest: item.version },
    versions: {
      [item.version]: {
        version: item.version,
        dist: {
          integrity,
          tarball: `https://registry.npmjs.org/figma-agent-studio-mcp/-/figma-agent-studio-mcp-${item.version}.tgz`,
        },
      },
    },
  };
}
test("update selection respects SemVer, channel and actual component versions", () => {
  assert.equal(
    selectPublishedVersion(
      { latest: "0.1.0-beta.10", beta: "0.1.0-beta.2" },
      "beta",
    ),
    "0.1.0-beta.10",
  );
  assert.equal(
    selectPublishedVersion({ latest: "0.1.0-beta.10" }, "stable"),
    undefined,
  );
  assert.equal(
    selectPublishedVersion({ latest: "0.0.0-stage" }, "beta"),
    undefined,
  );
  assert.equal(
    selectPublishedVersion({ latest: "0.1.0", beta: "0.1.0-beta.10" }, "beta"),
    "0.1.0",
  );
  assert.deepEqual(
    releaseUpdates(release(), {
      plugin: "0.1.0-beta.2",
      runtime: "0.1.0",
      mcp: "0.1.0-beta.10",
    }),
    ["plugin"],
  );
  assert.throws(() => releaseHistorySchema.parse([release(), release()]));
  assert.throws(() =>
    releaseHistorySchema.parse([release("0.1.0-beta.2"), release()]),
  );
  assert.throws(() =>
    releaseHistorySchema.parse([{ ...release(), channel: "stable" }]),
  );
});

test("release metadata enforces unified versions and the packaged array", (t) => {
  const root = folder(t);
  mkdirSync(join(root, "packages/mcp"), { recursive: true });
  const item = release();
  const pkg = {
    version: item.version,
    files: ["version.json"],
    publishConfig: { tag: "beta" },
  };
  writeFileSync(join(root, "package.json"), JSON.stringify(pkg));
  writeFileSync(join(root, "packages/mcp/package.json"), JSON.stringify(pkg));
  writeFileSync(
    join(root, "packages/mcp/version.json"),
    JSON.stringify([item]),
  );
  assert.equal(checkRelease(root)[0].version, item.version);
  writeFileSync(
    join(root, "packages/mcp/package.json"),
    JSON.stringify({ ...pkg, version: "0.1.0-beta.2" }),
  );
  assert.throws(() => checkRelease(root), /must match/);
  writeFileSync(
    join(root, "packages/mcp/package.json"),
    JSON.stringify({ ...pkg, files: [] }),
  );
  assert.throws(() => checkRelease(root), /included/);
});

test("release archive verifies integrity, version and a single regular JSON entry without extracting files", async () => {
  const item = release();
  const bundle = archive(
    [item],
    [
      new WriteEntry(
        { path: "package/ignored.js" },
        "throw Error('never execute')",
      ),
    ],
  );
  assert.deepEqual(
    await readReleaseArchive(bundle.bytes, bundle.integrity, item.version),
    [item],
  );
  await assert.rejects(
    readReleaseArchive(Buffer.from("tampered"), bundle.integrity, item.version),
  );
  await assert.rejects(
    readReleaseArchive(bundle.bytes, bundle.integrity, "9.0.0"),
  );
  const duplicate = archive(
    [item],
    [new WriteEntry({ path: "package/version.json" }, "[]")],
  );
  await assert.rejects(
    readReleaseArchive(duplicate.bytes, duplicate.integrity, item.version),
  );
  const wrongShape = archive({ releases: [item] });
  await assert.rejects(
    readReleaseArchive(wrongShape.bytes, wrongShape.integrity, item.version),
  );
});

test("checks deduplicate in flight, revalidate each time and persist fallback without losing preferences", async (t) => {
  const root = folder(t),
    settings = new SettingsStore(root);
  settings.patch({ theme: "blue", language: "fr" });
  const item = release(),
    bundle = archive([item]);
  let offline = false,
    registryCalls = 0,
    tarCalls = 0;
  let unblock!: () => void;
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  const request = (async (url: string | URL | Request) => {
    if (offline) throw new TypeError("network down");
    if (String(url).endsWith(".tgz")) {
      tarCalls++;
      return new Response(bundle.bytes);
    }
    registryCalls++;
    await gate;
    return Response.json(metadata(item, bundle.integrity));
  }) as typeof fetch;
  const current = { runtime: "0.1.0-beta.2", mcp: "0.1.0-beta.2" };
  const checker = new UpdateChecker(settings, current, request);
  const first = checker.check(),
    concurrent = checker.check();
  assert.equal(first, concurrent);
  assert.equal(checker.view().status, "checking");
  unblock();
  assert.equal((await first).status, "ready");
  assert.equal(registryCalls, 1);
  assert.equal(tarCalls, 1);
  await checker.check();
  assert.equal(registryCalls, 2);
  assert.equal(tarCalls, 1);
  const restored = new SettingsStore(root);
  assert.equal(restored.snapshot().preferences.language, "fr");
  const reopened = new UpdateChecker(restored, current, request);
  assert.equal(reopened.view().status, "idle");
  assert.equal(reopened.view().cache?.latestVersion, item.version);
  offline = true;
  const failed = await reopened.check();
  assert.equal(failed.status, "error");
  assert.equal(failed.error, "network");
  assert.equal(failed.cache?.latestVersion, item.version);
});

test("unpublished channels, bad manifests and storage failures never report up to date", async (t) => {
  const settings = new SettingsStore(folder(t)),
    item = release(),
    bundle = archive([item]);
  const request = (async () =>
    Response.json(metadata(item, bundle.integrity))) as typeof fetch;
  const stable = new UpdateChecker(
    settings,
    { runtime: "0.1.0", mcp: "0.1.0" },
    request,
  );
  assert.equal((await stable.check()).error, "no-release");
  const malicious = metadata(item, bundle.integrity);
  malicious.versions[item.version].dist.tarball =
    "https://example.com/other.tgz";
  const invalid = new UpdateChecker(
    settings,
    { runtime: "0.1.0-beta.2", mcp: "0.1.0-beta.2" },
    (async () => Response.json(malicious)) as typeof fetch,
  );
  assert.equal((await invalid.check()).error, "registry");
  const wrong = new UpdateChecker(
    settings,
    { runtime: "0.1.0-beta.2", mcp: "0.1.0-beta.2" },
    (async (url) =>
      String(url).endsWith(".tgz")
        ? new Response("broken")
        : Response.json(metadata(item, bundle.integrity))) as typeof fetch,
  );
  assert.equal((await wrong.check()).error, "manifest");
  const working = new UpdateChecker(
    settings,
    { runtime: "0.1.0-beta.2", mcp: "0.1.0-beta.2" },
    (async (url) =>
      String(url).endsWith(".tgz")
        ? new Response(bundle.bytes)
        : Response.json(metadata(item, bundle.integrity))) as typeof fetch,
  );
  settings.update = () => {
    throw Error("disk full");
  };
  assert.equal((await working.check()).error, "storage");
  assert.equal(working.view().cache, undefined);
});

test("update reminders persist for a day, ignore only their release and never change after a failed write", async (t) => {
  const { shouldNotify } = await import("../packages/shared/src/updates.js");
  const root = folder(t),
    settings = new SettingsStore(root),
    item = release();
  settings.update("updates", {
    channel: "beta",
    latestVersion: item.version,
    history: [item],
    lastCheckedAt: new Date().toISOString(),
  });
  const checker = new UpdateChecker(settings, {
    runtime: "0.1.0-beta.2",
    mcp: "0.1.0-beta.2",
  });
  assert.ok(shouldNotify(item));
  const shown = checker.remember({
    version: item.version,
    action: "shown",
  }).notice!;
  assert.equal(shouldNotify(item, shown), false);
  assert.equal(
    shouldNotify(item, shown, Date.parse(shown.remindAfter) + 1),
    true,
  );
  checker.remember({ version: item.version, action: "ignore" });
  const restored = new UpdateChecker(
    new SettingsStore(root),
    checker.view().current,
  );
  assert.equal(restored.view().notice?.ignored, true);
  assert.equal(
    shouldNotify(item, restored.view().notice, Date.now() + 1000000000),
    false,
  );
  assert.equal(
    shouldNotify(release("0.1.0-beta.11"), restored.view().notice),
    true,
  );
  assert.equal(
    restored.remember({ version: item.version, action: "shown" }).notice
      ?.ignored,
    true,
  );
  assert.throws(
    () => checker.remember({ version: "9.0.0", action: "ignore" }),
    /Release changed/,
  );
  settings.update = () => {
    throw Error("disk full");
  };
  assert.throws(
    () => checker.remember({ version: item.version, action: "later" }),
    /disk full/,
  );
  assert.equal(checker.view().notice?.ignored, true);
});
