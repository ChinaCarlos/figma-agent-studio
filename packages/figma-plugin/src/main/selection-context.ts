import { MAX_SELECTION_NODES } from "../../../shared/src/selection-context";
import { serializeNode } from "../legacy/bridge/serializer";

export async function captureSelection(ids?: string[], preview = true) {
  const requested = ids ?? figma.currentPage.selection.map((node) => node.id);
  if (!requested.length) throw Error("请先在 Figma 中选择图层。");
  if (requested.length > MAX_SELECTION_NODES)
    throw Error("一次最多引用 32 个节点，请选择父级画板或减少选区。");
  const nodes: SceneNode[] = [];
  for (const id of [...new Set(requested)]) {
    const node = await figma.getNodeByIdAsync(id);
    if (
      !node ||
      node.removed ||
      node.type === "PAGE" ||
      node.type === "DOCUMENT"
    )
      throw Error("引用节点已删除或不可用，请重新选择。");
    let page: BaseNode = node;
    while (page.parent && page.type !== "PAGE") page = page.parent;
    if (page.id !== figma.currentPage.id)
      throw Error("引用属于其他页面，请切回原页面。");
    nodes.push(node as SceneNode);
  }
  // Selection ordering is unspecified. Keep the reference stable and readable.
  nodes.sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  const summaryLimit = Math.min(8000, Math.floor(24000 / nodes.length));
  const summaries = nodes.map((node) => {
    const names: string[] = [];
    for (
      let p: BaseNode | null = node;
      p && p.type !== "DOCUMENT";
      p = p.parent
    )
      names.unshift(p.name);
    return {
      id: node.id,
      name: node.name.slice(0, 300),
      type: node.type,
      path: names.join(" / ").slice(0, 1200),
      width: node.width,
      height: node.height,
      ...(node.type === "TEXT" ? { text: node.characters.slice(0, 1200) } : {}),
      summary: JSON.stringify(serializeNode(node, 0, 2)).slice(0, summaryLimit),
    };
  });
  // Export an existing container; never create a temporary group or change selection.
  let previewNode: SceneNode | undefined =
    nodes.length === 1 ? nodes[0] : undefined;
  if (!previewNode) {
    for (
      let parent = nodes[0].parent;
      parent && parent.type !== "PAGE";
      parent = parent.parent
    ) {
      if (
        parent.type !== "FRAME" &&
        parent.type !== "COMPONENT" &&
        parent.type !== "GROUP"
      )
        continue;
      const candidate = parent;
      if (
        nodes.every((node) => {
          for (let p: BaseNode | null = node; p; p = p.parent)
            if (p === candidate) return true;
          return false;
        })
      ) {
        previewNode = candidate;
        break;
      }
    }
  }
  let image: number[] | undefined;
  if (preview && previewNode && "exportAsync" in previewNode) {
    try {
      const bytes = await previewNode.exportAsync({
        format: "PNG",
        constraint: {
          type: "SCALE",
          value: Math.min(
            1,
            640 / Math.max(previewNode.width, previewNode.height, 1),
          ),
        },
      });
      if (bytes.length <= 1024 * 1024) image = Array.from(bytes);
    } catch {
      /* The structural reference remains usable when export is unavailable. */
    }
  }
  return {
    nodes: summaries,
    image,
    previewContext: nodes.length > 1,
    capturedAt: new Date().toISOString(),
  };
}
