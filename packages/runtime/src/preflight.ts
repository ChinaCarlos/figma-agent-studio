import { applyInput, validateInput } from "../../shared/src/tool-contracts.js";
import type { Target, Run } from "../../shared/src/index.js";
import type { Contract } from "../../shared/src/design-system.js";
import { auditDesign } from "./quality.js";
import { randomUUID } from "node:crypto";
import { z } from "zod/v3";
import {
  designSchema,
  mergeDesign,
  type Design,
  type DesignNode,
} from "../../shared/src/index.js";
import { patchInput, skillRead } from "../../shared/src/tool-contracts.js";
import type { SkillRegistry } from "./skill-registry.js";

export function resolveSkillId(registry: SkillRegistry, raw: unknown) {
  const { id, name, path } = skillRead.parse(raw);
  if (!!id === !!name)
    throw Error("Supply one skill ID or one unique skill name.");
  const key = (id ?? name)!;
  if (id && registry.byId.has(id)) return { id, path };
  const options =
    registry.groups.get(key.normalize("NFKC").trim().toLowerCase()) ?? [];
  if (options.length === 1) return { id: options[0].id, path };
  throw Error(
    JSON.stringify({
      code: options.length ? "AMBIGUOUS_SKILL" : "UNKNOWN_SKILL",
      path: id ? "id" : "name",
      suggestion: "Use the exact ID returned by search_design_skills.",
      candidates: options
        .slice(0, 8)
        .map(({ id, repository, revision }) => ({ id, repository, revision })),
      recoverable: true,
    }),
  );
}
type RecordValue = Record<string, any>;
const record = (value: unknown): value is RecordValue =>
  !!value && typeof value === "object" && !Array.isArray(value);
type Issue = {
  code: string;
  path: string;
  suggestion: string;
  recoverable: boolean;
  expected?: string;
  actual?: number | string;
};
const pathOf = (keys: (string | number)[]) =>
  keys
    .map((k) => (typeof k === "number" ? "[" + k + "]" : "." + k))
    .join("")
    .replace(/^\./, "");
const issue = (code: string, path: string, suggestion: string): Issue => ({
  code,
  path,
  suggestion,
  recoverable: true,
});

