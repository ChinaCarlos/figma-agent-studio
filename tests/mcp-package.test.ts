import test from "node:test";
import assert from "node:assert/strict";
import { bridgePort } from "../packages/mcp/src/client.js";

test("MCP port overrides reject invalid values before connecting", () => {
  for (const value of [
    undefined,
    "",
    "-1",
    "0",
    "1023",
    "65536",
    "21998/foo",
    "22.5",
    "1e4",
    "abc",
  ])
    assert.throws(() => bridgePort(value), /1024 to 65535/);
  assert.equal(bridgePort("21998"), 21998);
  assert.equal(bridgePort(65535), 65535);
});
