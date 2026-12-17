import { contractTools, type Settings } from "./design-system.js";
import { skillStage } from "./skills.js";
import { outputStyleSchema } from "./generation.js";
import { feedbackStates, validateFeedback } from "./preview-feedback.js";
import { z } from "zod/v3";
import { validateDesign, type Design, type DesignNode } from "./index.js";

export const sceneSchema = z.enum(["auto", "op", "h5", "app-h5"]);
export const previewSettings = z
  .object({
    device: z.enum(["auto", "mobile", "tablet", "desktop"]).default("auto"),
    liveUpdate: z.boolean().default(true),
    historyEnabled: z.boolean().default(true),
    historyLimit: z
      .union([z.literal(5), z.literal(10), z.literal(20)])
      .default(10),
    portMode: z.enum(["auto", "custom"]).default("auto"),
    customPort: z.number().int().min(1024).max(65535).optional(),
    idleTimeoutMinutes: z
      .number()
      .refine((n) => [0, 5, 10, 15, 30, 60].includes(n))
      .default(30),
  })
  .strip(); // Discard obsolete generation switches without resetting other preferences.
export type PreviewSettings = z.infer<typeof previewSettings>;
const items = z.array(z.string().trim().min(1).max(120)).max(12);
export const deliveryAction = z.enum([
  "query",
  "reset",
  "add",
  "edit",
  "delete",
  "batch",
  "toggle",
  "save",
  "close",
  "draw",
  "claim",
  "exchange",
  "purchase",
  "upload",
  "tabs",
  "menu",
  "navigate",
]);
export const workPlan = z
  .object({
    scene: z.string().trim().min(1).max(80),
    complexity: z.enum(["simple", "standard", "complex"]),
    modules: items,
    states: items.optional(),
    stages: z.array(skillStage).min(1).max(skillStage.options.length),
    checks: items.optional(),
    requiredActions: z
      .array(deliveryAction)
      .max(16)
      .optional()
      .describe(
        "For HTML only. List every explicitly requested supported interaction. reset means clearing filters. Use close for cancel, add for create. The runtime checks static bindings before saving.",
      ),
  })
  .strict();
export const taskPlan = z
  .object({
    plan: workPlan
      .optional()
      .describe(
        "Public work plan. Specify the product and platform, complexity, modules, important states, ordered relevant stages and acceptance checks. No private reasoning.",
      ),
    source: z.enum(["new", "design", "selection", "saved"]),
    output: z.enum(["figma", "figma_and_html", "html"]),
    style: outputStyleSchema
      .optional()
      .describe(
        "Chosen fidelity for Figma writes. Respect explicit requirements and existing design before the general preference. Omit for HTML-only work.",
      ),
    projectId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,90}$/)
      .optional(),
    title: z.string().trim().min(1).max(120).optional(),
  })
  .strict();
export type DesignProject = z.infer<typeof taskPlan> & {
  projectId: string;
  title: string;
  designId: string;
};
const key = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/)
  .refine((s) => !Object.hasOwn(Object.prototype, s) && s !== "prototype");
