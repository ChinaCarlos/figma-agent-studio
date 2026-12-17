import { z } from "zod/v3";
import { designSchema, designNodeSchema, screenSchema } from "./index.js";
import { componentRoles } from "./design-system.js";

// Publish the canonical shape first. Accept a partial object for repair so
// SDK validation cannot discard a malformed draft before Runtime sees it.
export const designInput = designSchema
  .or(z.record(z.unknown()))
  .describe(
    "Complete design object with title, screens and optional flows. Use the documented schema. Invalid drafts require repair before writing.",
  );
const target = {
  fileKey: z.string().optional(),
  designId: z.string().min(1).max(160).optional(),
};
export const validateInput = z
  .object({ ...target, design: designInput })
  .strict();
const draftId = z
  .string()
  .uuid()
  .describe("Opaque, single-use draft ID returned by preflight in this task.");
export const applyInput = z
  .object({
    ...target,
    design: designInput.optional(),
    draftId: draftId.optional(),
  })
  .strict();
export const patchInput = z
  .object({
    ...target,
    draftId,
    edits: z
      .array(
        z
          .object({
            path: z
              .string()
              .min(1)
              .max(350)
              .describe("Relative path, e.g. screens[0].children[1].fill"),
            op: z.enum(["set", "remove"]).default("set"),
            value: z.unknown().optional().describe("JSON value for set"),
          })
          .strict(),
      )
      .min(1)
      .max(64),
  })
  .strict();
export const skillRead = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .describe("Exact 64-hex ID or unique enabled skill name.")
      .optional(),
    name: z.string().trim().min(1).max(256).optional(),
    path: z.string().max(1000).optional(),
  })
  .strict();
export const guideInput = z
  .object({
    tool: z.string().max(90).default("apply_design"),
    topics: z.array(z.string().max(50)).max(12).optional(),
  })
  .strict();
export const preflightTools = ["validate_design", "patch_design_draft"];
export const discoveryTools = ["get_tool_guide", "get_capabilities"];
export const guideTopics = {
  screen: {
    required: ["key", "title", "children"],
    fields: Object.keys(screenSchema.shape),
    kind: ["page", "overlay"],
    example: {
      key: "home",
      title: "Home",
      kind: "page",
      width: 375,
      children: [],
    },
    avoid: "name and role are node properties. Use title and kind on a screen.",
  },
  node: {
    required: ["key", "type", "x", "y", "width", "height"],
    roles: componentRoles.options,
    example: designNodeSchema.parse({
      key: "headline",
      type: "text",
      role: "heading",
      x: 16,
      y: 20,
      width: 300,
      height: 44,
      text: "Home",
    }),
    bounds:
      "Only frames contain children. Unique keys across the entire screen. Font size 8–160, stroke width 0.5–20. Use #RRGGBB.",
  },
  gradient: {
    required: ["type", "from", "to"],
    example: {
      type: "linear",
      angle: 112,
      from: "#FF9136",
      to: "#F45120",
      stops: [
        { position: 0, color: "#FF9136" },
        { position: 0.42, color: "#FF6B2E" },
        { position: 1, color: "#F45120" },
      ],
    },
    avoid:
      "For two colors omit stops. Otherwise supply 2–64 ordered stops in [0,1], including both endpoints. No CSS strings.",
  },
  image: {
    example: {
      type: "rectangle",
      imageMode: "FIT",
      imageHash: "<existing 40 hex Figma image hash>",
    },
    avoid:
      "No file paths, URLs or invented hashes. Omit gradient. Use a labeled placeholder if the asset is unavailable.",
  },
  flow: {
    example: {
      key: "open",
      from: { screen: "home", node: "open" },
      to: { screen: "details" },
      label: "Open details",
    },
    avoid:
      "Reference existing keys. Arrows are static. Use HTML preview for live interactions.",
  },
  draft: {
    steps: [
      "validate_design({design})",
      "patch_design_draft({draftId,edits}) only if necessary",
      "apply_design({draftId}) once valid",
    ],
    example: {
      edits: [
        { path: "screens[0].title", value: "Home" },
        { path: "screens[0].name", op: "remove" },
      ],
    },
    limits:
      "70,000 UTF-8 bytes merged. Use complete screen trees. Drafts expire after 15 minutes, task end, or replacement. Use the newest returned ID.",
  },
  skill: {
    example: { name: "product-foundation" },
    avoid:
      "Use exactly one of id or name from enabled skills. For ambiguity use a candidate id. Optional path is package-relative.",
  },
};
export function guideFor(tool: string, topics?: string[]) {
  const design = [...preflightTools, "apply_design"].includes(tool);
  const keys = topics?.length
    ? topics
    : design
      ? ["screen", "node", "draft"]
      : tool === "read_design_skill"
        ? ["skill"]
        : [];
  return {
    tool,
    ...(design
      ? {
          input:
            tool === "apply_design"
              ? "Supply exactly one of draftId (recommended) or design. For external clients repeat fileKey and designId."
              : tool === "validate_design"
                ? "Supply design with title and screens. Validation is not a canvas write."
                : "Supply draftId and 1–64 edits with relative paths, op=set or remove, and value for set.",
        }
      : {}),
    topics: Object.fromEntries(
      keys.map((k) => [
        k,
        Object.hasOwn(guideTopics, k)
          ? guideTopics[k as keyof typeof guideTopics]
          : "Unknown topic",
      ]),
    ),
    availableTopics: Object.keys(guideTopics),
  };
}
