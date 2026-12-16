import type { PreviewSpec } from "./preview.js";
import { feedbackBoard } from "./preview-feedback.js";

type Screen = PreviewSpec["design"]["screens"][number];
const compact = (value: string) =>
  value.replace(/\s+/g, " ").trim().slice(0, 72);
export const screenNames = (screens: Screen[]) =>
  screens.map((s) => compact(s.title));
// Only send a bounded description of the work. Never persist service URLs,
// mock values, raw layer content, image data, or tool arguments in chat events.
export function previewReport(spec: PreviewSpec) {
  const screens = spec.design.screens.map((screen) => {
    const controls = spec.controls.filter((c) => c.screen === screen.key);
    const actions = new Set<string>(),
      filters = new Set<string>();
    const gallery = spec.scene === "op" && feedbackBoard(screen, spec.controls);
    if (gallery) actions.add("feedback");
    else
      for (const c of controls) {
        if (c.disabled) continue;
        if (
          [
            "tabs",
            "menu",
            "confirmation",
            "identity",
            "upload",
            "table",
            "filters",
          ].includes(c.kind)
        )
          actions.add(c.kind);
        for (const filter of c.filters ?? [])
          filters.add(compact(filter.label));
        for (const operation of c.operations ?? []) actions.add(operation);
        if (c.action && c.kind !== "filters") actions.add(c.action);
      }
    return {
      title: compact(screen.title),
      overlay: screen.kind === "overlay",
      count: controls.length,
      actions: [...actions],
      filters: [...filters].slice(0, 10),
    };
  });
  return { screens, rows: spec.rows.length, controls: spec.controls.length };
}
export type PreviewReport = ReturnType<typeof previewReport>;
