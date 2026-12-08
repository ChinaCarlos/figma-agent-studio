import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

test("batch delete confirms, stays selectable on failure, and exits management after success", async (t) => {
  const dir = await mkdtemp(join(process.cwd(), ".local-ui-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bundle = await build({
    stdin: {
      contents:
        'export { ConversationHistory } from "./packages/figma-plugin/src/ui/ConversationHistory"; export { setLocale } from "./packages/figma-plugin/src/ui/i18n";',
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
  const file = join(dir, "history.cjs");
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
  const { ConversationHistory, setLocale } = createRequire(import.meta.url)(
    file,
  );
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
  let calls = 0,
    fail = false;
  let sessions = [{ id: "fixture", title: "仅用于组件验收", runs: [] }];
  const render = () =>
    root.render(
      React.createElement(ConversationHistory, {
        state: { sessions, groups: [], deletedSessions: [] },
        selected: null,
        connected: true,
        onSelect: () => {},
        onModalChange: () => {},
        onCommand: async (command: any) => {
          calls++;
          assert.equal(command.confirmed, true);
          if (fail) throw Error("模拟删除失败");
          sessions = [];
          render();
        },
      }),
    );
  const click = async (selector: string) => {
    const el = document.querySelector(selector) as HTMLElement;
    assert.ok(el, selector);
    await act(async () => el.click());
  };
  await act(async () => render());
  await click('[aria-label="批量管理对话"]');
  await click('[aria-label="全选可操作的对话"]');
  const list = document.querySelector(".history")!,
    footer = document.querySelector(".history-batch-footer")!;
  assert.ok(
    list.compareDocumentPosition(footer) &
      dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
  );
  await click(".history-batch-footer .danger-button");
  assert.equal(calls, 0, "opening confirmation does not delete");
  await click(".history-modal .secondary-button");
  assert.equal(calls, 0);
  fail = true;
  await click(".history-batch-footer .danger-button");
  await act(async () => {
    document
      .querySelector("form")!
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      );
  });
  assert.match(
    document.querySelector('[role="alert"]')!.textContent!,
    /模拟删除失败/,
  );
  assert.equal(
    (
      document.querySelector(
        '[aria-label="全选可操作的对话"]',
      ) as HTMLInputElement
    ).checked,
    true,
  );
  fail = false;
  await act(async () => {
    document
      .querySelector("form")!
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      );
  });
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(document.querySelector(".history-batch-footer"), null);
  assert.equal(document.querySelector('input[type="checkbox"]'), null);
  assert.equal(document.querySelector(".history-notice"), null);
  assert.doesNotMatch(document.body.textContent!, /已永久删除/);
  assert.ok(document.querySelector('[aria-label="批量管理对话"]'));
  assert.match(
    document.querySelector(".history-empty")!.textContent!,
    /新建对话/,
  );
});
