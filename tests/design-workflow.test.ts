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
    "ui-ux-pro-max",
    "user-flow-diagram",
    "wireframe-spec",
    "layout-grid",
    "figma-flow-annotations",
    "visual-hierarchy",
    "typography-scale",
    "color-system",
    "icon-system",
    "critique-composition",
  ];
  const files: Record<string, string> = {
    ...Object.fromEntries(
      names.map((name) => [
        `skills/${name}/SKILL.md`,
        `---\nname: ${name}\ndescription: Design ${name}\n---\nUnique method for ${name}.`,
      ]),
    ),
    ...extra,
  };
  const library = new SkillLibrary(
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
  return library;
}
test("profile preparation actually reads different bodies and records only loaded skills", async (t) => {
  const library = await fixture(t);
  for (const [style, count] of [
    ["wireframe", 6],
    ["visual", 10],
  ] as const) {
    const loaded: string[] = [];
    const result = await prepareDesignWorkflow(
      library,
      library.session(),
      style,
      (s) => loaded.push(s.name),
    );
    assert.equal(result.names.length, count);
    assert.deepEqual(result.names, loaded);
    assert.equal(
      result.names.includes("wireframe-spec"),
      style === "wireframe",
    );
    assert.equal(result.names.includes("color-system"), style === "visual");
    assert.equal(result.names.includes("icon-system"), style === "visual");
    assert.match(result.context, /Unique method for/);
    assert.deepEqual(result.warnings, []);
  }
});
test("core repository manifest controls companions and routing reference is actually read", async (t) => {
  const library = await fixture(t, {
    "skills/prototype-strategy/references/workflows.json": JSON.stringify({
      version: 1,
      profiles: {
        wireframe: ["wireframe-spec"],
        visual: ["figma-flow-annotations", "missing-skill"],
      },
    }),
    "skills/figma-flow-annotations/references/routing.md":
      "Keep paths outside screen interiors.",
    "skills/prototype-strategy/references/rendering-contract.md":
      "Use the active color schema and preserve alpha separately.",
  });
  const readPaths: string[] = [];
  const result = await prepareDesignWorkflow(
    library,
    library.session(),
    "visual",
    (s) => readPaths.push(s.path),
  );
  assert.deepEqual(result.names, [
    "prototype-strategy",
    "ui-ux-pro-max",
    "figma-flow-annotations",
  ]);
  assert.ok(readPaths.some((p) => p.endsWith("routing.md")));
  assert.match(result.context, /Keep paths outside screen interiors/);
  assert.match(result.context, /preserve alpha separately/);
  assert.ok(readPaths.some((p) => p.endsWith("rendering-contract.md")));
  assert.match(result.warnings.join(" "), /missing-skill/);
  assert.equal(result.names.includes("missing-skill"), false);
});
test("disabled sources are not silently replaced and stale task preparation stops", async (t) => {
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
});
test("old callers default to visual and invalid style values are rejected", () => {
  assert.equal(savedOutputStyle(undefined), "visual");
  assert.equal(savedOutputStyle("wireframe"), "wireframe");
  assert.equal(outputStyleSchema.default("visual").parse(undefined), "visual");
  assert.equal(outputStyleSchema.safeParse("random").success, false);
});
