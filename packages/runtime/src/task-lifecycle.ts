import {
  createMachine,
  getInitialSnapshot,
  getNextSnapshot,
  type SnapshotFrom,
} from "xstate";
import type { Run } from "../../shared/src/index.js";

// Tools can alternate between editing and verification. Terminal states ignore
// late events. No timer, inferred percentage or background actor per session.
const lifecycle = createMachine({
  id: "design",
  initial: "planning",
  on: {
    discover: ".discovering",
    plan: ".planned",
    read: ".reading",
    write: ".canvas",
    bind: ".preview",
    verify: ".checking",
    retry: ".retrying",
    save: ".saved",
    completed: ".completed",
    failed: ".failed",
    interrupted: ".interrupted",
  },
  states: {
    planning: {},
    discovering: {},
    planned: {},
    reading: {},
    canvas: {},
    preview: {},
    checking: {},
    retrying: {},
    saved: {},
    completed: { type: "final" },
    failed: { type: "final" },
    interrupted: { type: "final" },
  },
});
const progress = new WeakMap<Run, SnapshotFrom<typeof lifecycle>>();
export function advanceTask(run: Run, kind: string, data: any) {
  const type =
    kind === "run.finished"
      ? data.status
      : kind === "skill.recommended" || kind === "skill.search"
        ? "discover"
        : kind === "skill.loaded"
          ? "read"
          : kind === "task.planned"
            ? "plan"
            : kind === "canvas"
              ? "write"
              : kind === "canvas.checked"
                ? "verify"
                : kind === "preview.saved"
                  ? "save"
                  : kind === "preview.step"
                    ? data.stage === "retry"
                      ? "retry"
                      : data.stage === "valid"
                        ? "verify"
                        : "bind"
                    : undefined;
  if (!type) return;
  const previous = progress.get(run) ?? getInitialSnapshot(lifecycle);
  if (previous.status !== "active") return;
  const next = getNextSnapshot(lifecycle, previous, { type });
  progress.set(run, next);
  if (next.value !== previous.value) return next.value;
}
