import type { Run, Target } from "../../shared/src/index.js";
import { restrictions } from "./preview/routing.js";
export function capabilities(run?: Run, target?: Target) {
  const limits = restrictions(run?.prompt ?? "");
  const plan = !!run && (run.mode !== "design" || limits.plan);
  const pinned =
    !!run?.selectionReferences?.length || run?.project?.source === "selection";
  const connected = !!target;
  const read =
    connected && !plan && !limits.noFigma && run?.project?.source !== "saved";
  const edit = read && !limits.readOnly && run?.project?.output !== "html";
  const managed = edit && !pinned;
  return {
    connected,
    read,
    edit,
    managed,
    pinned,
    requiresBinding: !!run && !run.project && !plan,
    html:
      !!run && !plan && !limits.noPreview && run.project?.output !== "figma",
    native: read && !!target?.designSystemVersion,
    livePreflight: managed && !!target?.preflightVersion,
    skills:
      "search_design_skills / read_design_skill by exact ID or unique name",
    next: plan
      ? "Analysis only"
      : run && !run.project
        ? "get_preview_status then begin_design_task before mutations"
        : managed
          ? "validate_design then apply_design with draftId"
          : pinned
            ? "Use pinned references only"
            : "Check allowed read and preview operations",
  };
}
