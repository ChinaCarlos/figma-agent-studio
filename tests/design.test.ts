import test from "node:test";
import assert from "node:assert/strict";
import { validateDesign, mergeDesign } from "../packages/shared/src/index.js";
import { setNodePropertiesSchema } from "../packages/mcp/src/legacy/schema.js";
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

test("nested miniature content respects font and stroke bounds", () => {
  const make = (fontSize: number, strokeWidth: number) => ({
    title: "Nested cover",
    screens: [
      {
        ...home,
        children: [
          {
            key: "cover",
            type: "frame",
            x: 0,
            y: 0,
            width: 80,
            height: 120,
            children: [
              { ...home.children[0], key: "cover_title", fontSize },
              {
                key: "cover_line",
                type: "vector",
                x: 0,
                y: 0,
                width: 20,
                height: 20,
                path: "M 0 0 L 20 20",
                stroke: "#191919",
                strokeWidth,
              },
            ],
          },
        ],
      },
    ],
  });
  assert.doesNotThrow(() => validateDesign(make(8, 0.5)));
  assert.throws(
    () => validateDesign(make(7.99, 0.5)),
    /fontSize must be at least 8/,
  );
  assert.throws(
    () => validateDesign(make(8, 0.49)),
    /strokeWidth must be at least 0.5/,
  );
});

test("duplicate keys in different nested cards identify both conflicting locations", () => {
  const card = (key: string, textKey: string) => ({
    key,
    type: "frame",
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    children: [{ ...home.children[0], key: textKey }],
  });
  const payload = {
    title: "Cards",
    screens: [
      { ...home, children: [card("first", "title"), card("second", "title")] },
    ],
  };
  assert.throws(
    () => validateDesign(payload),
    (error) => {
      assert.match(String(error), /Duplicate node key: home\/title/);
      assert.match(
        String(error),
        /first at screens\[0\]\.children\[0\]\.children\[0\]/,
      );
      assert.match(
        String(error),
        /repeated at screens\[0\]\.children\[1\]\.children\[0\]/,
      );
      return true;
    },
  );
  payload.screens[0].children[1].children[0].key = "second_title";
  assert.doesNotThrow(() => validateDesign(payload));
});

test("scrim colors require RGB and preserve alpha through a separately validated opacity edit", () => {
  const scrim = {
    key: "scrim",
    type: "rectangle",
    x: 0,
    y: 0,
    width: 390,
    height: 844,
    fill: "#38221EB3",
  };
  const payload = {
    title: "Overlay",
    screens: [{ ...home, children: [scrim] }],
  };
  assert.throws(() => validateDesign(payload), /six-digit #RRGGBB/);
  scrim.fill = "#38221E";
  assert.equal(validateDesign(payload).screens[0].children[0].fill, "#38221E");
  const edit = setNodePropertiesSchema.parse({
    nodeIds: ["1:2"],
    opacity: 179 / 255,
  });
  assert.equal(edit.opacity, 179 / 255);
  assert.throws(() =>
    setNodePropertiesSchema.parse({ nodeIds: ["1:2"], opacity: 179 }),
  );
});

test("UTF-8 byte budget also applies to the complete merged design", () => {
  const makeScreen = (key: string) => ({
    ...home,
    key,
    children: Array.from({ length: 6 }, (_, i) => ({
      ...home.children[0],
      key: `text-${i}`,
      text: "春".repeat(2400),
    })),
  });
  const first = validateDesign({
    title: "活动",
    screens: [makeScreen("home")],
  });
  const second = validateDesign({
    title: "活动",
    screens: [makeScreen("rules")],
  });
  assert.ok(
    JSON.stringify({ ...first, screens: [...first.screens, ...second.screens] })
      .length < 70000,
  );
  assert.throws(() => mergeDesign(first, second), /70,000 UTF-8 bytes/);
});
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
