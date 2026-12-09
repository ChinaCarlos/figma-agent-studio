import { createHash, timingSafeEqual } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { entries } from "tar";
import { prerelease } from "semver";
import { z } from "zod/v3";
import { SettingsStore } from "./settings.js";
import {
  UPDATE_PACKAGE,
  releaseHistorySchema,
  selectPublishedVersion,
  updateNoticeCommandSchema,
  type UpdateState,
  type UpdateError,
  type Release,
} from "../../shared/src/updates.js";

const registry = "https://registry.npmjs.org";
class UpdateFailure extends Error {
  constructor(readonly code: UpdateError) {
    super(code);
  }
}

async function readLimited(response: Response, limit: number) {
  if (!response.ok) throw new UpdateFailure("registry");
  if (Number(response.headers.get("content-length")) > limit)
    throw new UpdateFailure("manifest");
  const reader = response.body?.getReader();
  if (!reader) throw new UpdateFailure("manifest");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new UpdateFailure("manifest");
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** Read only the JSON entry. Never extract or execute files from a release. */
export async function readReleaseArchive(
  archive: Buffer,
  integrity: string,
  expectedVersion: string,
): Promise<Release[]> {
  const match = /^sha512-([A-Za-z0-9+/]+={0,2})$/.exec(integrity);
  if (!match) throw new UpdateFailure("manifest");
  const actual = createHash("sha512").update(archive).digest();
  const expected = Buffer.from(match[1], "base64");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new UpdateFailure("manifest");
  const tar = gunzipSync(archive, { maxOutputLength: 8 * 1024 * 1024 });
  const manifests: Buffer[] = [];
  for await (const entry of entries(tar, { strict: true })) {
    if (entry.path !== "package/version.json") continue;
    if (entry.type !== "File" || entry.size > 512 * 1024 || manifests.length)
      throw new UpdateFailure("manifest");
    manifests.push(Buffer.from(await entry.bytes()));
  }
  if (manifests.length !== 1) throw new UpdateFailure("manifest");
  const history = releaseHistorySchema.parse(
    JSON.parse(manifests[0].toString("utf8")),
  );
  if (history[0].version !== expectedVersion)
    throw new UpdateFailure("manifest");
  return history;
}

export class UpdateChecker {
  private inFlight?: Promise<UpdateState>;
  private value: UpdateState;
  onChange: () => void = () => {};
  constructor(
    private settings: SettingsStore,
    current: UpdateState["current"],
    private request: typeof fetch = fetch,
  ) {
    const channel = prerelease(current.runtime) ? "beta" : "stable";
    const saved = settings.read("updates");
    this.value = {
      status: "idle",
      channel,
      current,
      cache: saved?.channel === channel ? saved : undefined,
      notice: settings.read("updateNotice"),
    };
  }
  view(): UpdateState {
    return structuredClone(this.value);
  }
  check(): Promise<UpdateState> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.run().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }
  remember(input: unknown): UpdateState {
    const command = updateNoticeCommandSchema.parse(input);
    if (command.version !== this.value.cache?.latestVersion)
      throw Error("Release changed; check for updates again.");
    // Viewing an ignored release manually must not undo the user's choice.
    if (
      command.action === "shown" &&
      this.value.notice?.version === command.version &&
      this.value.notice.ignored
    )
      return this.view();
    const notice = {
      version: command.version,
      ignored: command.action === "ignore",
      remindAfter: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    };
    this.settings.update("updateNotice", notice);
    this.value = { ...this.value, notice };
    this.onChange();
    return this.view();
  }
  private async run() {
    this.value = {
      ...this.value,
      status: "checking",
      error: undefined,
      lastAttemptAt: new Date().toISOString(),
    };
    this.onChange();
    let phase: UpdateError = "network";
    try {
      // Every explicit check revalidates npm; persisted data is display-only fallback.
      const signal = AbortSignal.timeout(20000);
      const metadataBytes = await readLimited(
        await this.request(`${registry}/${UPDATE_PACKAGE}`, {
          signal,
          redirect: "error",
          headers: { accept: "application/json", "cache-control": "no-cache" },
        }),
        4 * 1024 * 1024,
      );
      phase = "registry";
      const metadata = z
        .object({
          "dist-tags": z.record(z.unknown()),
          versions: z.record(z.unknown()),
        })
        .parse(JSON.parse(metadataBytes.toString("utf8")));
      const latestVersion = selectPublishedVersion(
        metadata["dist-tags"],
        this.value.channel,
      );
      if (!latestVersion) throw new UpdateFailure("no-release");
      const published = z
        .object({
          version: z.literal(latestVersion),
          dist: z.object({ tarball: z.string(), integrity: z.string() }),
        })
        .parse(metadata.versions[latestVersion]);
      const expectedUrl = `${registry}/${UPDATE_PACKAGE}/-/${UPDATE_PACKAGE}-${latestVersion}.tgz`;
      if (published.dist.tarball !== expectedUrl)
        throw new UpdateFailure("registry");
      let history =
        this.value.cache?.latestVersion === latestVersion
          ? this.value.cache.history
          : undefined;
      if (!history) {
        phase = "network";
        const archive = await readLimited(
          await this.request(expectedUrl, { signal, redirect: "error" }),
          2 * 1024 * 1024,
        );
        phase = "manifest";
        history = await readReleaseArchive(
          archive,
          published.dist.integrity,
          latestVersion,
        );
      }
      const cache = {
        channel: this.value.channel,
        latestVersion,
        history,
        lastCheckedAt: new Date().toISOString(),
      };
      phase = "storage";
      this.settings.update("updates", cache);
      this.value = { ...this.value, status: "ready", cache, error: undefined };
    } catch (error) {
      this.value = {
        ...this.value,
        status: "error",
        error: error instanceof UpdateFailure ? error.code : phase,
      };
    }
    this.onChange();
    return this.view();
  }
}
