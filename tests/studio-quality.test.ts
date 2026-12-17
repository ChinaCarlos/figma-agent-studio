import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Run,
  type Session,
  type DesignNode,
  validateDesign,
} from "../packages/shared/src/index.js";
import {
  control,
  makeSpec,
  previewSettings,
} from "../packages/shared/src/preview.js";
import { fitButtons } from "../packages/shared/src/fit.js";
import { readAppearance } from "../packages/shared/src/readback.js";
import { nodeStyle } from "../packages/preview-renderer/src/design-system.js";
import { newRow, transaction } from "../packages/preview-renderer/src/mock.js";
import {
  parseSkillHints,
  SkillRegistry,
} from "../packages/runtime/src/skill-registry.js";
import {
  seed,
  resolveContract,
} from "../packages/runtime/src/design-system.js";
import { parseProfile, auditDesign } from "../packages/runtime/src/quality.js";
import {
  assessDelivery,
  blockedResponse,
} from "../packages/runtime/src/delivery.js";
import { continuity } from "../packages/runtime/src/preview/routing.js";
import { builds } from "../packages/runtime/src/builds.js";

const task = (): Run => ({
  id: "a",
  startedAt: "",
  status: "completed",
  events: [],
  mode: "design",
  prompt: "生成一个移动端首页",
  project: {
    title: "Mobile",
    source: "new",
    projectId: "one",
    designId: "one",
    output: "figma",
    style: "visual",
  },
});
function add(r: Run, kind: string, data: unknown) {
  r.events.push({ kind, data, runId: r.id, time: "", id: r.events.length });
}
const card = (): DesignNode => ({
  type: "frame",
  key: "go",
  x: 292,
  y: 8,
  width: 72,
  height: 40,
  role: "button",
  children: [
    {
      key: "go_label",
      type: "text",
      role: "buttonLabel",
      x: 6,
      y: 4,
      width: 60,
      height: 32,
      text: "查看全部结果",
    },
  ],
});
const design = () =>
  validateDesign({
    title: "Test",
    screens: [{ key: "home", title: "Home", width: 380, children: [card()] }],
  });
