import { z } from "zod/v3";
import type { Design, DesignNode } from "./index.js";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const family = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[\p{L}\p{N}\p{M} ._-]+$/u);
const size = z.number().min(8).max(160);
const weight = z.number().int().min(100).max(900);
const radius = z.number().min(0).max(200);
const gap = z.number().min(0).max(500);
const height = z.number().min(12).max(240);
export const tokenSchema = z
  .object({
    primary: hex,
    primaryHover: hex,
    primaryActive: hex,
    accent: hex,
    accentHover: hex,
    check: hex,
    checkHover: hex,
    checkActive: hex,
    background: hex,
    surface: hex,
    foreground: hex,
    secondary: hex,
    border: hex,
    onPrimary: hex,
    success: hex,
    danger: hex,
    warning: hex,
    disabled: hex,
    disabledText: hex,
    menuSelected: hex,
    tableHeader: hex,
    focus: hex,
    mask: hex,
    maskOpacity: z.number().min(0).max(1),
    fontFamily: family,
    fontSize: size,
    fontWeight: weight,
    lineHeight: height,
    titleSize: size,
    titleWeight: weight,
    titleLineHeight: height,
    controlHeight: height,
    controlRadius: radius,
    cardRadius: radius,
    dialogRadius: radius,
    gap,
    pageInset: gap,
    rowHeight: height,
    columns: z.number().int().min(1).max(24),
    viewport: z.number().int().min(240).max(1920),
    iconSize: size,
    iconStroke: z.number().min(0.5).max(12),
    shadowBlur: gap,
    shadowY: gap,
    shadowOpacity: z.number().min(0).max(1),
    motionMs: z.number().int().min(0).max(1500),
  })
  .strict();
export type Tokens = z.infer<typeof tokenSchema>;
export type TokenKey = keyof Tokens;
export const keys = Object.keys(tokenSchema.shape) as TokenKey[];
export const platform = z.enum(["op", "app", "h5", "web"]);
export const sourceKind = z.enum([
  "default",
  "inferred",
  "screenshot",
  "reference",
  "skill",
  "project",
  "user",
]);
const label = z.string().trim().min(1).max(128);
export const tokenLayer = z
  .object({
    source: sourceKind.exclude(["default", "project"]),
    label: label.optional(),
    tokens: tokenSchema.partial(),
  })
  .strict();
export const revision = z.number().int().min(0);
export const contractUpdate = z
  .object({
    base: revision.describe(
      "Current design revision returned by get_design_contract, including for new projects.",
    ),
    direction: label.optional(),
    platform: platform.optional(),
    layers: z
      .array(tokenLayer)
      .max(8)
      .optional()
      .describe(
        "Ordered design evidence. For skill use its exact loaded skill name as label. user is reserved for explicit user directions.",
      ),
    restore: revision
      .optional()
      .describe(
        "Restore a previous contract as a new revision. Do not mix with edits.",
      ),
  })
  .strict();
export const provenance = z
  .object({
    source: sourceKind,
    confidence: z
      .enum(["declared", "measured", "estimated", "fallback"])
      .optional(),
    label: label.optional(),
    revision,
    sourceVersion: z.string().max(100).optional(),
  })
  .strict();
export const contractSchema = z
  .object({
    schemaVersion: z.literal(1),
    revision,
    platform,
    fidelity: z.enum(["wireframe", "visual"]),
    direction: label,
    tokens: tokenSchema,
    origins: z.record(tokenSchema.keyof(), provenance),
    changed: z.array(tokenSchema.keyof()),
    conflicts: z.array(tokenSchema.keyof()),
  })
  .strict();
export type Contract = z.infer<typeof contractSchema>;
export type Settings = Pick<
  Contract,
  "tokens" | "revision" | "platform" | "fidelity"
>;
export const componentRoles = z.enum([
  "page",
  "surface",
  "card",
  "dialog",
  "heading",
  "body",
  "muted",
  "button",
  "buttonLabel",
  "input",
  "menu",
  "tableHeader",
  "tableRow",
  "icon",
  "badge",
  "mask",
  "link",
  "tab",
  "pagination",
  "avatar",
  "switch",
  "checkbox",
  "divider",
]);
const state = z.enum([
  "default",
  "hover",
  "active",
  "focus",
  "selected",
  "disabled",
  "loading",
  "error",
]);
const variant = z.enum([
  "primary",
  "secondary",
  "danger",
  "success",
  "warning",
]);
const align = z.enum(["MIN", "CENTER", "MAX"]);
const point = z.number().min(-500).max(500);
const unit = z.number().min(0).max(1);
// A tuple emits array-valued JSON Schema items, which some agent clients reject.
const corners = z
  .array(radius)
  .length(4)
  .describe("Top-left, top-right, bottom-right, bottom-left.");
