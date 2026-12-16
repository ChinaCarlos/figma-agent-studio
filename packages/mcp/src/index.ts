import { contractUpdate, patchSchema } from "../../shared/src/design-system.js";
import { skillSearch } from "../../shared/src/skills.js";
import {
  previewTools,
  previewPatch,
  taskPlan,
} from "../../shared/src/preview.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod/v3";
import { registerTools } from "./legacy/tools.js";
import { createClient } from "./client.js";
import { designSchema } from "../../shared/src/index.js";
import { figmaToolAnnotations } from "./tool-annotations.js";
import { patternSearchSchema } from "../../shared/src/design-patterns.js";
import metadata from "../package.json";

const client = createClient();
const server = new McpServer({
  name: metadata.name,
  version: metadata.version,
});
registerTools(server, client, client.port);
const result = (data: any) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});
server.registerTool(
  "apply_design",
  {
    annotations: figmaToolAnnotations("apply_design"),
    description:
      "Assign semantic role, variant and state when supported. Omit token-bound literal colors and text styles. Use stable keys and complete screen trees. Create or update editable screens and static flow arrows in one shared section. Stable keys merge existing screens. Node keys must be unique across ALL descendants of each screen, not only siblings; prefix repeated component parts. fontSize must be 8–160 and strokeWidth 0.5–20 canvas pixels; simplify miniature decoration instead of scaling below these bounds. Omit stroke fields for no border. All colors must be six-digit #RRGGBB; for alpha use set_node_properties.opacity (0–1) on the created node, never append alpha to hex. Both the patch and complete merged design must fit 70,000 UTF-8 bytes. Routes avoid screen interiors; presentation=reference creates paired labels for returns or dense flows. Returns actual node IDs, reference counts and routing warnings. Annotation groups are locked separately. Vector nodes support editable icon paths.",
    inputSchema: {
      design: designSchema,
      fileKey: z.string().optional(),
      designId: z.string().optional(),
    },
  },
  async ({ design, fileKey, designId }) =>
    result(
      await client.send(
        "apply_design",
        undefined,
        { design, designId },
        fileKey,
      ),
    ),
);
for (const tool of ["read_design", "refresh_annotations"])
  server.registerTool(
    tool,
    {
      annotations: figmaToolAnnotations(tool),
      description:
        tool === "read_design"
          ? "Read this session design specification and live generated node positions."
          : "Re-route the existing static flow annotations after moving screens.",
      inputSchema: {
        fileKey: z.string().optional(),
        designId: z.string().optional(),
      },
    },
    async ({ fileKey, designId }) =>
      result(await client.send(tool, undefined, { designId }, fileKey)),
  );
