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
      "Create or update editable screens and static flow arrows in one shared section. Stable keys merge existing screens. Node keys must be unique across ALL descendants of each screen, not only siblings; prefix repeated component parts. fontSize must be 8–160 and strokeWidth 0.5–20 canvas pixels; simplify miniature decoration instead of scaling below these bounds. Omit stroke fields for no border. All colors must be six-digit #RRGGBB; for alpha use set_node_properties.opacity (0–1) on the created node, never append alpha to hex. Both the patch and complete merged design must fit 70,000 UTF-8 bytes. Routes avoid screen interiors; presentation=reference creates paired labels for returns or dense flows. Returns actual node IDs, reference counts and routing warnings. Annotation groups are locked separately. Vector nodes support editable icon paths.",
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
      "Search user-configured GitHub and locally imported design skills by keywords, or browse using an empty query and pagination. Builds missing indexes on first use; existing indexes are version-pinned per task. Returns IDs, descriptions, repository revisions and cache status. Prefer English keywords for English descriptions.",
    inputSchema: {
      query: z.string().max(500).default(""),
      offset: z.number().int().min(0).default(0),
      limit: z.number().int().min(1).max(50).default(20),
    },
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
await server.connect(new StdioServerTransport());
