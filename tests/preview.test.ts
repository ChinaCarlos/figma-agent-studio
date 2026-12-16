import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import {
  validateDesign,
  type Session,
  type Run,
} from "../packages/shared/src/index.js";
import {
  makeSpec,
  previewPatch,
  previewSettings,
  resolvePreview,
  type PreviewPatch,
  themeSchema,
} from "../packages/shared/src/preview.js";
import {
  createPreviewApi,
  previewPrompt,
} from "../packages/runtime/src/preview/api.js";
import { PreviewManager } from "../packages/runtime/src/preview/manager.js";

const prefs = previewSettings.parse({});
const frame = (key: string) => ({
  key,
  type: "frame" as const,
  width: 80,
  height: 32,
  x: 0,
  y: 0,
});
const snapshot = {
  design: validateDesign({
    title: "Demo",
    screens: [{ key: "home", title: "Home", children: [frame("draw")] }],
  }),
  ids: { "home/draw": "private-id" },
};
const binding: PreviewPatch = {
  controls: [{ screen: "home", node: "draw", kind: "tap", action: "draw" }],
  balance: 3,
  rewards: ["Prize"],
};
const playable = makeSpec(snapshot, prefs, "en", binding);
function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "studio-preview-"));
  const settings = { ...prefs };
  const dir = join(root, "dist/preview");
  mkdirSync(dir, { recursive: true });
  for (const file of ["index.js", "index.css"])
    writeFileSync(join(dir, file), "");
  const manager = new PreviewManager(
    root,
    () => settings,
    [],
    () => {},
  );
  t.after(async () => {
    await manager.dispose();
    rmSync(root, { recursive: true, force: true });
  });
  return { manager, settings, root };
}
test("preview defaults, explicit intents, preview-only scope and planning", () => {
  assert.equal(prefs.enabled, false);
  assert.equal(prefs.idleTimeoutMinutes, 30);
  assert.equal(resolvePreview("plan", "HTML preview", "on", prefs), undefined);
  assert.equal(resolvePreview("design", "画活动", "inherit", prefs), undefined);
  assert.equal(
    resolvePreview("design", "不要 HTML 预览", "on", prefs),
    undefined,
  );
  assert.equal(
    resolvePreview("design", "生成 HTML 预览", "inherit", prefs)?.only,
    false,
  );
  assert.equal(
    resolvePreview("design", "只修改预览", "inherit", prefs)?.only,
    true,
  );
  assert.equal(
    resolvePreview("design", "更新 HTML 预览", "only", prefs)?.only,
    true,
  );
  assert.equal(
    resolvePreview("design", "继续", "off", { ...prefs, enabled: true }),
    undefined,
  );
  assert.match(previewPrompt({ ...prefs, only: false }), /OP HTML preview/);
  assert.throws(() => previewSettings.parse({ customPort: 65536 }));
});
test("static, orphaned and executable bindings are rejected", () => {
  assert.throws(() => makeSpec(snapshot, prefs, "en"), /No interactions/);
  assert.throws(
    () =>
      makeSpec(snapshot, prefs, "en", {
        controls: [
          { screen: "home", node: "draw", kind: "tap", target: "missing" },
        ],
      }),
    /Unknown target/,
  );
  assert.throws(
    () =>
      makeSpec(snapshot, prefs, "en", {
        controls: [
          { screen: "home", node: "draw", kind: "tap", target: "home" },
        ],
      }),
    /Bind mock/,
  );
  assert.throws(() => previewPatch.parse({ script: "alert()" }));
  assert.throws(() => previewPatch.parse({ rows: [{ constructor: "x" }] }));
  assert.throws(() =>
    previewPatch.parse({
      edits: [{ screen: "home", node: "draw", fill: "url(x)" }],
    }),
  );
  assert.throws(
    () =>
      makeSpec(
        snapshot,
        prefs,
        "en",
        { edits: [{ screen: "home", node: "unknown", text: "x" }] },
        playable,
      ),
    /Unknown preview node/,
  );
});
test("OP menu, filters, tabs, data, theme and dialog integrity", () => {
  const design = validateDesign({
    title: "OP",
    screens: [
      {
        key: "home",
        title: "Home",
        width: 1440,
        children: ["menu", "filters", "tabs", "table"].map(frame),
      },
      {
        key: "edit",
        kind: "overlay",
        title: "Edit",
        children: ["name", "ok", "cancel"].map(frame),
      },
    ],
  });
  const data: PreviewPatch = {
    controls: [
      {
        screen: "home",
        node: "menu",
        kind: "menu",
        items: [{ label: "Admin", selected: true }],
      },
      {
        screen: "home",
        node: "tabs",
        kind: "tabs",
        items: [{ label: "All", value: "all" }],
      },
      {
        screen: "home",
        node: "filters",
        kind: "filters",
        filters: [
          {
            kind: "select",
            field: "name",
            label: "Name",
            options: ["Example"],
          },
        ],
      },
      {
        screen: "home",
        node: "table",
        kind: "table",
        columns: [{ field: "name", title: "Name" }],
        operations: ["edit"],
        editTarget: "edit",
      },
      {
        screen: "edit",
        node: "name",
        kind: "input",
        field: "name",
        required: true,
      },
      { screen: "edit", node: "ok", kind: "button", action: "save" },
      { screen: "edit", node: "cancel", kind: "button", action: "close" },
    ],
    rows: [{ tab: "all", name: "Example" }],
  };
  const theme = themeSchema.parse({
    primary: "#1155aa",
    accent: "#121212",
    check: "#ffaa11",
    background: "#ffffff",
    primaryHover: "#1166aa",
  });
  const spec = makeSpec(
    { design },
    prefs,
    "en",
    previewPatch.parse(data),
    undefined,
    theme,
  );
  assert.equal(spec.scene, "op");
  assert.deepEqual(spec.theme, theme);
  assert.equal(
    makeSpec({ design }, prefs, "en", { scene: "h5" }, spec).theme,
    undefined,
  );
  assert.throws(
    () =>
      makeSpec({ design }, prefs, "en", {
        controls: spec.controls.slice(0, -1),
      }),
    /confirm and cancel/,
  );
  const controls = structuredClone(spec.controls);
  controls[0].items![0].target = "unavailable";
  assert.throws(
    () => makeSpec({ design }, prefs, "en", { controls }),
    /navigation target/,
  );
  delete controls[0].items![0].target;
  controls[2].filters![0].options = [];
  assert.throws(
    () => makeSpec({ design }, prefs, "en", { controls }),
    /filter options/,
  );
});
test("preview tools save only on explicit writes, validate live keys and isolate preview-only tasks", async (t) => {
  const { manager } = setup(t);
  let captures = 0;
  const r: Run = {
    id: "run",
    mode: "design",
    preview: { ...prefs, only: false, openMode: "generate" },
    prompt: "demo",
    events: [],
    status: "running",
    startedAt: "",
  };
  const s: Session = {
    id: "session",
    title: "Test",
    designId: "d",
    runs: [r],
    createdAt: "",
  };
  const api = createPreviewApi(manager, {
    session: (id) => (id === s.id ? s : undefined),
    prefs: () => prefs,
    locale: () => "en",
    valid: (run) => run.status === "running",
    event: (_, run, kind, data) =>
      run.events.push({
        id: run.events.length,
        time: "",
        kind,
        data,
        runId: run.id,
      }),
    snapshot: async () => {
      captures++;
      return snapshot;
    },
  });
  const invoke = (tool: string, input?: object) =>
    api.tool(s, r, { tool, input });
  await assert.rejects(api.complete(s, r), /未保存/);
  await invoke("validate_preview", binding);
  assert.equal(manager.current(s.id), undefined);
  await invoke("create_preview", binding);
  await api.complete(s, r);
  assert.equal(manager.view().services.length, 0);
  assert.equal(manager.current(s.id)?.version, 1);
  assert.equal(r.events.at(-1)?.kind, "preview.ready");
  r.preview!.only = true;
  await assert.rejects(invoke("sync_preview_from_figma"), /cannot access/);
  await assert.rejects(invoke("update_preview", { balance: 4 }), /base/);
  await invoke("update_preview", { base: 1, balance: 4 });
  assert.equal(captures, 2);
  assert.equal(manager.get(s.id).balance, 4);
  await assert.rejects(
    invoke("update_preview", { base: 1, balance: 2 }),
    /changed/,
  );
  await assert.rejects(
    api.ui({ action: "read", sessionId: "other" }),
    /Unknown session/,
  );
  r.status = "completed";
  await assert.rejects(invoke("read_preview"), /disabled/);
  await api.ui({ action: "restore", sessionId: s.id, base: 2, version: 1 });
  assert.equal(manager.get(s.id).balance, 3);
  assert.deepEqual(manager.current(s.id)?.versions, [1, 2, 3]);
});
test(
  "shared loopback port, per-session URLs, websocket updates, idle cleanup and rebind",
  { timeout: 6000 },
  async (t) => {
    const { manager } = setup(t);
    manager.save("a", playable);
    manager.save("b", { ...playable, balance: 9 });
    const a = await manager.start("a"),
      b = await manager.start("b");
    assert.equal((await manager.start("a")).id, a.id);
    const { origin, port } = new URL(a.url);
    assert.equal(origin, new URL(b.url).origin);
    assert.notEqual(a.url, b.url);
    assert.equal((await fetch(origin)).status, 404);
    assert.equal((await fetch(a.url)).status, 200);
    const socket = new WebSocket(a.url.replace("http:", "ws:"), { origin });
    t.after(() => socket.terminate());
    const read = async () =>
      JSON.parse(String((await once(socket, "message"))[0]));
    const first = await read();
    assert.equal(first.spec.balance, 3);
    assert.equal(first.spec.ids, undefined);
    socket.send(
      JSON.stringify({ type: "patch", base: 1, patch: { balance: 5 } }),
    );
    const update = await read();
    assert.equal(update.version, 2);
    assert.equal(update.type, "delta");
    assert.equal(update.base, 1);
    assert.equal(update.data.balance, 5);
    assert.deepEqual(update.design.screens, []);
    assert.deepEqual(
      update.order,
      playable.design.screens.map((s) => s.key),
    );
    assert.equal(update.data.ids, undefined);
    assert.equal(update.data.source, undefined);
    assert.equal(manager.get("a").balance, 5);
    assert.equal(manager.get("b").balance, 9);
    socket.send(
      JSON.stringify({ type: "patch", base: 1, patch: { balance: 2 } }),
    );
    assert.equal((await read()).type, "conflict");
    manager.stop("a", "wrong-id");
    assert.equal(manager.view().services.length, 2);
    const stopped = read();
    manager.stop("a", a.id);
    assert.equal((await stopped).type, "stop");
    assert.equal((await fetch(a.url)).status, 404);
    assert.equal((await fetch(b.url)).status, 200);
    manager.collect(b.last + 30 * 60000);
    assert.equal(manager.view().services.length, 0);
    assert.equal(manager.view().projects.length, 2);
    const probe = createServer();
    probe.listen(Number(port), "127.0.0.1");
    await once(probe, "listening");
    probe.close();
  },
);
test("local exports escape design content and versions respect retention", (t) => {
  const { manager, settings } = setup(t);
  const spec = { ...playable, rewards: ["</script><img>"] };
  const html = manager.frame(spec);
  assert(!html.includes("private-id"));
  assert(!html.includes("</script><img>"));
  assert.match(html, /connect-src 'none'/);
  settings.historyLimit = 5;
  for (let i = 0; i < 7; i++) manager.save("a", spec);
  assert.deepEqual(manager.current("a")?.versions, [3, 4, 5, 6, 7]);
  settings.historyEnabled = false;
  manager.save("a", spec);
  assert.deepEqual(manager.current("a")?.versions, [8]);
  manager.remove("a");
  assert.throws(() => manager.get("a"));
});

