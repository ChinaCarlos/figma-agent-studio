import { domains } from "./skill-intent.js";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod/v3";
import {
  contractSchema,
  tokenSchema,
  contractUpdate,
  keys,
  sourceKind,
  type Contract,
  type Settings,
  type TokenKey,
  type Tokens,
} from "../../shared/src/design-system.js";
import type { Run, Design, DesignNode } from "../../shared/src/index.js";

export function settingsOf({
  tokens,
  revision,
  platform,
  fidelity,
}: Contract): Settings {
  return { tokens, revision, platform, fidelity };
}
function tint(color: string, amount: number) {
  return (
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          parseInt(color.slice(i, i + 2), 16) * (1 - Math.abs(amount)) +
            Math.max(0, amount) * 255,
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function neutral(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (
    "#" +
    Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)
      .toString(16)
      .padStart(2, "0")
      .repeat(3)
  );
}
function derive(t: Tokens) {
  return {
    accent: t.primary,
    check: t.primary,
    focus: t.primary,
    primaryHover: tint(t.primary, 0.14),
    primaryActive: tint(t.primary, -0.14),
    accentHover: tint(t.accent, 0.14),
    checkHover: tint(t.check, 0.14),
    checkActive: tint(t.check, -0.14),
    menuSelected: tint(t.accent, 0.91),
  };
}
function defaults(p: Contract["platform"], wire: boolean): Tokens {
  const admin = p === "op",
    mobile = p === "h5" || p === "app";
  const primary = wire
    ? "#454545"
    : admin
      ? "#1677FF"
      : p === "h5"
        ? "#C74421"
        : p === "app"
          ? "#6542DD"
          : "#126B63";
  const t: Tokens = {
    primary,
    accent: primary,
    check: primary,
    focus: primary,
    accentHover: primary,
    primaryHover: primary,
    primaryActive: primary,
    checkHover: primary,
    checkActive: primary,
    menuSelected: primary,
    background: "#F5F7FA",
    surface: "#FFFFFF",
    foreground: "#182133",
    secondary: "#586479",
    border: "#CFD5DF",
    onPrimary: "#FFFFFF",
    success: "#13774D",
    danger: "#C92C3B",
    warning: "#AB6100",
    disabled: "#EFF1F5",
    disabledText: "#727C8A",
    tableHeader: "#F4F6F9",
    mask: "#000000",
    maskOpacity: 0.45,
    fontFamily: "PingFang SC",
    fontSize: mobile ? 15 : 14,
    fontWeight: 400,
    lineHeight: 22,
    titleSize: admin ? 20 : 24,
    titleWeight: 600,
    titleLineHeight: admin ? 28 : 32,
    controlHeight: admin ? 32 : 44,
    controlRadius: admin ? 6 : 10,
    cardRadius: admin ? 8 : 16,
    dialogRadius: admin ? 8 : 20,
    gap: 16,
    pageInset: mobile ? 16 : 24,
    rowHeight: admin ? 55 : 56,
    columns: mobile ? 4 : admin ? 24 : 12,
    viewport: mobile ? 390 : 1440,
    iconSize: admin ? 16 : 20,
    iconStroke: 1.75,
    shadowBlur: wire ? 0 : 16,
    shadowY: wire ? 0 : 4,
    shadowOpacity: wire ? 0 : 0.09,
    motionMs: 180,
  };
  Object.assign(t, derive(t));
  // Project the Ant Design default light tokens into Figma's opaque sRGB fields.
  // HTML uses the library's native theme. Keep this projection covered by token tests.
  if (admin)
    Object.assign(t, {
      background: "#F5F5F5",
      foreground: "#1F1F1F",
      secondary: "#595959",
      border: "#D9D9D9",
      disabled: "#F5F5F5",
      disabledText: "#BFBFBF",
      tableHeader: "#FAFAFA",
      success: "#52C41A",
      warning: "#FAAD14",
      danger: "#FF4D4F",
      primaryHover: "#4096FF",
      primaryActive: "#0958D9",
      accentHover: "#4096FF",
      checkHover: "#4096FF",
      checkActive: "#0958D9",
      menuSelected: "#E6F4FF",
      motionMs: 200,
    } satisfies Partial<Tokens>);
  if (wire)
    for (const key of keys)
      if (String(t[key]).startsWith("#"))
        Object.assign(t, { [key]: neutral(String(t[key])) });
  return t;
}
function platformOf(run: Run): Contract["platform"] {
  const p = run.project!;
  const scene =
    p.plan?.scene && !/^(desktop|web|pc)$/i.test(p.plan.scene)
      ? p.plan.scene
      : p.title;
  return domains(scene).includes("admin")
    ? "op"
    : /h5|活动/i.test(scene)
      ? "h5"
      : /app|手机|移动|ios|安卓/i.test(scene)
        ? "app"
        : "web";
}
function completeOrigins(c: Contract) {
  for (const key of keys) {
    const o = (c.origins[key] ??= { source: "default", revision: c.revision });
    o.confidence =
      o.source === "reference"
        ? "measured"
        : o.source === "screenshot" || o.source === "inferred"
          ? "estimated"
          : o.source === "default"
            ? "fallback"
            : "declared";
  }
  return c;
}
// Earlier projects may predate specific tokens. Only fill absent keys.
// Keep rejecting invalid values and unknown schema versions.
const storedContract = contractSchema
  .extend({ tokens: tokenSchema.partial() })
  .transform((c) => {
    const preset = defaults(c.platform, c.fidelity === "wireframe");
    const tokens = { ...preset, ...c.tokens };
    Object.assign(tokens, derive(tokens), c.tokens);
    for (const k of keys) if (c.tokens[k] === undefined) delete c.origins[k];
    return completeOrigins({ ...c, tokens });
  });
export function seed(run: Run, previous?: Settings): Contract {
  const p = run.project!;
  const platform = previous?.platform ?? platformOf(run);
  const fidelity = previous?.fidelity ?? p.style ?? "visual";
  const wire = fidelity === "wireframe";
  const tokens = { ...defaults(platform, wire), ...previous?.tokens };
  const origins: Contract["origins"] = {};
  for (const key of keys)
    origins[key] = {
      source: previous ? "project" : "default",
      revision: previous?.revision ?? 1,
    };
  return completeOrigins(
    contractSchema.parse({
      schemaVersion: 1,
      revision: previous?.revision ?? 1,
      fidelity,
      platform,
      direction: wire
        ? "Neutral wireframe"
        : {
            op: "Ant Design 6 admin prototype",
            app: "Mobile editorial",
            h5: "Campaign",
            web: "Responsive web",
          }[platform],
      tokens,
      origins,
      changed: [],
      conflicts: [],
    }),
  );
}
export function resolveContract(
  base: Contract,
  raw: unknown,
  run: Run,
  archive: Contract[] = [],
): Contract {
  const change = contractUpdate.parse(raw);
  if (base.revision !== change.base)
    throw Error("Design revision changed. Read get_design_contract again.");
  const next = structuredClone(base);
  next.revision++;
  const conflicts = new Set<TokenKey>();
  if (change.restore !== undefined) {
    if (change.layers || change.direction || change.platform)
      throw Error("Restore separately");
    const prior = archive.find((c) => c.revision === change.restore);
    if (!prior) throw Error("Unknown design revision");
    Object.assign(next, structuredClone(prior), { revision: next.revision });
  } else {
    if (change.direction) next.direction = change.direction;
    if (change.platform) next.platform = change.platform;
    if (run.project?.style) next.fidelity = run.project.style;
    const defaultsChanged =
      next.platform !== base.platform || next.fidelity !== base.fidelity;
    const preset = defaults(next.platform, next.fidelity === "wireframe");
    if (defaultsChanged) {
      if (!change.direction)
        next.direction =
          next.fidelity === "wireframe"
            ? "Neutral wireframe"
            : {
                op: "Ant Design 6 admin prototype",
                app: "Mobile editorial",
                h5: "Campaign",
                web: "Responsive web",
              }[next.platform];
      for (const key of keys)
        if (
          next.origins[key]?.source === "default" ||
          (next.fidelity === "wireframe" &&
            String(next.tokens[key]).startsWith("#"))
        ) {
          Object.assign(next.tokens, { [key]: preset[key] });
          next.origins[key] = { source: "default", revision: next.revision };
        }
    }
    const rank = (k: typeof sourceKind._type) => sourceKind.options.indexOf(k);
    for (const layer of change.layers ?? []) {
      const skill =
        layer.source === "skill"
          ? [...run.events]
              .reverse()
              .find(
                (e) =>
                  e.kind === "skill.loaded" &&
                  e.data.primary !== false &&
                  e.data.name === layer.label,
              )?.data
          : undefined;
      if (layer.source === "skill" && !skill)
        throw Error("Read the matching skill before citing it");
      for (const key of keys) {
        let value = layer.tokens[key];
        if (value === undefined) continue;
        const declared = skill?.profile?.tokens?.[key];
        if (
          declared !== undefined &&
          String(declared).toLowerCase() !== String(value).toLowerCase()
        )
          throw Error(
            "Skill token mismatch for " +
              key +
              ". Use the declared value or cite its actual source.",
          );
        if (
          next.fidelity === "wireframe" &&
          typeof value === "string" &&
          value.startsWith("#")
        )
          value = neutral(value);
        const old = next.origins[key];
        const frozen =
          old &&
          old.revision < next.revision &&
          old.source !== "default" &&
          old.source !== "inferred" &&
          old.source !== "screenshot";
        const priority = frozen
          ? rank("project")
          : rank(old?.source ?? "default");
        if (old?.source !== "default" && value !== next.tokens[key])
          conflicts.add(key);
        if (priority > rank(layer.source)) continue;
        if (
          value === next.tokens[key] &&
          old?.source === layer.source &&
          old.label === layer.label &&
          old.sourceVersion === skill?.revision
        )
          continue;
        Object.assign(next.tokens, { [key]: value });
        next.origins[key] = {
          source: layer.source,
          ...(layer.label ? { label: layer.label } : {}),
          revision: next.revision,
          ...(skill?.revision ? { sourceVersion: skill.revision } : {}),
        };
      }
    }
    for (const key of Object.keys(derive(next.tokens)) as (keyof ReturnType<
      typeof derive
    >)[]) {
      if (next.origins[key]?.source !== "default") continue;
      if (
        next.tokens.primary === base.tokens.primary &&
        next.tokens.accent === base.tokens.accent &&
        next.tokens.check === base.tokens.check
      )
        continue;
      const standard =
        next.tokens.primary === preset.primary &&
        next.tokens.accent === preset.accent &&
        next.tokens.check === preset.check;
      next.tokens[key] = standard ? preset[key] : derive(next.tokens)[key];
      next.origins[key] = { source: "default", revision: next.revision };
    }
  }
  next.changed = keys.filter((k) => next.tokens[k] !== base.tokens[k]);
  next.conflicts = [...conflicts];
  if (
    !next.changed.length &&
    base.direction === next.direction &&
    base.platform === next.platform &&
    base.fidelity === next.fidelity &&
    JSON.stringify(base.origins) === JSON.stringify(next.origins)
  )
    return { ...base, conflicts: next.conflicts };
  return completeOrigins(contractSchema.parse(next));
}
export function inspectStyles(d: Design) {
  const counts = new Map<string, Map<string, number>>();
  function add(group: string, value: unknown) {
    if (value === undefined) return;
    const list = counts.get(group) ?? new Map<string, number>();
    const k = String(value);
    list.set(k, (list.get(k) ?? 0) + 1);
    counts.set(group, list);
  }
  function visit(n: DesignNode) {
    const role = n.role ?? n.type;
    for (const attr of [
      "color",
      "fill",
      "fontFamily",
      "fontWeight",
      "lineHeight",
      "fontSize",
      "radius",
      "height",
      "stroke",
    ] as const)
      add(role + "." + attr, n[attr]);
    n.children?.forEach(visit);
  }
  for (const screen of d.screens) {
    add("page.width", screen.width);
    add("page.fill", screen.fill);
    screen.children.forEach(visit);
  }
  return Object.fromEntries(
    [...counts].map(([k, v]) => [
      k,
      [...v]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([value, count]) => ({ value, count })),
    ]),
  );
}
const valid = (s: string) => {
  if (!/^[a-zA-Z0-9_-]{1,90}$/.test(s)) throw Error("Invalid design ID");
  return s;
};
export class DesignSystems {
  private drafts = new WeakMap<Run, Contract>();
  constructor(private root: string) {}
  private dir(session: string) {
    return join(this.root, ".local", "design-projects", valid(session));
  }
  private path(session: string, id: string) {
    return join(this.dir(session), valid(id) + ".json");
  }
  versions(session: string, id: string) {
    const file = this.path(session, id);
    return existsSync(file)
      ? z.array(storedContract).parse(JSON.parse(readFileSync(file, "utf8")))
      : [];
  }
  begin(session: string, run: Run, previous?: Settings) {
    const current =
      this.versions(session, run.project!.projectId).at(-1) ??
      seed(run, previous);
    const next =
      run.project?.style && run.project.style !== current.fidelity
        ? resolveContract(current, { base: current.revision }, run)
        : current;
    this.drafts.set(run, next);
    return next;
  }
  current(run: Run) {
    return this.drafts.get(run);
  }
  update(session: string, run: Run, raw: unknown) {
    const current = this.current(run);
    if (!current) throw Error("Bind a project first");
    const next = resolveContract(
      current,
      raw,
      run,
      this.versions(session, run.project!.projectId),
    );
    this.drafts.set(run, next);
    return next;
  }
  commit(session: string, run: Run) {
    const next = this.current(run);
    if (!next) return;
    const id = run.project!.projectId,
      versions = this.versions(session, id);
    const latest = versions.at(-1);
    if (latest?.revision === next.revision) {
      if (
        keys.some((key) => latest.tokens[key] !== next.tokens[key]) ||
        latest.direction !== next.direction ||
        latest.fidelity !== next.fidelity ||
        latest.platform !== next.platform
      )
        throw Error("Conflicting design revision");
      return;
    }
    if (latest && latest.revision > next.revision)
      throw Error("Stale design revision");
    mkdirSync(this.dir(session), { recursive: true, mode: 0o700 });
    const path = this.path(session, id);
    writeFileSync(
      path + ".tmp",
      JSON.stringify([...versions.slice(-19), next]),
      { mode: 0o600 },
    );
    renameSync(path + ".tmp", path);
    return next;
  }
  remove(session: string) {
    rmSync(this.dir(session), { recursive: true, force: true });
  }
}
