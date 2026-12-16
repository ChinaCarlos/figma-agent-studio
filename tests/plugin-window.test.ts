import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { resolve } from "node:path";
import { build } from "esbuild";
import { windowSettingsSchema } from "../packages/shared/src/settings.js";
import {
  DEFAULT_WINDOW_SIZE,
  MINI_WINDOW_SIZE,
} from "../packages/shared/src/window-size.js";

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

async function openPlugin() {
  let initialSize: { width: number; height: number } | undefined;
  const sizes: Array<{ width: number; height: number }> = [];
  const messages: any[] = [];
  const figma: any = {
    showUI: (_html: string, { width, height }: typeof DEFAULT_WINDOW_SIZE) => {
      initialSize = { width, height };
    },
    on: () => {},
    fileKey: "test-file",
    root: { name: "Fixture" },
    currentPage: { id: "0:1", name: "Page 1", selection: [] },
    clientStorage: {
      getAsync: () => {
        throw Error("Plugin settings must come from the host");
      },
      setAsync: () => {
        throw Error("Plugin settings must be saved by the host");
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
  return { initialSize, sizes, messages, send };
}

test("first launch and host use the same wider composer, preserving custom sizes", async () => {
  const plugin = await openPlugin();
  assert.deepEqual(plugin.initialSize, { width: 720, height: 760 });
  assert.deepEqual(windowSettingsSchema.parse({}), {
    ...plugin.initialSize,
    mode: "full",
  });
  assert.equal(windowSettingsSchema.parse({ width: 480 }).width, 480);
});

test("fresh and reopened plugins apply host settings without clientStorage", async () => {
  const fullSize = { width: 1035, height: 825 };
  const first = await openPlugin();
  await first.send({ type: "studio.ready" });
  await first.send({
    type: "studio.apply-window",
    window: { ...fullSize, mode: "full" },
  });
  assert.deepEqual(first.sizes.at(-1), fullSize);
  await first.send({
    type: "studio.apply-window",
    window: { ...fullSize, mode: "mini" },
  });
  assert.deepEqual(first.sizes.at(-1), MINI_WINDOW_SIZE);
  await first.send({ type: "studio.resize", width: 360, height: 480 });
  assert.deepEqual(first.sizes.at(-1), MINI_WINDOW_SIZE);
  const reopened = await openPlugin();
  await reopened.send({ type: "studio.ready" });
  await reopened.send({
    type: "studio.apply-window",
    window: { ...fullSize, mode: "mini" },
  });
  assert.deepEqual(reopened.sizes.at(-1), MINI_WINDOW_SIZE);
  await reopened.send({
    type: "studio.apply-window",
    window: { ...fullSize, mode: "full" },
  });
  assert.deepEqual(reopened.sizes.at(-1), fullSize);
});

test("host window restoration rejects other UI channels and malformed state", async () => {
  const plugin = await openPlugin();
  const state = { width: 960, height: 800, mode: "full" };
  await plugin.send({ type: "studio.apply-window", window: state });
  assert.equal(plugin.sizes.length, 0);
  await plugin.send({ type: "studio.ready" });
  await plugin.send({
    type: "studio.apply-window",
    window: state,
    channelId: "another-ui",
  });
  await plugin.send({
    type: "studio.apply-window",
    window: { ...state, mode: "invalid" },
  });
  assert.equal(plugin.sizes.length, 0);
  await plugin.send({ type: "studio.apply-window", window: state });
  assert.deepEqual(plugin.sizes.at(-1), { width: 960, height: 800 });
  await plugin.send({ type: "studio.resize", width: 900, height: 780 });
  assert.deepEqual(plugin.sizes.at(-1), { width: 900, height: 780 });
});
