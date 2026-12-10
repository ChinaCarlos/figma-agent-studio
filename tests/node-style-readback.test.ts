/// <reference types="@figma/plugin-typings" />
import test from "node:test";
import assert from "node:assert/strict";
import { serializeNode } from "../packages/figma-plugin/src/legacy/bridge/serializer.js";
import { getNodeSchema } from "../packages/mcp/src/legacy/schema.js";

test("style inspection is opt-in, recursive and preserves precise values", () => {
  const mixed = Symbol("mixed");
  (globalThis as any).figma = { mixed };
  const child = {
    id: "2:2",
    name: "Label",
    type: "TEXT",
    x: 24,
    y: 12,
    width: 80,
    height: 22,
    characters: "邀请好友",
    fontName: { family: "PingFang SC", style: "Semibold" },
    fontSize: 16,
    lineHeight: { unit: "PIXELS", value: 22 },
    letterSpacing: { unit: "PIXELS", value: 0 },
    fills: [
      {
        type: "SOLID",
        color: { r: 250 / 255, g: 73 / 255, b: 37 / 255 },
        opacity: 0.95,
      },
    ],
  };
  const node = {
    id: "2:1",
    name: "Button",
    type: "FRAME",
    x: 0,
    y: 0,
    width: 150,
    height: 42,
    cornerRadius: 21,
    layoutMode: "HORIZONTAL",
    paddingLeft: 24,
    itemSpacing: 8,
    children: [child],
  } as any;
  assert.equal(serializeNode(node, 0, 2).children?.[0].style, undefined);
  const inspected = serializeNode(node, 0, 2, true);
  assert.equal(inspected.style?.cornerRadius, 21);
  assert.equal(inspected.style?.layoutMode, "HORIZONTAL");
  assert.deepEqual(inspected.children?.[0].style?.fontName, child.fontName);
  assert.deepEqual(inspected.children?.[0].style?.fills, child.fills);
  assert.equal(serializeNode(node, 0, 0, true).children?.[0].type, "TRUNCATED");
  assert.equal(
    getNodeSchema.parse({ nodeIds: ["2:1"], includeStyles: true })
      .includeStyles,
    true,
  );
});

test("mixed typography is explicit and detailed runs are bounded", () => {
  const mixed = Symbol("mixed");
  (globalThis as any).figma = { mixed };
  const node = {
    id: "3:1",
    name: "Mixed",
    type: "TEXT",
    x: 0,
    y: 0,
    width: 100,
    height: 20,
    characters: "A中文",
    fontName: mixed,
    fontSize: 16,
    lineHeight: { unit: "AUTO" },
    letterSpacing: { unit: "PIXELS", value: 0 },
    fills: [],
    getStyledTextSegments: () =>
      Array.from({ length: 81 }, (_, start) => ({
        start,
        end: start + 1,
        fontSize: 16,
      })),
  } as any;
  const result = serializeNode(node, 0, 0, true);
  assert.equal(result.style?.fontName, "MIXED");
  assert.equal((result.style?.textRuns as any[]).length, 80);
  assert.equal(result.style?.textRunsTruncated, true);
  assert.doesNotThrow(() => JSON.stringify(result));
});
