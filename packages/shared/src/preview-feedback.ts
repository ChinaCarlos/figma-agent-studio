import type { Control, PreviewSpec } from "./preview.js";
import type { DesignNode } from "./index.js";
type Screen = PreviewSpec["design"]["screens"][number];
export const feedbackStates = ["loading", "empty", "error"] as const;
type State = (typeof feedbackStates)[number];
function contains(node: DesignNode, key: string): boolean {
  return node.key === key || !!node.children?.some((n) => contains(n, key));
}
function legacyState(node: DesignNode): State | undefined {
  const name =
    node.key +
    " " +
    (node.children ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join(" ");
  if (/loading|waiting|正在查询|加载中/i.test(name)) return "loading";
  if (/empty|no[-_ ]?(?:results|data)|查询无结果|暂无数据/i.test(name))
    return "empty";
  if (/fail|error|查询失败|加载失败/i.test(name)) return "error";
}
// A state gallery is one semantic unit. Never replace an unrelated dashboard or
// infer a destination from the first table of a multi-list design.
export function feedbackBoard(page: Screen, controls: Control[]) {
  if (page.kind !== "page" || page.children.length !== 3) return;
  const actions = controls.filter((c) => c.screen === page.key);
  const explicit = actions.some((c) => c.feedbackState);
  if (
    actions.length !== 3 ||
    !actions.every((c) => ["button", "tap"].includes(c.kind) && !c.disabled)
  )
    return;
  const targets = new Set(actions.map((c) => c.target).filter(Boolean));
  const lists = new Set(
    controls.filter((c) => c.kind === "table").map((c) => c.screen),
  );
  const target =
    targets.size === 0 && lists.size === 1 ? [...lists][0] : [...targets][0];
  if (targets.size > 1 || !target || target === page.key || !lists.has(target))
    return;
  const byState = new Map<State, Control>();
  for (const panel of page.children) {
    const matches = actions.filter((c) => contains(panel, c.node));
    if (matches.length !== 1) return;
    const action = matches[0];
    const state = explicit ? action.feedbackState : legacyState(panel);
    if (!state || byState.has(state) || (explicit && !action.target)) return;
    const allowed =
      state === "loading"
        ? ["back", "navigate", "close"]
        : state === "empty"
          ? ["reset", "back", "navigate"]
          : ["query", "navigate", "back"];
    if (!allowed.includes(action.action ?? "")) return;
    byState.set(state, action);
  }
  return { target, byState };
}
export function feedbackTarget(page: Screen, controls: Control[]) {
  return feedbackBoard(page, controls)?.target;
}
export function validateFeedback(spec: PreviewSpec) {
  for (const page of spec.design.screens) {
    const local = spec.controls.filter((c) => c.screen === page.key);
    const explicit = local.some((c) => c.feedbackState);
    const legacy =
      spec.scene === "op" &&
      page.kind === "page" &&
      (/^(?:states|query[-_]states|feedback)$/i.test(page.key) ||
        /^(?:查询反馈|查询状态|query feedback)$/i.test(page.title.trim()));
    if (
      !explicit &&
      !(
        legacy &&
        page.children.length === 3 &&
        new Set(page.children.map(legacyState).filter(Boolean)).size === 3 &&
        spec.controls.some((c) => c.kind === "table")
      )
    )
      continue;
    if (spec.scene !== "op" || !feedbackBoard(page, spec.controls))
      throw Error(
        "Invalid feedback binding on " +
          page.key +
          ". Bind one tap or button per panel with feedbackState loading / empty / error, actions navigate / reset / query and the same target list screen. Do not bind hint text as a full-width button.",
      );
  }
}
