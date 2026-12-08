import {
  MANAGED_NODE_EDIT_TOOLS,
  type DesignEditScope,
} from "../../../shared/src/design-edits";

// Validate the entire batch immediately before mutation in the plugin queue.
// Missing IDs must never fall through to the legacy current-selection fallback.
export async function assertManagedEdit(
  tool: string,
  nodeIds: string[] | undefined,
  scope: DesignEditScope,
) {
  if (!scope.designId || !MANAGED_NODE_EDIT_TOOLS.has(tool) || !nodeIds?.length)
    throw new Error(
      "Managed edits require explicit generated node IDs from read_design.",
    );
  const nodes = await Promise.all(
    nodeIds.map((id) => figma.getNodeByIdAsync(id)),
  );
  for (const node of nodes) {
    if (!node || node.removed || !node.getPluginData("studio.key"))
      throw new Error(
        "Automatic edits are limited to generated nodes in this session. Use read_design to refresh node IDs.",
      );
    let root: BaseNode | null = node.parent;
    while (root && root.type !== "SECTION" && root.type !== "PAGE")
      root = root.parent;
    if (
      !root ||
      root.type !== "SECTION" ||
      root.getPluginData("studio.designId") !== scope.designId ||
      root.parent !== figma.currentPage
    )
      throw new Error(
        "Node is outside the current session's generated design.",
      );
    // Parent geometry, visibility and opacity also affect descendants. Avoid
    // changing user-added content inside an otherwise managed frame.
    if (
      "findAll" in node &&
      (node as ChildrenMixin).findAll(
        (child) => !child.getPluginData("studio.key"),
      ).length
    )
      throw new Error(
        "This frame contains user-added content. Edit explicit generated child nodes instead.",
      );
  }
}
