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

test("update dialog defers during busy UI, deduplicates, supports manual review and persists ignore/later with failure recovery", async (t) => {
  const directory = await mkdtemp(join(process.cwd(), ".local-notice-ui-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bundle = await build({
    stdin: {
      contents:
        'export {useUpdateNotice} from "./packages/figma-plugin/src/ui/useUpdateNotice";export {UpdateDialog} from "./packages/figma-plugin/src/ui/UpdateDialog";export {setLocale} from "./packages/figma-plugin/src/ui/i18n";',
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
  const file = join(directory, "notice.cjs");
  await writeFile(file, bundle.outputFiles[0].contents);
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', {
    url: "http://localhost",
    pretendToBeVisual: true,
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  }
  let copied = "";
  Object.defineProperty(dom.window.navigator, "clipboard", {
    value: {
      writeText: async (text: string) => {
        copied = text;
      },
    },
  });
  const { useUpdateNotice, UpdateDialog, setLocale } = createRequire(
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
  const version = "0.1.0-beta.10";
  const release = {
    version,
    channel: "beta" as const,
    releasedAt: "2026-12-09",
    components: { plugin: version, runtime: version, mcp: version },
    notes: { en: ["A newer release"], "zh-CN": ["模拟更新说明"] },
  };
  const state: UpdateState = {
    status: "ready",
    channel: "beta",
    current: { runtime: "0.1.0-beta.3", mcp: "0.1.0-beta.3" },
    cache: {
      channel: "beta",
      latestVersion: version,
      lastCheckedAt: new Date().toISOString(),
      history: [release],
    },
  };
  let enabled = false,
    automatic = true,
    fail = false;
  const actions: string[] = [];
  let notice: ReturnType<typeof useUpdateNotice>;
  async function api(_path: string, body: any) {
    actions.push(body.action);
    if (fail) throw Error("offline");
    state.notice = {
      version: body.version,
      ignored:
        body.action === "ignore" ||
        (body.action === "shown" && state.notice?.ignored === true),
      remindAfter: new Date(Date.now() + 86400000).toISOString(),
    };
  }
  function Harness() {
    notice = useUpdateNotice({ ...state }, enabled, api, automatic);
    return React.createElement(UpdateDialog, {
      ...notice,
      current: { plugin: "0.1.0-beta.3", ...state.current },
      onDismiss: notice.dismiss,
      onCloseOnce: notice.closeOnce,
      onPresenceChange: () => {},
    });
  }
  const render = () =>
    act(async () => root.render(React.createElement(Harness)));
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find(
      (b) => b.textContent === label,
    )!;
  await render();
  assert.equal(document.querySelector('[role="dialog"]'), null);
  enabled = true;
  automatic = false;
  await render();
  assert.equal(document.querySelector('[role="dialog"]'), null);
  automatic = true;
  await render();
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.deepEqual(actions, ["shown"]);
  assert.match(document.body.textContent!, /模拟更新说明/);
  const download = document.querySelector(
    "a.update-download",
  ) as HTMLAnchorElement;
  assert.ok(download.href.endsWith(`figma-agent-studio-plugin-${version}.zip`));
  await act(async () => button("复制更新命令").click());
  assert.equal(copied, `npm install -g figma-agent-studio-mcp@${version}`);
  await act(async () => button("忽略此版本").click());
  assert.equal(state.notice?.ignored, true);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  await render();
  assert.equal(actions.filter((a) => a === "shown").length, 1);
  await act(async () => root.render(null));
  await render();
  assert.equal(
    document.querySelector('[role="dialog"]'),
    null,
    "ignored version stays hidden after remount",
  );
  enabled = false;
  await render();
  await act(async () => notice.show(release));
  assert.equal(
    document.querySelector('[role="dialog"]'),
    null,
    "manual opening waits for other modal to close",
  );
  enabled = true;
  await render();
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.equal(state.notice?.ignored, true, "manual view preserves ignore");
  fail = true;
  await act(async () => button("稍后提醒（24 小时）").click());
  assert.ok(document.querySelector('[role="alert"]'));
  assert.ok(document.querySelector('[role="dialog"]'));
  fail = false;
  await act(async () => button("稍后提醒（24 小时）").click());
  assert.equal(state.notice?.ignored, false);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  await act(async () => root.render(null));
  await render();
  assert.equal(
    document.querySelector('[role="dialog"]'),
    null,
    "24-hour reminder persists on remount",
  );
  state.notice = undefined;
  state.status = "error";
  await act(async () => root.render(null));
  await render();
  assert.equal(
    document.querySelector('[role="dialog"]'),
    null,
    "failed checks never trigger cached automatic popups",
  );
});
