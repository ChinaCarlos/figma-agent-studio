import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

test("selection picker requires live selection, adds only checked IDs and discards stale choices", async (t) => {
  const dir = await mkdtemp(join(process.cwd(), ".local-ui-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bundle = await build({
    entryPoints: ["packages/figma-plugin/src/ui/SelectionPicker.tsx"],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    packages: "external",
    loader: { ".css": "empty" },
    logLevel: "silent",
  });
  const file = join(dir, "picker.cjs");
  await writeFile(file, bundle.outputFiles[0].contents);
  const { SelectionPicker } = createRequire(import.meta.url)(file);
  const dom = new JSDOM(
    '<div id="root"></div><button id="outside">Outside</button>',
  );
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  }
  const root = createRoot(document.getElementById("root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, value] of previous)
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
  });
  const added: string[][] = [];
  let succeeds = true;
  let props = {
    nodes: [] as Array<{ id: string; name: string; type: string }>,
    connected: true,
    ready: true,
    busy: false,
    add: async (ids: string[]) => {
      added.push(ids);
      return succeeds;
    },
  };
  const render = async (patch: Partial<typeof props>) => {
    props = { ...props, ...patch };
    await act(async () =>
      root.render(React.createElement(SelectionPicker, props)),
    );
  };
  const trigger = () =>
    document.querySelector<HTMLButtonElement>(".reference-add")!;
  const click = async (element: HTMLElement) =>
    act(async () => element.click());
  const dialog = () => document.querySelector('[role="dialog"]');
  const checkbox = (index: number) =>
    document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[
      index
    ];
  const confirm = () =>
    document.querySelector<HTMLButtonElement>(".selection-picker-confirm")!;
  await render({});
  assert.equal(trigger().getAttribute("aria-disabled"), "true");
  assert.match(
    document.querySelector('[role="tooltip"]')!.textContent!,
    /Select layers in Figma first/,
  );
  await click(trigger());
  assert.equal(added.length, 0);
  assert.equal(dialog(), null);

  const a = { id: "1:1", name: "Same name", type: "FRAME" };
  const b = { ...a, id: "1:2" };
  await render({ nodes: [a] });
  assert.ok(trigger().classList.contains("has-selection"));
  await click(trigger());
  assert.deepEqual(added, [[a.id]]);
  await render({ connected: false });
  await click(trigger());
  assert.equal(added.length, 1);

  await render({ nodes: [a, b], connected: true });
  await click(trigger());
  assert.ok(dialog());
  assert.equal(added.length, 1);
  await click(checkbox(0));
  assert.equal(checkbox(1).checked, true);
  await click(confirm());
  assert.deepEqual(added.at(-1), [b.id]);
  assert.equal(dialog(), null);

  await click(trigger());
  await click(
    document.querySelector<HTMLButtonElement>(
      ".selection-picker-actions button:last-child",
    )!,
  );
  assert.equal(confirm().disabled, true);
  await click(checkbox(0));
  succeeds = false;
  await click(confirm());
  assert.ok(dialog(), "failed capture must keep the choices available");
  assert.equal(checkbox(0).checked, true);
  await render({ nodes: [b, { ...a, id: "1:3" }] });
  assert.equal(dialog(), null, "live selection changes dismiss stale choices");
  await click(trigger());
  await act(async () =>
    dialog()!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  assert.equal(dialog(), null);
  assert.equal(document.activeElement, trigger());
  await click(trigger());
  await act(async () =>
    document
      .getElementById("outside")!
      .dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true })),
  );
  assert.equal(dialog(), null);

  await render({
    nodes: Array.from({ length: 33 }, (_, i) => ({ ...a, id: `2:${i}` })),
  });
  await click(trigger());
  assert.equal(confirm().disabled, true);
  assert.equal(
    document.querySelector<HTMLButtonElement>(
      ".selection-picker-actions button",
    )!.disabled,
    true,
  );
  for (let i = 0; i < 32; i++) await click(checkbox(i));
  assert.equal(checkbox(32).disabled, true);
  assert.equal(confirm().disabled, false);
});