test("OP removal must be attached to the actual table and render live selection", () => {
  const design = validateDesign({
    title: "Operations",
    screens: [
      { key: "grid", title: "Grid", width: 1440, children: [frame("table")] },
      { key: "remove", title: "Remove", children: [frame("panel")] },
    ],
  });
  const table = {
    screen: "grid",
    node: "table",
    kind: "table",
    removeTarget: "remove",
    columns: [{ field: "id", title: "ID" }],
    operations: ["delete", "batch"],
  };
  const panel = {
    screen: "remove",
    node: "panel",
    kind: "confirmation",
    label: "Remove {count} records?",
    message: "Access will be revoked",
    field: "id",
  };
  const run = (changes = {}) =>
    makeSpec(
      { design },
      prefs,
      "en",
      previewPatch.parse({ controls: [table, { ...panel, ...changes }] }),
    );
  assert.equal(run().design.screens[1].kind, "overlay");
  assert.throws(() => run({ label: "Remove two?" }), /confirmation/);
  assert.throws(() => run({ message: "" }), /confirmation/);
  assert.throws(() => run({ action: "remove" }), /confirmation/);
});
test("OP control recipes require complete actions, options and explanatory content", () => {
  const sample = (kind: string, extra = {}) =>
    makeSpec(
      snapshot,
      prefs,
      "en",
      previewPatch.parse({
        scene: "op",
        controls: [{ kind, node: "draw", screen: "home", ...extra }],
      }),
    );
  assert.throws(() => sample("multiple"), /choices/);
  assert.throws(() => sample("popover"), /message/);
  assert.throws(() => sample("popconfirm", { message: "Delete?" }), /action/);
  assert.throws(() => sample("identity"), /ID field/);
  assert.doesNotThrow(() => sample("multiple", { options: ["A", "B"] }));
  assert.doesNotThrow(() => sample("range", { field: "dates" }));
  assert.throws(
    () => sample("button", { action: "save", disabled: true }),
    /No interactions/,
  );
});

