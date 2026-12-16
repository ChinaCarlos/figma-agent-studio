import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TaskProgress } from "../packages/figma-plugin/src/ui/TaskProgress.js";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SkillLibrary } from "../packages/runtime/src/skills.js";
import type { Run } from "../packages/shared/src/index.js";
import { taskPlan } from "../packages/shared/src/preview.js";
import { advanceTask } from "../packages/runtime/src/task-lifecycle.js";
import {
  prepareDesignWorkflow,
  resolveSkill,
  planSkills,
} from "../packages/runtime/src/design-workflow.js";
import {
  stylePreferenceSchema,
  outputStyleSchema,
} from "../packages/shared/src/generation.js";

async function fixture(t: any, extra: Record<string, string> = {}) {
  const directory = await mkdtemp(join(tmpdir(), "design-workflow-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const names = [
    "prototype-strategy",
    "ui-art-direction",
    "figma-native-ui",
    "wireframe-spec",
    "layout-grid",
    "figma-flow-annotations",
    "color-system",
    "critique-composition",
  ];
  const files = {
    ...Object.fromEntries(
      names.map((name) => [
        `skills/${name}/SKILL.md`,
        `---\nname: ${name}\ndescription: Design ${name}\n---\nUnique method for ${name}.`,
      ]),
    ),
    ...extra,
  };
  return new SkillLibrary(
    directory,
    {
      tree: async ({ url }) => ({
        url,
        revision: "a".repeat(40),
        files: Object.keys(files),
      }),
      file: async (_, path) => Buffer.from(files[path]),
    },
    [{ url: "https://github.com/example/skills", ref: "", subdir: "" }],
  );
}

const createSkill = (name: string, description: string, meta = "") =>
  "---\nname: " +
  name +
  "\ndescription: " +
  description +
  "\n" +
  meta +
  "\n---\nBody not to preload.";
const local = async (lib: SkillLibrary, content: string) =>
  lib.importFile({
    name: "SKILL.md",
    data: Buffer.from(content).toString("base64"),
  });

test("new and updated local methods are visible by sentence without preload or touching a pinned run", async (t) => {
  const library = await fixture(t, {
    "skills/future/SKILL.md": createSkill("future", "会员管理，运营后台"),
    "skills/workshop/SKILL.md": createSkill(
      "workshop",
      "mapping, opportunities",
    ),
    "skills/a/SKILL.md": createSkill("console", "OP 后台"),
  });
  const before = library.session();
  const sentence = "帮我画一个会员管理页面";
  const first = await prepareDesignWorkflow(library, before, sentence);
  assert.equal(first.candidates[0].name, "future");
  assert.doesNotMatch(
    first.context,
    /Body not|Unique method|prototype-strategy/,
  );
  assert.equal(library.view().cached, 0);
  assert.deepEqual(
    (await library.search(before, "OP")).skills.map((s) => s.name),
    ["console"],
  );
  assert.equal((await library.search(before, "app")).total, 0);
  await local(library, createSkill("future", "运营后台 会员管理"));
  const current = library.session();
  const match = (await library.search(current, sentence)).skills[0];
  assert.match(match.repository, /^local:/);
  assert.equal(match.alternatives[0].id, first.candidates[0].id);
  assert.equal(
    (await library.search(before, sentence)).skills[0].id,
    first.candidates[0].id,
  );
  assert.equal(
    (await library.read(current, match.alternatives[0].id)).name,
    "future",
  );
  await local(library, createSkill("future", "会员管理 新版"));
  const newest = (await library.search(library.session(), sentence)).skills[0];
  assert.notEqual(newest.id, match.id);
  library.enable(newest.sourceId, false);
  assert.equal(
    (await library.search(library.session(), sentence)).skills[0].id,
    match.id,
  );
  library.remove(match.sourceId);
  assert.equal(
    (await library.search(library.session(), sentence)).skills[0].id,
    first.candidates[0].id,
  );
});
test("offline matching does not index remotely; empty, disabled, missing and cancelled runs are safe", async (t) => {
  const library = await fixture(t);
  assert.equal(
    (await library.search(library.session(), "", 0, 20, undefined, true)).total,
    0,
  );
  assert.equal(library.view().total, 0);
  const snap = library.session();
  let active = true;
  const pending = prepareDesignWorkflow(library, snap, "icon", () => active);
  active = false;
  await assert.rejects(pending, /no longer active/);
  await assert.rejects(
    prepareDesignWorkflow(library, snap, "", () => false),
    /no longer active/,
  );
  library.enable(library.view().sources[0].id, false);
  const result = await prepareDesignWorkflow(
    library,
    library.session(),
    "create a prototype",
  );
  assert.deepEqual(result.candidates, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(library.view().cached, 0);
  assert.equal((await library.search(snap)).skills.length, 8);
});
test("mixed languages, metadata keywords, exact IDs, browse and bounded starter context", async (t) => {
  const library = await fixture(t, {
    "skills/future/SKILL.md": createSkill(
      "custom-x",
      "Create a custom panel",
      "metadata:\n  studio-keywords: '会员管理, 会员面板, 資料庫'",
    ),
    "skills/color/SKILL.md":
      createSkill("extra-palette", "color " + "x".repeat(5000)) +
      "x".repeat(30000),
    "skills/icon/SKILL.md": createSkill("icon-system", "icons"),
  });
  const snap = library.session();
  for (const query of ["图标", "圖標", "icône", "アイコン", "иконки", "icons"])
    assert.equal(
      (await library.search(snap, query)).skills[0].name,
      "icon-system",
    );
  assert.equal(
    (await library.search(snap, "帮我创建会员管理页面")).skills[0].name,
    "custom-x",
  );
  assert.equal(
    (await library.search(snap, "prototype-strategy")).skills[0].name,
    "prototype-strategy",
  );
  const a = await library.search(snap, "", 0, 2);
  const b = await library.search(snap, "", a.nextOffset!, 2);
  assert.equal(new Set([...a.skills, ...b.skills].map((x) => x.id)).size, 4);
  const workflow = await prepareDesignWorkflow(
    library,
    snap,
    "color, flow, icon, wireframe, prototype, figma, layout, critique",
  );
  assert.ok(workflow.candidates.length <= 6 && workflow.context.length < 3100);
  assert.doesNotMatch(workflow.context, /Body not|Unique method/);
  assert.equal(library.view().cached, 0);
});
test("dependency ordering, missing methods, fallbacks, conflicts and cycles never cause downloads", async (t) => {
  const library = await fixture(
    t,
    Object.fromEntries(
      [
        [
          "brand",
          "studio-requires: typography\n  studio-recommends: layout-grid",
        ],
        ["typography", "studio-requires: grid"],
        ["grid", "studio-conflicts: incompatible"],
        ["incompatible", "studio-keywords: other"],
        ["blocked", "studio-requires: missing\n  studio-fallback: brand"],
        ["cycle", "studio-requires: loop"],
        ["loop", "studio-requires: cycle"],
      ].map(([name, hints]) => [
        "skills/" + name + "/SKILL.md",
        createSkill(name, name, "metadata:\n  " + hints),
      ]),
    ),
  );
  const snapshot = library.session();
  const workflow = await prepareDesignWorkflow(library, snapshot, "blocked");
  assert.equal(workflow.candidates[0].fallbackFor, "blocked");
  const registry = library.registry(snapshot);
  const id = (name: string) => registry.preferred(name)!.id;
  const brand = resolveSkill(registry, id("brand"));
  assert.deepEqual(
    brand.prerequisites.map((item) => item.name),
    ["grid", "typography"],
  );
  assert.equal(brand.supplements[0].name, "layout-grid");
  assert.deepEqual(
    resolveSkill(registry, id("brand"), [id("grid")]).prerequisites.map(
      (x) => x.name,
    ),
    ["typography"],
  );
  assert.equal(
    resolveSkill(registry, id("brand"), [id("incompatible")]).available,
    false,
  );
  assert.match(resolveSkill(registry, id("cycle")).issues[0], /cycle/);
  assert.equal(library.view().cached, 0);
});
test("chosen stages have separate relevant candidates; the plan cannot add permissions", async (t) => {
  const library = await fixture(t, {
    "skills/op/SKILL.md": createSkill(
      "demo-console",
      "OP 会员管理 Figma",
      "metadata:\n  studio-stages: figma",
    ),
    "skills/preview/SKILL.md": createSkill(
      "demo-html-preview",
      "OP 会员管理 HTML preview",
      "metadata:\n  studio-stages: preview",
    ),
  });
  const snapshot = library.session();
  const prompt = "帮我生成OP 会员管理的原型和预览html";
  await prepareDesignWorkflow(library, snapshot, prompt);
  const plan = {
    scene: "OP",
    complexity: "standard",
    modules: ["会员管理"],
    stages: ["figma", "preview", "review"],
    checks: ["Check filters"],
  };
  const input = {
    plan,
    source: "new",
    output: "figma_and_html",
    title: "会员管理",
  };
  const project = taskPlan.parse(input);
  assert.equal(
    taskPlan.safeParse({ ...input, plan: { ...plan, admin: true } }).success,
    false,
  );
  assert.equal(
    taskPlan.safeParse({ ...input, plan: { ...plan, stages: ["shell"] } })
      .success,
    false,
  );
  assert.equal(
    taskPlan.safeParse({
      ...input,
      plan: { ...plan, modules: Array(13).fill("x") },
    }).success,
    false,
  );
  const run = { prompt, project, events: [] } as unknown as Run;
  const { steps, skills } = await planSkills(library, snapshot, run);
  assert.deepEqual(
    steps.map((step) => step.stage),
    plan.stages,
  );
  assert.equal(steps[0].candidates[0], "demo-console");
  assert.equal(steps[1].candidates[0], "demo-html-preview");
  assert.ok(steps[2].candidates.includes("critique-composition"));
  assert.ok(skills.length <= 8);
  assert.equal(library.view().cached, 0);
});
test("real events drive progress, retries, cancellation and terminal state isolation", () => {
  for (const status of ["completed", "failed", "interrupted"]) {
    const run = {} as Run;
    const send = (kind: string, data = {}) => advanceTask(run, kind, data);
    assert.equal(send("skill.recommended"), "discovering");
    assert.equal(send("skill.loaded"), "reading");
    assert.equal(send("task.planned"), "planned");
    assert.equal(send("task.stages"), undefined);
    assert.equal(send("canvas"), "canvas");
    assert.equal(send("canvas.checked"), "checking");
    assert.equal(send("preview.step", { stage: "retry" }), "retrying");
    assert.equal(send("preview.step", { stage: "capture" }), "preview");
    assert.equal(send("preview.step", { stage: "valid" }), "checking");
    assert.equal(send("preview.saved"), "saved");
    assert.equal(send("run.finished", { status }), status);
    assert.equal(send("canvas"), undefined);
  }
});

test("automatic fidelity is a preference and cannot be a final output style", () => {
  assert.equal(stylePreferenceSchema.parse("auto"), "auto");
  assert.equal(outputStyleSchema.safeParse("auto").success, false);
  assert.equal(outputStyleSchema.safeParse("random").success, false);
});

test("chat distinguishes suggested skills, public acceptance checks and real phases", () => {
  const run = { events: [] } as unknown as Run;
  const render = () =>
    renderToStaticMarkup(React.createElement(TaskProgress, { run }));
  assert.equal(render(), "");
  run.project = {
    source: "new",
    output: "figma",
    projectId: "a",
    designId: "b",
    title: "Members",
    plan: {
      scene: "Admin",
      complexity: "standard",
      modules: ["Members"],
      stages: ["figma"],
      checks: ["Check filters"],
      states: ["Empty"],
    },
  };
  for (const [kind, data] of [
    ["skill.recommended", { names: ["console-guide"] }],
    [
      "task.stages",
      { steps: [{ stage: "figma", candidates: ["canvas-guide"] }] },
    ],
    ["task.phase", { phase: "planned" }],
    ["skill.search", { stage: "figma", names: ["canvas-guide"], total: 1 }],
  ] as const)
    run.events.push({
      id: run.events.length,
      runId: "run",
      time: "",
      kind,
      data,
    });
  const html = render();
  for (const text of [
    "Plan recorded",
    "Check filters",
    "console-guide",
    "canvas-guide",
    "Members",
    "Empty",
    "Skill search",
  ])
    assert.ok(html.includes(text));
  assert.doesNotMatch(html, /Canvas write|Task ended|Reading skills/);
});

test("a failed index cannot block the workflow or force a skill install", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "studio-offline-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const library = new SkillLibrary(directory, {
    tree: async () => {
      throw Error("offline");
    },
    file: async () => {
      throw Error("unexpected file read");
    },
  });
  const snap = library.session();
  const result = await prepareDesignWorkflow(library, snap, "Design a layout");
  assert.equal(result.candidates.length, 0);
  assert.match(result.warnings.join(), /offline/);
  const run = {
    prompt: "new design",
    project: { output: "figma", title: "Example" },
    events: [],
  } as unknown as Run;
  const suggestions = await planSkills(library, snap, run);
  assert.equal(suggestions.skills.length, 0);
  assert.deepEqual(
    suggestions.steps.map((s) => s.stage),
    ["figma", "review"],
  );
});

