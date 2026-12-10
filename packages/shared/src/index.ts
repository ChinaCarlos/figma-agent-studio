import { z } from "zod/v3";

export const PROTOCOL_VERSION = 1;
const key = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const color = z
  .string()
  .regex(
    /^#[0-9a-fA-F]{6}$/,
    "Use six-digit #RRGGBB; alpha is a separate node opacity, not a hex suffix.",
  )
  .describe(
    "Six-digit RGB hex (#RRGGBB). No alpha suffix, shorthand, rgba(), or color names. For translucent nodes use set_node_properties.opacity (0–1) after creation.",
  );
export interface DesignNode {
  key: string;
  type: "frame" | "text" | "rectangle" | "ellipse" | "vector";
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  fontSize?: number;
  bold?: boolean;
  fill?: string;
  color?: string;
  radius?: number;
  path?: string;
  stroke?: string;
  strokeWidth?: number;
  children?: DesignNode[];
}
export const designNodeSchema: z.ZodType<DesignNode> = z.lazy(() =>
  z
    .object({
      key,
      type: z.enum(["frame", "text", "rectangle", "ellipse", "vector"]),
      name: z.string().max(160).optional(),
      x: z.number().min(-10000).max(10000),
      y: z.number().min(-10000).max(10000),
      width: z.number().positive().max(4000),
      height: z.number().positive().max(8000),
      text: z.string().max(3000).optional(),
      fontSize: z.number().min(8).max(160).optional(),
      bold: z.boolean().optional(),
      fill: color.optional(),
      color: color.optional(),
      radius: z.number().min(0).max(200).optional(),
      path: z
        .string()
        .min(1)
        .max(12000)
        .regex(/^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+$/)
        .optional(),
      stroke: color.optional(),
      strokeWidth: z.number().min(0.5).max(20).optional(),
      children: z.array(designNodeSchema).max(100).optional(),
    })
    .strict(),
);
export const screenSchema = z
  .object({
    key,
    title: z.string().min(1).max(120),
    kind: z.enum(["page", "overlay"]).default("page"),
    width: z.number().min(240).max(1920).default(390),
    height: z.number().min(100).max(6000).default(844),
    fill: color.default("#FFFFFF"),
    x: z.number().optional(),
    y: z.number().optional(),
    children: z.array(designNodeSchema).max(120),
  })
  .strict();
export const flowSchema = z
  .object({
    key,
    from: z.object({ screen: key, node: key.optional() }),
    to: z.object({ screen: key, node: key.optional() }),
    label: z.string().min(1).max(160),
    condition: z.string().max(120).optional(),
    presentation: z.enum(["arrow", "reference"]).optional(),
  })
  .strict();
export const designSchema = z
  .object({
    title: z.string().min(1).max(120),
    screens: z.array(screenSchema).min(1).max(20),
    flows: z.array(flowSchema).max(80).default([]),
  })
  .strict();