test(
  "reopening links follows the latest saved revision even without live updates",
  { timeout: 7000 },
  async (t) => {
    const { manager, settings, root } = setup(t);
    settings.liveUpdate = false;
    const connect = async (url: string) => {
      const socket = new WebSocket(url.replace("http:", "ws:"), {
        origin: new URL(url).origin,
      });
      t.after(() => socket.terminate());
      const { version, spec } = JSON.parse(
        String((await once(socket, "message"))[0]),
      );
      return [version, spec.balance];
    };
    manager.save("a", playable);
    const first = await manager.start("a");
    assert.deepEqual(await connect(first.url), [1, 3]);
    manager.save("a", { ...playable, balance: 15 }, "run2", 1);
    manager.save("a", { ...playable, balance: 21 }, "run3", 2);
    assert.deepEqual(await connect(first.url), [3, 21]);
    const same = await manager.start("a");
    assert.equal(same.url, first.url);
    assert.deepEqual(await connect(same.url), [3, 21]);
    manager.stop("a");
    const fresh = await manager.start("a");
    assert.notEqual(fresh.url, first.url);
    assert.deepEqual(await connect(fresh.url), [3, 21]);
    manager.stop("a");
    const recovered = new PreviewManager(
      root,
      () => settings,
      [],
      () => {},
    );
    t.after(() => recovered.dispose());
    recovered.recover("a");
    assert.deepEqual(await connect((await recovered.start("a")).url), [3, 21]);
  },
);