test("search distinguishes dialogs from multi-modal, excludes unrelated platforms and negative requests", async (t) => {
  const library = await fixture(t, {
    "skills/a/SKILL.md": createSkill(
      "multi-modal-input",
      "Understand multiple modes of interaction.",
    ),
    "skills/b/SKILL.md": createSkill(
      "admin-console",
      "Admin dialog preview for OP 后台 弹窗",
    ),
    "skills/c/SKILL.md": createSkill("op-html-preview", "OP preview"),
    "skills/d/SKILL.md": createSkill("app-overlays", "App dialog"),
    "skills/e/SKILL.md": createSkill(
      "interactive-html-preview",
      "HTML H5 mock preview",
    ),
  });
  const snapshot = library.session();
  const find = async (q: string) =>
    (await library.search(snapshot, q)).skills.map((s) => s.name);
  assert.ok(!(await find("修改弹窗")).includes("multi-modal-input"));
  assert.equal((await find("multi-modal-input"))[0], "multi-modal-input");
  assert.equal(
    (await find("App 个人资料页，显示头像弹窗，不要 HTML"))[0],
    "app-overlays",
  );
  assert.deepEqual(
    (await find("手机 H5 活动弹窗和预览")).filter(
      (s) => s.includes("admin") || s.startsWith("op-"),
    ),
    [],
  );
  assert.ok(
    !(await find("只画 Figma 灰度线框， 不要 HTML")).some((n) =>
      n.includes("preview"),
    ),
  );
  const run = {
    events: [],
    prompt: "只改预览中的模拟数据，别改 Figma",
    project: {
      title: "会员管理",
      output: "html",
      plan: { scene: "OP", modules: ["Rows"], stages: ["preview", "review"] },
    },
  } as unknown as Run;
  const result = await planSkills(library, snapshot, run);
  assert.deepEqual(result.steps[1].candidates, []);
  assert.ok(result.skills.every((s) => s.name.includes("preview")));
});
