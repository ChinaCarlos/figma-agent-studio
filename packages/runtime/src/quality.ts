import { z } from "zod/v3";
import type { Design, DesignNode, Run } from "../../shared/src/index.js";
import {
  roleStyle,
  tokenSchema,
  componentRoles,
  type Contract,
} from "../../shared/src/design-system.js";

const ruleSchema = z
  .object({
    tokens: tokenSchema.partial().optional(),
    requiredRoles: z.array(componentRoles).max(24).optional(),
    minTap: z.number().min(16).max(100).optional(),
    minBody: z.number().min(8).max(40).optional(),
  })
  .strict();

export function parseProfile(text: string | undefined) {
  if (!text || text.length > 8192) return;
  try {
    return ruleSchema.parse(JSON.parse(text));
  } catch {
    return;
  }
}

const normalized = (val: unknown) =>
  typeof val === "string"
    ? val.toLowerCase()
    : typeof val === "number"
      ? Math.round(val * 100) / 100
      : val;
export function auditDesign(
  design: Design,
  c: Contract,
  run: Run,
  source: "canvas" | "preview" | "spec",
  explicitStyles?: Record<string, Record<string, string | number>>,
) {
  const issues: {
    node: string;
    field: string;
    expected: unknown;
    actual: unknown;
  }[] = [];
  const roles = new Set<string>();
  const sources = [
    ...new Set(
      Object.values(c.origins).flatMap((o) =>
        o.source === "skill" && o.label ? [o.label] : [],
      ),
    ),
  ];
  const seen = new Set<string>();
  const profiles = run.events.flatMap((e) => {
    if (e.kind !== "skill.loaded" || !e.data.profile) return [];
    const key = e.data.name + "@" + e.data.revision;
    if (seen.has(key)) return [];
    seen.add(key);
    const profile = ruleSchema.safeParse(e.data.profile);
    return profile.success &&
      e.data.profile &&
      sources.includes(e.data.name) &&
      Object.values(c.origins).some(
        (o) =>
          o.source === "skill" &&
          o.label === e.data.name &&
          o.sourceVersion === e.data.revision,
      )
      ? [profile.data]
      : [];
  });
  let differences = 0,
    tagged = 0,
    total = 0,
    overrides = 0,
    matched = 0;
  function issue(
    node: string,
    field: string,
    expected: unknown,
    actual?: unknown,
  ) {
    differences++;
    if (issues.length < 12) issues.push({ node, field, expected, actual });
  }
  function visit(node: DesignNode, page: string) {
    total++;
    const id = page + "/" + node.key;
    if (node.role) {
      roles.add(node.role);
      tagged++;
      const defaults = roleStyle(node.role, c.tokens, node.variant, node.state);
      for (const field of [
        "fontSize",
        "lineHeight",
        "fontFamily",
        "radius",
        "fill",
        "color",
        "stroke",
      ] as const) {
        const expected = defaults[field];
        if (expected === undefined) continue;
        const value =
          field === "fill" && (node.gradient || node.imageHash)
            ? (node.gradient?.type ?? "image")
            : node[field];
        const explicit =
          source === "spec" ? value : explicitStyles?.[id]?.[field];
        if (source === "spec" && value === undefined) continue;
        if (
          explicit !== undefined &&
          normalized(explicit) !== normalized(expected)
        ) {
          overrides++;
          if (normalized(explicit) !== normalized(value))
            issue(id, field, explicit, value);
        } else if (normalized(expected) === normalized(value)) matched++;
        else issue(id, field, expected, value);
      }
      for (const p of profiles) {
        if (
          node.role === "button" &&
          p.minTap &&
          Math.min(node.width, node.height) < p.minTap
        )
          issue(id, "minTap", p.minTap, Math.min(node.width, node.height));
        if (
          node.role === "body" &&
          p.minBody &&
          (node.fontSize ?? c.tokens.fontSize) < p.minBody
        )
          issue(id, "minBody", p.minBody, node.fontSize ?? c.tokens.fontSize);
      }
    } else if (
      /(?:^|[_-])(button|btn|input|card|dialog|tab|heading)(?:$|[_-])/i.test(
        node.key,
      ) &&
      node.type !== "text"
    )
      issue(id, "role", "component");
    node.children?.forEach((child) => visit(child, page));
  }
  for (const screen of design.screens)
    screen.children.forEach((n) => visit(n, screen.key));
  if (!tagged && total > 0)
    issue(design.screens[0].key, "role", "semantic roles", 0);
  for (const p of profiles)
    for (const role of p.requiredRoles ?? [])
      if (!roles.has(role)) issue(design.screens[0].key, "role", role);
  return {
    source,
    total,
    tagged,
    differences,
    matched,
    overrides: source === "spec" || explicitStyles ? overrides : undefined,
    issues,
    sources,
  };
}
