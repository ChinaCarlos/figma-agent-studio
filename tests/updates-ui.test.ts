import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { UpdateState } from "../packages/shared/src/updates.js";

test("plugin opening checks once, reconnects do not repeat, and manual checks remain available", async (t) => {
  const directory = await mkdtemp(join(process.cwd(), ".local-ui-updates-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bundle = await build({
    stdin: {
      contents:
        'export { useUpdates } from "./packages/figma-plugin/src/ui/useUpdates"; export { UpdateSettings } from "./packages/figma-plugin/src/ui/UpdateSettings"; export { setLocale } from "./packages/figma-plugin/src/ui/i18n";',
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    packages: "external",
    logLevel: "silent",
  });
  const file = join(directory, "updates.cjs");
  await writeFile(file, bundle.outputFiles[0].contents);
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', {
    url: "http://localhost",
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  }
  const { useUpdates, UpdateSettings, setLocale } = createRequire(
    import.meta.url,
  )(file);
  setLocale("zh-CN");
  const root = createRoot(document.getElementById("root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, value] of previous) {
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  let connected = false,
    calls = 0,
    pending: (() => void) | undefined;
  const state: UpdateState = {
    status: "ready",
    channel: "beta",
    current: { runtime: "0.1.0-beta.2", mcp: "0.1.0-beta.2" },
    cache: {
      channel: "beta",
      latestVersion: "0.1.0-beta.10",
      lastCheckedAt: "2026-12-09T08:00:00.000Z",
      history: [
        {
          version: "0.1.0-beta.10",
          channel: "beta",
          releasedAt: "2026-12-09",
          components: {
            plugin: "0.1.0-beta.10",
            runtime: "0.1.0-beta.10",
            mcp: "0.1.0-beta.10",
          },
          notes: { en: ["English notes"], "zh-CN": ["模拟新版本说明"] },
        },
      ],
    },
  };
  function Harness() {
    const result = useUpdates(connected, state, async () => {
      calls++;
      await new Promise<void>((resolve) => {
        pending = resolve;
      });
    });
    return React.createElement(UpdateSettings, {
      ...result,
      connected,
      onCheck: result.check,
    });
  }
  const render = () =>
    act(async () => root.render(React.createElement(Harness)));
  const button = () =>
    document.querySelector(
      ".update-settings-heading button",
    ) as HTMLButtonElement;
  await render();
  assert.equal(calls, 0);
  assert.equal(button().disabled, true);
  connected = true;
  await render();
  assert.equal(calls, 1);
  assert.equal(button().disabled, true);
  assert.match(document.body.textContent!, /正在检查更新/);
  await act(async () => pending?.());
  assert.match(document.body.textContent!, /发现新版本 0.1.0-beta.10/);
  assert.match(document.body.textContent!, /需要更新：插件、Runtime、配套 MCP/);
  await render();
  connected = false;
  await render();
  connected = true;
  await render();
  assert.equal(calls, 1);
  await act(async () => button().click());
  assert.equal(calls, 2);
  await act(async () => pending?.());
  state.status = "error";
  state.error = "network";
  await render();
  assert.match(document.body.textContent!, /显示上次检查结果/);
  assert.doesNotMatch(document.body.textContent!, /已是当前渠道的最新版本/);
  setLocale("fr");
  await render();
  assert.match(document.body.textContent!, /English notes/);
  assert.doesNotMatch(document.body.textContent!, /模拟新版本说明/);
  await act(async () => root.render(null));
  await render();
  assert.equal(calls, 3, "a new plugin instance checks again");
  await act(async () => pending?.());
});
