import type { Control, PreviewSpec } from "../../shared/src/preview";

type Screen = PreviewSpec["design"]["screens"][number];

// Upgrade only a legacy three-state gallery whose actions all lead to the same list.
// A normal page (including a dashboard with three panels) must keep its bindings.
export function feedbackTarget(page: Screen, controls: Control[]) {
  if (
    page.kind !== "page" ||
    page.children.length !== 3 ||
    !(
      /^(?:states|query[-_]states|feedback)$/i.test(page.key) ||
      /^(?:查询反馈|查询状态|query feedback)$/i.test(page.title.trim())
    )
  )
    return;
  const actions = controls.filter((c) => c.screen === page.key);
  if (
    actions.length !== 3 ||
    !actions.every(
      (c) =>
        (c.kind === "button" || c.kind === "tap") &&
        (c.action === "query" ||
          c.action === "navigate" ||
          c.action === "back"),
    )
  )
    return;
  const targets = new Set(actions.map((c) => c.target).filter(Boolean));
  const lists = new Set(
    controls.filter((c) => c.kind === "table").map((c) => c.screen),
  );
  const target =
    targets.size === 0 && lists.size === 1 ? [...lists][0] : [...targets][0];
  return targets.size <= 1 && target && lists.has(target) ? target : undefined;
}
