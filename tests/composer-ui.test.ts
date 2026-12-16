import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

test("composer hydration never overwrites a saved draft, saves ordered edits and restores after relaunch", async (t) => {
  const dir = await mkdtemp(join(process.cwd(), ".local-ui-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bundle = await build({
    entryPoints: ["packages/figma-plugin/src/ui/useComposerDraft.ts"],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    packages: "external",
    logLevel: "silent",
  });
  const file = join(dir, "composer.cjs");
  await writeFile(file, bundle.outputFiles[0].contents);
  const { useComposerDraft } = createRequire(import.meta.url)(file);
  const dom = new JSDOM('<div id="root"></div>');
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
  let server = {
    sessionId: "existing-chat",
    prompt: "Keep this draft",
    references: [],
    attachments: [],
    revision: 3,
  };
  let writes = 0;
  let resumeRead: (() => void) | undefined;
  let pauseRead = false;
  const errors: unknown[] = [];
  const api = async (_: string, body?: any) => {
    if (!body && pauseRead)
      await new Promise<void>((resolve) => {
        resumeRead = resolve;
      });
    if (body) {
      if (body.revision !== server.revision) throw Error("DRAFT_CONFLICT");
      server = { ...body.draft, revision: server.revision + 1 };
      writes++;
    }
    return structuredClone(server);
  };
  let controls: any;
  function Harness() {
    const [connected, setConnected] = React.useState(true);
    const [draft, setDraft] = React.useState({
      sessionId: null,
      prompt: "",
      references: [],
      attachments: [],
    });
    const persistence = useComposerDraft(
      { fileKey: "file", pageId: "page" },
      connected,
      draft,
      setDraft,
      api,
      (error: unknown) => errors.push(error),
    );
    controls = { draft, setDraft, setConnected, ...persistence };
    return React.createElement("div", null, draft.prompt);
  }
  let root = createRoot(document.getElementById("root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, value] of previous)
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
  });
  await act(async () => root.render(React.createElement(Harness)));
  assert.equal(controls.draft.prompt, "Keep this draft");
  assert.equal(controls.draft.sessionId, "existing-chat");
  assert.equal(writes, 0);
  await act(async () =>
    controls.setDraft({ ...controls.draft, prompt: "First edit" }),
  );
  await act(async () =>
    controls.setDraft({ ...controls.draft, prompt: "Latest edit" }),
  );
  await act(async () => controls.flush());
  assert.equal(server.prompt, "Latest edit");
  const savedWrites = writes;
  await act(async () => root.unmount());
  root = createRoot(document.getElementById("root")!);
  await act(async () => root.render(React.createElement(Harness)));
  assert.equal(controls.draft.prompt, "Latest edit");
  assert.equal(writes, savedWrites);
  await act(async () => controls.setConnected(false));
  server = {
    ...server,
    prompt: "Updated in another window",
    revision: server.revision + 1,
  };
  pauseRead = true;
  await act(async () => controls.setConnected(true));
  assert.equal(controls.ready, false);
  await assert.rejects(controls.flush(), /恢复草稿/);
  assert.equal(writes, savedWrites);
  await act(async () => resumeRead!());
  pauseRead = false;
  assert.equal(controls.ready, true);
  assert.equal(controls.draft.prompt, "Updated in another window");
  assert.equal(writes, savedWrites);
  server = { ...server, prompt: "", revision: server.revision + 1 };
  await act(async () =>
    controls.setDraft({ ...controls.draft, prompt: "My local change" }),
  );
  await act(async () => controls.flush());
  assert.equal(server.prompt, "My local change");
  server = {
    ...server,
    prompt: "Other window unsent",
    revision: server.revision + 1,
  };
  await act(async () =>
    controls.setDraft({ ...controls.draft, prompt: "Keep in this window" }),
  );
  assert.equal(controls.conflict, true);
  assert.equal(server.prompt, "Other window unsent");
  await assert.rejects(controls.flush(), /保留的草稿/);
  await act(async () =>
    controls.setDraft({ ...controls.draft, prompt: "Still typing" }),
  );
  await act(async () => controls.setConnected(false));
  server = { ...server, prompt: "Even newer", revision: server.revision + 1 };
  await act(async () => controls.setConnected(true));
  assert.equal(controls.conflict, true);
  assert.equal(controls.draft.prompt, "Still typing");
  assert.equal(server.prompt, "Even newer");
  await act(async () => controls.resolveConflict(true));
  await act(async () => controls.flush());
  assert.equal(server.prompt, "Still typing");
  assert.equal(controls.conflict, false);
  server = {
    ...server,
    prompt: "Latest version",
    revision: server.revision + 1,
  };
  await act(async () =>
    controls.setDraft({ ...controls.draft, prompt: "Other edit" }),
  );
  await act(async () => controls.resolveConflict(false));
  await act(async () => controls.flush());
  assert.equal(controls.draft.prompt, "Latest version");
  assert.equal(server.prompt, "Latest version");
  assert.deepEqual(errors, []);
});
