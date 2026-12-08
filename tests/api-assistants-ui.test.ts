import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

test("assistant deletion confirms, retries failure, updates parents and clears remotely deleted editors", async (t) => {
  const dir = await mkdtemp(join(process.cwd(), ".local-ui-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bundle = await build({
    stdin: {
      contents:
        'export { ApiAssistants } from "./packages/figma-plugin/src/ui/ApiAssistants"; export { setLocale } from "./packages/figma-plugin/src/ui/i18n";',
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    packages: "external",
    loader: { ".css": "empty" },
    logLevel: "silent",
  });
  const file = join(dir, "assistants.cjs");
  await writeFile(file, bundle.outputFiles[0].contents);
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', {
    url: "http://localhost",
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const values: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLFormElement: dom.window.HTMLFormElement,
    HTMLSelectElement: dom.window.HTMLSelectElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    DocumentFragment: dom.window.DocumentFragment,
    Node: dom.window.Node,
    CustomEvent: dom.window.CustomEvent,
    Event: dom.window.Event,
    Element: dom.window.Element,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle,
    localStorage: dom.window.localStorage,
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  }
  const { ApiAssistants, setLocale } = createRequire(import.meta.url)(file);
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
  const one = {
    id: "api-11111111-1111-1111-1111-111111111111",
    name: "助手甲",
    protocol: "openai-chat",
    baseUrl: "https://example.com",
    model: "fixture",
    timeoutSeconds: 90,
    maxTokens: 8192,
    vision: false,
    thinking: "default",
    systemPrompt: "",
    hasKey: true,
    revision: 1,
  };
  const two = {
    ...one,
    id: "api-22222222-2222-2222-2222-222222222222",
    name: "助手乙",
  };
  let profiles = [one, two],
    busy = false,
    fail = false,
    calls = 0,
    updates = 0;
  const render = () =>
    root.render(
      React.createElement(ApiAssistants, {
        profiles,
        busy,
        connected: true,
        api: async (_path: string, command: any) => {
          calls++;
          assert.equal(command.action, "delete");
          if (fail) throw Error("删除失败，请重试");
          return {
            apiAssistants: profiles.filter((p) => p.id !== command.id),
            engines: [],
          };
        },
        onUpdate: (value: any) => {
          updates++;
          profiles = value.apiAssistants;
          render();
        },
      }),
    );
  const button = (label: string) => {
    const node = [
      ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find(
      (b) => b.getAttribute("aria-label") === label || b.textContent === label,
    );
    assert.ok(node, label);
    return node;
  };
  const click = async (label: string) => {
    await act(async () => button(label).click());
  };
  await act(async () => render());
  await click("删除助手 助手甲");
  assert.equal(calls, 0);
  await click("取消");
  assert.equal(calls, 0);
  fail = true;
  await click("删除助手 助手甲");
  await click("确认删除");
  assert.equal(updates, 0);
  assert.match(document.body.textContent!, /删除失败/);
  assert.ok(button("删除助手 助手甲"));
  fail = false;
  await click("确认删除");
  assert.equal(updates, 1);
  assert.deepEqual(profiles, [two]);
  assert.equal(document.querySelector('[aria-label="删除助手 助手甲"]'), null);
  assert.ok(button("删除助手 助手乙"));
  await click("编辑助手 助手乙");
  assert.ok(document.querySelector("form"));
  // A WebSocket state from another client removes an actively edited profile.
  profiles = [];
  await act(async () => render());
  assert.equal(document.querySelector("form"), null);
  assert.equal(button("添加助手").disabled, false);
  assert.match(document.body.textContent!, /助手配置已删除/);
  // Unrelated deletion must preserve a new, unsaved draft.
  await click("添加助手");
  profiles = [one];
  await act(async () => render());
  assert.ok(document.querySelector("form"));
  await click("取消");
  busy = true;
  await act(async () => render());
  assert.equal(button("删除助手 助手甲").disabled, true);
  assert.equal(calls, 2);
});
