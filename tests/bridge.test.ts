import test from "node:test";
import assert from "node:assert/strict";
import { Bridge } from "../packages/runtime/src/bridge.js";
const target = {
  instanceId: "a",
  fileKey: "file-a",
  fileName: "A",
  pageId: "page-a",
  pageName: "Page A",
  selection: [],
};
test("responses from another plugin cannot complete a pending write", async () => {
  const bridge = new Bridge();
  let sent: any;
  bridge.add(target, (m) => {
    sent = m;
  });
  const promise = bridge.request(target, "create_frame", [], {});
  bridge.reply("other", { requestId: sent.requestId, ok: true, data: "wrong" });
  assert.equal(bridge.pending.size, 1);
  bridge.reply("a", { requestId: sent.requestId, ok: true, data: "correct" });
  assert.equal(await promise, "correct");
  assert.equal(bridge.pending.size, 0);
});

test("scoped automatic edits fail closed for old plugins, missing IDs, and unsupported operations", async () => {
  const bridge = new Bridge();
  let sent: any;
  bridge.add(target, (m) => {
    sent = m;
  });
  const scope = { designId: "design-a" };
  await assert.rejects(
    bridge.request(
      target,
      "set_node_properties",
      ["node-a"],
      { opacity: 0.7 },
      "run-a",
      scope,
    ),
    /Reopen/,
  );
  assert.equal(sent, undefined);
  bridge.add({ ...target, scopedEditsVersion: 1 }, (m) => {
    sent = m;
  });
  for (const [tool, ids] of [
    ["set_node_properties", []],
    ["delete_nodes", ["node-a"]],
  ] as const)
    await assert.rejects(
      bridge.request(target, tool, [...ids], {}, "run-a", scope),
      /explicit nodeIds/,
    );
  assert.equal(sent, undefined);
  const pending = bridge.request(
    target,
    "set_node_properties",
    ["node-a"],
    { opacity: 0.7, editScope: { designId: "spoofed" } },
    "run-a",
    scope,
  );
  const dispatched: any = sent;
  assert.deepEqual(dispatched.editScope, scope);
  bridge.reply(target.instanceId, {
    requestId: dispatched.requestId,
    ok: true,
    data: { updated: ["node-a"] },
  });
  assert.deepEqual(await pending, { updated: ["node-a"] });
});
test("page switches and ambiguous file routing fail explicitly", async () => {
  const bridge = new Bridge();
  bridge.add({ ...target, pageId: "other" }, () => {});
  await assert.rejects(
    bridge.request(target, "create_frame", [], {}),
    /changed/,
  );
  bridge.add({ ...target, instanceId: "b", fileKey: "file-b" }, () => {});
  assert.throws(() => bridge.select(), /Multiple/);
});

test("historical results resolve the live plugin after its instance ID changes", () => {
  const bridge = new Bridge();
  const reconnected = { ...target, instanceId: "new-instance" };
  bridge.add(reconnected, () => {});
  assert.deepEqual(bridge.resolveSessionTarget(target), reconnected);
  bridge.add(
    { ...target, instanceId: "other-file", fileKey: "file-b" },
    () => {},
  );
  assert.deepEqual(bridge.resolveSessionTarget(target), reconnected);
});

test("historical result focus never falls back to a different file or page", () => {
  const bridge = new Bridge();
  bridge.add({ ...target, fileKey: "different-file" }, () => {});
  assert.throws(() => bridge.resolveSessionTarget(target), /Figma 文件/);
  bridge.remove(target.instanceId);
  bridge.add({ ...target, pageId: "different-page" }, () => {});
  assert.throws(() => bridge.resolveSessionTarget(target), /Figma 页面/);
  bridge.remove(target.instanceId);
  assert.throws(() => bridge.resolveSessionTarget(target), /Figma 文件/);
});

test("ambiguous reconnections require a choice while an original live peer remains deterministic", () => {
  const bridge = new Bridge();
  bridge.add({ ...target, instanceId: "new-a" }, () => {});
  bridge.add({ ...target, instanceId: "new-b" }, () => {});
  assert.throws(() => bridge.resolveSessionTarget(target), /多个插件连接/);
  bridge.add(target, () => {});
  assert.equal(
    bridge.resolveSessionTarget(target).instanceId,
    target.instanceId,
  );
});
test("cancel rejects in-flight writes and sends cancellation to plugin", async () => {
  const bridge = new Bridge();
  const messages: any[] = [];
  bridge.add(target, (m) => messages.push(m));
  const promise = bridge.request(target, "apply_design", [], {}, "run-1");
  bridge.cancel("run-1");
  await assert.rejects(promise, /interrupted/);
  assert.equal(bridge.pending.size, 0);
  assert.equal(messages.at(-1).type, "bridge.cancel");
});
test("disconnect does not report a pending operation as successful", async () => {
  const bridge = new Bridge();
  bridge.add(target, () => {});
  const promise = bridge.request(target, "create_text", [], {});
  bridge.remove("a");
  await assert.rejects(promise, /connection closed/);
});
test("a stale socket cannot disconnect or answer for a reconnected plugin", async () => {
  const bridge = new Bridge();
  const oldSend = () => {};
  let sent: any;
  const newSend = (message: unknown) => {
    sent = message;
  };
  bridge.add(target, oldSend);
  const oldRequest = bridge.request(target, "create_text", [], {});
  bridge.add(target, newSend);
  await assert.rejects(oldRequest, /connection closed/);
  const currentRequest = bridge.request(target, "read_design", [], {});
  assert.equal(bridge.remove(target.instanceId, oldSend), false);
  assert.equal(bridge.list().length, 1);
  bridge.reply(
    target.instanceId,
    { requestId: sent.requestId, ok: true, data: "stale" },
    oldSend,
  );
  assert.equal(bridge.pending.size, 1);
  bridge.reply(
    target.instanceId,
    { requestId: sent.requestId, ok: true, data: "current" },
    newSend,
  );
  assert.equal(await currentRequest, "current");
});
