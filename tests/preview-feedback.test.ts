import assert from "node:assert/strict";
import test from "node:test";
import { validateDesign } from "../packages/shared/src/index.js";
import {
  control,
  previewSettings,
  type Control,
} from "../packages/shared/src/preview.js";
import { feedbackTarget } from "../packages/preview-renderer/src/feedback-model.js";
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
    ...previewSettings.parse({ scene: "op" }),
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
