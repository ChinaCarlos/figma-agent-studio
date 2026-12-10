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
  if (scope.referenceRootIds?.length) {
    const roots = await Promise.all(
      scope.referenceRootIds.map((id) => figma.getNodeByIdAsync(id)),
    );
    for (const root of roots) {
      if (
        !root ||
        root.removed ||
        root.type === "PAGE" ||
        root.type === "DOCUMENT"
      )
        throw Error("引用节点已删除或不可用，请重新选择。");
      let page: BaseNode = root;
      while (page.parent && page.type !== "PAGE") page = page.parent;
      if (page !== figma.currentPage)
        throw Error("引用属于其他页面，请切回原页面。");
    }
    for (const node of nodes) {
      let allowed = false;
      if (!node || node.removed)
        throw Error("引用节点已删除或不可用，请重新选择。");
      for (
        let parent: BaseNode | null = node;
        parent && parent.type !== "PAGE";
        parent = parent.parent
      )
        if (roots.includes(parent)) allowed = true;
      let page: BaseNode = node;
      while (page.parent && page.type !== "PAGE") page = page.parent;
      if (!allowed || page !== figma.currentPage)
        throw Error("修改超出本轮引用范围，请重新选择需要修改的节点。");
    }
    return;
  }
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
