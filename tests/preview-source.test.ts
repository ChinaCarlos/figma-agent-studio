import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectionSnapshot } from "../packages/runtime/src/preview/source.js";
import {
  createPreviewApi,
  previewPrompt,
} from "../packages/runtime/src/preview/api.js";
import { PreviewManager } from "../packages/runtime/src/preview/manager.js";
import { previewSettings } from "../packages/shared/src/preview.js";
import {
  type Target,
  type Session,
  type Run,
  validateDesign,
} from "../packages/shared/src/index.js";
const target: Target = {
  fileKey: "sample",
  pageId: "p",
  pageName: "Home",
  fileName: "Demo",
  selection: [],
  instanceId: "a",
  previewSelectionVersion: 1,
};
const prefs = previewSettings.parse({});
const layer = {
  id: "1:3",
  type: "TEXT",
  name: "Draw",
  characters: "Draw",
  style: {
    fontSize: 16,
    fontWeight: 600,
    fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0 } }],
  },
  x: 12,
  y: 20,
  width: 100,
  height: 38,
};
const frame = {
  id: "1:2",
  type: "FRAME",
  name: "Home",
  x: 0,
  y: 0,
  width: 390,
  height: 830,
  children: [layer],
};
test("native Section imports visible children, preserves keys after rename, and never changes page scope", async () => {
  const read = async (tool: string) =>
    tool === "studio.preview-source"
      ? {}
      : {
          nodes: [
            {
              ...frame,
              id: "1:1",
              type: "SECTION",
              children: [frame, { ...frame, id: "1:9", visible: false }],
            },
          ],
        };
  const source = await selectionSnapshot(target, ["1:1"], read);
  assert.equal(source.source?.kind, "native");
  assert.equal(source.design.screens.length, 1);
  const n = source.design.screens[0].children[0];
  assert.equal(n.color, "#ff0000");
  assert.equal(n.fontSize, 16);
  assert.equal(n.bold, true);
  const next = await selectionSnapshot(target, ["1:2"], async (tool) =>
    tool === "studio.preview-source"
      ? {}
      : { nodes: [{ ...frame, children: [{ ...layer, name: "New label" }] }] },
  );
  assert.equal(next.design.screens[0].children[0].key, n.key);
  await assert.rejects(
    selectionSnapshot(
      { ...target, pageId: "another" },
      ["1:1"],
      read,
      source.source,
    ),
    /page changed/,
  );
  await assert.rejects(selectionSnapshot(target, ["bad"], read), /missing/);
});
test("two sections with duplicate keys and a native frame keep separate live bindings", async () => {
  const design = validateDesign({
    title: "Test",
    screens: [
      {
        key: "a",
        title: "A",
        children: [
          {
            type: "text",
            key: "title",
            text: "x",
            x: 10,
            y: 10,
            width: 100,
            height: 30,
          },
        ],
      },
    ],
  });
  const out = await selectionSnapshot(
    target,
    ["a", "b", "1:2"],
    async (tool, ids) => {
      if (tool === "studio.preview-source")
        return {
          a: { design, ids: { "a/title": "first" } },
          b: { design, ids: { "a/title": "second" } },
        };
      assert.deepEqual(ids, ["1:2"]);
      return { nodes: [frame] };
    },
  );
  assert.equal(out.source?.kind, "mixed");
  assert.equal(new Set(out.design.screens.map((s) => s.key)).size, 3);
  assert.deepEqual(Object.values(out.ids!), ["first", "second", "1:3"]);
});
test("new chat can create a preview from a pinned frame then sync only actual changes without a live selection", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "preview-source-"));
  const mgr = new PreviewManager(
    dir,
    () => prefs,
    [],
    () => {},
  );
  t.after(async () => {
    await mgr.dispose();
    rmSync(dir, { recursive: true, force: true });
  });
  const run: Run = {
    id: "r",
    mode: "design",
    status: "running",
    prompt: "html",
    startedAt: "",
    events: [],
    selectionReferences: [
      {
        ...target,
        id: "pin",
        capturedAt: "",
        nodes: [{ ...frame, path: "/", summary: "" }],
      },
    ],
  };
  const s: Session = {
    id: "s",
    title: "new",
    designId: "different",
    createdAt: "",
    runs: [run],
    target,
  };
  let text = "Draw";
  const api = createPreviewApi(mgr, {
    session: () => s,
    prefs: () => prefs,
    locale: () => "en",
    snapshot: async (_, r, old) => {
      const ids =
        r?.selectionReferences?.[0].nodes.map((n) => n.id) ?? old?.nodeIds;
      assert.deepEqual(ids, ["1:2"]);
      return selectionSnapshot(
        target,
        ids!,
        async (tool) =>
          tool === "studio.preview-source"
            ? {}
            : {
                nodes: [
                  { ...frame, children: [{ ...layer, characters: text }] },
                ],
              },
        old,
      );
    },
    valid: () => true,
    event: (_, r, kind, data) =>
      r.events.push({ kind, data, time: "", id: 1, runId: r.id }),
  });
  const invoke = (tool: string, input = {}) =>
    api.tool(s, run, { tool, input }) as Promise<any>;
  const { projectId } = await invoke("begin_design_task", {
    source: "selection",
    output: "html",
  });
  assert.equal((await invoke("read_preview")).exists, false);
  assert.equal((await invoke("sync_preview_from_figma")).synced, false);
  assert.equal((await invoke("inspect_preview_source")).kind, "native");
  const screen = (await invoke("read_preview_source")).design.screens[0];
  const patch = {
    controls: [
      {
        screen: screen.key,
        node: screen.children[0].key,
        kind: "tap",
        action: "draw",
      },
    ],
    balance: 7,
    edits: [
      { screen: screen.key, node: screen.children[0].key, color: "#124456" },
    ],
  };
  assert.equal((await invoke("validate_preview", patch)).valid, true);
  assert.equal(
    (await invoke("create_preview_from_selection", patch)).version,
    1,
  );
  run.status = "completed";
  const sync = async () =>
    api.ui({ action: "sync", sessionId: s.id, base: 1 }) as Promise<any>;
  assert.equal((await sync()).unchanged, true);
  text = "New";
  const delta = await sync();
  assert.deepEqual(delta.changedScreens, [screen.key]);
  assert.equal(delta.version, 2);
  assert.equal(mgr.get(projectId).balance, 7);
  assert.deepEqual(mgr.get(projectId).edits, patch.edits);
  assert.deepEqual(mgr.get(projectId).controls, patch.controls);
  assert.equal(mgr.get(projectId).design.screens[0].children[0].text, "New");
  assert.equal(s.designId, "different");
  await assert.rejects(invoke("read_preview_source"), /Inactive/);
  const editRun: Run = {
    ...run,
    id: "edit",
    status: "running",
    events: [],
    selectionReferences: [],
    project: undefined,
    preview: undefined,
    prompt: "只修改预览",
  };
  s.runs.push(editRun);
  await api.tool(s, editRun, {
    tool: "begin_design_task",
    input: { source: "saved", output: "html", projectId },
  });
  await assert.rejects(
    api.tool(s, editRun, { tool: "read_preview_source" }),
    /cannot access/,
  );
  assert.match(
    previewPrompt({ ...prefs, only: false }, true),
    /create_preview_from_selection/,
  );
});

