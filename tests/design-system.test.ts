import { theme } from "antd";
import { domains } from "../packages/runtime/src/skill-intent.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DesignSystems,
  seed,
  resolveContract,
  inspectStyles,
} from "../packages/runtime/src/design-system.js";
import {
  patchDesign,
  styled,
  patchSchema,
  contractUpdate,
} from "../packages/shared/src/design-system.js";
import { type Run, validateDesign } from "../packages/shared/src/index.js";
import { nodeStyle } from "../packages/preview-renderer/src/design-system.js";
const task = (
  projectId = "one",
  style: "visual" | "wireframe" = "visual",
): Run => ({
  id: "run",
  prompt: "Design an OP list",
  mode: "design",
  status: "running",
  events: [],
  startedAt: "",
  project: {
    projectId,
    title: "OP console",
    designId: projectId,
    source: "new",
    output: "figma",
    style,
  },
});
const design = validateDesign({
  title: "Demo",
  screens: [
    {
      key: "list",
      title: "List",
      children: [
        {
          key: "add",
          role: "button",
          type: "frame",
          x: 0,
          y: 0,
          width: 72,
          height: 32,
          children: [
            {
              key: "caption",
              type: "text",
              role: "buttonLabel",
              text: "Add",
              x: 8,
              y: 4,
              width: 56,
              height: 24,
            },
          ],
        },
      ],
    },
  ],
});
test("versions survive restart, isolate sessions and projects, restore without deleting history", (t) => {
  const root = mkdtempSync(join(tmpdir(), "studio-contract-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = new DesignSystems(root),
    run = task();
  const first = store.begin("session", run);
  assert.equal(store.versions("session", "one").length, 0);
  store.commit("session", run);
  // A second write of the same revision (overlay or HTML) must be idempotent
  // even when restoring defaults changes the insertion order of keys.
  assert.equal(store.commit("session", run), undefined);
  assert.equal(store.versions("session", "one").length, 1);
  const previous = first.tokens.primary;
  first.tokens.primary = "#123456";
  assert.throws(
    () => store.commit("session", run),
    /Conflicting design revision/,
  );
  first.tokens.primary = previous;
  const second = store.update("session", run, {
    base: 1,
    layers: [
      { source: "user", tokens: { primary: "#8044DD", fontFamily: "Inter" } },
    ],
  });
  assert.equal(second.tokens.focus, "#8044DD");
  assert.equal(second.tokens.accent, "#8044DD");
  assert.notEqual(first.tokens.menuSelected, second.tokens.menuSelected);
  store.commit("session", run);
  const fresh = new DesignSystems(root);
  const next = task();
  assert.deepEqual(fresh.begin("session", next), second);
  assert.equal(
    fresh.begin("other", task()).tokens.primary,
    first.tokens.primary,
  );
  assert.equal(
    fresh.begin("session", task("two")).tokens.primary,
    first.tokens.primary,
  );
  assert.throws(
    () => fresh.update("session", next, { base: 1, restore: 1 }),
    /revision/,
  );
  const restored = fresh.update("session", next, { base: 2, restore: 1 });
  assert.deepEqual(restored.tokens, first.tokens);
  fresh.commit("session", next);
  assert.deepEqual(
    fresh.versions("session", "one").map((c) => c.revision),
    [1, 2, 3],
  );
  assert.throws(() => fresh.versions("session", "../another"));
  fresh.remove("session");
  assert.equal(fresh.versions("session", "one").length, 0);
});
test("earlier token sets gain defaults without accepting corrupt values", (t) => {
  const root = mkdtempSync(join(tmpdir(), "studio-legacy-contract-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = new DesignSystems(root),
    run = task();
  const c = store.begin("session", run);
  store.commit("session", run);
  const file = join(root, ".local/design-projects/session/one.json");
  const earlier = { ...c, tokens: { primary: "#112233" } };
  writeFileSync(file, JSON.stringify([earlier]));
  const read = store.begin("session", task());
  assert.equal(read.tokens.primary, "#112233");
  assert.equal(read.tokens.focus, "#112233");
  assert.equal(read.tokens.controlHeight, 32);
  assert.equal(read.origins.controlHeight?.confidence, "fallback");
  earlier.tokens.primary = "invalid";
  writeFileSync(file, JSON.stringify([earlier]));
  assert.throws(() => store.versions("session", "one"));
});
test("evidence precedence, source verification, field conflict and schema limits", () => {
  const r = task(),
    c = seed(r);
  const skill = {
    source: "skill",
    label: "company",
    tokens: { primary: "#123456", controlRadius: 4 },
  };
  assert.throws(
    () => resolveContract(c, { base: 1, layers: [skill] }, r),
    /matching skill/,
  );
  r.events.push({
    kind: "skill.loaded",
    id: 1,
    time: "",
    runId: "run",
    data: { name: "company", revision: "ref123" },
  });
  const result = resolveContract(
    c,
    {
      base: 1,
      layers: [
        { source: "user", tokens: { primary: "#121212" } },
        skill,
        { source: "reference", tokens: { primary: "#555555", gap: 10 } },
        { source: "screenshot", tokens: { gap: 12, fontSize: 16 } },
      ],
    },
    r,
  );
  assert.equal(result.tokens.primary, "#121212");
  assert.equal(result.tokens.gap, 10);
  assert.equal(result.tokens.fontSize, 16);
  assert.equal(result.origins.controlRadius?.sourceVersion, "ref123");
  assert.equal(result.origins.fontSize?.source, "screenshot");
  assert.ok(result.conflicts.includes("primary"));
  assert.equal(result.origins.fontSize?.confidence, "estimated");
  const evidence = resolveContract(
    c,
    {
      base: 1,
      layers: [{ source: "screenshot", tokens: { controlRadius: 7 } }],
    },
    r,
  );
  assert.equal(evidence.origins.controlRadius?.confidence, "estimated");
  assert.equal(evidence.tokens.primary, c.tokens.primary);
  const third = resolveContract(
    result,
    {
      base: 2,
      layers: [{ source: "reference", tokens: { controlRadius: 40 } }],
    },
    r,
  );
  assert.equal(third.tokens.controlRadius, 4);
  for (const bad of [
    { fontFamily: "url(abc)" },
    { primary: "#fff" },
    { fontSize: 2 },
    { css: "body{}" },
  ])
    assert.throws(() =>
      contractUpdate.parse({
        base: 2,
        layers: [{ source: "reference", tokens: bad }],
      }),
    );
});
test("wireframes stay neutral, app profiles and component overrides stay independent", () => {
  const r = task("gray", "wireframe");
  const gray = resolveContract(
    seed(r),
    { base: 1, layers: [{ source: "user", tokens: { primary: "#11AA15" } }] },
    r,
  );
  for (const color of Object.values(gray.tokens).filter((v) =>
    String(v).startsWith("#"),
  ))
    assert.match(String(color), /^#(..)\1\1$/);
  const other = task();
  other.project!.title = "App profile";
  const app = seed(other);
  assert.equal(app.tokens.viewport, 390);
  const button = design.screens[0].children[0];
  assert.equal(styled(button, app.tokens).fill, app.tokens.primary);
  assert.equal(
    styled({ ...button, fill: "#123456" }, app.tokens).fill,
    "#123456",
  );
  assert.equal(
    styled({ ...button, state: "disabled" }, app.tokens).fill,
    app.tokens.disabled,
  );
  const label = styled(button.children![0], app.tokens);
  assert.equal(nodeStyle(label).lineHeight, app.tokens.lineHeight + "px");
});
test("patch leaves other properties intact and cannot create nodes or change IDs", () => {
  const edits = patchSchema.parse({
    base: 1,
    edits: [{ screen: "list", key: "caption", set: { text: "Save" } }],
  }).edits;
  const next = patchDesign(design, edits);
  const button = next.design.screens[0].children[0];
  assert.equal(button.children![0].text, "Save");
  assert.equal(design.screens[0].children[0].children![0].text, "Add");
  assert.equal(inspectStyles(next.design)["button.height"][0].value, "32");
  assert.throws(
    () => patchDesign(design, [{ ...edits[0], key: "missing" }]),
    /Missing managed/,
  );
  assert.throws(() =>
    patchSchema.parse({
      base: 1,
      edits: [{ ...edits[0], set: { key: "other" } }],
    }),
  );
});

test("renderer simulation: add a screen, patch text, recolor and restore without disturbing manual edits", async (t) => {
  const { build } = await import("esbuild");
  const bundle = await build({
    entryPoints: ["packages/figma-plugin/src/renderer/design.ts"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
  });
  const { applyDesign, applyPatch, previewSnapshot } = await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
  let sequence = 0;
  class Layer {
    id = String(++sequence);
    data = new Map<string, string>();
    children: Layer[] = [];
    parent?: Layer;
    layoutMode = "NONE";
    x = 0;
    y = 0;
    width = 0;
    height = 0;
    cornerRadius = 0;
    fills: unknown[] = [];
    strokes: unknown[] = [];
    characters = "";
    fontName = { family: "Inter", style: "Regular" };
    fontWeight = 400;
    constructor(public type: string) {}
    remove() {}
    getPluginData(k: string) {
      return this.data.get(k) ?? "";
    }
    setPluginData(k: string, v: string) {
      this.data.set(k, v);
    }
    appendChild(node: Layer) {
      node.parent = this;
      this.children.push(node);
    }
    resize(w: number, h: number) {
      this.width = w;
      this.height = h;
    }
    resizeWithoutConstraints(w: number, h: number) {
      this.resize(w, h);
    }
    findAll(check: (n: Layer) => boolean): Layer[] {
      return this.children.flatMap((c) => [
        ...(check(c) ? [c] : []),
        ...c.findAll(check),
      ]);
    }
    findOne(check: (n: Layer) => boolean) {
      return this.findAll(check)[0];
    }
    get absoluteBoundingBox() {
      return { x: this.x, y: this.y, width: this.width, height: this.height };
    }
    get absoluteTransform() {
      return [
        [1, 0, 0],
        [0, 1, 0],
      ];
    }
  }
  const page = new Layer("PAGE");
  const api = {
    currentPage: page,
    mixed: Symbol("mixed"),
    createSection() {
      const n = new Layer("SECTION");
      page.appendChild(n);
      return n;
    },
    createFrame: () => new Layer("FRAME"),
    createText: () => new Layer("TEXT"),
    ui: { postMessage() {} },
    viewport: { center: { x: 0, y: 0 }, scrollAndZoomIntoView() {} },
    listAvailableFontsAsync: async () =>
      ["Regular", "Semi Bold"].map((style) => ({
        fontName: { family: "Inter", style },
      })),
    loadFontAsync: async () => {},
  };
  Object.defineProperty(globalThis, "figma", {
    value: api,
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "figma");
  });
  const tokens = seed(task()).tokens;
  const first = await applyDesign("demo", design, undefined, tokens);
  assert.deepEqual(first.fontFallbacks, ["PingFang SC → Inter"]);
  const button = page.findOne(
    (n) => n.getPluginData("studio.key") === "list/add",
  );
  const caption = button.children[0];
  button.x = 21;
  const detail = validateDesign({
    title: "Demo",
    screens: [
      {
        key: "details",
        title: "Details",
        width: 390,
        height: 844,
        children: [],
      },
    ],
  });
  await applyDesign("demo", detail, undefined, tokens);
  assert.equal(page.children[0].children.length, 2);
  const patch = (set: object, dry = false) =>
    applyPatch("demo", {
      input: { base: 1, edits: [{ screen: "list", key: "caption", set }] },
      dry,
      system: { tokens },
    });
  const diff = await patch({ text: "Save" }, true);
  assert.deepEqual(diff.changes, [{ key: "list/caption", fields: ["text"] }]);
  assert.equal(caption.characters, "Add");
  await patch({ text: "Save" });
  assert.equal(caption.characters, "Save");
  const theme = (primary: string) =>
    applyPatch("demo", {
      input: { base: 1, edits: [] },
      system: { tokens: { ...tokens, primary } },
    });
  await theme("#7744DD");
  assert.equal(
    previewSnapshot("demo").design.screens[0].children[0].fill,
    "#7744dd",
  );
  await theme(tokens.primary);
  assert.equal(
    previewSnapshot("demo").design.screens[0].children[0].fill,
    tokens.primary.toLowerCase(),
  );
  assert.equal(previewSnapshot("demo").ids["list/add"], button.id);
  assert.equal(button.x, 21);
  caption.characters = "Manual";
  assert.match(
    (await patch({ text: "Replace" }, true)).conflicts.join(","),
    /manual text/,
  );
  await assert.rejects(patch({ text: "Replace" }), /manual text/);
  assert.equal(caption.characters, "Manual");
  await assert.rejects(
    applyDesign(
      "demo",
      { ...design, screens: [{ ...design.screens[0], children: [] }] },
      undefined,
      tokens,
    ),
    /omitted managed layer/,
  );
});

test("all admin prototypes use the installed Ant Design defaults and standard control states", () => {
  const a = theme.getDesignToken();
  for (const title of [
    "OP",
    "HH OP",
    "hhop",
    "运营后台",
    "管理系统",
    "backoffice",
  ]) {
    const r = task();
    r.project!.title = title;
    const c = seed(r),
      t = c.tokens;
    assert.equal(c.platform, "op");
    assert.deepEqual(domains(title), ["admin"]);
    for (const [value, standard] of [
      [t.primary, a.colorPrimary],
      [t.primaryHover, a.colorPrimaryHover],
      [t.primaryActive, a.colorPrimaryActive],
      [t.background, a.colorBgLayout],
      [t.border, a.colorBorder],
      [t.menuSelected, a.colorPrimaryBg],
      [t.danger, a.colorError],
      [t.check, a.colorPrimary],
      [t.focus, a.colorPrimary],
    ])
      assert.equal(value, standard.toUpperCase(), title);
    assert.deepEqual(
      [
        t.controlHeight,
        t.controlRadius,
        t.dialogRadius,
        t.fontSize,
        t.lineHeight,
      ],
      [
        a.controlHeight,
        a.borderRadius,
        a.borderRadiusLG,
        a.fontSize,
        Math.round(a.fontSize * a.lineHeight),
      ],
    );
    const input = {
      key: "name",
      type: "frame" as const,
      role: "input" as const,
      x: 0,
      y: 0,
      width: 200,
      height: t.controlHeight,
    };
    assert.equal(styled({ ...input, state: "error" }, t).stroke, t.danger);
    assert.equal(styled({ ...input, state: "focus" }, t).stroke, t.primary);
    assert.equal(
      styled({ ...input, role: "button", state: "hover" }, t).fill,
      t.primaryHover,
    );
    assert.equal(
      styled({ ...input, role: "menu", state: "selected" }, t).fill,
      t.menuSelected,
    );
  }
  for (const title of ["H5", "APP", "Shop"]) {
    const r = task();
    r.project!.title = title;
    const c = seed(r);
    assert.notEqual(c.platform, "op");
    assert.notEqual(c.tokens.primary, a.colorPrimary.toUpperCase());
    const admin = resolveContract(c, { base: 1, platform: "op" }, r);
    assert.equal(admin.tokens.primaryHover, a.colorPrimaryHover.toUpperCase());
    assert.equal(admin.tokens.menuSelected, a.colorPrimaryBg.toUpperCase());
  }
  const gray = seed(task("mono", "wireframe"));
  assert.equal(gray.tokens.primary, "#454545");
});
