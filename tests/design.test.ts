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
