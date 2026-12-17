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
        if (c.kind === "filters" && c.filters?.length) {
          actions.add("query");
          actions.add("reset");
        }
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

type Action = import("zod/v3").infer<
  typeof import("./preview.js").deliveryAction
>;
const indicators: Partial<Record<Action, RegExp>> = {
  query: /查询|筛选|搜索|search|filter|query/i,
  reset: /重置|清空筛选|reset/i,
  add: /新增|添加会员|\badd\b/i,
  save: /保存|\bsave\b/i,
  close: /取消|关闭弹窗|\bcancel\b/i,
  edit: /编辑记录|编辑会员/i,
  delete: /删除|移除记录|\bdelete\b/i,
  purchase: /购买|購買|purchase/i,
  draw: /抽奖|抽獎/,
  claim: /领取|領取/,
  exchange: /兑换|兌換/,
  upload: /上传|上傳/,
};
// Only explicit typed requirements block a save. Language hints can be
// ambiguous (e.g. "remove the reset button"), so surface gaps for review.
export function assessBindings(
  spec: PreviewSpec,
  required: Action[] = [],
  prompt = "",
) {
  const found = new Set<string>();
  for (const screen of previewReport(spec).screens)
    for (const action of screen.actions) found.add(action);
  const controls = spec.controls.filter((c) => !c.disabled);
  if (
    controls.some((c) => c.kind === "table" && c.operations?.includes("filter"))
  )
    found.add("query");
  if (
    controls.some(
      (c) =>
        c.kind === "table" &&
        ((c.operations?.includes("add") && !c.createTarget) ||
          (c.operations?.includes("edit") && !c.editTarget)),
    )
  ) {
    found.add("save");
    found.add("close");
  }
  if (found.has("create")) found.add("add");
  if (found.has("remove") || found.has("confirmRemove")) found.add("delete");
  if (found.has("back")) found.add("close");
  if (spec.design.flows.some((f) => f.from.node)) found.add("navigate");
  // A global demo reset must never satisfy the filter reset requirement.
  if (!controls.some((c) => c.kind === "filters" && c.filters?.length))
    found.delete("reset");
  const expected = [...new Set(required)];
  const suggested = (Object.keys(indicators) as Action[]).filter(
    (k) => !expected.includes(k) && indicators[k]!.test(prompt),
  );
  return {
    bound: [...expected, ...suggested].filter((k) => found.has(k)),
    missing: expected.filter((k) => !found.has(k)),
    review: suggested.filter((k) => !found.has(k)),
    evidence: "static-bindings" as const,
  };
}