export function inspectInput(raw: unknown) {
  const fixes: { code: string; path: string }[] = [],
    errors: Issue[] = [];
  const fix = (code: string, path: string) => fixes.push({ code, path });
  const input = structuredClone(raw);
  const normColor = (obj: RecordValue, key: string, path: string) => {
    const value = obj[key];
    if (
      typeof value !== "string" ||
      !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)
    )
      return;
    const next = (
      value.length === 4
        ? "#" +
          value
            .slice(1)
            .split("")
            .map((c) => c + c)
            .join("")
        : value
    ).toUpperCase();
    if (value !== next) {
      obj[key] = next;
      fix("COLOR", path + "." + key);
    }
  };
  const visit = (n: unknown, path: string, depth: number) => {
    if (!record(n)) return;
    if (depth > 10) throw Error("Design nesting exceeds 10 levels.");
    if (depth === 0) {
      for (const [src, dst] of [
        ["name", "title"],
        ["role", "kind"],
      ]) {
        if (!Object.hasOwn(n, src)) continue;
        if (src === "role" && !["page", "overlay"].includes(n.role)) continue;
        if (n[dst] !== undefined && n[src] !== n[dst]) {
          errors.push(
            issue(
              "CONFLICT",
              path + "." + src,
              "Choose one value and keep only " + dst,
            ),
          );
          continue;
        }
        n[dst] = n[src];
        delete n[src];
        fix(src === "name" ? "TITLE" : "KIND", path + "." + dst);
      }
    }
    for (const k of ["fill", "stroke", "color"]) normColor(n, k, path);
    if (record(n.shadow)) normColor(n.shadow, "color", path + ".shadow");
    const g = n.gradient;
    if (record(g)) {
      const p = path + ".gradient";
      normColor(g, "from", p);
      normColor(g, "to", p);
      if (Array.isArray(g.stops)) {
        const stops = g.stops;
        for (const [i, s] of stops.entries())
          if (record(s)) normColor(s, "color", p + ".stops[" + i + "]");
        if (
          stops.length &&
          stops.every(
            (s: any) =>
              record(s) &&
              typeof s.position === "number" &&
              s.position >= 0 &&
              s.position <= 1,
          )
        ) {
          if (
            stops.some(
              (s: any, i: number) =>
                i > 0 && s.position < stops[i - 1].position,
            )
          )
            errors.push(
              issue(
                "STOP_ORDER",
                p + ".stops",
                "Supply complete stops ordered by position.",
              ),
            );
          else {
            if (stops[0].position > 0 && g.from) {
              stops.unshift({ position: 0, color: g.from });
              fix("STOP_START", p + ".stops");
            }
            if (stops.at(-1).position < 1 && g.to) {
              stops.push({ position: 1, color: g.to });
              fix("STOP_END", p + ".stops");
            }
            if (stops[0].color !== g.from || stops.at(-1).color !== g.to)
              errors.push(
                issue(
                  "STOP_CONFLICT",
                  p + ".stops",
                  "Align first and last colors with from and to.",
                ),
              );
          }
        }
      }
    }
    if (Array.isArray(n.children))
      n.children.forEach((child: any, i: number) =>
        visit(child, path + ".children[" + i + "]", depth + 1),
      );
  };
  if (record(input) && Array.isArray(input.screens))
    input.screens.forEach((s: any, i: number) =>
      visit(s, "screens[" + i + "]", 0),
    );
  const result = designSchema.safeParse(input);
  if (!result.success)
    for (const e of result.error.issues.slice(0, 20)) {
      const p = pathOf(e.path);
      if (e.code === "unrecognized_keys") {
        for (const k of e.keys.slice(0, 8))
          errors.push(
            issue(
              "UNKNOWN_FIELD",
              p + "." + k,
              "Remove unsupported field " + k + " or consult get_tool_guide.",
            ),
          );
        continue;
      }
      const err = issue(e.code.toUpperCase(), p, e.message);
      if (e.code === "invalid_type") {
        err.expected = e.expected;
        err.actual = e.received;
        err.suggestion = "Set " + p + " to a valid " + e.expected + ".";
      }
      if (p.endsWith("gradient.stops")) {
        err.expected = "2–64 ordered stops";
        err.suggestion =
          "Supply both endpoints or omit stops for a two-color gradient.";
      }
      errors.push(err);
    }
  return {
    input,
    design: result.success ? result.data : undefined,
    fixes,
    errors,
  };
}

export function layoutAdvice(design: Design) {
  const warnings: Issue[] = [];
  let nodes = 0;
  function visit(
    list: DesignNode[],
    width: number,
    height: number,
    p: string,
    flex: boolean,
  ) {
    list.forEach((n, i) => {
      nodes++;
      const path = p + ".children[" + i + "]";
      if (!flex && !n.hidden && warnings.length < 24) {
        if (
          n.x < 0 ||
          n.y < 0 ||
          n.x + n.width > width + 0.5 ||
          n.y + n.height > height + 0.5
        )
          warnings.push(
            issue(
              "BOUNDS",
              path,
              "Check intentional cropping or reposition " + n.key,
            ),
          );
        if (["input", "button", "card"].includes(n.role ?? "")) {
          for (const b of list.slice(0, i)) {
            if (b.hidden || !["input", "button", "card"].includes(b.role ?? ""))
              continue;
            const dx =
                Math.max(n.x, b.x) - Math.min(n.x + n.width, b.x + b.width),
              dy =
                Math.max(n.y, b.y) - Math.min(n.y + n.height, b.y + b.height);
            if (
              (dx < 0 && dy < 0) ||
              (dx < 0 && dy > 0 && dy < 4) ||
              (dy < 0 && dx > 0 && dx < 4)
            ) {
              warnings.push(
                issue(
                  dx < 0 && dy < 0 ? "OVERLAP" : "GAP",
                  path,
                  "Check spacing between " + n.key + " and " + b.key,
                ),
              );
              break;
            }
          }
        }
      }
      if (n.children) visit(n.children, n.width, n.height, path, !!n.layout);
    });
  }
  design.screens.forEach((s, i) =>
    visit(s.children, s.width, s.height, "screens[" + i + "]", false),
  );
  return { warnings, nodes };
}

