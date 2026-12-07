import { getFileKey, handleBridgeRequest } from "../legacy/bridge/handlers";
import {
  DEFAULT_WINDOW_SIZE,
  clampWindowSize,
} from "../../../shared/src/window-size";
import {
  applyDesign,
  readDesign,
  refreshAnnotations,
  cancelRun,
} from "../renderer/design";

figma.showUI(__html__, { ...DEFAULT_WINDOW_SIZE, themeColors: true });
const windowStorageKey = "figma-agent-studio.window";
let windowChanged = false;
void figma.clientStorage
  .getAsync(windowStorageKey)
  .then((saved) => {
    if (saved && !windowChanged) {
      const size = clampWindowSize(saved.width, saved.height);
      figma.ui.resize(size.width, size.height);
    }
  })
  .catch(() => {});
const instanceId = `studio-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const storageKey = "figma-agent-studio.connection";
function context() {
  return {
    instanceId,
    fileKey: getFileKey(),
    fileName: figma.root.name,
    pageId: figma.currentPage.id,
    pageName: figma.currentPage.name,
    selection: figma.currentPage.selection
      .slice(0, 200)
      .map((n) => ({ id: n.id, name: n.name, type: n.type })),
  };
}
function postContext() {
  figma.ui.postMessage({ type: "studio.context", target: context() });
}
figma.on("selectionchange", postContext);
figma.on("currentpagechange", postContext);
let queue = Promise.resolve();
const cancelled = new Set<string>();
figma.ui.onmessage = async (message: any) => {
  if (message.type === "studio.ready") {
    postContext();
    figma.ui.postMessage({
      type: "studio.connection",
      connection: await figma.clientStorage.getAsync(storageKey),
    });
    return;
  }
  if (message.type === "studio.save-connection") {
    const previous = await figma.clientStorage.getAsync(storageKey);
    await figma.clientStorage.setAsync(storageKey, {
      ...previous,
      token: message.token,
    });
    return;
  }
  if (
    message.type === "studio.save-appearance" &&
    ["violet", "ember", "graphite"].includes(message.theme)
  ) {
    const previous = await figma.clientStorage.getAsync(storageKey);
    await figma.clientStorage.setAsync(storageKey, {
      ...previous,
      theme: message.theme,
    });
    return;
  }
  if (message.type === "bridge.cancel") {
    cancelled.add(message.runId);
    cancelRun(message.runId);
    return;
  }
  if (message.type === "studio.resize") {
    windowChanged = true;
    const size = clampWindowSize(message.width, message.height);
    figma.ui.resize(size.width, size.height);
    if (message.persist !== false)
      await figma.clientStorage.setAsync(windowStorageKey, size);
    return;
  }
  if (message.type !== "bridge.request") return;
  queue = queue
    .then(async () => {
      const { requestId, tool, nodeIds, params, runId } = message;
      try {
        if (message.pageId !== figma.currentPage.id)
          throw new Error("Target page changed; operation stopped.");
        if (runId && cancelled.has(runId))
          throw new Error("Task has been interrupted.");
        for (const id of nodeIds ?? []) {
          let node = await figma.getNodeByIdAsync(id);
          if (!node) throw new Error(`Node ${id} not found`);
          while (node.parent && node.type !== "PAGE") node = node.parent;
          if (node.id !== figma.currentPage.id)
            throw new Error("Node is outside the bound page.");
        }
        let data: any;
        if (tool === "apply_design")
          data = await applyDesign(params.designId, params.design, runId);
        else if (tool === "read_design") data = readDesign(params.designId);
        else if (tool === "refresh_annotations")
          data = await refreshAnnotations(params.designId, runId);
        else if (tool === "set_node_locked") {
          const nodes = [];
          for (const id of nodeIds ?? []) {
            const node = await figma.getNodeByIdAsync(id);
            if (!node || !("locked" in node))
              throw new Error("Node cannot be locked");
            node.locked = Boolean(params.locked);
            nodes.push({ id, locked: node.locked });
          }
          data = { nodes };
        } else {
          const result = await handleBridgeRequest({
            requestId,
            tool,
            nodeIds,
            params,
          });
          if (!result.ok) throw new Error(result.error);
          data = result.data;
        }
        figma.ui.postMessage({
          type: "bridge.response",
          requestId,
          ok: true,
          data,
        });
      } catch (error) {
        figma.ui.postMessage({
          type: "bridge.response",
          requestId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })
    .catch(() => {});
};
