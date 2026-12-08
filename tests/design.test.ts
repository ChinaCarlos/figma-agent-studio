import test from "node:test";
import assert from "node:assert/strict";
import { validateDesign, mergeDesign } from "../packages/shared/src/index.js";
const home = {
  key: "home",
  title: "首页",
  children: [
    {
      key: "buy",
      type: "text",
      x: 20,
      y: 20,
      width: 100,
      height: 30,
      text: "购买",
    },
  ],
};
test("reject missing flow destinations before any canvas write", () => {
  assert.throws(
    () =>
      validateDesign({
        title: "活动",
        screens: [home],
        flows: [
          {
            key: "buy",
            from: { screen: "home", node: "buy" },
            to: { screen: "missing" },
            label: "购买",
          },
        ],
      }),
    /Missing flow endpoint/,
  );
});
test("stable keys update existing screens without duplicating untouched screens", () => {
  const previous = validateDesign({
    title: "活动",
    screens: [home, { key: "success", title: "成功", children: [] }],
    flows: [],
  });
  const patch = validateDesign({
    title: "活动",
    screens: [{ ...home, title: "活动首页" }],
    flows: [],
  });
  const result = mergeDesign(previous, patch);
  assert.equal(result.screens.length, 2);
  assert.equal(result.screens[0].title, "活动首页");
  assert.equal(result.screens[1].key, "success");
});
test("duplicate keys and unsupported nesting are rejected", () => {
  assert.throws(
    () => validateDesign({ title: "x", screens: [home, home] }),
    /Duplicate screen/,
  );
  assert.throws(
    () =>
      validateDesign({
        title: "x",
        screens: [
          {
            ...home,
            children: [{ ...home.children[0], children: home.children }],
          },
        ],
      }),
    /Only frame/,
  );
});
test("editable icon paths and reference flows survive validation and merge", () => {
  const icon = {
    key: "close",
    type: "vector",
    x: 20,
    y: 20,
    width: 24,
    height: 24,
    path: "M 4 4 L 20 20 M 20 4 L 4 20",
    stroke: "#475569",
    strokeWidth: 2,
  };
  const design = validateDesign({
    title: "UI",
    screens: [{ ...home, children: [...home.children, icon] }],
    flows: [
      {
        key: "close",
        from: { screen: "home", node: "close" },
        to: { screen: "home" },
        label: "关闭",
        presentation: "reference",
      },
    ],
  });
  assert.equal(design.screens[0].children[1].path, icon.path);
  assert.equal(
    mergeDesign(
      design,
      validateDesign({
        title: "UI",
        screens: [{ key: "other", title: "Other", children: [] }],
      }),
    ).flows[0].presentation,
    "reference",
  );
  assert.throws(
    () =>
      validateDesign({
        title: "UI",
        screens: [{ ...home, children: [{ ...icon, path: undefined }] }],
      }),
    /Vector path required/,
  );
  assert.throws(() =>
    validateDesign({
      title: "UI",
      screens: [
        { ...home, children: [{ ...icon, path: '<svg onload="bad" />' }] },
      ],
    }),
  );
});