const profile = {
  tokens: { primary: "#EE1166" },
  minTap: 44,
  requiredRoles: ["input"],
};
test("profile parsing is strict, bounded, and optional", () => {
  assert.deepEqual(parseProfile(JSON.stringify(profile)), profile);
  for (const bad of [
    "{}" + " ".repeat(8200),
    "{",
    undefined,
    '{"script":"go"}',
    '{"tokens":{"primary":"rgb(123)"}}',
    '{"minBody":1}',
    '{"requiredRoles":["bogus"]}',
  ])
    assert.equal(parseProfile(bad), undefined);
});
test("domain cues scope local skills without hiding an explicit skill request", async () => {
  const hints = parseSkillHints({
    "studio-match": "食物图鉴, meal search",
    "studio-keywords": "移动端,首页,原型",
  });
  const registry = new SkillRegistry([
    {
      id: "x",
      name: "mobile-reference",
      description: "mobile home",
      sourceId: "s",
      revision: "01",
      repository: "local:s",
      path: "SKILL.md",
      hints,
    },
  ]);
  assert.equal((await registry.rank("生成移动端播客首页")).length, 0);
  assert.equal((await registry.rank("食物图鉴"))[0]?.entry.id, "x");
  assert.equal((await registry.rank("mobile-reference"))[0]?.entry.id, "x");
});
test("profile attribution requires matching declared tokens and honors explicit user colors", () => {
  const r = task(),
    base = seed(r);
  add(r, "skill.loaded", { profile, name: "sample", revision: "abc" });
  const layer = {
    source: "skill",
    label: "sample",
    tokens: { primary: "#ee1166" },
  };
  assert.throws(
    () =>
      resolveContract(
        base,
        { base: 1, layers: [{ ...layer, tokens: { primary: "#000000" } }] },
        r,
      ),
    /mismatch/,
  );
  const c = resolveContract(
    base,
    {
      base: 1,
      layers: [layer, { source: "user", tokens: { primary: "#113355" } }],
    },
    r,
  );
  assert.equal(c.tokens.primary, "#113355");
  assert.equal(c.origins.primary?.source, "user");
});
test("rule checks require the cited revision, deduplicate reads, and separate overrides from drift", () => {
  const r = task(),
    d = design(),
    n = d.screens[0].children[0];
  n.fill = "#002244";
  for (let i = 0; i < 2; i++)
    add(r, "skill.loaded", { name: "sample", revision: "abc", profile });
  const c = resolveContract(
    seed(r),
    {
      base: 1,
      layers: [{ source: "skill", label: "sample", tokens: profile.tokens }],
    },
    r,
  );
  const result = auditDesign(d, c, r, "spec");
  assert.equal(result.tagged, 2);
  assert.equal(result.overrides, 1);
  assert.deepEqual(
    result.issues.map((x) => x.field),
    ["minTap", "role"],
  );
  const explicitStyles = { "home/go": { fill: n.fill } };
  const live = auditDesign(d, c, r, "canvas", explicitStyles);
  assert.equal(
    live.issues.some((x) => x.field === "fill"),
    false,
  );
  n.fill = "#112233";
  assert.equal(
    auditDesign(d, c, r, "preview", explicitStyles).issues.find(
      (x) => x.field === "fill",
    )?.expected,
    "#002244",
  );
  for (const e of r.events) e.data.revision = "other";
  assert.equal(auditDesign(d, c, r, "spec").differences, 0);
});
test("live multi-stop gradient, alpha, shadow and mixed corners survive CSS conversion; clearing removes stale values", () => {
  const n = card(),
    color = { r: 1, g: 0, b: 0, a: 0.5 };
  readAppearance(n, {
    opacity: 0.7,
    visible: false,
    fills: [
      { type: "SOLID", visible: false },
      {
        type: "GRADIENT_LINEAR",
        opacity: 0.5,
        gradientTransform: [
          [1, 0, 0],
          [0, 1, 0],
        ],
        gradientStops: [0, 0.42, 1].map((position) => ({ position, color })),
      },
    ],
    effects: [
      { type: "INNER_SHADOW", radius: 4, offset: { x: 1, y: 2 }, color },
    ],
    topLeftRadius: 5,
    bottomLeftRadius: 3,
    strokes: [{ type: "SOLID", color }],
    strokeWeight: 1,
  });
  assert.equal(n.gradient?.angle, 90);
  assert.equal(n.hidden, true);
  assert.deepEqual(n.corners, [5, 0, 0, 3]);
  assert.equal(n.stroke, "#ff0000");
  assert.match(String(nodeStyle(n).backgroundImage), /90deg.*ff000040 42%/);
  assert.match(String(nodeStyle(n).boxShadow), /^inset/);
  readAppearance(n, {
    opacity: 1,
    visible: true,
    fills: [],
    strokes: [],
    effects: [],
    cornerRadius: 0,
  });
  for (const k of [
    "opacity",
    "hidden",
    "gradient",
    "fillOpacity",
    "stroke",
    "shadow",
    "corners",
  ])
    assert.equal(Object.hasOwn(n, k), false);
});
test("single-line button growth preserves a right anchor, icon and unaffected siblings", async () => {
  const d = design(),
    n = d.screens[0].children[0];
  n.children!.push({
    type: "frame",
    key: "icon",
    x: 66,
    y: 12,
    width: 6,
    height: 6,
  });
  assert.deepEqual(await fitButtons(d, undefined, async () => 96), []);
  assert.deepEqual(
    [n.x, n.width, n.children![0].width, n.children![1].x],
    [256, 108, 96, 102],
  );
  await fitButtons(d, undefined, async () => 96);
  assert.equal(n.width, 108);
});
test("insufficient width leaves geometry unchanged and reports the exact button", async () => {
  const d = design(),
    nodes = d.screens[0].children;
  nodes.push({
    key: "other",
    type: "frame",
    x: 180,
    y: 8,
    width: 108,
    height: 40,
  });
  const copy = structuredClone(d);
  assert.deepEqual(await fitButtons(d, undefined, async () => 120), [
    "home/go",
  ]);
  assert.deepEqual(d, copy);
  await fitButtons(
    d,
    undefined,
    async () => {
      throw Error("unexpected measurement");
    },
    new Set(),
  );
});
const action = (data: object) =>
  control.parse({ kind: "button", screen: "home", node: "go", ...data });
