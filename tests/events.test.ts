import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEvent } from "../packages/runtime/src/agent.js";
test("only public reasoning summaries reach the UI", () => {
  const normalized = normalizeEvent("item/completed", {
    item: {
      type: "reasoning",
      id: "r1",
      summary: ["Public summary"],
      content: ["private content"],
    },
  });
  assert.deepEqual(normalized, {
    kind: "reasoning.completed",
    data: { itemId: "r1", text: "Public summary" },
  });
  assert.equal(
    normalizeEvent("item/reasoning/textDelta", { delta: "private content" }),
    null,
  );
});
test("final assistant text is authoritative over partial deltas", () => {
  assert.deepEqual(
    normalizeEvent("item/completed", {
      item: {
        type: "agentMessage",
        id: "a",
        text: "Done",
        phase: "final_answer",
      },
    }),
    {
      kind: "message.completed",
      data: { itemId: "a", text: "Done", phase: "final_answer" },
    },
  );
});
