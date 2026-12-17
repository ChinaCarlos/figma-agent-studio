import { capabilities } from "../capabilities.js";
import {
  discoveryTools,
  preflightTools,
} from "../../../shared/src/tool-contracts.js";
import { previewTools } from "../../../shared/src/preview.js";
import { READ_TOOLS } from "../../../shared/src/index.js";
import { MANAGED_NODE_EDIT_TOOLS } from "../../../shared/src/design-edits.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { attachmentPath } from "../attachments.js";
import type { EngineContext } from "./types.js";

export function taskMcp(
  context: Pick<EngineContext, "root" | "token" | "port" | "skills"> & {
    run?: EngineContext["run"];
    session?: EngineContext["session"];
  },
) {
  // Use the prepared task snapshot, without fetching any extension content.
  const hasProMax = context.skills?.sources.some((source) =>
    source.index?.entries.some((entry) => entry.name === "ui-ux-pro-max"),
  );
  return {
    command: process.execPath,
    args: [join(context.root, "dist/mcp/index.js")],
    env: {
      FIGMA_STUDIO_TASK_TOKEN: context.token,
      ...(context.run && context.session
        ? {
            FIGMA_STUDIO_ACCESS: JSON.stringify(
              capabilities(context.run, context.session.target),
            ),
          }
        : {}),
      FIGMA_STUDIO_PREVIEW: context.run?.mode === "design" ? "1" : "0",
      FIGMA_STUDIO_PORT: String(context.port),
      FIGMA_STUDIO_PRO_MAX: hasProMax ? "1" : "0",
    },
  };
}
export function automaticTool(name: string, mode: string) {
  if (!name.startsWith("mcp__figma_studio__")) return false;
  const tool = name.slice("mcp__figma_studio__".length);
  return (
    [
      ...discoveryTools,
      "search_design_skills",
      "read_design_skill",
      "search_ui_ux_pro_max",
    ].includes(tool) ||
    (mode === "design" &&
      (preflightTools.includes(tool) ||
        previewTools.includes(tool) ||
        READ_TOOLS.has(tool) ||
        MANAGED_NODE_EDIT_TOOLS.has(tool) ||
        ["apply_design", "refresh_annotations"].includes(tool)))
  );
}
export function attachmentContent(context: EngineContext) {
  return (context.run.attachments ?? [])
    .filter((a) => a.kind === "image")
    .map((a) => ({
      mime: a.mime,
      data: readFileSync(
        attachmentPath(context.local, context.session.id, context.run.id, a),
      ).toString("base64"),
    }));
}
export function publicError(error: unknown) {
  return String(error instanceof Error ? error.message : error)
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\b(?:sk-|sk_)[A-Za-z0-9_-]{8,}/g, "[redacted]")
    .slice(0, 1500);
}
