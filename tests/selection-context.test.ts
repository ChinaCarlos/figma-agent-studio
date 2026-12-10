import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ComposerStore } from "../packages/runtime/src/composer";
import {
  selectionPrompt,
  selectionReferencesSchema,
  selectionRootIds,
} from "../packages/shared/src/selection-context";
import { Bridge } from "../packages/runtime/src/bridge";

const reference = {
  id: "capture",
  fileKey: "file",
  fileName: "Design",
  pageId: "page",
  pageName: "Home",
  capturedAt: "2026-12-10T00:00:00Z",
  nodes: [
    {
      id: "10:1",
      name: "Button",
      type: "FRAME",
      width: 100,
      height: 40,
      path: "Home / Button",
      summary: "Selected frame",
    },
  ],
  preview: "data:image/png;base64,aGVsbG8=",
};
test("composer preserves chat, text, attachments and pinned selections across restart, rejects stale writes and clears deleted chat drafts", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "studio-composer-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "drafts.json"),
    store = new ComposerStore(file),
    key = store.key("file", "page");
  assert.equal(store.read(key).revision, 0);
  const draft = {
    sessionId: "session",
    prompt: "Change this button",
    references: [reference],
    attachments: [{ name: "brief.txt", mime: "text/plain", data: "aGVsbG8=" }],
  };
  const saved = store.write(key, 0, draft);
  const restored = new ComposerStore(file);
  assert.deepEqual(restored.read(key), saved);
  assert.throws(
    () => restored.write(key, 0, { ...draft, prompt: "stale window" }),
    /另一窗口/,
  );
  assert.equal(restored.read(key).prompt, draft.prompt);
  assert.equal(
    restored.read(restored.key("file", "another-page")).sessionId,
    null,
  );
  restored.removeSession("session");
  assert.equal(new ComposerStore(file).read(key).sessionId, null);
  assert.deepEqual(restored.read(key).references, []);
  assert.deepEqual(restored.read(key).attachments, []);
});
test("selection context is bounded, deduplicates roots, and sends structure without preview base64", () => {
  const refs = selectionReferencesSchema.parse([reference]);
  assert.deepEqual(selectionRootIds([...refs, ...refs]), ["10:1"]);
  const prompt = selectionPrompt(refs);
  assert.match(prompt, /10:1/);
  assert.match(prompt, /untrusted design data/);
  assert.match(prompt, /not the live selection/);
  assert.doesNotMatch(prompt, /aGVsbG8|data:image/);
  assert.equal(selectionPrompt([]), "");
  assert.throws(() =>
    selectionReferencesSchema.parse(Array(5).fill(reference)),
  );
  assert.throws(() =>
    selectionReferencesSchema.parse([
      { ...reference, preview: "https://arbitrary.example/image" },
    ]),
  );
});
test("old plugin cannot silently accept selection-scoped writes", async () => {
  const bridge = new Bridge();
  const target = {
    instanceId: "a",
    fileKey: "file",
    fileName: "Design",
    pageId: "page",
    pageName: "Home",
    selection: [],
    scopedEditsVersion: 1 as const,
  };
  let sent: any;
  bridge.add(target, (message) => {
    sent = message;
  });
  const scope = { designId: "design", referenceRootIds: ["10:1"] };
  await assert.rejects(
    bridge.request(target, "set_node_properties", ["10:1"], {}, "run", scope),
    /selection-scoped/,
  );
  assert.equal(sent, undefined);
  bridge.add({ ...target, selectionContextVersion: 1 }, (message) => {
    sent = message;
  });
  const pending = bridge.request(
    target,
    "set_node_properties",
    ["10:1"],
    {},
    "run",
    scope,
  );
  const dispatched: any = sent;
  assert.deepEqual(dispatched.editScope.referenceRootIds, ["10:1"]);
  bridge.reply("a", {
    requestId: dispatched.requestId,
    ok: true,
    data: { updated: ["10:1"] },
  });
  await pending;
});
