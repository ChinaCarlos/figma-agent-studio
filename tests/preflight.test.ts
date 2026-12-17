import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DesignDrafts,
  inspectInput,
  layoutAdvice,
  patchDraft,
  prepareWrite,
  resolveSkillId,
} from "../packages/runtime/src/preflight.js";
import { SkillRegistry } from "../packages/runtime/src/skill-registry.js";
import { capabilities } from "../packages/runtime/src/capabilities.js";
import { guideFor, applyInput } from "../packages/shared/src/tool-contracts.js";
import type { Target, Run } from "../packages/shared/src/index.js";

const target: Target = {
  fileName: "test",
  fileKey: "file",
  pageId: "0:1",
  pageName: "home",
  selection: [],
  instanceId: "plug",
  preflightVersion: 1,
};
const r: Run = {
  id: "run",
  mode: "design",
  prompt: "Design a page",
  status: "running",
  events: [],
  startedAt: "",
};
const raw = () => ({
  title: "Example",
  screens: [
    {
      key: "one",
      name: "Home",
      role: "page",
      width: 375,
      fill: "#abc",
      children: [
        {
          type: "frame",
          key: "button",
          role: "button",
          x: 4,
          y: 4,
          width: 250,
          height: 48,
          gradient: {
            type: "linear",
            from: "#123",
            to: "#DEF",
            stops: [{ position: 0.4, color: "#804" }],
          },
        },
      ],
    },
  ],
});
test("MCP accepts repairable input without losing aliases, normalizes once", () => {
  const { design, errors } = inspectInput(
    applyInput.parse({ design: raw() }).design,
  );
  assert.deepEqual(errors, []);
  const s = design!.screens[0];
  assert.equal(s.title, "Home");
  assert.equal(s.kind, "page");
  assert.equal(s.fill, "#AABBCC");
  assert.deepEqual(
    s.children[0].gradient?.stops?.map((t) => t.color),
    ["#112233", "#880044", "#DDEEFF"],
  );
  assert.deepEqual(inspectInput(design).fixes, []);
});
test("conflicting title, kind, unknown fields and reversed stops are not silently corrected", () => {
  const d = raw();
  Object.assign(d.screens[0], { title: "Other", kind: "overlay", typo: 1 });
  d.screens[0].children[0].gradient.stops.push({
    position: 0.1,
    color: "#fff",
  });
  const errors = inspectInput(d).errors;
  assert.equal(errors.filter((e) => e.code === "CONFLICT").length, 2);
  assert.ok(errors.some((e) => e.code === "STOP_ORDER"));
  assert.ok(errors.some((e) => e.path === "screens[0].typo"));
});
test("required fields, bad colors and missing title produce repair paths", () => {
  const d = raw();
  Object.assign(d.screens[0], { name: undefined, fill: "red" });
  const issues = inspectInput(d).errors;
  assert.ok(issues.some((e) => e.path === "screens[0].fill"));
  assert.ok(issues.some((e) => e.path === "screens[0].title"));
});
test("repair path is limited to design fields and existing indices", () => {
  const input = raw();
  const set = (path: string) =>
    patchDraft(input, [{ op: "set", path, value: 200 }]);
  for (const path of [
    "__proto__.a",
    "screens[0].constructor.name",
    "screens[0].children[7]",
    "screens.length",
    "draftOwner",
  ])
    assert.throws(() => set(path));
  set("screens[0].width");
  assert.equal(input.screens[0].width, 375);
});
test("draft expiry, ownership, project and end-of-task invalidation", () => {
  let now = 0;
  const drafts = new DesignDrafts(() => now);
  const id = drafts.save("run", "file", raw(), true);
  assert.throws(() => drafts.get(id, "other", "file"));
  assert.throws(() => drafts.get(id, "run", "other"));
  now = 900000;
  assert.throws(() => drafts.get(id, "run", "file"));
  const next = drafts.save("run", "file", raw(), true);
  drafts.clear("run");
  assert.throws(() => drafts.get(next, "run", "file"));
});
function fixture() {
  const calls: string[] = [];
  let base = "1",
    active = true;
  return {
    calls,
    change: () => (base = "2"),
    stop: () => (active = false),
    exec: (tool: string, args: any, run = r) =>
      prepareWrite(
        tool,
        { designId: "test", ...args },
        target,
        run,
        undefined,
        async (name) => {
          calls.push(name);
          return name === "read_design"
            ? { design: null }
            : { base, conflicts: [], overflow: [], substitutions: [] };
        },
        () => active,
      ),
  };
}
test("invalid draft can be repaired locally, checked live, then consumed exactly once", async () => {
  const { calls, exec } = fixture();
  const d = raw();
  d.screens[0].children[0].height = -1;
  const invalid = await exec("validate_design", { design: d });
  assert.ok(!invalid.report.valid);
  assert.equal(calls.length, 0);
  const draftId = invalid.report.draftId!;
  await assert.rejects(exec("apply_design", { draftId }), /Patch validation/);
  const fixed = await exec("patch_design_draft", {
    draftId,
    edits: [{ path: "screens[0].children[0].height", value: 44 }],
  });
  assert.equal(fixed.report.valid, true);
  assert.deepEqual(calls, ["read_design", "studio.validate"]);
  await assert.rejects(exec("apply_design", { draftId }), /mismatched/);
  const next = { draftId: fixed.report.draftId };
  await assert.rejects(
    exec("apply_design", next, { ...r, id: "another" }),
    /mismatched/,
  );
  const applied = await exec("apply_design", next);
  assert.equal(applied.commit?.design?.screens[0].children[0].height, 44);
  await assert.rejects(exec("apply_design", next), /mismatched/);
});
test("previewing a stale draft cannot overwrite manual changes", async () => {
  const f = fixture();
  const { report } = await f.exec("validate_design", { design: raw() });
  f.change();
  const stale = await f.exec("apply_design", { draftId: report.draftId });
  assert.equal(stale.commit, undefined);
  assert.equal(stale.report.draftId, undefined);
  f.stop();
  await assert.rejects(f.exec("validate_design", { design: raw() }), /expired/);
});
test("draft preflight validates duplicate keys and actual flow destinations", async () => {
  const f = fixture(),
    d = raw();
  d.screens[0].children.push(d.screens[0].children[0]);
  assert.match(
    (await f.exec("validate_design", { design: d })).report.errors[0]
      .suggestion,
    /Duplicate node/,
  );
  const broken = {
    ...raw(),
    flows: [
      {
        key: "open",
        from: { screen: "one" },
        to: { screen: "missing" },
        label: "open",
      },
    ],
  };
  assert.match(
    (await f.exec("validate_design", { design: broken })).report.errors[0]
      .suggestion,
    /endpoint/,
  );
});
test("tool guidance and layout advice highlight common input problems", () => {
  const d = inspectInput(raw()).design!;
  const list = d.screens[0].children;
  list.push({ ...list[0], key: "second", x: 150 });
  const codes = layoutAdvice(d).warnings.map((w) => w.code);
  assert.ok(codes.includes("BOUNDS"));
  assert.ok(codes.includes("OVERLAP"));
  assert.match(
    JSON.stringify(guideFor("apply_design", ["gradient"]).topics.gradient),
    /FF6B2E/,
  );
});
test("skill resolution refuses guesses and preserves all candidates", () => {
  const entry = {
    name: "sample-ui",
    sourceId: "one",
    description: "",
    repository: "local:first",
    path: "SKILL.md",
    revision: "1",
    id: "a".repeat(64),
  };
  const registry = new SkillRegistry([entry]);
  assert.equal(resolveSkillId(registry, { name: "Sample-UI" }).id, entry.id);
  assert.equal(resolveSkillId(registry, { id: "sample-ui" }).id, entry.id);
  assert.throws(
    () => resolveSkillId(registry, { name: "unknown" }),
    /UNKNOWN_SKILL/,
  );
  const duplicate = new SkillRegistry([
    entry,
    { ...entry, id: "b".repeat(64), revision: "2", repository: "local:second" },
  ]);
  assert.throws(
    () => resolveSkillId(duplicate, { name: "sample-ui" }),
    /AMBIGUOUS_SKILL.*first/,
  );
  assert.equal(resolveSkillId(duplicate, { id: entry.id }).id, entry.id);
});
test("capabilities track plan, canvas availability, selection and bound HTML", () => {
  assert.equal(capabilities({ ...r, mode: "plan" }, target).edit, false);
  assert.equal(capabilities(r).connected, false);
  assert.equal(capabilities(r, target).livePreflight, true);
  assert.equal(
    capabilities({ ...r, prompt: "只修改预览" }, target).read,
    false,
  );
  assert.equal(
    capabilities({ ...r, selectionReferences: [{} as any] }, target).managed,
    false,
  );
  assert.equal(
    capabilities(
      {
        ...r,
        project: {
          source: "saved",
          projectId: "p",
          title: "P",
          designId: "d",
          output: "html",
        },
      },
      target,
    ).edit,
    false,
  );
});
