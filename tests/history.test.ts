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
  return { file, store: new HistoryStore(file), dir };
}
test("legacy histories migrate and grouping persists without losing conversation context", (t) => {
  const { file, store } = fixture(t);
  const original = store.sessions[0];
  store.apply({ action: "createGroup", name: "  活动项目  " });
  const id = store.groups[0].id;
  store.apply({ action: "moveSessions", ids: ["a", "b"], groupId: id });
  store.apply({ action: "renameGroup", groupId: id, name: "双十一" });
  assert.equal(store.sessions[0], original);
  const reopened = new HistoryStore(file);
  assert.equal(reopened.groups[0].name, "双十一");
  assert.deepEqual(
    reopened.sessions.map((s) => s.groupId),
    [id, id, undefined],
  );
  assert.equal(reopened.sessions[0].designId, "design-a");
  assert.equal(reopened.sessions[0].threadId, "thread-a");
});
test("batch deletion is recoverable after restart and excludes messages from the trash summary", (t) => {
  const { file, store } = fixture(t);
  store.apply({ action: "deleteSessions", ids: ["a", "b", "a"] });
  assert.deepEqual(
    store.view().sessions.map((s) => s.id),
    ["c"],
  );
  assert.equal(store.view().deletedSessions.length, 2);
  assert.equal("runs" in store.view().deletedSessions[0], false);
  const reopened = new HistoryStore(file);
  reopened.apply({ action: "restoreSessions", ids: ["a", "b"] });
  assert.deepEqual(
    reopened.view().sessions.map((s) => s.id),
    ["a", "b", "c"],
  );
  assert.equal(reopened.view().deletedSessions.length, 0);
});
test("running or stale batch targets reject the whole deletion", (t) => {
  const { file, store } = fixture(t);
  const before = readFileSync(file, "utf8");
  assert.throws(
    () => store.apply({ action: "deleteSessions", ids: ["a", "b"] }, "b"),
    /正在执行/,
  );
  assert.throws(
    () => store.apply({ action: "deleteSessions", ids: ["a", "missing"] }),
    /状态已变化/,
  );
  assert.equal(store.view().sessions.length, 3);
  assert.equal(readFileSync(file, "utf8"), before);
  store.sessions[1].runs.push({
    id: "run",
    prompt: "test",
    mode: "plan",
    status: "running",
    events: [],
    startedAt: "",
  });
  assert.throws(
    () => store.apply({ action: "deleteSessions", ids: ["a", "b"] }),
    /正在执行/,
  );
});
test("dissolving groups preserves live and deleted conversations, restoring into ungrouped", (t) => {
  const { file, store } = fixture(t);
  store.apply({ action: "createGroup", name: "活动" });
  const groupId = store.groups[0].id;
  store.apply({ action: "moveSessions", ids: ["a", "b"], groupId });
  store.apply({ action: "deleteSessions", ids: ["b"] });
  store.apply({ action: "dissolveGroup", groupId });
  const reopened = new HistoryStore(file);
  reopened.apply({ action: "restoreSessions", ids: ["b"] });
  assert.equal(reopened.groups.length, 0);
  assert.equal(reopened.sessions.length, 3);
  assert.ok(reopened.sessions.every((s) => !s.groupId));
});
test("duplicate names and invalid moves do not mutate group or conversation metadata", (t) => {
  const { file, store } = fixture(t);
  store.apply({ action: "createGroup", name: "Project" });
  const before = readFileSync(file, "utf8");
  assert.throws(
    () => store.apply({ action: "createGroup", name: " project " }),
    /同名/,
  );
  assert.throws(
    () =>
      store.apply({
        action: "moveSessions",
        ids: ["a", "missing"],
        groupId: store.groups[0].id,
      }),
    /状态/,
  );
  assert.throws(
    () =>
      store.apply({ action: "moveSessions", ids: ["a"], groupId: "missing" }),
    /分组已不存在/,
  );
  assert.throws(() => store.apply({ action: "createGroup", name: "  " }));
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(store.sessions[0].groupId, undefined);
});
test("failed persistence never reports a successful in-memory deletion", (t) => {
  const { store, dir } = fixture(t);
  rmSync(dir, { recursive: true, force: true });
  assert.throws(() => store.apply({ action: "deleteSessions", ids: ["a"] }));
  assert.equal(store.view().sessions.length, 3);
  assert.equal(store.view().deletedSessions.length, 0);
});
