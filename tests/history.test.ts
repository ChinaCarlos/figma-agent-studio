import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HistoryStore } from "../packages/runtime/src/history.js";
import type { Session } from "../packages/shared/src/index.js";
function fixture(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), "studio-history-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "sessions.json");
  const sessions: Session[] = ["a", "b", "c"].map((id) => ({
    id,
    title: `Conversation ${id}`,
    designId: `design-${id}`,
    threadId: `thread-${id}`,
    createdAt: "2026-12-07T00:00:00.000Z",
    runs: [],
  }));
  writeFileSync(file, JSON.stringify(sessions));
  return { file, dir, store: new HistoryStore(file) };
}
const command = (ids: string[]) => ({
  action: "deleteSessions",
  ids,
  confirmed: true,
});
test("legacy histories migrate and grouping preserves conversation identity", (t) => {
  const { file, store } = fixture(t);
  const original = store.sessions[0];
  store.apply({ action: "createGroup", name: " 活动项目 " });
  const groupId = store.groups[0].id;
  store.apply({ action: "moveSessions", ids: ["a", "b"], groupId });
  store.apply({ action: "renameGroup", groupId, name: "双十一" });
  assert.equal(store.sessions[0], original);
  const reopened = new HistoryStore(file);
  assert.equal(reopened.groups[0].name, "双十一");
  assert.deepEqual(
    reopened.sessions.map((s) => s.groupId),
    [groupId, groupId, undefined],
  );
  assert.equal(reopened.sessions[0].threadId, "thread-a");
});
test("permanent deletion calls Codex before deleting workspace and removes persisted history", async (t) => {
  const { file, store } = fixture(t);
  const calls: string[] = [];
  await store.deletePermanently(
    command(["a", "b", "a"]),
    undefined,
    async (id) => {
      calls.push(id);
    },
    async (id) => {
      calls.push(`workspace-${id}`);
    },
  );
  assert.deepEqual(calls, [
    "thread-a",
    "workspace-a",
    "thread-b",
    "workspace-b",
  ]);
  assert.deepEqual(
    new HistoryStore(file).sessions.map((s) => s.id),
    ["c"],
  );
  assert.equal(store.view().deletedSessions.length, 0);
});
test("confirmation, running and stale targets reject the entire batch before remote calls", async (t) => {
  const { store, file } = fixture(t);
  const before = readFileSync(file, "utf8");
  let called = false;
  const remove = async () => {
    called = true;
  };
  await assert.rejects(
    store.deletePermanently(
      { action: "deleteSessions", ids: ["a"] },
      undefined,
      remove,
      remove,
    ),
  );
  await assert.rejects(
    store.deletePermanently(command(["a", "b"]), "b", remove, remove),
    /正在执行/,
  );
  await assert.rejects(
    store.deletePermanently(
      command(["a", "missing"]),
      undefined,
      remove,
      remove,
    ),
    /状态已变化/,
  );
  store.sessions[1].runs.push({
    id: "r",
    prompt: "",
    mode: "plan",
    status: "running",
    events: [],
    startedAt: "",
  });
  await assert.rejects(
    store.deletePermanently(command(["a", "b"]), undefined, remove, remove),
    /正在执行/,
  );
  assert.equal(called, false);
  assert.equal(readFileSync(file, "utf8"), before);
});
test("partial failures retain retryable records and skip already deleted Codex threads after restart", async (t) => {
  const { store, file } = fixture(t);
  let calls: string[] = [];
  await assert.rejects(
    store.deletePermanently(
      command(["a", "b", "c"]),
      undefined,
      async (id) => {
        calls.push(id);
        if (id === "thread-b") throw new Error("unavailable");
      },
      async (id) => {
        if (id === "c") throw new Error("disk busy");
      },
    ),
    /已永久删除 1 个/,
  );
  assert.deepEqual(
    store.sessions.map((s) => s.id),
    ["b", "c"],
  );
  assert.equal(store.sessions[0].codexDeletedAt, undefined);
  assert.ok(store.sessions[1].codexDeletedAt);
  const reopened = new HistoryStore(file);
  calls = [];
  await reopened.deletePermanently(
    command(["b", "c"]),
    undefined,
    async (id) => {
      calls.push(id);
    },
    async () => {},
  );
  assert.deepEqual(calls, ["thread-b"]);
  assert.equal(new HistoryStore(file).sessions.length, 0);
});
test("concurrent deletion is rejected and legacy trash supports explicit cleanup", async (t) => {
  const { store } = fixture(t);
  store.sessions[0].deletedAt = "legacy";
  store.save();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const pending = store.deletePermanently(
    command(["a"]),
    undefined,
    () => gate,
    async () => {},
  );
  await assert.rejects(
    store.deletePermanently(
      command(["a"]),
      undefined,
      async () => {},
      async () => {},
    ),
    /正在删除/,
  );
  assert.throws(
    () => store.apply({ action: "restoreSessions", ids: ["a"] }),
    /正在删除/,
  );
  release();
  await pending;
  assert.equal(store.view().deletedSessions.length, 0);
});
test("group validation and dissolution preserve conversations", (t) => {
  const { store, file } = fixture(t);
  store.apply({ action: "createGroup", name: "Project" });
  const groupId = store.groups[0].id;
  const before = readFileSync(file, "utf8");
  assert.throws(
    () => store.apply({ action: "createGroup", name: " project " }),
    /同名/,
  );
  assert.throws(
    () =>
      store.apply({ action: "moveSessions", ids: ["a", "missing"], groupId }),
    /状态/,
  );
  assert.equal(readFileSync(file, "utf8"), before);
  store.apply({ action: "moveSessions", ids: ["a", "b"], groupId });
  store.apply({ action: "dissolveGroup", groupId });
  assert.equal(store.sessions.length, 3);
  assert.ok(store.sessions.every((s) => !s.groupId));
});
test("failed intent persistence prevents destructive remote calls", async (t) => {
  const { store, dir } = fixture(t);
  rmSync(dir, { recursive: true, force: true });
  let called = false;
  await assert.rejects(
    store.deletePermanently(
      command(["a"]),
      undefined,
      async () => {
        called = true;
      },
      async () => {
        called = true;
      },
    ),
  );
  assert.equal(called, false);
  assert.equal(store.sessions.length, 3);
  assert.equal(store.sessions[0].deletionPending, undefined);
});
