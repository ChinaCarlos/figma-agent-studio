// These tools mutate only explicit existing nodes. Creation, deletion, export,
// and document-wide operations deliberately retain their normal approval policy.
export const MANAGED_NODE_EDIT_TOOLS = new Set([
  "set_node_properties",
  "set_text_content",
  "set_text_properties",
  "set_solid_fill",
  "set_gradient_fill",
  "set_effects",
  "set_stroke_properties",
  "set_auto_layout",
  "set_node_visibility",
]);

export type DesignEditScope = { designId: string; referenceRootIds?: string[] };
