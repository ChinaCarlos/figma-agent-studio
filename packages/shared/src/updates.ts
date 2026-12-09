import { z } from "zod/v3";
import { valid, compare, prerelease, gt, gte } from "semver";

export const UPDATE_PACKAGE = "figma-agent-studio-mcp";
export const UPDATE_GUIDE =
  "https://github.com/ChinaCarlos/figma-agent-studio/blob/main/docs/updates.md";
const version = z
  .string()
  .max(80)
  .refine((value) => valid(value) === value);
export const releaseSchema = z
  .object({
    version,
    channel: z.enum(["stable", "beta"]),
    releasedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    components: z
      .object({ plugin: version, runtime: version, mcp: version })
      .strict(),
    notes: z
      .record(z.array(z.string().min(1).max(2000)).min(1).max(30))
      .refine((notes) => Boolean(notes.en?.length && notes["zh-CN"]?.length)),
  })
  .strict()
  .superRefine((release, context) => {
    if (
      release.components.mcp !== release.version ||
      release.channel !== (prerelease(release.version) ? "beta" : "stable")
    )
      context.addIssue({
        code: "custom",
        message: "Release version/channel mismatch",
      });
  });
export const releaseHistorySchema = z
  .array(releaseSchema)
  .min(1)
  .max(200)
  .superRefine((history, context) => {
    if (
      history.some(
        (item, i) =>
          i > 0 && compare(history[i - 1].version, item.version) <= 0,
      )
    )
      context.addIssue({
        code: "custom",
        message: "Release history must be unique and newest first",
      });
  });
export type Release = z.infer<typeof releaseSchema>;
export const updateNoticeSchema = z
  .object({
    version,
    ignored: z.boolean(),
    remindAfter: z.string().datetime(),
  })
  .strict();
export type UpdateNotice = z.infer<typeof updateNoticeSchema>;
export const updateNoticeCommandSchema = z
  .object({
    version,
    action: z.enum(["shown", "later", "ignore"]),
  })
  .strict();
export function shouldNotify(
  release: Release,
  notice?: UpdateNotice,
  now = Date.now(),
) {
  return (
    notice?.version !== release.version ||
    (!notice.ignored && Date.parse(notice.remindAfter) <= now)
  );
}
export const RELEASE_REPOSITORY =
  "https://github.com/ChinaCarlos/figma-agent-studio";
export function releaseTag(value: string) {
  return `${UPDATE_PACKAGE}-v${value}`;
}
export function releasePage(value: string) {
  return `${RELEASE_REPOSITORY}/releases/tag/${releaseTag(value)}`;
}
export function pluginAssetName(value: string) {
  return `figma-agent-studio-plugin-${value}.zip`;
}
// Keep the npm version.json schema compatible with beta.2 readers. Download
// metadata and checksums are separate immutable assets in each GitHub release.
export function pluginDownload(release: Release) {
  return gte(release.version, "0.1.0-beta.3")
    ? `${RELEASE_REPOSITORY}/releases/download/${releaseTag(release.version)}/${pluginAssetName(release.version)}`
    : undefined;
}
export const updateCacheSchema = z
  .object({
    channel: z.enum(["stable", "beta"]),
    lastCheckedAt: z.string().datetime(),
    latestVersion: version,
    history: releaseHistorySchema,
  })
  .strict()
  .refine((cache) => cache.history[0].version === cache.latestVersion);
export type UpdateCache = z.infer<typeof updateCacheSchema>;
export type UpdateError =
  | "network"
  | "registry"
  | "no-release"
  | "manifest"
  | "storage"
  | "unavailable";
export type UpdateState = {
  status: "idle" | "checking" | "ready" | "error";
  channel: "stable" | "beta";
  current: { runtime: string; mcp: string };
  lastAttemptAt?: string;
  cache?: UpdateCache;
  error?: UpdateError;
  notice?: UpdateNotice;
};

export function releaseUpdates(
  release: Release | undefined,
  current: Release["components"],
) {
  if (!release) return [];
  return (["plugin", "runtime", "mcp"] as const).filter(
    (component) =>
      valid(current[component]) &&
      gt(release.components[component], current[component]),
  );
}

export function selectPublishedVersion(
  tags: Record<string, unknown>,
  channel: "stable" | "beta",
) {
  return [...new Set([tags.latest, ...(channel === "beta" ? [tags.beta] : [])])]
    .filter(
      (value): value is string =>
        typeof value === "string" &&
        valid(value) === value &&
        value !== "0.0.0-stage" &&
        (channel === "beta" || prerelease(value) === null),
    )
    .sort((a, b) => compare(b, a))[0];
}
