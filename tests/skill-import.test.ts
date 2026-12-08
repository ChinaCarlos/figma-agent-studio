import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import JSZip from "jszip";
import { SkillLibrary } from "../packages/runtime/src/skills.js";
import { unpackSkillUpload } from "../packages/runtime/src/skill-import.js";
import type { SkillRemote } from "../packages/runtime/src/skill-github.js";

const markdown = (name = "local-flow") =>
  `---\nname: ${name}\ndescription: Plan an editable checkout flow.\n---\n# Workflow\nRead references/example.md before planning.\n`;
const single = (text = markdown()) => ({
  name: "SKILL.md",
  data: Buffer.from(text).toString("base64"),
});
async function archive(files: Record<string, string | Buffer>) {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files))
    zip.file(path, content, { createFolders: false });
  return {
    name: "design-skills.zip",
    data: await zip.generateAsync({ type: "base64", compression: "DEFLATE" }),
  };
}
async function setup(t: any) {
  const dir = await mkdtemp(join(tmpdir(), "studio-skill-import-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let networkCalls = 0;
  const remote: SkillRemote = {
    tree: async () => {
      networkCalls++;
      throw new Error("network disabled");
    },
    file: async () => {
      networkCalls++;
      throw new Error("network disabled");
    },
  };
  return {
    dir,
    remote,
    library: new SkillLibrary(dir, remote, []),
    networkCalls: () => networkCalls,
  };
}

test("uploaded SKILL.md is searchable, readable, deduplicated and survives restart without network", async (t) => {
  const { library, dir, remote, networkCalls } = await setup(t);
  const id = await library.importFile(single());
  assert.equal(library.view().sources[0].kind, "local");
  assert.equal(library.view().cached, 1);
  const reopened = new SkillLibrary(dir, remote, []);
  const found = await reopened.search(reopened.session(), "checkout");
  assert.equal(found.total, 1);
  const read = await reopened.read(reopened.session(), found.skills[0].id);
  assert.equal(read.content, markdown());
  assert.equal(read.cacheHit, true);
  assert.match(read.localPath, /imports/);
  await assert.rejects(library.importFile(single()), /已经导入/);
  await assert.rejects(library.refresh(id), /无需联网更新/);
  await assert.rejects(library.download(id), /无需下载/);
  assert.equal(library.view().sources.length, 1);
  assert.equal(networkCalls(), 0);
});

test("ZIP imports multiple skills, shared references and assets without executing scripts", async (t) => {
  const { library, networkCalls } = await setup(t);
  const bytes = Buffer.from([0, 1, 2, 255]);
  const id = await library.importFile(
    await archive({
      "pack/first/SKILL.md": markdown("first"),
      "pack/second/SKILL.md": markdown("second"),
      "pack/first/references/example.md": "Example steps",
      "pack/shared/tokens.csv": "role,color\nbrand,purple",
      "pack/first/assets/icon.png": bytes,
      "pack/first/scripts/example.sh": "exit 1\n",
      "pack/LICENSE": "Example license",
    }),
  );
  const catalog = library.catalog(id);
  assert.equal(catalog.length, 2);
  const session = library.session();
  const read = await library.read(
    session,
    catalog[0].id,
    "pack/first/references/example.md",
  );
  assert.equal(read.content, "Example steps");
  assert.match(
    (await library.read(session, catalog[0].id, "pack/shared/tokens.csv"))
      .content!,
    /purple/,
  );
  const image = await library.read(
    session,
    catalog[0].id,
    "pack/first/assets/icon.png",
  );
  assert.equal(image.binary, true);
  assert.equal(image.content, undefined);
  const script = await library.read(
    session,
    catalog[0].id,
    "pack/first/scripts/example.sh",
  );
  assert.equal((await stat(script.localPath)).mode & 0o111, 0);
  await assert.rejects(
    library.read(session, catalog[0].id, "../secrets"),
    /路径/,
  );
  await assert.rejects(
    library.read(session, catalog[0].id, "not-in-package.md"),
    /参考文件/,
  );
  assert.equal(networkCalls(), 0);
});

test("disable affects new tasks; uninstall protects active snapshots and removes imported bytes", async (t) => {
  const { library, dir, remote } = await setup(t);
  const id = await library.importFile(single());
  const active = library.session();
  const entry = library.catalog(id)[0];
  const read = await library.read(active, entry.id);
  library.enable(id, false);
  assert.equal((await library.search(library.session())).total, 0);
  assert.equal((await library.read(active, entry.id)).content, markdown());
  assert.throws(() => library.remove(id, [active]), /运行中的任务/);
  await stat(read.localPath);
  library.enable(id, true);
  assert.equal((await library.search(library.session())).total, 1);
  library.remove(id);
  assert.equal(library.view().sources.length, 0);
  await assert.rejects(stat(read.localPath), { code: "ENOENT" });
  await assert.rejects(library.read(active, entry.id), /文件缺失/);
  assert.equal(new SkillLibrary(dir, remote, []).view().total, 0);
  assert.deepEqual(await readdir(join(dir, "imports")), []);
});

test("invalid uploads are rejected atomically with no partial source", async (t) => {
  const { library, dir } = await setup(t);
  const cases = [
    { name: "notes.md", data: single().data },
    { name: "SKILL.md", data: "!invalid!" },
    { name: "broken.zip", data: Buffer.from("not zip").toString("base64") },
    single("No metadata"),
    single("---\nname: valid\ndescription: valid\n---\n"),
    { name: "SKILL.md", data: Buffer.from([255, 254]).toString("base64") },
    await archive({ "README.md": "No skill" }),
    await archive({
      "valid/SKILL.md": markdown(),
      "invalid/SKILL.md": "Broken",
    }),
    await archive({ "../escape/SKILL.md": markdown() }),
    await archive({
      "folder/SKILL.md": markdown(),
      "folder/a": "one",
      "folder/A": "two",
    }),
    await archive({ "SKILL.md": markdown(), file: "one", "file/child": "two" }),
  ];
  for (const input of cases) {
    await assert.rejects(library.importFile(input));
    assert.equal(library.view().sources.length, 0);
  }
  assert.deepEqual(
    (await readdir(dir)).filter((f) => f !== "sources.json"),
    [],
  );
});

test("ZIP symlinks, excess expansion and oversized instruction files are rejected", async () => {
  const link = new JSZip();
  link.file("SKILL.md", markdown());
  link.file("references/link", "/etc/passwd", { unixPermissions: 0o120777 });
  await assert.rejects(
    unpackSkillUpload({
      name: "link.zip",
      data: await link.generateAsync({ type: "base64", platform: "UNIX" }),
    }),
    /符号链接/,
  );
  await assert.rejects(
    unpackSkillUpload(
      await archive({
        "SKILL.md": markdown(),
        "big.txt": Buffer.alloc(5 * 1024 * 1024 + 1),
      }),
    ),
    /5 MB/,
  );
  await assert.rejects(
    unpackSkillUpload(single(markdown() + "x".repeat(512 * 1024))),
    /512 KB/,
  );
});
