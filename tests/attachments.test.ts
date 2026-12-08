import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decodeUploads,
  saveUploads,
  turnInput,
  attachmentPath,
  taskDirectory,
  uploadsSchema,
} from "../packages/runtime/src/attachments.js";
import type { Run } from "../packages/shared/src/index.js";
import { createChannelId } from "../packages/shared/src/plugin-channel.js";
test("image inputs use native localImage and document paths point to exact saved bytes", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "studio-attachments-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=",
    "base64",
  );
  const uploads = decodeUploads(
    uploadsSchema.parse([
      {
        name: "../../截图.png",
        mime: "image/png",
        data: image.toString("base64"),
      },
      {
        name: "需求.md",
        mime: "text/markdown",
        data: Buffer.from("春节活动，预算100").toString("base64"),
      },
    ]),
  );
  const attachments = saveUploads(dir, "session", "run", uploads);
  const run: Run = {
    id: "run",
    prompt: "",
    mode: "plan",
    status: "running",
    events: [],
    startedAt: "",
    attachments,
  };
  const input = turnInput("请分析", dir, "session", run);
  assert.equal(input[1].type, "localImage");
  assert.deepEqual(
    readFileSync(attachmentPath(dir, "session", "run", attachments[0])),
    image,
  );
  assert.match((input[0] as { text: string }).text, /需求.md/);
  assert.ok(
    attachmentPath(dir, "session", "run", attachments[0]).startsWith(
      taskDirectory(dir, "session") + "/",
    ),
  );
  assert.throws(() => taskDirectory(dir, "../outside"));
});
test("attachments reject spoofed images, invalid base64, empty files and excess count/size", () => {
  assert.throws(
    () =>
      decodeUploads([
        {
          name: "fake.png",
          mime: "image/png",
          data: Buffer.from("not an image").toString("base64"),
        },
      ]),
    /图片/,
  );
  assert.throws(
    () => decodeUploads([{ name: "a", mime: "", data: "abc!" }]),
    /编码/,
  );
  assert.throws(
    () => decodeUploads([{ name: "a", mime: "", data: "" }]),
    /不能为空/,
  );
  assert.throws(() =>
    uploadsSchema.parse(
      Array.from({ length: 9 }, () => ({ name: "a", mime: "", data: "YQ==" })),
    ),
  );
  assert.throws(
    () =>
      decodeUploads([
        {
          name: "large",
          mime: "",
          data: Buffer.alloc(10 * 1024 * 1024 + 1).toString("base64"),
        },
      ]),
    /10 MB/,
  );
});
test("plugin channel IDs do not require crypto.randomUUID in opaque frames", () => {
  assert.match(createChannelId(), /^[a-f0-9]{32}$/);
  assert.notEqual(createChannelId(), createChannelId());
});
