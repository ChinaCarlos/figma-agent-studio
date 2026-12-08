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

test("command output and actual tool progress are forwarded without raw reasoning", () => {
  const event = normalizeEvent("item/completed", {
    item: {
      id: "cmd",
      type: "commandExecution",
      status: "completed",
      aggregatedOutput: "19 coins",
      exitCode: 0,
      durationMs: 12,
    },
  });
  assert.equal(event?.data.output, "19 coins");
  assert.equal(event?.data.exitCode, 0);
  assert.equal(
    normalizeEvent("item/mcpToolCall/progress", {
      itemId: "tool",
      message: "Reading nodes",
    })?.data.message,
    "Reading nodes",
  );
  assert.equal(
    normalizeEvent("rawResponseItem/completed", { content: "private" }),
    null,
  );
});

test("MCP validation failures expose result text when Codex returns no separate error", () => {
  const item = {
    id: "mcp",
    type: "mcpToolCall",
    tool: "apply_design",
    status: "failed",
    error: null,
    result: {
      content: [
        { type: "text", text: "Duplicate node key: xmas-home/label" },
        { type: "image", data: "not-an-error" },
      ],
    },
  };
  const failed = normalizeEvent("item/completed", { item });
  assert.equal(
    failed?.data.error.message,
    "Duplicate node key: xmas-home/label",
  );
  assert.equal(
    normalizeEvent("item/completed", { item: { ...item, status: "completed" } })
      ?.data.error,
    undefined,
  );
  assert.equal(
    normalizeEvent("item/completed", {
      item: { ...item, error: { message: "Explicit error" } },
    })?.data.error.message,
    "Explicit error",
  );
});
