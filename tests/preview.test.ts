import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  checkCanvas,
  chooseProject,
  taskInstructions,
  restrictions,
  projectCatalog,
  taskMode,
} from "../packages/runtime/src/preview/routing.js";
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
  type PreviewPatch,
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
test("obsolete delivery switches cannot force HTML or reset service preferences", () => {
  assert.equal(prefs.idleTimeoutMinutes, 30);
  assert.deepEqual(
    previewSettings.parse({
      enabled: true,
      mockEnabled: false,
      openMode: "generate",
      scene: "op",
      liveUpdate: false,
    }),
    { ...prefs, liveUpdate: false },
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
test("OP menu, filters, tabs, data and dialog integrity", () => {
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
  const spec = makeSpec({ design }, prefs, "en", previewPatch.parse(data));
  assert.equal(spec.scene, "op");
  assert.equal(
    makeSpec({ design }, prefs, "en", { scene: "h5" }, spec).scene,
    "h5",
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
  const { projectId } = (await invoke("begin_design_task", {
    source: "new",
    output: "figma_and_html",
    title: "Test",
  })) as { projectId: string };
  r.events.push({
    time: "",
    kind: "canvas",
    data: { tool: "apply_design" },
    id: 100,
    runId: r.id,
  });
  await assert.rejects(api.complete(s, r), /未保存/);
  await invoke("validate_preview", binding);
  assert.equal(manager.current(projectId), undefined);
  await invoke("create_preview", binding);
  await api.complete(s, r);
  assert.equal(manager.view().services.length, 1);
  assert.equal(manager.current(projectId)?.version, 1);
  assert.equal(r.events.at(-1)?.kind, "preview.ready");
  r.status = "completed";
  const editRun: Run = {
    ...r,
    id: "edit",
    status: "running",
    events: [],
    project: undefined,
    preview: undefined,
    prompt: "只修改预览",
  };
  s.runs.push(editRun);
  const edit = (tool: string, input?: object) =>
    api.tool(s, editRun, { tool, input });
  await edit("begin_design_task", {
    source: "saved",
    output: "html",
    projectId,
  });
  await assert.rejects(edit("sync_preview_from_figma"), /cannot access/);
  await assert.rejects(edit("update_preview", { balance: 4 }), /base/);
  await edit("update_preview", { base: 1, balance: 4 });
  assert.equal(captures, 2);
  assert.equal(manager.get(projectId).balance, 4);
  await assert.rejects(
    edit("update_preview", { base: 1, balance: 2 }),
    /changed/,
  );
  await assert.rejects(
    api.ui({ action: "read", sessionId: "other" }),
    /Unknown session/,
  );
  editRun.status = "completed";
  await assert.rejects(edit("read_preview"), /Inactive/);
  await api.ui({ action: "restore", sessionId: s.id, base: 2, version: 1 });
  assert.equal(manager.get(projectId).balance, 3);
  assert.deepEqual(manager.current(projectId)?.versions, [1, 2, 3]);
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
test("old pinned whitelist cannot block a new OP membership design, service or history", async (t) => {
  const { manager, root } = setup(t);
  const session: Session = {
    id: "conversation",
    designId: "legacy",
    title: "语音房白名单",
    runs: [],
    createdAt: "",
  };
  const next = (prompt: string) => {
    const r: Run = {
      id: "r" + session.runs.length,
      mode: "design",
      status: "running",
      prompt,
      events: [],
      startedAt: "",
    };
    session.runs.push(r);
    return r;
  };
  const original = manager.save(
    session.id,
    {
      ...playable,
      source: {
        nodeIds: ["1:1"],
        title: "白名单",
        kind: "native",
        fileKey: "file",
        pageId: "page",
      },
      design: { ...snapshot.design, title: "语音房白名单" },
    },
    "old",
  );
  const first = await manager.start(original.projectId);
  const r = next("帮我生成OP 会员管理的原型和预览html");
  const api = createPreviewApi(manager, {
    session: (id) => (id === session.id ? session : undefined),
    prefs: () => prefs,
    locale: () => "zh-CN",
    valid: (r) => r.status === "running",
    event: (_, r, kind, data) =>
      r.events.push({ id: r.events.length, kind, data, time: "", runId: r.id }),
    patch: async (_, r, input, dry) => {
      assert.equal(r.project?.source, "design");
      assert.deepEqual(input.edits, []);
      return { dry };
    },
    snapshot: async (s, run, source) => {
      assert.equal(source, undefined);
      assert.equal(run?.project?.designId, s.designId);
      assert.notEqual(s.designId, session.designId);
      return { ...snapshot, design: { ...snapshot.design, title: "会员管理" } };
    },
  });
  const use = (run: Run, tool: string, input?: object) =>
    api.tool(session, run, { tool, input }) as Promise<any>;
  assert.match(taskInstructions(session, r, manager), /source=new/);
  assert.throws(() => checkCanvas(r, true), /begin_design_task/);
  const discovery = await use(r, "get_preview_status");
  assert.equal(discovery.projects[0].managed, false);
  assert.equal(discovery.project, null);
  assert.equal(r.preview, undefined);
  assert.equal(r.events.length, 0);
  assert.doesNotMatch(JSON.stringify(discovery), /127\.0\.0\.1/);
  const outline = {
    scene: "OP",
    complexity: "standard",
    modules: ["Members"],
    states: ["Empty"],
    stages: ["figma", "preview", "review"],
    checks: ["Query"],
  };
  for (const output of ["html", "figma"])
    await assert.rejects(
      use(r, "begin_design_task", {
        source: "new",
        output,
        plan: outline,
      }),
      /Plan stages/,
    );
  await assert.rejects(
    use(r, "begin_design_task", {
      source: "new",
      output: "figma_and_html",
      plan: { ...outline, stages: ["preview", "figma"] },
    }),
    /before binding/,
  );
  assert.equal(Boolean(r.project), false);
  const plan = await use(r, "begin_design_task", {
    plan: outline,
    source: "new",
    output: "figma_and_html",
    title: "会员管理",
    style: "wireframe",
  });
  assert.equal(plan.designSystem.revision, 1);
  assert.equal(plan.designSystem.platform, "op");
  const before = await use(r, "get_design_contract");
  assert.equal(before.history.length, 0);
  const specs = await use(r, "get_component_specs");
  assert.equal(specs.roles.button.fill, before.tokens.primary);
  assert.equal(r.outputStyle, "wireframe");
  assert.deepEqual(
    r.events.find((e) => e.kind === "task.planned")?.data.project.plan,
    outline,
  );
  assert.notEqual(plan.projectId, original.projectId);
  assert.match(plan.workflow, /validate_preview/);
  checkCanvas(r, true);
  await assert.rejects(
    use(r, "begin_design_task", { source: "new", output: "figma" }),
    /already bound/,
  );
  await assert.rejects(use(r, "create_preview", binding), /Write and verify/);
  r.events.push({
    time: "",
    runId: r.id,
    id: 100,
    kind: "canvas",
    data: { tool: "apply_design" },
  });
  const patch = { ...binding, scene: "op" };
  await assert.rejects(use(r, "validate_preview", {}), /No interactions/);
  const submitted = r.project!.plan!;
  submitted.requiredActions = ["reset"];
  for (const tool of ["validate_preview", "create_preview"]) {
    await assert.rejects(
      use(r, tool, patch),
      /Missing required HTML actions: reset/,
    );
    assert.equal(manager.current(plan.projectId), undefined);
  }
  delete submitted.requiredActions;
  assert.equal(manager.current(plan.projectId), undefined);
  assert.equal((await use(r, "validate_preview", patch)).valid, true);
  const created = await use(r, "create_preview", patch);
  assert.equal(created.version, 1);
  await api.complete(session, r);
  r.status = "completed";
  const other = await manager.start(plan.projectId);
  assert.notEqual(first.url, other.url);
  assert.equal(other.sessionId, session.id);
  assert.equal(manager.view().services.length, 2);
  assert.equal(manager.current(session.id)?.title, "语音房白名单");
  const modify = next("只修改预览，会员管理增加模拟数据");
  await use(modify, "begin_design_task", {
    source: "saved",
    projectId: plan.projectId,
    output: "html",
  });
  assert.throws(() => checkCanvas(modify, false), /No canvas/);
  const initialSnapshot = manager.get(plan.projectId).system;
  assert.ok(initialSnapshot);
  assert.equal((await use(modify, "inspect_design_styles")).source, "saved");
  await assert.rejects(
    use(modify, "apply_design_patch", { base: 1, edits: [] }),
    /No canvas/,
  );
  await use(modify, "update_preview", { base: 1, balance: 10 });
  assert.deepEqual(manager.get(plan.projectId).system, initialSnapshot);
  assert.equal(
    modify.events.some((e) => e.kind === "design.applied"),
    false,
  );
  await api.complete(session, modify);
  modify.status = "completed";
  assert.equal(manager.get(session.id).balance, 3);
  assert.equal(manager.get(plan.projectId).balance, 10);
  assert.equal(manager.current(plan.projectId)?.version, 2);
  assert.equal((await manager.start(plan.projectId)).url, other.url);
  await assert.rejects(
    api.ui({ action: "start", sessionId: session.id }),
    /Specify/,
  );
  const foreign = manager.save("foreign", playable);
  await assert.rejects(
    api.ui({
      action: "read",
      sessionId: session.id,
      projectId: foreign.projectId,
    }),
    /Specify/,
  );
  const continued = next("修改会员管理标题，其他保留");
  await assert.rejects(
    use(continued, "begin_design_task", {
      source: "saved",
      output: "html",
      projectId: "foreign",
    }),
    /Unknown/,
  );
  const onlyDesign = await use(continued, "begin_design_task", {
    source: "design",
    output: "figma",
    projectId: plan.projectId,
  });
  assert.equal(continued.project?.designId, r.project?.designId);
  assert.doesNotMatch(onlyDesign.workflow, /validate_preview/);
  assert.equal(continued.preview, undefined);
  checkCanvas(continued, true);
  const updated = await use(continued, "update_design_contract", {
    base: initialSnapshot.revision,
    layers: [{ source: "user", tokens: { controlRadius: 9 } }],
  });
  assert.equal(updated.tokens.controlRadius, 9);
  assert.equal((await use(continued, "get_design_contract")).history.length, 1);
  assert.equal((await use(continued, "inspect_design_styles")).source, "figma");
  await assert.rejects(
    use(continued, "apply_design_patch", { base: initialSnapshot.revision }),
    /current design revision/,
  );
  const delta = { base: updated.revision, edits: [] };
  assert.equal(
    (await use(continued, "preview_design_changes", delta)).dry,
    true,
  );
  assert.equal((await use(continued, "get_design_contract")).history.length, 1);
  assert.equal((await use(continued, "apply_design_patch", delta)).dry, false);
  assert.equal((await use(continued, "get_design_contract")).history.length, 2);
  const savedOnly = next("只修改预览中模拟数据");
  await use(savedOnly, "begin_design_task", {
    source: "saved",
    projectId: plan.projectId,
    output: "html",
  });
  await use(savedOnly, "update_preview", { base: 2, balance: 12 });
  assert.deepEqual(manager.get(plan.projectId).system, initialSnapshot);
  assert.equal(manager.systems.versions(session.id, plan.projectId).length, 2);
  savedOnly.status = "completed";
  await api.complete(session, continued);
  await assert.rejects(use(continued, "read_preview"), /HTML deliverable/);
  const refresh = next("从白名单原始画板更新预览");
  await use(refresh, "begin_design_task", {
    source: "selection",
    projectId: session.id,
    output: "html",
  });
  assert.throws(() => checkCanvas(refresh, true), /read-only/);
  const recovered = new PreviewManager(
    root,
    () => prefs,
    [],
    () => {},
  );
  recovered.recover(session.id);
  recovered.recover(plan.projectId);
  assert.equal(projectCatalog(session, recovered).length, 2);
  assert.equal(recovered.current(plan.projectId)?.version, 3);
  assert.equal(recovered.current(session.id)?.fromSelection, true);
  await recovered.dispose();
  manager.removeSession(session.id);
  assert.equal(manager.view().services.length, 0);
  assert.deepEqual(manager.view().projects, [foreign]);
});

test("planning, output exclusions and references constrain tool choices without auto-selecting a deliverable", (t) => {
  const { manager } = setup(t);
  const s: Session = {
    id: "a",
    designId: "old",
    title: "test",
    runs: [],
    createdAt: "",
  };
  const r: Run = {
    id: "r",
    mode: "plan",
    status: "running",
    startedAt: "",
    events: [],
    prompt: "画图和 HTML",
  };
  const both = { source: "new", output: "figma_and_html" };
  assert.throws(() => chooseProject(s, r, manager, both), /Planning/);
  r.mode = "design";
  r.prompt = "先只分析，后面再生成";
  assert.throws(() => chooseProject(s, r, manager, both), /Planning/);
  r.prompt = "先画会员管理，不要生成 HTML";
  assert.throws(() => chooseProject(s, r, manager, both), /excluded/);
  r.prompt = "只生成 HTML，不改原稿";
  assert.throws(() => chooseProject(s, r, manager, both), /read-only/);
  assert.throws(
    () => chooseProject(s, r, manager, { source: "selection", output: "html" }),
    /Attach/,
  );
  r.prompt = "会员 ID 只读字段，其余可编辑，让评审试一试";
  assert.equal(chooseProject(s, r, manager, both).output, "figma_and_html");
  assert.equal(r.preview, undefined);
  assert.equal(restrictions("只改预览，不改原稿").noFigma, true);
  assert.equal(restrictions("Edit the preview only").noFigma, true);
  assert.equal(restrictions("プレビューだけを変更").noFigma, true);
  assert.equal(restrictions("只改預覽").noFigma, true);
  assert.equal(restrictions("Modifie uniquement l’aperçu").noFigma, true);
  assert.equal(restrictions("Измени только предпросмотр").noFigma, true);
});
test("automatic mode exposes capabilities only within the available scope", () => {
  const capable = { bridge: true, tools: true, planOnly: false, saved: false };
  assert.equal(taskMode(capable), "design");
  assert.equal(taskMode({ ...capable, planOnly: true }), "plan");
  assert.equal(taskMode({ ...capable, tools: false }), "plan");
  assert.equal(taskMode({ ...capable, bridge: false }), "plan");
  assert.equal(taskMode({ ...capable, bridge: false, saved: true }), "design");
  assert.equal(restrictions("先分析，再画原型和预览").plan, false);
  assert.equal(restrictions("先只做分析，不要画图").plan, true);
});

test("retired OP theme files and old preview fields never seed new admin projects", (t) => {
  const { manager, root } = setup(t);
  const dir = join(root, ".local/previews/themes");
  mkdirSync(dir, { recursive: true });
  const legacy = {
    primary: "#654321",
    accent: "#654321",
    check: "#654321",
    background: "#FFFFFF",
  };
  writeFileSync(join(dir, "op.json"), JSON.stringify(legacy));
  const run = {
    project: { projectId: "admin", title: "HH OP", style: "visual" },
  } as Run;
  const system = manager.systems.begin("test", run);
  assert.equal(system.tokens.primary, "#1677FF");
  const previous = { ...playable, theme: legacy };
  const spec = makeSpec(snapshot, prefs, "en", { scene: "op" }, previous);
  assert.equal("theme" in spec, false);
});
test("OP CDN versions and integrity match the locally installed assets", () => {
  const source = readFileSync("packages/preview-renderer/src/kit.ts", "utf8");
  for (const [name, file] of [
    ["antd", "antd.min.js"],
    ["@ant-design/icons", "index.umd.min.js"],
  ]) {
    const dir = join("node_modules", name);
    const { version } = JSON.parse(
      readFileSync(join(dir, "package.json"), "utf8"),
    );
    const sri = createHash("sha384")
      .update(readFileSync(join(dir, "dist", file)))
      .digest("base64");
    const url =
      "https://cdn.jsdelivr.net/npm/" + name + "@" + version + "/dist/" + file;
    assert.ok(
      source
        .replace(/\s+/g, "")
        .includes(JSON.stringify(url) + "," + JSON.stringify(sri)),
      url,
    );
  }
});
