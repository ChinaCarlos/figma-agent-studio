import { isLocale } from "../../../shared/src/locales";
import { enginePreferencesSchema } from "../../../shared/src/engines";
import { modelSelectionSchema } from "../../../shared/src/models";
import { assertManagedEdit } from "./managed-edits";
import { isThemeId } from "../../../shared/src/themes";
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
const outputStyleKey = "figma-agent-studio.output-style";
const enginePreferencesKey = "figma-agent-studio.engines";
const modelSelectionKey = "figma-agent-studio.model-selection";
let channelId = "";
function postToUI(message: Record<string, unknown>) {
  figma.ui.postMessage({ ...message, channelId });
}
function context() {
  return {
    scopedEditsVersion: 1,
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
    const saved = await figma.clientStorage
      .getAsync(storageKey)
      .catch(() => undefined);
    postToUI({ type: "studio.appearance", theme: saved?.theme });
    postToUI({
      type: "studio.language",
      language: await figma.clientStorage
        .getAsync("figma-agent-studio.language")
        .catch(() => undefined),
    });
    postToUI({
      type: "studio.task-mode",
      mode: await figma.clientStorage
        .getAsync("figma-agent-studio.task-mode")
        .catch(() => undefined),
    });
    postToUI({
      type: "studio.output-style",
      outputStyle: await figma.clientStorage
        .getAsync(outputStyleKey)
        .catch(() => undefined),
    });
    // Keep the theme while discarding credentials from earlier versions.
    const engines = await figma.clientStorage
      .getAsync(enginePreferencesKey)
      .catch(() => undefined);
    const legacy = await figma.clientStorage
      .getAsync(modelSelectionKey)
      .catch(() => undefined);
    const legacySelection = modelSelectionSchema.safeParse(legacy);
    postToUI({
      type: "studio.engines",
      preferences: engines ?? {
        defaultEngine: "codex",
        selections: {
          codex: legacySelection.success ? legacySelection.data : {},
        },
      },
    });
    if (saved?.token)
      await figma.clientStorage.setAsync(storageKey, { theme: saved.theme });
    return;
  }
  if (message.channelId !== channelId) return;
  if (message.type === "studio.save-engines") {
    const preferences = enginePreferencesSchema.safeParse(message.preferences);
    if (preferences.success)
      await figma.clientStorage.setAsync(
        enginePreferencesKey,
        preferences.data,
      );
    return;
  }
  if (message.type === "studio.save-model-selection") {
    const selection = modelSelectionSchema.safeParse(message.selection);
    if (selection.success)
      await figma.clientStorage.setAsync(modelSelectionKey, selection.data);
    return;
  }
  if (message.type === "studio.save-language" && isLocale(message.language)) {
    await figma.clientStorage.setAsync(
      "figma-agent-studio.language",
      message.language,
    );
    return;
  }
  if (
    message.type === "studio.save-task-mode" &&
    ["plan", "design"].includes(message.mode)
  ) {
    await figma.clientStorage.setAsync(
      "figma-agent-studio.task-mode",
      message.mode,
    );
    return;
  }
  if (
    message.type === "studio.save-output-style" &&
    ["wireframe", "visual"].includes(message.outputStyle)
  ) {
    await figma.clientStorage.setAsync(outputStyleKey, message.outputStyle);
    return;
  }
  if (message.type === "studio.save-appearance" && isThemeId(message.theme)) {
    await figma.clientStorage.setAsync(storageKey, {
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
        if (message.editScope)
          await assertManagedEdit(tool, nodeIds, message.editScope);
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
