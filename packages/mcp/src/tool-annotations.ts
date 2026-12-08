import { READ_TOOLS } from "../../shared/src/index.js";

const additive = new Set([
  "create_frame",
  "create_text",
  "create_shape",
  "create_image",
  "duplicate_nodes",
]);
const viewport = new Set(["set_selection", "scroll_and_zoom_into_view"]);

// Declare actual effects. Managed writes remain writes even when a Studio task
// has already authorized them; external MCP clients keep their own policy.
export function figmaToolAnnotations(name: string) {
  const readOnlyHint = name === "list_files" || READ_TOOLS.has(name);
  return {
    readOnlyHint,
    destructiveHint:
      !readOnlyHint && !additive.has(name) && !viewport.has(name),
    idempotentHint:
      readOnlyHint ||
      viewport.has(name) ||
      name === "apply_design" ||
      name.startsWith("set_"),
    openWorldHint: false,
  };
}