server.registerTool(
  "set_node_locked",
  {
    annotations: figmaToolAnnotations("set_node_locked"),
    description:
      "Lock or unlock the specified annotation nodes; never lock the prototype parent.",
    inputSchema: {
      nodeIds: z.array(z.string()).min(1),
      locked: z.boolean(),
      fileKey: z.string().optional(),
    },
  },
  async ({ nodeIds, locked, fileKey }) =>
    result(await client.send("set_node_locked", nodeIds, { locked }, fileKey)),
);
server.registerTool(
  "search_design_skills",
  {
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search enabled, revision-pinned design skills by user request or keywords. Pass stage to refine for the current step. Empty query browses. Returns ranked metadata, exact IDs, alternatives and dependency guidance. Read only selected skills.",
    inputSchema: skillSearch.shape,
  },
  async (input) => result(await client.rpc("/skills/search", input)),
);
server.registerTool(
  "read_design_skill",
  {
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Read a skill selected by search_design_skills. Local imports use already installed files; GitHub sources download and cache the complete directory and license at the pinned revision. Returns instructions, file list and local path. Optionally read a supporting file via its package/repository-relative path in the same revision. Does not execute scripts or install dependencies.",
    inputSchema: { id: z.string(), path: z.string().optional() },
  },
  async (input) => result(await client.rpc("/skills/read", input)),
);
// Standalone clients keep their stable catalog. Plugin tasks only expose
// extension tools for sources enabled in their own skill snapshot.
if (
  !process.env.FIGMA_STUDIO_TASK_TOKEN ||
  process.env.FIGMA_STUDIO_PRO_MAX === "1"
) {
  server.registerTool(
    "search_ui_ux_pro_max",
    {
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      description:
        "Optional extension. Use only for a relevant design question after search_design_skills returns an enabled ui-ux-pro-max skill. Supply its exact ID. Skip if unavailable. Search revision-pinned CSV data with a focused 2-5 term English query. design-system retrieves product, style, palette, typography and reasoning candidates. Verify fit before applying.",
      inputSchema: patternSearchSchema.shape,
    },
    async (input) => result(await client.rpc("/skills/patterns", input)),
  );
}
if (
  process.env.FIGMA_STUDIO_TASK_TOKEN &&
  process.env.FIGMA_STUDIO_PREVIEW === "1"
) {
  for (const name of previewTools) {
    const write = [
      "create_preview_from_selection",
      "create_preview",
      "update_preview",
      "validate_preview",
      "set_preview_data",
      "set_preview_scenario",
    ].includes(name);
    server.registerTool(
      name,
      {
        description: (
          {
            get_design_contract:
              "Read the bound project design tokens, origins, revision and available history. Independent of optional skills.",
            update_design_contract:
              "Stage token overrides or restore an earlier revision. Only persisted after a successful delivery. Read loaded skill or reference data first. For managed designs use apply_design_patch even for theme-only changes.",
            inspect_design_styles:
              "Count common live visual properties by role in the bound design or attached frames. Saved sources use the saved snapshot only.",
            get_component_specs:
              "List available semantic component roles and their resolved project defaults. Use role, variant and state on design nodes.",
            preview_design_changes:
              "Dry run a managed patch. Use current contract base. Check manual conflicts before applying.",
            apply_design_patch:
              "Patch declared properties by screen and node key in this managed design, preserving other nodes. Use empty edits to propagate a changed design contract. No selection or saved source.",
            begin_design_task:
              "Choose this turn's project and deliverables before mutations. First list projects via get_preview_status. Use new + title for independent work, design + projectId for a managed design, selection for explicitly attached frames or selection + projectId for a read-only refresh, saved + projectId for HTML-only edits. Output figma, figma_and_html or html. Supply a concise public plan with relevant stages and acceptance checks. Returns the scoped workflow and candidate skill IDs by stage.",
            inspect_preview_source:
              "Inspect the pinned Figma source, available screens and keys. Read-only. Never pass IDs.",
            read_preview_source:
              "Read current Figma design and bindable node keys from the pinned source. Use for existing or hand-drawn selections, even from another conversation. No preview project required.",
            create_preview_from_selection:
              "Create a new interactive HTML preview from this turn's pinned selection after validate_preview. Supply bindings and mock data, never code or node IDs. No Figma writes.",
            create_preview:
              "Create this task's interactive preview from the completed Studio design. Bind controls to exact screen and bare node keys. Provide complete data-backed bindings on every screen including dialogs. Do not send HTML, code or URLs.",
            read_preview:
              "Read this session's preview model and version. Never fetch the private browser URL.",
            update_preview:
              "Patch preview properties without modifying Figma. Supplied arrays replace their old values. Read first. Supply base version.",
            validate_preview:
              "Check a proposed preview against the session design without saving it.",
            set_preview_data:
              "Replace fictional data via rows, balance or rewards. Include base from read_preview.",
            set_preview_scenario:
              "Set the mock scenario, e.g. normal, loading, empty, error, ended. Include base from read_preview.",
            sync_preview_from_figma:
              "Capture the current managed screens after Figma changes. Keep interactions and local overrides.",
            get_preview_status:
              "Discover this conversation’s projects and versions. Does not request an HTML preview.",
          } as Record<string, string>
        )[name],
        annotations: {
          readOnlyHint: [
            "get_design_contract",
            "get_component_specs",
            "preview_design_changes",
            "inspect_design_styles",
            "inspect_preview_source",
            "read_preview_source",
            "validate_preview",
            "read_preview",
            "get_preview_status",
          ].includes(name),
          destructiveHint: false,
          openWorldHint: false,
        },
        inputSchema:
          name === "begin_design_task"
            ? taskPlan.shape
            : name === "update_design_contract"
              ? contractUpdate.shape
              : ["preview_design_changes", "apply_design_patch"].includes(name)
                ? patchSchema.shape
                : write
                  ? { ...previewPatch.shape, base: z.number().int().optional() }
                  : {},
      },
      async (input) =>
        result(await client.rpc("/preview", { tool: name, input })),
    );
  }
}
await server.connect(new StdioServerTransport());