test("claim once, exchange and purchase guard stock, balance and limit; draws use mock rewards", () => {
  const claim = action({ action: "claim", rewardAmount: 20, label: "Bonus" });
  assert.deepEqual(transaction(claim, 80, 0, 0, []), {
    balance: 100,
    uses: 1,
    record: "Bonus",
  });
  assert.equal(transaction(claim, 100, 1, 0, []).error, "limit");
  for (const name of ["exchange", "purchase"]) {
    const c = action({ action: name, cost: 30, stock: 1, limit: 2 });
    assert.equal(transaction(c, 100, 0, 0, []).balance, 70);
    assert.equal(transaction(c, 20, 0, 0, []).error, "funds");
    assert.equal(transaction(c, 70, 1, 0, []).error, "stock");
    assert.equal(transaction(c, 70, 2, 0, []).error, "limit");
  }
  assert.equal(
    transaction(action({ action: "draw" }), 1, 0, 0.6, ["a", "b"]).record,
    "b",
  );
  assert.throws(
    () =>
      makeSpec({ design: design() }, previewSettings.parse({}), "en", {
        controls: [action({ action: "purchase" })],
      }),
    /cost/,
  );
});
test("OP auto-numbering preserves leading zeros and zero/false defaults", () => {
  const table = action({
    kind: "table",
    columns: [
      { field: "id", title: "ID", editable: false },
      {
        field: "status",
        title: "Status",
        editable: false,
        options: ["Enabled"],
      },
      { field: "count", title: "Count", defaultValue: 0 },
      { field: "locked", title: "Locked", defaultValue: false },
    ],
  });
  assert.deepEqual(
    newRow(table, [{ id: "0003" }, { id: "0001" }], { name: "Sample" }),
    { id: "0004", name: "Sample", status: "Enabled", count: 0, locked: false },
  );
});
test("provider errors, missing deliverables, clarifications, consultations and interrupted runs remain distinct", () => {
  assert.ok(blockedResponse("⚠️ **Upgrade your plan to continue**"));
  assert.equal(
    blockedResponse("The UI says upgrade your plan to continue"),
    false,
  );
  const r = task();
  r.project = undefined;
  assert.equal(assessDelivery(r).state, "failed");
  add(r, "message.completed", { text: "需要多宽？" });
  assert.equal(assessDelivery(r).state, "clarify");
  r.prompt = "如何设计这个首页？";
  add(r, "message.completed", { text: "建议先明确受众。" });
  assert.equal(assessDelivery(r).state, "reply");
  add(r, "message.completed", { text: "Usage limit reached" });
  assert.equal(assessDelivery(r).reason, "provider");
  r.status = "interrupted";
  assert.equal(assessDelivery(r).state, "stopped");
});
test("only actual writes count toward dual delivery and continuity stays project-scoped", () => {
  const r = task();
  r.project!.output = "figma_and_html";
  add(r, "canvas", { tool: "set_selection" });
  assert.equal(assessDelivery(r).state, "failed");
  add(r, "canvas", { tool: "apply_design" });
  assert.equal(assessDelivery(r).state, "partial");
  add(r, "design.applied", {
    revision: 3,
    direction: "Editorial",
    origins: { primary: { source: "skill", label: "sample" } },
  });
  add(r, "preview.saved", { version: 4 });
  assert.equal(assessDelivery(r).state, "delivered");
  const unrelated = task();
  unrelated.project!.projectId = "other";
  add(unrelated, "preview.saved", { version: 12 });
  const trace = continuity({ runs: [r, unrelated] } as Session, "one");
  assert.equal(trace.direction, "Editorial");
  assert.deepEqual(trace.skills, ["sample"]);
  assert.equal(trace.preview, 4);
});
test("build checks keep unknown components distinct from conflicting stamps", () => {
  const root = mkdtempSync(join(tmpdir(), "studio-check-"));
  try {
    const dist = join(root, "dist");
    for (const name of ["mcp", "plugin"])
      mkdirSync(join(dist, name), { recursive: true });
    writeFileSync(
      join(dist, "mcp", "index.js"),
      "#!/usr/bin/env node\n// studio-build a-b 2026",
    );
    writeFileSync(
      join(dist, "plugin", "build.json"),
      JSON.stringify({ buildId: "b-c" }),
    );
    const b = builds(root);
    assert.equal(b.mcp, "a-b");
    assert.equal(b.plugin, "b-c");
    assert.equal(b.preview, undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("compound OP names retrieve the generic admin skill without leaking it into consumer requests", async () => {
  const registry = new SkillRegistry([
    {
      id: "admin",
      name: "op-admin-design",
      description: "Ant Design admin prototypes",
      sourceId: "local",
      revision: "1",
      repository: "local:s",
      path: "SKILL.md",
      hints: { stages: ["figma"] },
    },
  ]);
  for (const query of ["hhop", "HH OP", "运营后台"])
    assert.equal((await registry.rank(query, "figma"))[0]?.entry.id, "admin");
  for (const query of ["shopping app", "H5 活动", "不要后台 画移动端"])
    assert.equal((await registry.rank(query, "figma")).length, 0);
});
