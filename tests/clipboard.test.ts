import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { copyText } from "../packages/figma-plugin/src/ui/clipboard.js";

test("a pending clipboard request falls back inside the dialog and restores focus", async (t) => {
  const dom = new JSDOM(
    '<body><main inert></main><section role="dialog"><button>Copy</button></section></body>',
  );
  t.after(() => dom.window.close());
  for (const [key, value] of Object.entries({
    document: dom.window.document,
    navigator: dom.window.navigator,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  t.mock.timers.enable({ apis: ["setTimeout"] });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => new Promise<void>(() => {}) },
  });
  const button = document.querySelector("button")!;
  const dialog = document.querySelector("section")!;
  button.focus();
  let calls = 0;
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: (command: string) => {
      calls++;
      assert.equal(command, "copy");
      const field = document.activeElement as HTMLTextAreaElement;
      assert.equal(field.parentElement, dialog);
      assert.equal(field.value, "npm install -g figma-agent-studio-mcp@beta");
      assert.equal(field.selectionEnd, field.value.length);
      return true;
    },
  });
  const pending = copyText("npm install -g figma-agent-studio-mcp@beta");
  assert.equal(calls, 0);
  t.mock.timers.tick(1500);
  assert.equal(await pending, true);
  assert.equal(calls, 1);
  assert.equal(document.activeElement, button);
  assert.equal(document.querySelector("textarea"), null);

  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: async () => {
        throw Error("Permission denied");
      },
    },
  });
  Object.defineProperty(document, "execCommand", {
    value: () => {
      throw Error("Copy unavailable");
    },
  });
  assert.equal(await copyText("manual copy"), false);
  assert.equal(document.activeElement, button);
  assert.equal(document.querySelector("textarea"), null);
});
