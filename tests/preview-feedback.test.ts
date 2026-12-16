import assert from "node:assert/strict";
import test from "node:test";
import { validateDesign } from "../packages/shared/src/index.js";
import {
  control,
  makeSpec,
  previewSettings,
  type Control,
} from "../packages/shared/src/preview.js";
import { feedbackTarget } from "../packages/shared/src/preview-feedback.js";
import {
  previewReport,
  assessBindings,
} from "../packages/shared/src/preview-report.js";
import { previewPrompt } from "../packages/runtime/src/preview/api.js";

const gallery = validateDesign({
  title: "Demo",
  screens: [
    {
      key: "query-states",
      title: "States",
      children: ["waiting", "empty", "failed"].map((key, i) => ({
        key,
        type: "frame",
        x: i * 100,
        y: 0,
        width: 80,
        height: 60,
      })),
    },
  ],
}).screens[0];
const controls: Control[] = [
  { screen: "other", node: "grid", kind: "table" },
  { screen: "list", node: "data", kind: "table" },
  ...gallery.children.map((n, i): Control => ({
    screen: gallery.key,
    node: n.key,
    kind: "button",
    action: i === 2 ? "query" : "navigate",
    target: "list",
  })),
];
test("a three-state OP gallery routes back to its bound list, not the first table", () => {
  assert.equal(feedbackTarget(gallery, controls), "list");
  const translated = { ...gallery, key: "board", title: "查询反馈" };
  assert.equal(
    feedbackTarget(
      translated,
      controls.map((c) =>
        c.screen === gallery.key ? { ...c, screen: translated.key } : c,
      ),
    ),
    "list",
  );
});
test("ordinary pages and ambiguous bindings keep their original content", () => {
  assert.equal(
    feedbackTarget({ ...gallery, kind: "overlay" }, controls),
    undefined,
  );
  assert.equal(
    feedbackTarget(
      { ...gallery, children: gallery.children.slice(1) },
      controls,
    ),
    undefined,
  );
  assert.equal(
    feedbackTarget(
      gallery,
      controls.map((c) => (c.node === "empty" ? { ...c, target: "other" } : c)),
    ),
    undefined,
  );
  assert.equal(
    feedbackTarget(
      gallery,
      controls.map((c) => (c.node === "failed" ? { ...c, action: "save" } : c)),
    ),
    undefined,
  );
  assert.equal(
    feedbackTarget(
      gallery,
      controls.filter((c) => c.screen !== "list"),
    ),
    undefined,
  );
});
test("OP button icon bindings only accept Ant icon names", () => {
  const button = {
    screen: "list",
    node: "submit",
    kind: "button",
    action: "query",
  };
  for (const icon of ["SearchOutlined", "HeartFilled", "CheckCircleTwoTone"])
    assert.equal(control.parse({ ...button, icon }).icon, icon);
  for (const icon of [
    "<svg>",
    "https://example.org/asset",
    "__proto__",
    "constructor",
    "foo.Outlined",
  ])
    assert.equal(control.safeParse({ ...button, icon }).success, false);
});
test("the OP preview prompt requires the normal flow and retry alongside direct inspection", () => {
  const prompt = previewPrompt({
    ...previewSettings.parse({}),
    only: false,
  });
  for (const expected of [
    "SearchOutlined",
    "loading, success, empty results, failure and retry",
    "state gallery",
    "validate_preview",
  ])
    assert.ok(prompt.includes(expected));
});

test("a legacy reset on hint text still renders a gallery and never exposes mock values in the report", () => {
  const legacy = {
    ...gallery,
    children: gallery.children.map((p, i) => ({
      ...p,
      children: [
        {
          type: "text" as const,
          key: "hint_" + i,
          x: 0,
          y: 0,
          width: 80,
          height: 16,
          text: "hint",
        },
      ],
    })),
  };
  const actions = controls.map((c) =>
    c.screen !== gallery.key
      ? c
      : {
          ...c,
          action: c.node === "empty" ? ("reset" as const) : c.action,
          node: "hint_" + gallery.children.findIndex((p) => p.key === c.node),
        },
  );
  assert.equal(feedbackTarget(legacy, actions), "list");
  const copy = [...actions, { ...actions[2], node: "hint_0" }];
  assert.equal(feedbackTarget(legacy, copy), undefined);
});
test("explicit feedback panels work with arbitrary frame names, validate a single list and keep reports free of row values", () => {
  const root = (key: string, i: number) => ({
    key,
    type: "frame" as const,
    x: i * 110,
    y: 0,
    width: 100,
    height: 80,
  });
  const design = validateDesign({
    title: "OP",
    screens: [
      { key: "list", title: "List", children: [root("grid", 0)] },
      {
        key: "review",
        title: "Review",
        children: ["one", "two", "three"].map(root),
      },
    ],
  });
  const actions: Control[] = [
    {
      screen: "list",
      node: "grid",
      kind: "table",
      columns: [{ title: "Test", field: "test" }],
      operations: ["edit"],
    },
    {
      screen: "review",
      node: "one",
      kind: "tap",
      action: "navigate",
      feedbackState: "loading",
      target: "list",
    },
    {
      screen: "review",
      node: "two",
      kind: "tap",
      action: "reset",
      feedbackState: "empty",
      target: "list",
    },
    {
      screen: "review",
      node: "three",
      kind: "tap",
      action: "query",
      feedbackState: "error",
      target: "list",
    },
  ];
  const spec = () =>
    makeSpec({ design }, previewSettings.parse({}), "en", {
      scene: "op",
      controls: actions,
      rows: [{ test: "do-not-persist-this-value" }],
    });
  const report = previewReport(spec());
  assert.equal(report.rows, 1);
  assert.deepEqual(report.screens[1].actions, ["feedback"]);
  assert.doesNotMatch(JSON.stringify(report), /do-not-persist-this-value/);
  actions[3].feedbackState = "loading";
  assert.throws(spec, /Invalid feedback binding/);
});

test("filter reset is distinct from resetting mock data and action coverage never implies browser validation", () => {
  const value: import("../packages/shared/src/preview.js").PreviewSpec = {
    design: validateDesign({ title: "Check", screens: [gallery], flows: [] }),
    scene: "op",
    controls: [],
    rows: [],
    ids: {},
    balance: 0,
    rewards: [],
    scenario: "normal",
    edits: [],
    locale: "en",
  };
  value.controls = [
    {
      screen: value.design.screens[0].key,
      node: "filters",
      kind: "filters",
      filters: [{ field: "name", label: "Nickname", kind: "input" }],
    },
  ];
  const check = assessBindings(
    value,
    ["query", "reset", "save"],
    "可以新增并保存",
  );
  assert.deepEqual(check.bound, ["query", "reset"]);
  assert.deepEqual(check.missing, ["save"]);
  assert.deepEqual(check.review, ["add"]);
  assert.equal(check.evidence, "static-bindings");
  value.controls[0].disabled = true;
  value.controls.push({
    screen: value.design.screens[0].key,
    node: "demo",
    kind: "button",
    action: "reset",
  });
  assert.deepEqual(assessBindings(value, ["reset"]).missing, ["reset"]);
});