export type Design = z.infer<typeof designSchema>;
export function validateDesign(input: unknown): Design {
  const design = designSchema.parse(input);
  if (
    encodeURIComponent(JSON.stringify(design)).replace(/%[0-9A-F]{2}|./g, "x")
      .length > 70000
  )
    throw new Error(
      "Design exceeds 70,000 UTF-8 bytes; apply smaller screen batches.",
    );
  const screens = new Map<string, Set<string>>();
  let count = 0;
  for (const screen of design.screens) {
    if (screens.has(screen.key))
      throw new Error(`Duplicate screen key: ${screen.key}`);
    const keys = new Set<string>();
    screens.set(screen.key, keys);
    function visit(nodes: DesignNode[], depth: number) {
      if (depth > 10) throw new Error("Design nesting exceeds 10 levels.");
      for (const node of nodes) {
        if (++count > 1200) throw new Error("Design exceeds 1,200 nodes.");
        if (keys.has(node.key))
          throw new Error(`Duplicate node key: ${screen.key}/${node.key}`);
        keys.add(node.key);
        if (node.type === "vector" && !node.path)
          throw new Error(`Vector path required: ${screen.key}/${node.key}`);
        if (node.children?.length && node.type !== "frame")
          throw new Error("Only frame nodes may have children.");
        visit(node.children ?? [], depth + 1);
      }
    }
    visit(screen.children, 0);
  }
  const flowKeys = new Set<string>();
  for (const flow of design.flows) {
    if (flowKeys.has(flow.key))
      throw new Error(`Duplicate flow key: ${flow.key}`);
    flowKeys.add(flow.key);
    for (const endpoint of [flow.from, flow.to]) {
      const nodes = screens.get(endpoint.screen);
      if (!nodes || (endpoint.node && !nodes.has(endpoint.node)))
        throw new Error(
          `Missing flow endpoint: ${endpoint.screen}/${endpoint.node ?? ""}`,
        );
    }
  }
  return design;
}
export function mergeDesign(previous: Design | null, patch: Design): Design {
  if (!previous) return validateDesign(patch);
  const merge = <T extends { key: string }>(a: T[], b: T[]) => [
    ...new Map([...a, ...b].map((x) => [x.key, x])).values(),
  ];
  return validateDesign({
    title: patch.title,
    screens: merge(previous.screens, patch.screens),
    flows: merge(previous.flows, patch.flows),
  });
}
export type Target = {
  scopedEditsVersion?: 1;
  selectionContextVersion?: 1;
  instanceId: string;
  fileKey: string;
  fileName: string;
  pageId: string;
  pageName: string;
  selection: { id: string; name: string; type: string }[];
};
export type AgentEvent = {
  id: number;
  time: string;
  runId: string;
  kind: string;
  data: any;
};
export type Run = {
  engineName?: string;
  engine?: import("./engines.js").EngineId;
  id: string;
  prompt: string;
  mode: "design" | "plan";
  outputStyle?: import("./generation.js").OutputStyle;
  cliModel?: import("./models.js").ModelSelection;
  status: "running" | "completed" | "failed" | "interrupted";
  events: AgentEvent[];
  startedAt: string;
  error?: string;
  attachments?: Attachment[];
  selectionReferences?: import("./selection-context.js").SelectionReference[];
};
export type Attachment = {
  id: string;
  name: string;
  size: number;
  mime: string;
  kind: "image" | "file";
};
export type Session = {
  engineName?: string;
  assistantRevision?: number;
  engine?: import("./engines.js").EngineId;
  parentSessionId?: string;
  handoffContext?: string;
  inheritedAttachments?: { runId: string; attachment: Attachment }[];
  nativeDeletedAt?: string;
  id: string;
  title: string;
  threadId?: string;
  instructionHash?: string;
  designId: string;
  target?: Target;
  runs: Run[];
  createdAt: string;
  groupId?: string;
  deletedAt?: string;
  deletionPending?: boolean;
  codexDeletedAt?: string;
};
export type SessionGroup = { id: string; name: string; createdAt: string };
export type DeletedSession = Pick<
  Session,
  "id" | "title" | "groupId" | "deletedAt" | "engine" | "engineName"
>;
export type CodexStatus = {
  status: "checking" | "available" | "missing" | "error";
  version?: string;
  message?: string;
};
export type StudioState = {
  updates?: import("./updates.js").UpdateState;
  settings?: import("./settings.js").SettingsSnapshot;
  apiAssistants?: import("./api-assistants.js").ApiAssistant[];
  mcpInstallation?: import("./mcp-installation.js").McpInstallation;
  sessions: Session[];
  groups: SessionGroup[];
  deletedSessions: DeletedSession[];
  codex: CodexStatus;
  engines?: import("./engines.js").EngineStatus[];
  engineSettings?: import("./engines.js").EngineSettings;
  targets: Target[];
  version: string;
  model?: string;
  activeRunId?: string;
  skills: string[];
  skillLibrary?: import("./skills.js").SkillLibraryState;
};
export const READ_TOOLS = new Set([
  "get_document",
  "get_selection",
  "get_node",
  "get_metadata",
  "get_design_context",
  "get_styles",
  "get_variable_defs",
  "get_screenshot",
  "get_motion_styles",
  "get_node_motion",
  "read_design",
]);
