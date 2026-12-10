import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { SkillLibrary, skillMetadata } from "../packages/runtime/src/skills.js";
import {
  normalizeSource,
  safeRepoPath,
  type RepositoryTree,
  type SkillRemote,
} from "../packages/runtime/src/skill-github.js";
import type { SkillSourceInput } from "../packages/shared/src/skills.js";

const url = "https://github.com/ChinaCarlos/designer-skills";
const skill = (name: string, body = "Follow this method.") =>
  `---\nname: ${name}\ndescription: >-\n  Design a user flow and editable prototype.\n---\n${body}`;
class Remote implements SkillRemote {
  revision = "a".repeat(40);
  fail = false;
  failingPath = "";
  requests: string[] = [];
  repos: Record<string, Record<string, string>> = {
    [url]: {
      "skills/flow/SKILL.md": skill("flow"),
      "skills/flow/references/example.md": "Example",
      LICENSE: "License",
    },
  };
  versions = new Map<string, Record<string, string>>();
  async tree(input: SkillSourceInput): Promise<RepositoryTree> {
    this.requests.push(`tree:${input.url}`);
    if (this.fail) throw new Error("offline");
    const files = this.repos[input.url];
    if (!files) throw new Error("missing repo");
    this.versions.set(`${input.url}@${this.revision}`, { ...files });
    return {
      url: input.url,
      revision: this.revision,
      files: Object.keys(files),
    };
  }
  async file(tree: RepositoryTree, path: string) {
    this.requests.push(`${tree.revision}:${path}`);
    if (this.fail || path === this.failingPath) throw new Error("offline");
    const content = this.versions.get(`${tree.url}@${tree.revision}`)?.[path];
    if (content === undefined) throw new Error("missing file");
    return Buffer.from(content);
  }
}
async function setup(t: any) {
  const dir = await mkdtemp(join(tmpdir(), "studio-skills-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const remote = new Remote();
  const library = new SkillLibrary(dir, remote, [{ url, ref: "", subdir: "" }]);
  return { dir, remote, library, sourceId: library.view().sources[0].id };
}

test("skills start empty, index on discovery, and cache complete directories only on use", async (t) => {
  const { library, remote, dir } = await setup(t);
  assert.equal(library.view().total, 0);
  assert.equal(library.view().cached, 0);
  assert.equal(remote.requests.length, 0);
  const session = library.session();
  const found = await library.search(session, "prototype");
  assert.equal(found.total, 1);
  assert.equal(library.view().cached, 0);
  assert.deepEqual((await readdir(dir)).sort(), ["sources.json"]);
  const before = remote.requests.length;
  const [a, b] = await Promise.all([
    library.read(session, found.skills[0].id),
    library.read(session, found.skills[0].id),
  ]);
  assert.equal(a.content, b.content);
  assert.equal(remote.requests.length - before, 3); // One coalesced download of body, reference, and license.
  assert.equal(library.view().cached, 1);
  remote.fail = true;
  const reopened = new SkillLibrary(dir, remote, [
    { url, ref: "", subdir: "" },
  ]);
  const reused = await reopened.read(reopened.session(), found.skills[0].id);
  assert.equal(reused.cacheHit, true);
  assert.equal(reused.content, a.content);
  const reference = await reopened.read(
    reopened.session(),
    found.skills[0].id,
    "skills/flow/references/example.md",
  );
  assert.equal(reference.content, "Example");
});

test("marketplace expands selected remote subdirectories without indexing alternate distributions", async (t) => {
  const { library, remote, sourceId } = await setup(t);
  const other = "https://github.com/example/collection";
  remote.repos[url][".claude-plugin/marketplace.json"] = JSON.stringify({
    plugins: [
      { source: "./skills" },
      { source: "./skills" },
      {
        source: {
          source: "git-subdir",
          url: other + ".git",
          path: "claude-plugin/design",
        },
      },
    ],
  });
  remote.repos[url]["unused/SKILL.md"] = skill("unused");
  remote.repos[other] = {
    "claude-plugin/design/skills/flow/SKILL.md": skill("flow"),
    "gemini-extension/flow/SKILL.md": skill("duplicate"),
    "claude-plugin/design/skills/broken/SKILL.md": "invalid frontmatter",
  };
  await library.refresh(sourceId);
  const entries = library.catalog(sourceId);
  assert.equal(entries.length, 2);
  assert.notEqual(entries[0].id, entries[1].id);
  assert.equal(entries[0].name, entries[1].name);
  assert.equal(library.view().sources[0].repositories.length, 2);
  assert.equal(library.view().sources[0].warnings.length, 1);
});

test("updates atomically retain last good index and running tasks retain original revisions", async (t) => {
  const { library, remote, sourceId } = await setup(t);
  await library.refresh(sourceId);
  const original = library.session();
  const first = (await library.search(original)).skills[0];
  remote.revision = "b".repeat(40);
  remote.repos[url][first.path] = skill("flow-v2", "New behavior");
  await library.refresh(sourceId);
  const second = (await library.search(library.session())).skills[0];
  assert.equal(second.name, "flow-v2");
  assert.notEqual(first.id, second.id);
  const previous = await library.read(original, first.id);
  assert.match(previous.content!, /Follow this method/);
  assert.equal(previous.revision, "a".repeat(40));
  await assert.rejects(library.read(original, second.id), /本次任务/);
  remote.fail = true;
  await assert.rejects(library.refresh(sourceId), /offline/);
  assert.equal(library.catalog(sourceId)[0].id, second.id);
  assert.equal(library.view().sources[0].error, "offline");
});

test("partial downloads are not marked cached and can be retried", async (t) => {
  const { library, remote, sourceId, dir } = await setup(t);
  await library.refresh(sourceId);
  remote.failingPath = "skills/flow/references/example.md";
  await assert.rejects(library.download(sourceId), /offline/);
  assert.equal(library.view().cached, 0);
  assert.deepEqual(await readdir(join(dir, "cache")), []);
  remote.failingPath = "";
  await library.download(sourceId);
  assert.equal(library.view().cached, 1);
  assert.equal(library.view().sources[0].error, undefined);
});

test("custom repository, ref and subdirectory are persisted; disabling affects future tasks", async (t) => {
  const { library, remote, dir, sourceId } = await setup(t);
  library.enable(sourceId, false);
  const input = {
    url: "https://github.com/example/custom.git",
    ref: "release/one",
    subdir: "skills",
  };
  remote.repos["https://github.com/example/custom"] = {
    "skills/first/SKILL.md": skill("first"),
    "other/SKILL.md": skill("other"),
  };
  const custom = library.add(input);
  await assert.rejects(async () => library.add(input), /已经添加/);
  const active = library.session();
  assert.equal((await library.search(active)).total, 1);
  library.enable(custom, false);
  assert.equal((await library.search(library.session())).total, 0);
  assert.equal((await library.search(active)).total, 1);
  const reopened = new SkillLibrary(dir, remote, [
    { url, ref: "", subdir: "" },
  ]);
  assert.equal(
    reopened.view().sources.find((s) => s.id === custom)?.ref,
    "release/one",
  );
  library.remove(custom);
  assert.equal((await library.search(active)).total, 1);
  assert.equal(library.view().sources.length, 1);
});

test("supporting files outside a skill are fetched only from the pinned repository tree", async (t) => {
  const { library, remote } = await setup(t);
  remote.repos[url]["shared/guide.md"] = "Shared guide";
  const session = library.session();
  const entry = (await library.search(session)).skills[0];
  const result = await library.read(session, entry.id, "shared/guide.md");
  assert.equal(result.content, "Shared guide");
  remote.fail = true;
  assert.equal(
    (await library.read(session, entry.id, "shared/guide.md")).content,
    "Shared guide",
  );
  await assert.rejects(
    library.read(session, entry.id, "../secret"),
    /路径不合法/,
  );
  await assert.rejects(
    library.read(session, entry.id, "not-indexed.txt"),
    /不在技能所属仓库版本/,
  );
});

test("URL, path and YAML validation rejects unsafe or invalid inputs", () => {
  for (const url of [
    "file:///tmp/repo",
    "https://github.com.evil/repo/x",
    "https://user:secret@github.com/a/b",
    "https://github.com/a/b/tree/main",
    "https://github.com/a/b?token=x",
  ])
    assert.throws(() => normalizeSource({ url, ref: "", subdir: "" }));
  for (const path of [
    "../x",
    "/tmp/x",
    "a/../../b",
    "a\\b",
    "a/.git/config",
    "a\0b",
  ])
    assert.throws(() => safeRepoPath(path));
  assert.throws(() =>
    normalizeSource({ url, ref: "--upload-pack=evil", subdir: "" }),
  );
  assert.equal(
    skillMetadata(Buffer.from(skill("test"))).description,
    "Design a user flow and editable prototype.",
  );
  assert.throws(() =>
    skillMetadata(Buffer.from("---\nname: x\n---\nmissing description")),
  );
});

test("overlapping sources count shared cached revisions once", async (t) => {
  const { library, sourceId } = await setup(t);
  await library.refresh(sourceId);
  const overlapping = library.add({ url, ref: "", subdir: "skills" });
  await library.refresh(overlapping);
  assert.equal(library.view().sources.length, 2);
  assert.equal(library.view().total, 1);
  await library.download(overlapping);
  assert.equal(library.view().cached, 1);
  assert.equal(library.view().sources[0].cachedCount, 1);
});

test("Chinese design queries discover English skills without downloading their bodies", async (t) => {
  const { library, remote, sourceId } = await setup(t);
  remote.repos[url] = {
    "skills/color/SKILL.md": skill("color-system"),
    "skills/type/SKILL.md": skill("typography-scale"),
    "skills/icon/SKILL.md": skill("icon-system"),
  };
  await library.refresh(sourceId);
  const snapshot = library.session();
  assert.equal(
    (await library.search(snapshot, "配色")).skills[0].name,
    "color-system",
  );
  assert.equal(
    (await library.search(snapshot, "字体")).skills[0].name,
    "typography-scale",
  );
  assert.equal(
    (await library.search(snapshot, "图标")).skills[0].name,
    "icon-system",
  );
  assert.equal(library.view().cached, 0);
});