export function patchDraft(
  raw: unknown,
  edits: z.infer<typeof patchInput>["edits"],
) {
  const result = structuredClone(raw) as any;
  for (const { path, op, value } of edits) {
    if (
      !/^(title|screens|flows)(?:\.[A-Za-z][A-Za-z0-9_]*|\[(?:0|[1-9]\d{0,4})\])*$/.test(
        path,
      )
    )
      throw Error("Invalid draft path: " + path);
    const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".");
    if (
      parts.some((k) => Object.hasOwn(Object.prototype, k) || k === "prototype")
    )
      throw Error("Unsafe draft path");
    const end = parts.pop()!;
    let parent = result;
    for (const k of parts) {
      if (!parent || !Object.hasOwn(parent, k))
        throw Error("Unknown draft path: " + path);
      parent = parent[k];
    }
    const array = Array.isArray(parent);
    if (
      array
        ? !/^\d+$/.test(end) || Number(end) >= parent.length
        : !record(parent)
    )
      throw Error("Invalid edit path: " + path);
    if (op === "remove") {
      if (!Object.hasOwn(parent, end))
        throw Error("No field to remove: " + path);
      if (array) parent.splice(Number(end), 1);
      else delete parent[end];
    } else {
      if (value === undefined) throw Error("Set requires a value");
      parent[end] = structuredClone(value);
    }
  }
  return result;
}

type Entry = {
  owner: string;
  scope: string;
  input: unknown;
  valid: boolean;
  expires: number;
  base?: string;
};
export class DesignDrafts {
  private items = new Map<string, Entry>();
  constructor(private now = () => Date.now()) {}
  save(
    owner: string,
    scope: string,
    input: unknown,
    valid: boolean,
    base?: string,
  ) {
    if (Buffer.byteLength(JSON.stringify(input)) > 200000)
      throw Error("Draft too large. Split into smaller screens.");
    this.clear();
    while (this.items.size >= 40)
      this.items.delete(this.items.keys().next().value!);
    const id = randomUUID();
    this.items.set(id, {
      owner,
      scope,
      input,
      valid,
      base,
      expires: this.now() + 900000,
    });
    return id;
  }
  get(id: string, owner: string, scope: string) {
    const item = this.items.get(id);
    if (
      !item ||
      item.owner !== owner ||
      item.scope !== scope ||
      item.expires <= this.now()
    )
      throw Error(
        "Expired or mismatched draft. Validate again in this project.",
      );
    return item;
  }
  remove(id: string) {
    this.items.delete(id);
  }
  clear(owner?: string) {
    for (const [id, v] of this.items)
      if (v.expires <= this.now() || v.owner === owner) this.items.delete(id);
  }
}
export function checkMerged(previous: Design | null, design: Design) {
  if (Buffer.byteLength(JSON.stringify(design)) > 70000)
    throw Error("Design exceeds 70,000 UTF-8 bytes.");
  return mergeDesign(previous, design);
}
export function designError(error: unknown): Issue {
  const message =
    error instanceof Error ? error.message : "Check the design fields.";
  const path = message.match(
    /repeated at (screens\[\d+\](?:\.children\[\d+\])+)/,
  )?.[1];
  return issue("DESIGN_CHECK", path ?? "design", message.slice(0, 420));
}