const color = z.string().regex(/^#[\da-fA-F]{6}$/);
export const themeSchema = z
  .object({
    accent: color,
    primary: color,
    check: color,
    background: color,
    accentHover: color.optional(),
    primaryHover: color.optional(),
    primaryActive: color.optional(),
    checkHover: color.optional(),
    checkActive: color.optional(),
  })
  .strict();
export const scenario = z.enum([
  "normal",
  "loading",
  "empty",
  "error",
  "denied",
  "offline",
  "ended",
  "insufficient",
]);
export const rowsSchema = z
  .array(
    z.record(
      key,
      z.union([z.string().max(500), z.number().finite(), z.boolean()]),
    ),
  )
  .max(500);
export const control = z
  .object({
    screen: key,
    node: key,
    kind: z.enum([
      "tap",
      "button",
      "input",
      "number",
      "select",
      "switch",
      "table",
      "counter",
      "upload",
      "date",
      "list",
      "radio",
      "checkbox",
      "menu",
      "tabs",
      "filters",
      "identity",
      "confirmation",
      "textarea",
      "autocomplete",
      "multiple",
      "datetime",
      "time",
      "range",
      "slider",
      "alert",
      "tag",
      "badge",
      "progress",
      "tooltip",
      "popover",
      "popconfirm",
      "collapse",
      "dropdown",
    ]),
    items: z
      .array(
        z
          .object({
            label: z.string().min(1).max(80),
            target: key.optional(),
            value: z.string().max(88).optional(),
            group: z.string().max(80).optional(),
            selected: z.boolean().optional(),
          })
          .strict(),
      )
      .max(80)
      .optional(),
    filters: z
      .array(
        z
          .object({
            field: key,
            label: z.string().max(64),
            kind: z.enum(["input", "select", "range"]),
            options: z.array(z.string().max(80)).max(50).optional(),
          })
          .strict(),
      )
      .max(10)
      .optional(),
    field: key.optional(),
    tone: z.enum(["success", "info", "warning", "error"]).optional(),
    disabled: z.boolean().optional(),
    feedbackState: z.enum(feedbackStates).optional(),
    icon: z
      .string()
      .max(80)
      .regex(/^[A-Z][A-Za-z0-9]+(Outlined|Filled|TwoTone)$/)
      .optional(),
    nameField: key.optional(),
    note: z.string().max(300).optional(),
    okText: z.string().max(40).optional(),
    createTarget: key.optional(),
    editTarget: key.optional(),
    removeTarget: key.optional(),
    options: z.array(z.string().max(80)).max(40).optional(),
    label: z.string().max(120).optional(),
    action: z
      .enum([
        "navigate",
        "back",
        "close",
        "query",
        "create",
        "save",
        "confirmRemove",
        "draw",
        "claim",
        "exchange",
        "purchase",
        "message",
        "remove",
        "reset",
      ])
      .optional(),
    target: key.optional(),
    message: z.string().max(300).optional(),
    required: z.boolean().optional(),
    min: z.number().finite().optional(),
    columns: z
      .array(
        z
          .object({
            field: key,
            title: z.string().max(48),
            editable: z.boolean().optional(),
            autoIncrement: z.boolean().optional(),
            defaultValue: z
              .union([z.string().max(500), z.number().finite(), z.boolean()])
              .optional(),
            min: z.number().optional(),
            options: z.array(z.string().max(80)).max(30).optional(),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    operations: z
      .array(z.enum(["add", "edit", "delete", "batch", "filter", "toggle"]))
      .optional(),
    cost: z.number().positive().optional(),
    limit: z.number().int().positive().optional(),
    stock: z.number().int().nonnegative().optional(),
    transactionId: key.optional(),
    rewardAmount: z.number().positive().optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  })
  .strict();
export type Control = z.infer<typeof control>;
export const editSchema = z
  .object({
    screen: key,
    node: key,
    text: z.string().max(2000).optional(),
    fill: color.optional(),
    color: color.optional(),
    fontSize: z.number().min(8).max(160).optional(),
    radius: z.number().min(0).max(500).optional(),
    width: z.number().positive().max(4000).optional(),
    height: z.number().positive().max(8000).optional(),
    hidden: z.boolean().optional(),
  })
  .strict();
export const previewPatch = z
  .object({
    scene: sceneSchema.optional(),
    controls: z.array(control).max(300).optional(),
    rows: rowsSchema.optional(),
    balance: z.number().int().min(0).max(1000000).optional(),
    rewards: z.array(z.string().max(120)).max(100).optional(),
    scenario: scenario.optional(),
    edits: z.array(editSchema).max(300).optional(),
  })
  .strict();
export type PreviewPatch = z.infer<typeof previewPatch>;
export type PreviewSource = {
  fileKey: string;
  pageId: string;
  nodeIds: string[];
  kind: "studio" | "native" | "mixed";
  title: string;
};
export type PreviewSnapshot = {
  explicitStyles?: Record<string, Record<string, string | number>>;
  design: Design;
  ids?: Record<string, string>;
  source?: PreviewSource;
  images?: Record<string, string>;
};
export type PreviewSpec = {
  explicitStyles?: PreviewSnapshot["explicitStyles"];
  system?: Settings;
  source?: PreviewSource;
  images?: Record<string, string>;
  design: Design;
  ids: Record<string, string>;
  theme?: z.infer<typeof themeSchema>;
  scene: Exclude<z.infer<typeof sceneSchema>, "auto">;
  rows: z.infer<typeof rowsSchema>;
  controls: Control[];
  balance: number;
  rewards: string[];
  scenario: z.infer<typeof scenario>;
  edits: z.infer<typeof editSchema>[];
  locale: string;
};
export type Project = {
  sessionId: string;
  projectId: string;
  designId?: string;
  fromSelection?: boolean;
  version: number;
  versions: number[];
  title: string;
  scene: PreviewSpec["scene"];
  width: number;
  height: number;
  runId?: string;
};
export type Service = {
  projectId: string;
  sessionId: string;
  id: string;
  url: string;
  started: number;
  last: number;
  expires: number | null;
  connections: number;
};
export type PreviewList = { projects: Project[]; services: Service[] };
export const previewTools = [
  ...contractTools,
  "begin_design_task",
  "inspect_preview_source",
  "read_preview_source",
  "create_preview_from_selection",
  "create_preview",
  "read_preview",
  "update_preview",
  "validate_preview",
  "set_preview_data",
  "set_preview_scenario",
  "sync_preview_from_figma",
  "get_preview_status",
];
export const descriptor = ({
  screen,
  node,
}: {
  screen: string;
  node: string;
}) => screen + "/" + node;
export function walk(
  design: Design,
  fn: (node: DesignNode, screen: string, path: string) => void,
) {
  function visit(list: DesignNode[], screen: string, path: string) {
    for (const n of list) {
      fn(n, screen, path + "/" + n.key);
      visit(n.children ?? [], screen, path + "/" + n.key);
    }
  }
  for (const s of design.screens) visit(s.children, s.key, s.key);
}
export function makeSpec(
  snapshot: PreviewSnapshot,
  prefs: PreviewSettings,
  locale: string,
  patch: PreviewPatch = {},
  previous?: PreviewSpec,
  theme?: PreviewSpec["theme"],
): PreviewSpec {
  const design = validateDesign(snapshot.design, 420000);
  const scene = patch.scene ?? previous?.scene ?? "auto";
  const resolved =
    scene === "auto" ? (design.screens[0].width > 900 ? "op" : "h5") : scene;
  const spec: PreviewSpec = {
    ...previous,
    design,
    ids: snapshot.ids ?? previous?.ids ?? {},
    source: snapshot.source,
    images: snapshot.images,
    explicitStyles: snapshot.explicitStyles,
    locale,
    theme: resolved === "op" ? (theme ?? previous?.theme) : undefined,
    scene: resolved,
    controls: patch.controls ?? previous?.controls ?? [],
    rows: patch.rows ?? previous?.rows ?? [],
    edits: patch.edits ?? previous?.edits ?? [],
    scenario: patch.scenario ?? previous?.scenario ?? "normal",
    balance: patch.balance ?? previous?.balance ?? 0,
    rewards: patch.rewards ?? previous?.rewards ?? [],
  };
  const nodes = new Set<string>(),
    bindings = new Set<string>();
  walk(design, (n, s) => nodes.add(s + "/" + n.key));
  for (const item of [...spec.controls, ...spec.edits]) {
    if (!nodes.has(descriptor(item)))
      throw Error("Unknown preview node " + descriptor(item));
  }
  for (const c of spec.controls) {
    if (bindings.has(descriptor(c)))
      throw Error("Duplicate preview control " + descriptor(c));
    bindings.add(descriptor(c));
    if (c.rewardAmount !== undefined && c.action !== "claim")
      throw Error("rewardAmount requires claim: " + descriptor(c));
    if (c.action === "purchase" && c.cost === undefined)
      throw Error("Supply purchase cost for " + descriptor(c));
    if (c.kind === "table") {
      const keys = new Set();
      for (const col of c.columns ?? []) {
        if (keys.has(col.field))
          throw Error("Duplicate table field " + col.field);
        keys.add(col.field);
        if (
          col.defaultValue !== undefined &&
          col.options &&
          !col.options.includes(String(col.defaultValue))
        )
          throw Error("Unknown column default " + col.field);
        if (
          col.autoIncrement &&
          spec.rows.some(
            (row) =>
              row[col.field] !== undefined &&
              (!/^\d+$/.test(String(row[col.field])) ||
                !Number.isSafeInteger(Number(row[col.field]) + 1)),
          )
        )
          throw Error("autoIncrement requires numeric IDs: " + col.field);
      }
    }
    if (c.target && !design.screens.some((s) => s.key === c.target))
      throw Error("Unknown target " + c.target);
    if (c.action === "navigate" && !c.target) throw Error("Missing target");
    if (["tabs", "menu"].includes(c.kind) && !c.items?.length)
      throw Error("Missing navigation items");
    for (const item of c.items ?? [])
      if (item.target && !design.screens.some((s) => s.key === item.target))
        throw Error("Unknown navigation target " + item.target);
    if (
      ["autocomplete", "multiple", "dropdown"].includes(c.kind) &&
      !c.options?.length
    )
      throw Error("Missing choices " + descriptor(c));
    if (
      ["alert", "tooltip", "popover", "popconfirm", "collapse"].includes(
        c.kind,
      ) &&
      !c.message?.trim()
    )
      throw Error("Missing control message " + descriptor(c));
    if (c.kind === "popconfirm" && !c.action && !c.target)
      throw Error("Missing confirmation action " + descriptor(c));
    if (c.kind === "confirmation") {
      const panel = design.screens.find((s) => s.key === c.screen);
      if (
        spec.scene !== "op" ||
        !spec.controls.some(
          (t) => t.kind === "table" && t.removeTarget === c.screen,
        ) ||
        panel?.children.length !== 1 ||
        panel.children[0].key !== c.node ||
        c.action ||
        c.target ||
        !c.message?.trim() ||
        (c.label && !c.label.includes("{count}"))
      )
        throw Error(
          "Use one OP confirmation on the root panel of a table removeTarget, with an impact message and a {count} label",
        );
    }
    if (c.kind === "identity" && (spec.scene !== "op" || !c.field))
      throw Error("An OP identity needs an ID field");
    if (c.kind === "filters" && !c.filters?.length)
      throw Error("Missing filter fields");
    if (c.filters?.some((f) => f.kind === "select" && !f.options?.length))
      throw Error("Missing filter options");
    if (
      c.kind === "tabs" &&
      c.items?.some((i) => !i.target) &&
      !spec.controls.some((b) => b.screen === c.screen && b.kind === "table")
    )
      throw Error("Tabs need target screens or a table");
    if (
      c.kind === "filters" &&
      !spec.controls.some((b) => b.screen === c.screen && b.kind === "table")
    )
      throw Error("Filters need a table on the same screen");
    if (c.kind === "table" && !c.columns?.length)
      throw Error("Missing columns");
  }
  // A table explicitly targeting a dialog defines its presentation only in HTML.
  const dialogs = new Set(
    spec.controls
      .filter((c) => c.kind === "table")
      .flatMap((c) => [c.createTarget, c.editTarget, c.removeTarget]),
  );
  for (const page of design.screens)
    if (dialogs.has(page.key)) page.kind = "overlay";
  if (!design.screens.some((p) => p.kind === "page"))
    throw Error("Missing parent page for dialog");
  validateFeedback(spec);
  auditInteractions(spec);
  if (JSON.stringify({ ...spec, images: undefined }).length > 600000)
    throw Error("Preview exceeds project limit");
  return spec;
}
export function rendered(spec: PreviewSpec) {
  const design: Design = JSON.parse(JSON.stringify(spec.design));
  const edits = new Map(spec.edits.map((e) => [descriptor(e), e]));
  walk(design, (n, s) => {
    const edit = edits.get(s + "/" + n.key);
    if (edit) Object.assign(n, edit);
  });
  return design;
}

/** A diagram alone cannot stand in for a playable prototype. */
export function auditInteractions(spec: PreviewSpec) {
  const errors: string[] = [];
  const controls = new Map(spec.controls.map((c) => [descriptor(c), c]));
  const pages = new Set(spec.design.screens.map((s) => s.key));
  const active = new Set<string>();
  const edges = new Set(
    spec.design.flows
      .filter((f) => f.from.node)
      .map((f) => descriptor({ screen: f.from.screen, node: f.from.node! })),
  );
  const modalFields = new Set<string>();
  for (const c of spec.controls) {
    for (const [name, screen] of Object.entries({
      create: c.createTarget,
      edit: c.editTarget,
      remove: c.removeTarget,
    })) {
      if (!screen) continue;
      if (!pages.has(screen)) errors.push("Missing dialog " + screen);
      else if (
        !spec.design.screens.some(
          (s) => s.key === screen && s.kind === "overlay",
        )
      )
        errors.push("Expected overlay " + screen);
      if (
        name === "remove" &&
        spec.controls.some(
          (v) => v.screen === screen && v.kind === "confirmation",
        )
      )
        continue;
      const actions = spec.controls
        .filter((v) => v.screen === screen && !v.disabled)
        .map((v) => v.action);
      if (
        !actions.includes(name === "remove" ? "confirmRemove" : "save") ||
        !actions.some((a) => a === "back" || a === "close")
      )
        errors.push("Bind confirm and cancel in " + screen);
      if (name !== "remove") modalFields.add(screen);
    }
  }
  function inspect(nodes: DesignNode[], screen: string, bound = false) {
    for (const n of nodes) {
      const id = screen + "/" + n.key,
        c = controls.get(id);
      const linked = edges.has(id);
      if (c) {
        active.add(id);
        if (
          (c.kind === "button" || c.kind === "tap") &&
          !c.action &&
          !c.target &&
          !linked
        )
          errors.push("No action " + id);
        if (
          c.kind === "table" &&
          !c.operations?.length &&
          !spec.controls.some(
            (b) => b.action === "query" || b.action === "save",
          )
        )
          errors.push("Table needs working operations " + id);
        if (
          c.kind === "table" &&
          c.operations?.includes("toggle") &&
          spec.rows.some((r) => typeof r[c.field ?? "active"] !== "boolean")
        )
          errors.push("Toggle requires a boolean field " + id);
        if ((c.kind === "radio" || c.kind === "select") && !c.options?.length)
          errors.push("Missing choices " + id);
      }
      if (
        !c &&
        !linked &&
        !bound &&
        ((!(
          n.type === "text" &&
          /(?:^|_)(?:caption|label|hint|description)(?:_|$)/i.test(n.key)
        ) &&
          /(?:^|_)(btn|button|cta|submit|cancel|confirm|close|input|select|checkbox|switch|upload)(_|$)/i.test(
            n.key,
          )) ||
          /^(新增|删除|批量删除|编辑|查询|重置|保存|确认|确定|取消|关闭|返回|立即抽奖|立即兑换|领取|提交|立即购买|add|save|submit|cancel|reset|delete|confirm|buy now|claim)$/i.test(
            n.text?.trim() ?? "",
          ))
      )
        errors.push("Unbound control " + id);
      if (n.children && (!c || c.kind === "tap"))
        inspect(n.children, screen, bound || !!c || linked);
    }
  }
  for (const screen of spec.design.screens) {
    inspect(screen.children, screen.key);
    const local = spec.controls.filter(
      (c) =>
        !c.disabled && c.screen === screen.key && active.has(descriptor(c)),
    );
    const routes = spec.design.flows.filter(
      (f) => f.from.screen === screen.key && f.from.node,
    );
    if (
      !local.some(
        (c) =>
          c.action ||
          c.target ||
          c.operations?.length ||
          [
            "filters",
            "confirmation",
            "textarea",
            "multiple",
            "autocomplete",
            "range",
            "datetime",
            "time",
            "slider",
            "dropdown",
            "tabs",
            "menu",
            "input",
            "date",
            "checkbox",
            "select",
            "number",
            "radio",
            "switch",
            "upload",
          ].includes(c.kind),
      ) &&
      !routes.length
    )
      errors.push(
        "No interactions on " +
          screen.key +
          " (include back/close for outcomes)",
      );
    if (modalFields.has(screen.key) && !local.some((c) => c.field))
      errors.push("Missing form fields " + screen.key);
  }
  for (const c of spec.controls)
    if (!active.has(descriptor(c)))
      errors.push("Binding hidden by parent replacement " + descriptor(c));
  if (
    !spec.controls.some(
      (c) =>
        !c.disabled &&
        (c.operations?.length ||
          (c.action &&
            [
              "query",
              "save",
              "draw",
              "claim",
              "exchange",
              "purchase",
              "confirmRemove",
              "remove",
            ].includes(c.action)) ||
          [
            "filters",
            "textarea",
            "multiple",
            "autocomplete",
            "range",
            "datetime",
            "time",
            "slider",
            "dropdown",
            "input",
            "switch",
            "checkbox",
            "select",
            "date",
            "radio",
            "upload",
            "number",
          ].includes(c.kind)),
    )
  )
    errors.push("Bind mock interactions, not only navigation");
  if (errors.length)
    throw Error(
      "Interactive preview incomplete. " + errors.slice(0, 16).join(" / "),
    );
}