const mode = z.enum(["FIXED", "HUG", "FILL"]);
export const visualProps = z
  .object({
    role: componentRoles.optional(),
    state: state.optional(),
    variant: variant.optional(),
    fontFamily: family.optional(),
    fontWeight: weight.optional(),
    lineHeight: z.number().positive().max(512).optional(),
    letterSpacing: z.number().min(-20).max(100).optional(),
    align: z.enum(["LEFT", "CENTER", "RIGHT", "JUSTIFIED"]).optional(),
    verticalAlign: z.enum(["TOP", "CENTER", "BOTTOM"]).optional(),
    textFit: z
      .enum(["NONE", "HEIGHT", "WIDTH_AND_HEIGHT", "TRUNCATE"])
      .optional(),
    opacity: unit.optional(),
    hidden: z.boolean().optional(),
    fillOpacity: unit.optional(),
    corners: corners.optional(),
    shadow: z
      .object({
        x: point,
        y: point,
        blur: gap,
        spread: point.optional(),
        inset: z.boolean().optional(),
        color: hex,
        opacity: unit,
      })
      .strict()
      .optional(),
    gradient: z
      .object({
        type: z.enum(["linear", "radial"]),
        stops: z
          .array(
            z
              .object({ position: unit, color: hex, opacity: unit.optional() })
              .strict(),
          )
          .min(2)
          .max(64)
          .optional(),
        from: hex,
        to: hex,
        angle: z.number().min(-360).max(360).optional(),
      })
      .strict()
      .optional(),
    imageHash: z
      .string()
      .regex(/^[0-9a-f]{40}$/i)
      .optional()
      .describe("Existing image hash in this Figma file only."),
    imageMode: z.enum(["FILL", "FIT"]).optional(),
    layout: z
      .object({
        axis: z.enum(["HORIZONTAL", "VERTICAL"]),
        gap: gap.optional(),
        padding: z
          .array(gap)
          .length(4)
          .describe("Top, right, bottom, left.")
          .optional(),
        justify: align.or(z.literal("SPACE_BETWEEN")).optional(),
        align: align.optional(),
        wrap: z.boolean().optional(),
      })
      .strict()
      .optional(),
    sizingX: mode.optional(),
    sizingY: mode.optional(),
    absolute: z.boolean().optional(),
    minWidth: gap.optional(),
    maxWidth: z.number().min(0).max(4000).optional(),
  })
  .strict();
export type VisualProps = z.infer<typeof visualProps>;
const patchKey = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
export const patchSchema = z
  .object({
    base: revision,
    edits: z
      .array(
        z
          .object({
            screen: patchKey,
            key: patchKey,
            set: visualProps
              .extend({
                text: z.string().max(3000).optional(),
                x: z.number().optional(),
                y: z.number().optional(),
                width: z.number().optional(),
                height: z.number().optional(),
                fill: hex.optional(),
                color: hex.optional(),
                fontSize: size.optional(),
                radius: radius.optional(),
                stroke: hex.optional(),
                strokeWidth: z.number().min(0.5).max(20).optional(),
              })
              .strict(),
          })
          .strict(),
      )
      .max(100)
      .default([]),
  })
  .strict();
