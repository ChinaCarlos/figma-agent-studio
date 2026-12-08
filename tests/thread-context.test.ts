import test from "node:test";
import assert from "node:assert/strict";
import { resumeDesignThread } from "../packages/runtime/src/thread-context.js";

test("conversation context is retained; fixed instructions are sent only on creation or change", async () => {
  const calls: any[] = [];
  const agent = {
    call: async (method: string, params: any) => {
      calls.push({ method, params });
      return { thread: { id: "thread-1" } };
    },
  };
  const first = await resumeDesignThread(
    agent,
    {},
    "/fixture",
    "rules v1 and selected skills",
  );
  assert.equal(calls[0].method, "thread/start");
  assert.equal(
    calls[0].params.developerInstructions,
    "rules v1 and selected skills",
  );
  calls.length = 0;
  assert.deepEqual(
    await resumeDesignThread(
      agent,
      first,
      "/fixture",
      "rules v1 and selected skills",
    ),
    first,
  );
  assert.deepEqual(
    calls.map((c) => c.method),
    ["thread/resume"],
  );
  assert.equal(calls[0].params.threadId, first.threadId);
  assert.equal(calls[0].params.developerInstructions, undefined);
  calls.length = 0;
  const updated = await resumeDesignThread(
    agent,
    first,
    "/fixture",
    "rules v2 and selected skills",
  );
  assert.deepEqual(
    calls.map((c) => c.method),
    ["thread/resume", "thread/inject_items"],
  );
  assert.equal(calls[1].params.items[0].role, "developer");
  assert.equal(
    calls[1].params.items[0].content[0].text,
    "rules v2 and selected skills",
  );
  assert.notEqual(updated.instructionHash, first.instructionHash);
  calls.length = 0;
  await resumeDesignThread(
    agent,
    updated,
    "/fixture",
    "rules v2 and selected skills",
  );
  assert.deepEqual(
    calls.map((c) => c.method),
    ["thread/resume"],
  );
});

test("legacy sessions receive one update and failed injection never advances the stored version", async () => {
  const legacy = { threadId: "old-thread" };
  await assert.rejects(
    resumeDesignThread(
      {
        call: async (method) => {
          if (method === "thread/inject_items")
            throw Error("injection unavailable");
          return { thread: { id: legacy.threadId } };
        },
      },
      legacy,
      "/fixture",
      "new rules",
    ),
    /injection unavailable/,
  );
  assert.deepEqual(legacy, { threadId: "old-thread" });
});