export const drafts = new DesignDrafts();
const ownerSchema = z.string().uuid();
export async function prepareWrite(
  tool: string,
  params: RecordValue,
  target: Target,
  run: Run | undefined,
  system: Contract | undefined,
  call: (tool: string, params: RecordValue) => Promise<any>,
  valid: () => boolean,
) {
  const { draftOwner, system: settings, ...args } = params;
  const owner =
    run?.id ?? (draftOwner ? ownerSchema.parse(draftOwner) : "external");
  const scope = JSON.stringify([
    target.instanceId,
    target.fileKey,
    target.pageId,
    args.designId,
    system?.revision,
  ]);
  const patching = tool === "patch_design_draft";
  const applying = tool === "apply_design";
  const id = patching || applying ? args.draftId : undefined;
  const entry = id
    ? drafts.get(ownerSchema.parse(id), owner, scope)
    : undefined;
  let raw;
  if (patching) {
    const patch = patchInput.parse(args);
    raw = patchDraft(entry!.input, patch.edits);
  } else if (applying) {
    const input = applyInput.parse(args);
    if (!!id === !!input.design)
      throw Error("Supply exactly one design or draftId.");
    if (entry && !entry.valid)
      throw Error("Patch validation errors before applying this draft.");
    raw = entry?.input ?? input.design;
  } else raw = validateInput.parse(args).design;
  const { input, design, fixes, errors } = inspectInput(raw);
  let warnings: Issue[] = [],
    nodes = 0,
    base: string | undefined,
    audit;
  if (design && !errors.length) {
    try {
      const previous = await call("read_design", { designId: args.designId });
      if (!valid()) throw Error("Scope expired");
      const merged = checkMerged(previous.design ?? null, design);
      ({ warnings, nodes } = layoutAdvice(merged));
      if (system && run) audit = auditDesign(merged, system, run, "spec");
      if (target.preflightVersion === 1) {
        const report = await call("studio.validate", {
          designId: args.designId,
          design,
          system: settings,
        });
        if (typeof report.base !== "string")
          throw Error("Update the plugin for canvas preflight.");
        base = report.base;
        if (entry?.base !== undefined && base !== entry.base)
          throw Error("Stale canvas draft. Read and validate again.");
        for (const conflict of report.conflicts)
          errors.push(issue("CONFLICT", "design", conflict));
        for (const key of report.overflow)
          warnings.push(issue("OVERFLOW", key, "Button text does not fit."));
        for (const name of report.substitutions)
          warnings.push(issue("FONT", "design", name));
      } else {
        warnings.push(
          issue(
            "LEGACY",
            "design",
            "Static validation only. Reopen the latest plugin for font, image and manual conflict checks.",
          ),
        );
        base = JSON.stringify(previous.design ?? null);
        if (entry?.base !== undefined && entry.base !== base)
          throw Error("Stale canvas draft. Read and validate again.");
      }
    } catch (err) {
      errors.push(designError(err));
    }
  }
  if (!valid()) throw Error("Task expired. Do not retry this draft.");
  if (id && drafts.get(id, owner, scope) !== entry)
    throw Error("Revalidate the latest draft.");
  const ok = !!design && !errors.length;
  const commit = applying && ok;
  const stale = errors.some((e) => e.suggestion.includes("Stale canvas"));
  const draftId =
    commit || stale
      ? undefined
      : drafts.save(owner, scope, input, ok, base ?? entry?.base);
  if (id) drafts.remove(id);
  const report = {
    valid: ok,
    draftId,
    nodes,
    screens: design?.screens.length,
    fixes: fixes.slice(0, 32),
    errors: errors.slice(0, 16),
    warnings: warnings.slice(0, 32),
    audit,
    live: !!target.preflightVersion,
    next: commit
      ? undefined
      : stale
        ? "Re-read canvas and validate a new draft"
        : ok
          ? "apply_design with draftId"
          : "patch_design_draft with draftId and edits",
  };
  return {
    report,
    commit: commit
      ? {
          design,
          designId: args.designId,
          system: settings,
          ...(target.preflightVersion ? { expectedBase: base } : {}),
        }
      : undefined,
  };
}
