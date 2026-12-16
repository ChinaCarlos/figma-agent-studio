import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseCsv,
  rankPatterns,
  searchDesignPatterns,
} from "../packages/runtime/src/design-patterns.js";
import { SkillLibrary } from "../packages/runtime/src/skills.js";
const PRO_MAX_SOURCE = {
  url: "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill",
  ref: "",
  subdir: ".claude/skills/ui-ux-pro-max",
};

test("CSV handles quoted commas, multiline cells and escaped quotes; ranking is relevant", () => {
  const rows = parseCsv(
    'Name,Description\r\n"Social commerce","Gift, shop\nwith ""rewards"""\r\nBanking,Finance\r\n',
  );
  assert.equal(rows[0].Description, 'Gift, shop\nwith "rewards"');
  assert.equal(rankPatterns(rows, "social gift")[0].Name, "Social commerce");
  assert.deepEqual(rankPatterns(rows, "xyzunmatched"), []);
  assert.throws(() => parseCsv('Name\n"bad'), /Invalid quoted/);
});
test("fresh and legacy libraries never add Pro Max and preserve user source choices", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "source-migration-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.deepEqual(
    new SkillLibrary(dir).view().sources.map((s) => s.url),
    ["https://github.com/ChinaCarlos/designer-skills"],
  );
  await writeFile(
    join(dir, "sources.json"),
    JSON.stringify({
      version: 1,
      sources: [
        {
          id: "mine",
          url: "https://github.com/example/custom",
          ref: "",
          subdir: "",
          enabled: false,
        },
      ],
    }),
  );
  const library = new SkillLibrary(dir);
  assert.deepEqual(
    library.view().sources.map((s) => [s.id, s.enabled]),
    [["mine", false]],
  );
  const id = library.add(PRO_MAX_SOURCE);
  const reopened = new SkillLibrary(dir);
  assert.equal(reopened.view().sources.find((s) => s.id === id)?.enabled, true);
  reopened.enable(id, false);
  const disabled = new SkillLibrary(dir);
  assert.equal(
    disabled.view().sources.find((s) => s.id === id)?.enabled,
    false,
  );
  disabled.remove(id);
  assert.equal(
    new SkillLibrary(dir)
      .view()
      .sources.some((s) => s.url === PRO_MAX_SOURCE.url),
    false,
  );
});
test("pattern search uses pinned real CSV contents, supports offline cache, never executes scripts", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "pattern-data-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = PRO_MAX_SOURCE.subdir;
  const files: Record<string, string> = {
    [`${base}/SKILL.md`]:
      "---\nname: ui-ux-pro-max\ndescription: Design data\n---\nDesign guidance",
    [`${base}/data/products.csv`]:
      "No,Product Type\n1,Social commerce\n2,Banking\n",
    [`${base}/data/colors.csv`]:
      "No,Product Type,Primary\n1,Social commerce,#7C3AED\n2,Banking,#000000\n",
    [`${base}/data/styles.csv`]:
      "No,Style,Keywords\n1,Vibrant,Social gift entertainment\n",
    [`${base}/data/typography.csv`]:
      "No,Font,Keywords\n1,Inter,Social entertainment\n",
    [`${base}/data/ui-reasoning.csv`]:
      "No,UI_Category,Anti_Patterns\n1,Social commerce,Muddy palette\n",
    [`${base}/scripts/search.py`]: 'raise Exception("MUST NOT RUN")',
    LICENSE: "License",
  };
  let offline = false;
  const library = new SkillLibrary(
    dir,
    {
      tree: async ({ url }) => ({
        url,
        revision: "b".repeat(40),
        files: Object.keys(files),
      }),
      file: async (_, path) => {
        if (offline) throw Error("offline");
        return Buffer.from(files[path]);
      },
    },
    [],
  );
  library.add(PRO_MAX_SOURCE);
  const snapshot = library.session();
  const skill = (await library.search(snapshot)).skills[0];
  const result = await searchDesignPatterns(library, snapshot, {
    id: skill.id,
    query: "social commerce",
    domain: "design-system",
  });
  assert.equal(result.matches.color[0].Primary, "#7C3AED");
  assert.equal(result.matches.reasoning[0].Anti_Patterns, "Muddy palette");
  assert.equal(result.skill.revision, "b".repeat(40));
  offline = true;
  assert.deepEqual(
    (
      await searchDesignPatterns(library, snapshot, {
        id: skill.id,
        query: "social commerce",
        domain: "design-system",
      })
    ).matches,
    result.matches,
  );
  const none = await searchDesignPatterns(library, snapshot, {
    id: skill.id,
    query: "xyzunmatched",
    domain: "color",
  });
  assert.deepEqual(none.matches.color, []);
  assert.ok(none.warnings.length);
  await assert.rejects(
    searchDesignPatterns(library, snapshot, {
      id: skill.id,
      query: "social",
      domain: "../../secret",
    }),
  );
});
