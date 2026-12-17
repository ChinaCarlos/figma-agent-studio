import { buildId } from "../../../shared/src/build";
import { windowSettingsSchema } from "../../../shared/src/settings";
import { assertManagedEdit } from "./managed-edits";
import { captureSelection } from "./selection-context";
import { getFileKey, handleBridgeRequest } from "../legacy/bridge/handlers";
import {
  DEFAULT_WINDOW_SIZE,
  clampWindowSize,
  savedWindowState,
  visibleWindowSize,
} from "../../../shared/src/window-size";
import {
  applyDesign,
  applyPatch,
  readDesign,
  previewSnapshot,
  selectedStudioSources,
  refreshAnnotations,
  cancelRun,
} from "../renderer/design";

figma.showUI(__html__, { ...DEFAULT_WINDOW_SIZE, themeColors: true });
let windowState = savedWindowState(undefined);
function applyWindowState() {
  const size = visibleWindowSize(windowState);
  figma.ui.resize(size.width, size.height);
}
const instanceId = `studio-${Date.now()}-${Math.random().toString(36).slice(2)}`;
let channelId = "";
function postToUI(message: Record<string, unknown>) {
  figma.ui.postMessage({ ...message, channelId });
}
function context() {
  return {
    buildId,
    scopedEditsVersion: 1,
    selectionContextVersion: 1,
    designSystemVersion: 1,
    preflightVersion: 1,
    previewSnapshotVersion: 1,
    previewSelectionVersion: 1,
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
  try {
    postToUI({ type: "studio.context", target: context() });
  } catch {
    postToUI({
      type: "studio.context-error",
      message: "无法读取当前 Figma 文件，请重开插件后重试。",
    });
  }
}
figma.on("selectionchange", postContext);
figma.on("currentpagechange", postContext);
let queue = Promise.resolve();
const cancelled = new Set<string>();
figma.ui.onmessage = async (message: any) => {
  if (message.type === "studio.ready") {
    if (typeof message.channelId !== "string" || message.channelId.length > 100)
      return;
    channelId = message.channelId;
    postContext();
    return;
  }
  if (!channelId || message.channelId !== channelId) return;
  if (message.type === "studio.open-preview") {
    if (
      typeof message.url === "string" &&
      /^http:\/\/127\.0\.0\.1:\d{4,5}\/p\/[\w-]{32}\/$/.test(message.url)
    )
      figma.openExternal(message.url);
    return;
  }
  if (message.type === "studio.apply-window") {
    const parsed = windowSettingsSchema.safeParse(message.window);
    if (!parsed.success) return;
    windowState = parsed.data;
    applyWindowState();
    return;
  }
  if (message.type === "bridge.cancel") {
    cancelled.add(message.runId);
    cancelRun(message.runId);
    return;
  }
  if (message.type === "studio.resize") {
    // Ignore late drag events while minimized; they must not replace full size.
    if (windowState.mode === "mini") return;
    const size = clampWindowSize(message.width, message.height);
    windowState = { ...size, mode: "full" };
    applyWindowState();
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
        if (message.editScope)
          await assertManagedEdit(tool, nodeIds, message.editScope);
        if (tool === "capture_selection")
          data = await captureSelection(nodeIds, params?.preview !== false);
        else if (tool === "apply_design" || tool === "studio.validate")
          data = await applyDesign(
            params.designId,
            params.design,
            runId,
            params.system?.tokens,
            tool === "studio.validate" ? "preflight" : false,
            params.expectedBase,
          );
        else if (tool === "studio.patch" && runId)
          data = await applyPatch(params.designId, params, runId);
        else if (tool === "studio.preview-source")
          data = await selectedStudioSources(nodeIds);
        else if (tool === "studio.snapshot")
          data = previewSnapshot(params.designId);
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
        postToUI({
          type: "bridge.response",
          requestId,
          ok: true,
          data,
        });
      } catch (error) {
        postToUI({
          type: "bridge.response",
          requestId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })
    .catch(() => {});
};
