import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { resolve } from "node:path";
import { build } from "esbuild";
import { MINI_WINDOW_SIZE } from "../packages/shared/src/window-size.js";

const key = "figma-agent-studio.window";
const bundle = build({
  entryPoints: [resolve("packages/figma-plugin/src/main/index.ts")],
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  target: "es2018",
  define: { __PLUGIN_VERSION__: '"test"' },
  logLevel: "silent",
});

async function openPlugin(
  storage: Map<string, any>,
  windowRead?: Promise<unknown>,
) {
  const sizes: Array<{ width: number; height: number }> = [];
  const messages: any[] = [];
  const figma: any = {
    showUI: () => {},
    on: () => {},
    fileKey: "test-file",
    root: { name: "Fixture" },
    currentPage: { id: "0:1", name: "Page 1", selection: [] },
    clientStorage: {
      getAsync: (name: string) =>
        name === key && windowRead
          ? windowRead
          : Promise.resolve(storage.get(name)),
      setAsync: async (name: string, value: unknown) => {
        storage.set(name, JSON.parse(JSON.stringify(value)));
      },
    },
    ui: {
      resize: (width: number, height: number) => sizes.push({ width, height }),
      postMessage: (message: any) => messages.push(message),
    },
  };
  vm.runInNewContext((await bundle).outputFiles[0].text, {
    figma,
    __html__: "",
    console,
  });
  const send = (message: object) =>
    figma.ui.onmessage({ channelId: "current-ui", ...message });
  return { sizes, messages, send };
}

test("mini mode keeps full dimensions through resize events and plugin reopening", async () => {
  const fullSize = { width: 1035, height: 825 };
  const storage = new Map<string, any>([[key, fullSize]]);
  const first = await openPlugin(storage);
  await first.send({ type: "studio.ready" });
  assert.deepEqual(first.sizes.at(-1), fullSize);
  await first.send({ type: "studio.window-mode", mode: "mini", ...fullSize });
  assert.deepEqual(first.sizes.at(-1), MINI_WINDOW_SIZE);
  await first.send({ type: "studio.resize", width: 360, height: 480 });
  await first.send({ type: "studio.window-mode", mode: "invalid" });
  await first.send({
    type: "studio.window-mode",
    mode: "full",
    channelId: "another-ui",
  });
  assert.deepEqual(storage.get(key), { ...fullSize, mode: "mini" });
  assert.deepEqual(first.sizes.at(-1), MINI_WINDOW_SIZE);

  const reopened = await openPlugin(storage);
  await reopened.send({ type: "studio.ready" });
  assert.deepEqual(reopened.sizes.at(-1), MINI_WINDOW_SIZE);
  assert.equal(
    reopened.messages.find((message) => message.type === "studio.window-state")
      .mode,
    "mini",
  );
  await reopened.send({
    type: "studio.window-mode",
    mode: "full",
    ...MINI_WINDOW_SIZE,
  });
  assert.deepEqual(reopened.sizes.at(-1), fullSize);
  assert.deepEqual(storage.get(key), { ...fullSize, mode: "full" });
  await reopened.send({ type: "studio.resize", width: 960, height: 800 });
  assert.deepEqual(storage.get(key), { width: 960, height: 800, mode: "full" });
});

test("late persisted window state cannot overwrite a user's mini-mode choice", async () => {
  let resolveRead!: (value: unknown) => void;
  const delayedRead = new Promise((resolve) => {
    resolveRead = resolve;
  });
  const storage = new Map<string, any>();
  const plugin = await openPlugin(storage, delayedRead);
  const ready = plugin.send({ type: "studio.ready" });
  await plugin.send({
    type: "studio.window-mode",
    mode: "mini",
    width: 480,
    height: 760,
  });
  resolveRead({ width: 1200, height: 900, mode: "full" });
  await ready;
  assert.deepEqual(plugin.sizes.at(-1), MINI_WINDOW_SIZE);
  assert.deepEqual(storage.get(key), { width: 480, height: 760, mode: "mini" });
  await plugin.send({ type: "studio.window-mode", mode: "full" });
  assert.deepEqual(plugin.sizes.at(-1), { width: 480, height: 760 });
});