export type Edit = z.infer<typeof patchSchema>["edits"][number];
export const contractTools = [
  "get_design_contract",
  "update_design_contract",
  "inspect_design_styles",
  "get_component_specs",
  "preview_design_changes",
  "apply_design_patch",
];
export function roleStyle(
  role: VisualProps["role"],
  t: Tokens,
  v: VisualProps["variant"] = "primary",
  s: VisualProps["state"] = "default",
): Partial<DesignNode> {
  const text = {
    fontFamily: t.fontFamily,
    fontSize: t.fontSize,
    fontWeight: t.fontWeight,
    lineHeight: t.lineHeight,
    color: t.foreground,
  };
  const paint =
    v === "danger"
      ? t.danger
      : v === "success"
        ? t.success
        : v === "warning"
          ? t.warning
          : s === "hover"
            ? t.primaryHover
            : s === "active"
              ? t.primaryActive
              : t.primary;
  const shadow = {
    x: 0,
    y: t.shadowY,
    blur: t.shadowBlur,
    opacity: t.shadowOpacity,
    color: "#000000",
  };
  switch (role) {
    case "page":
      return { fill: t.background };
    case "surface":
    case "tableRow":
      return { fill: s === "selected" ? t.menuSelected : t.surface };
    case "card":
    case "dialog":
      return {
        fill: t.surface,
        radius: role === "card" ? t.cardRadius : t.dialogRadius,
        shadow,
      };
    case "heading":
      return {
        ...text,
        fontWeight: t.titleWeight,
        fontSize: t.titleSize,
        lineHeight: t.titleLineHeight,
      };
    case "body":
      return text;
    case "muted":
      return { ...text, color: t.secondary };
    case "button":
      return {
        radius: t.controlRadius,
        fill:
          s === "disabled" ? t.disabled : v === "secondary" ? t.surface : paint,
        ...(v === "secondary" ? { stroke: t.border, strokeWidth: 1 } : {}),
      };
    case "buttonLabel":
      return {
        ...text,
        align: "CENTER",
        verticalAlign: "CENTER",
        color:
          s === "disabled"
            ? t.disabledText
            : v === "secondary"
              ? t.foreground
              : t.onPrimary,
      };
    case "input":
    case "pagination":
      return {
        radius: t.controlRadius,
        fill: s === "disabled" ? t.disabled : t.surface,
        stroke: s === "error" ? t.danger : s === "focus" ? t.focus : t.border,
        strokeWidth: 1,
      };
    case "tab":
    case "menu":
      return { fill: s === "selected" ? t.menuSelected : t.surface };
    case "tableHeader":
      return { fill: t.tableHeader };
    case "icon":
      return { stroke: t.foreground, strokeWidth: t.iconStroke };
    case "mask":
      return { fill: t.mask, opacity: t.maskOpacity };
    case "link":
      return {
        ...text,
        color:
          s === "disabled"
            ? t.disabledText
            : v === "primary"
              ? t.accent
              : paint,
      };
    case "divider":
      return { fill: t.border };
    case "avatar":
      return { fill: t.disabled, radius: 100 };
    case "switch":
    case "checkbox":
    case "badge":
      return {
        fill:
          s === "disabled"
            ? t.disabled
            : role === "badge"
              ? paint
              : s === "selected"
                ? t.check
                : t.border,
        radius: role === "checkbox" ? t.controlRadius : 100,
      };
    default:
      return {};
  }
}
// Role defaults are never substituted for explicit values from the design.
export function styled(n: DesignNode, t?: Tokens): DesignNode {
  if (!t || !n.role) return n;
  const props = roleStyle(n.role, t, n.variant, n.state);
  if (n.role === "icon" && n.type === "vector")
    props.strokeWidth = t.iconStroke;
  if (n.layout) props.layout = { gap: t.gap, ...n.layout };
  if (n.bold !== undefined) delete props.fontWeight;
  if (n.type === "text" && props.fill) {
    delete props.fill;
    Object.assign(props, roleStyle("body", t));
  }
  return { ...props, ...n, ...(n.layout ? { layout: props.layout } : {}) };
}
export function patchDesign(original: Design, edits: Edit[]) {
  const changed: { screen: string; key: string; fields: string[] }[] = [];
  const clone: Design = JSON.parse(JSON.stringify(original));
  for (const { screen, key, set } of edits) {
    const page = clone.screens.find((s) => s.key === screen);
    const find = (list: DesignNode[]): DesignNode | undefined => {
      for (const n of list) {
        if (n.key === key) return n;
        const found = n.children && find(n.children);
        if (found) return found;
      }
    };
    const node = page && find(page.children);
    if (!node) throw Error("Missing managed layer " + screen + "/" + key);
    if (set.text !== undefined && node.type !== "text")
      throw Error("Text requires a text node");
    changed.push({ screen, key, fields: Object.keys(set) });
    Object.assign(node, set);
  }
  return { design: clone, changed };
}
