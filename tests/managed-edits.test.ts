import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("live plugin ownership guard accepts generated nodes and rejects outside or user-authored content before mutation", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "studio-plugin-scope-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const outfile = join(directory, "guard.mjs");
  await build({
    entryPoints: ["packages/figma-plugin/src/main/managed-edits.ts"],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "silent",
  });
  const { assertManagedEdit } = await import(pathToFileURL(outfile).href);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "figma");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "figma", previous);
    else Reflect.deleteProperty(globalThis, "figma");
  });
  function node(
    id: string,
    type: string,
    parent: any,
    data: Record<string, string> = {},
  ) {
    return {
      id,
      type,
      parent,
      getPluginData: (key: string) => data[key] || "",
    };
  }
  const page = node("page", "PAGE", null);
  const section = node("section", "SECTION", page, {
    "studio.designId": "ours",
  });
  const screen = node("screen", "FRAME", section, { "studio.key": "home" });
  const scrim = node("scrim", "RECTANGLE", screen, {
    "studio.key": "home/scrim",
  });
  const manual = node("manual", "RECTANGLE", screen);
  const otherSection = node("other-section", "SECTION", page, {
    "studio.designId": "other",
  });
  const foreign = node("foreign", "RECTANGLE", otherSection, {
    "studio.key": "home/scrim",
  });
  const moved = node("moved", "RECTANGLE", page, {
    "studio.key": "home/moved",
  });
  const mixed = {
    ...node("mixed", "FRAME", section, { "studio.key": "home/mixed" }),
    findAll: (predicate: any) => [manual].filter(predicate),
  };
  const nodes = new Map(
    [page, section, screen, scrim, manual, foreign, moved, mixed].map((n) => [
      n.id,
      n,
    ]),
  );
  Object.defineProperty(globalThis, "figma", {
    configurable: true,
    value: {
      currentPage: page,
      getNodeByIdAsync: async (id: string) => nodes.get(id) || null,
    },
  });
  const scope = { designId: "ours" };
  await assertManagedEdit("set_node_properties", ["scrim"], scope);
  for (const id of [
    "missing",
    "manual",
    "section",
    "foreign",
    "moved",
    "mixed",
  ])
    await assert.rejects(
      assertManagedEdit("set_node_properties", ["scrim", id], scope),
    );
  await assert.rejects(assertManagedEdit("set_node_properties", [], scope));
  await assert.rejects(assertManagedEdit("delete_nodes", ["scrim"], scope));
  const otherPage = node("other-page", "PAGE", null);
  section.parent = otherPage;
  await assert.rejects(
    assertManagedEdit("set_node_properties", ["scrim"], scope),
  );
});