test("selected Studio frames keep links between siblings and collapse overlapping roots", async (t) => {
  const { selectedStudioSources } =
    await import("../packages/figma-plugin/src/renderer/design.js");
  const design = validateDesign({
    title: "Example",
    screens: ["home", "detail", "end"].map((key) => ({
      key,
      title: key,
      children: [
        {
          key: "button",
          type: "rectangle",
          x: 10,
          y: 10,
          width: 40,
          height: 20,
        },
      ],
    })),
    flows: [
      {
        key: "one",
        from: { screen: "home" },
        to: { screen: "detail" },
        label: "Next",
      },
      {
        key: "two",
        from: { screen: "detail" },
        to: { screen: "end" },
        label: "Done",
      },
    ],
  });
  const parent = {
    id: "root",
    type: "SECTION",
    getPluginData: (k: string) =>
      k === "studio.designId"
        ? "other"
        : k === "studio.spec"
          ? JSON.stringify(design)
          : "",
    findAll: (): unknown[] => children.flatMap((n) => [n, ...n.findAll()]),
  };
  const children = design.screens.map((screen) => ({
    ...screen,
    id: screen.key,
    type: "FRAME",
    parent,
    getPluginData: (k: string) => (k === "studio.key" ? screen.key : ""),
    findAll: () => [
      {
        ...screen.children[0],
        id: screen.key + "_button",
        getPluginData: () => screen.key + "/button",
      },
    ],
  }));
  const before = Object.getOwnPropertyDescriptor(globalThis, "figma");
  Object.defineProperty(globalThis, "figma", {
    configurable: true,
    value: {
      getNodeByIdAsync: async (id: string) =>
        [parent, ...children].find((n) => n.id === id),
    },
  });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, "figma", before);
    else Reflect.deleteProperty(globalThis, "figma");
  });
  const read = async (name: string, ids: string[]) => {
    assert.equal(name, "studio.preview-source");
    return selectedStudioSources(ids);
  };
  const pair = await selectionSnapshot(target, ["home", "detail"], read);
  assert.deepEqual(
    pair.design.screens.map((s) => s.key),
    ["home", "detail"],
  );
  assert.equal(pair.design.flows.length, 1);
  assert.deepEqual(Object.keys(pair.ids!), ["home/button", "detail/button"]);
  const whole = await selectionSnapshot(target, ["home", "root"], read);
  assert.deepEqual(whole.design.screens, design.screens);
  assert.equal(whole.design.flows.length, 2);
});
