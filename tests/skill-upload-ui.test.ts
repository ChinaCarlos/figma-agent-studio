import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdtemp, rm, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { SkillLibrary } from "../packages/runtime/src/skills.js";

test("skill upload retries failures, installs actual files and confirms local uninstall", async (t) => {
  const dir = await mkdtemp(join(process.cwd(), ".local-ui-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bundle = await build({
    stdin: {
      contents:
        'export { SkillsSettings } from "./packages/figma-plugin/src/ui/SkillsSettings"; export { setLocale } from "./packages/figma-plugin/src/ui/i18n";',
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
  const file = join(dir, "skills.cjs");
  await writeFile(file, bundle.outputFiles[0].contents);
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', {
    url: "http://localhost",
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const values: Record<string, unknown> = {
    window: dom.window,
    FileReader: dom.window.FileReader,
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
  const { SkillsSettings, setLocale } = createRequire(import.meta.url)(file);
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
  const library = new SkillLibrary(join(dir, "library"), undefined, []);
  let uploadFails = true;
  let removeFails = true;
  let uploads = 0;
  let removals = 0;
  const api = async (_path: string, command: any) => {
    if (command.action === "upload") {
      uploads++;
      if (uploadFails) throw new Error("Upload failed");
      await library.importFile(command);
    } else if (command.action === "remove") {
      removals++;
      if (removeFails) throw new Error("Uninstall failed");
      library.remove(command.sourceId);
    }
    render();
    return library.view();
  };
  const render = () =>
    root.render(
      React.createElement(SkillsSettings, {
        library: library.view(),
        connected: true,
        api,
      }),
    );
  const click = async (selector: string) => {
    const element = document.querySelector<HTMLElement>(selector);
    assert.ok(element, selector);
    await act(async () => element.click());
  };
  const settle = async (predicate: () => boolean) => {
    for (let i = 0; i < 50 && !predicate(); i++)
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    assert.ok(predicate());
  };
  await act(async () => render());
  await click("#skill-source-local-tab");
  await click('[aria-label="技能格式说明"]');
  assert.match(
    document.querySelector('[role="tooltip"]')!.textContent!,
    /description: When to use this skill/,
  );
  await act(async () =>
    document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  assert.equal(document.querySelector('[role="tooltip"]'), null);
  const input = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  const markdown =
    "---\nname: ui-upload-fixture\ndescription: Test importing a local skill.\n---\nFollow the test workflow.";
  Object.defineProperty(input, "files", {
    value: [
      new dom.window.File([markdown], "SKILL.md", { type: "text/markdown" }),
    ],
  });
  await act(async () =>
    input.dispatchEvent(new dom.window.Event("change", { bubbles: true })),
  );
  assert.match(
    document.querySelector(".skill-upload-file")!.textContent!,
    /SKILL.md/,
  );
  assert.equal(uploads, 0, "choosing a file does not submit it");
  await click(".skill-upload-form > .primary-button");
  await settle(() => !!document.querySelector('[role="alert"]'));
  assert.match(
    document.querySelector('[role="alert"]')!.textContent!,
    /Upload failed/,
  );
  assert.ok(
    document.querySelector(".skill-upload-file"),
    "failed upload keeps selection for retry",
  );
  assert.equal(library.view().sources.length, 0);
  uploadFails = false;
  await click(".skill-upload-form > .primary-button");
  await settle(() => !!document.querySelector(".skill-source"));
  assert.equal(uploads, 2);
  assert.equal(document.querySelector(".skill-upload-file"), null);
  assert.match(
    document.querySelector(".skill-local-name")!.textContent!,
    /ui-upload-fixture/,
  );
  assert.equal(document.querySelector(".skill-source a"), null);
  const id = library.view().sources[0].id;
  const loaded = await library.read(
    library.session(),
    library.catalog(id)[0].id,
  );
  assert.equal(loaded.content, markdown);
  await click(".skill-remove");
  assert.equal(removals, 0);
  assert.match(
    document.querySelector(".skill-remove-confirm")!.textContent!,
    /将删除导入副本/,
  );
  await click(".skill-remove-confirm button");
  assert.equal(document.querySelector(".skill-remove-confirm"), null);
  assert.equal(removals, 0);
  await click(".skill-remove");
  await click(".skill-confirm-remove");
  assert.match(
    document.querySelector('.skill-source [role="alert"]')!.textContent!,
    /Uninstall failed/,
  );
  assert.equal(library.view().sources.length, 1);
  removeFails = false;
  await click(".skill-confirm-remove");
  assert.equal(document.querySelector(".skill-source"), null);
  assert.equal(library.view().sources.length, 0);
  await assert.rejects(stat(loaded.localPath), { code: "ENOENT" });
});
