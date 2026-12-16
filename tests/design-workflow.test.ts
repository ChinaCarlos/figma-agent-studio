import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SkillLibrary } from "../packages/runtime/src/skills.js";
import { prepareDesignWorkflow } from "../packages/runtime/src/design-workflow.js";
import {
  savedOutputStyle,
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

test("both fidelities bootstrap only the router, expose discovery metadata and leave specialties uncached", async (t) => {
  const library = await fixture(t, {
    "skills/ui-ux-pro-max/SKILL.md":
      "---\nname: ui-ux-pro-max\ndescription: Extension\n---\nUnique method for ui-ux-pro-max.",
    "skills/ui-ux-pro-max/references/quick-reference.md":
      "EXPENSIVE OPTIONAL REFERENCE".repeat(1000),
    "skills/prototype-strategy/references/workflows.json": JSON.stringify({
      version: 1,
      profiles: { visual: ["color-system"], wireframe: ["wireframe-spec"] },
    }),
  });
  for (const style of ["wireframe", "visual"] as const) {
    const loaded: string[] = [];
    const reads: string[] = [];
    const result = await prepareDesignWorkflow(
      {
        search: library.search.bind(library),
        read: async (...args) => {
          reads.push(args[2] ?? args[1]);
          return library.read(...args);
        },
      },
      library.session(),
      style,
      (s) => loaded.push(s.name),
    );
    assert.deepEqual(result.names, ["prototype-strategy"]);
    assert.deepEqual(loaded, result.names);
    assert.equal(reads.length, 1);
    assert.equal(library.view().cached, 1);
    assert.match(result.context, /Unique method for prototype-strategy/);
    assert.match(result.context, /figma-native-ui/);
    assert.doesNotMatch(result.context, /ui[- ]ux[- ]pro[- ]max/i);
    assert.doesNotMatch(
      result.context,
      /Unique method for (color-system|wireframe-spec|ui-ux-pro-max)/,
    );
    assert.doesNotMatch(result.context, /EXPENSIVE OPTIONAL REFERENCE/);
    assert.deepEqual(result.warnings, []);
  }
});

test("a missing extension cannot block visual or wireframe tasks", async (t) => {
  const library = await fixture(t);
  for (const style of ["visual", "wireframe"] as const) {
    const result = await prepareDesignWorkflow(
      library,
      library.session(),
      style,
      () => {},
    );
    assert.deepEqual(result.names, ["prototype-strategy"]);
    assert.deepEqual(result.warnings, []);
    assert.match(result.context, /figma-native-ui/);
    assert.doesNotMatch(result.context, /ui[- ]ux[- ]pro[- ]max/i);
  }
});

test("explicit local router is used before an older remote skill with the same name", async (t) => {
  const library = await fixture(t);
  await library.importFile({
    name: "SKILL.md",
    data: Buffer.from(
      "---\nname: prototype-strategy\ndescription: Route only needed UI methods.\n---\nLocal on-demand routing.",
    ).toString("base64"),
  });
  const loaded: string[] = [];
  const result = await prepareDesignWorkflow(
    library,
    library.session(),
    "visual",
    (s) => loaded.push(s.repository),
  );
  assert.match(loaded[0], /^local:/);
  assert.match(result.context, /Local on-demand routing/);
  assert.doesNotMatch(result.context, /Unique method for prototype-strategy/);
});

test("oversized routing content does not become a hidden bulk preload", async (t) => {
  const library = await fixture(t, {
    "skills/prototype-strategy/SKILL.md":
      "---\nname: prototype-strategy\ndescription: Route.\n---\n" +
      "x".repeat(13000),
  });
  const result = await prepareDesignWorkflow(
    library,
    library.session(),
    "visual",
    () => assert.fail("must not emit a successful preload"),
  );
  assert.deepEqual(result.names, []);
  assert.match(result.warnings.join(" "), /12,000/);
  assert.ok(result.context.length < 13000);
});

test("disabled sources are not silently re-enabled; cancellation cannot emit a loaded event", async (t) => {
  const library = await fixture(t);
  library.enable(library.view().sources[0].id, false);
  const result = await prepareDesignWorkflow(
    library,
    library.session(),
    "visual",
    () => assert.fail("no loaded event"),
  );
  assert.equal(result.names.length, 0);
  assert.ok(result.warnings.length);
  await assert.rejects(
    prepareDesignWorkflow(
      library,
      library.session(),
      "visual",
      () => {},
      () => false,
    ),
    /no longer active/,
  );
  library.enable(library.view().sources[0].id, true);
  let active = true;
  await assert.rejects(
    prepareDesignWorkflow(
      {
        search: library.search.bind(library),
        read: async (...args) => {
          const resource = await library.read(...args);
          active = false;
          return resource;
        },
      },
      library.session(),
      "visual",
      () => assert.fail("cancelled"),
      () => active,
    ),
    /no longer active/,
  );
});

test("old callers default to visual and invalid style values are rejected", () => {
  assert.equal(savedOutputStyle(undefined), "visual");
  assert.equal(savedOutputStyle("wireframe"), "wireframe");
  assert.equal(outputStyleSchema.default("visual").parse(undefined), "visual");
  assert.equal(outputStyleSchema.safeParse("random").success, false);
});
