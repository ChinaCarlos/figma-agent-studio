import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { registerTools } from "./legacy/tools.js";
import { createClient } from "./client.js";
import { designSchema } from "../../shared/src/index.js";

const client = createClient();
const server = new McpServer({ name: "figma-agent-studio", version: "0.1.0" });
registerTools(server, client, client.port);
const result = (data: any) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});
server.registerTool(
  "apply_design",
  {
    description:
      "Create or update editable screens and static flow arrows in one shared section. Stable keys merge existing screens. Arrows are locked separately. Returns actual node IDs.",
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
await server.connect(new StdioServerTransport());
