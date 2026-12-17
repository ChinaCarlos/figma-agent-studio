import { skillIntent } from "./skill-intent.js";
import type { Run } from "../../shared/src/index.js";
import type { SkillStage, SkillInfo } from "../../shared/src/skills.js";
import type { SkillLibrary, SkillSession } from "./skills.js";
import type { SkillRegistry } from "./skill-registry.js";

type Entry = Omit<SkillInfo, "cached">;
const ref = ({ id, name }: Entry) => ({ id, name });
function clashes(a: Entry, b: Entry) {
  return (
    a.id !== b.id &&
    (a.name.toLowerCase() === b.name.toLowerCase() ||
      [a, b].some((item, i) =>
        item.hints?.conflicts?.some(
          (name) => name.toLowerCase() === (i ? a : b).name.toLowerCase(),
        ),
      ))
  );
}

// Resolve instructions as data. No dependency can install a source, execute
// code, grant access to tools, or cause a body to be read implicitly.
export function resolveSkill(
  registry: SkillRegistry,
  id: string,
  readIds: string[] = [],
) {
  const entry = registry.byId.get(id);
  if (!entry) throw Error("Unknown skill in this snapshot");
  const loaded = readIds.flatMap((id) => registry.byId.get(id) ?? []);
  const ordered: Entry[] = [];
  const visiting = new Set<string>();
  const problems = new Set<string>();
  let budget = 24;
  function visit(current: Entry) {
    if (ordered.includes(current)) return;
    if (visiting.has(current.id)) {
      problems.add("cycle: " + current.name);
      return;
    }
    if (--budget < 0) {
      problems.add("dependency limit");
      return;
    }
    visiting.add(current.id);
    for (const name of current.hints?.requires ?? []) {
      const required = registry.preferred(name);
      if (required) visit(required);
      else problems.add("missing: " + name);
    }
    visiting.delete(current.id);
    for (const other of [...loaded, ...ordered])
      if (clashes(current, other)) problems.add("conflict: " + other.name);
    ordered.push(current);
  }
  visit(entry);
  const optional = (names: string[] = []) =>
    names
      .map((name) => registry.preferred(name))
      .filter(
        (item): item is Entry =>
          !!item &&
          !ordered.includes(item) &&
          !loaded.includes(item) &&
          !loaded.some((old) => clashes(item, old)),
      );
  return {
    available: problems.size === 0,
    issues: [...problems].slice(0, 6),
    prerequisites: ordered
      .filter((item) => item !== entry && !loaded.includes(item))
      .map(ref),
    supplements: optional(entry.hints?.recommends)
      .filter((item) => !ordered.some((old) => clashes(item, old)))
      .slice(0, 3)
      .map(ref),
    alternatives: problems.size
      ? optional(entry.hints?.fallback).slice(0, 3).map(ref)
      : [],
  };
}
export const readSkills = (run?: Run) => [
  ...new Set<string>(
    run?.events.flatMap((event) =>
      event.kind === "skill.loaded" && event.data.primary !== false
        ? [event.data.id]
        : [],
    ) ?? [],
  ),
];

type Candidate = Pick<SkillInfo, "name" | "id"> & {
  revision: string;
  summary: string;
  local: boolean;
  requires?: string[];
  fallbackFor?: string;
};
export function selectCandidates(
  registry: SkillRegistry,
  matches: Entry[],
  readIds: string[],
  limit: number,
  stage?: SkillStage,
) {
  const selected: Candidate[] = [];
  const used = [...readIds];
  function include(item: Entry, fallbackFor?: string) {
    if (
      selected.length >= limit ||
      used.includes(item.id) ||
      (stage &&
        item.hints?.stages?.length &&
        !item.hints.stages.includes(stage))
    )
      return;
    const guidance = resolveSkill(registry, item.id, used);
    if (!guidance.available) {
      if (!fallbackFor)
        for (const alt of guidance.alternatives) {
          const before = selected.length;
          include(registry.byId.get(alt.id)!, item.name);
          if (selected.length > before) break;
        }
      return;
    }
    selected.push({
      ...ref(item),
      revision: item.revision.slice(0, 10),
      local: item.repository.startsWith("local:"),
      summary: item.description.slice(0, 160),
      ...(fallbackFor ? { fallbackFor } : {}),
      ...(guidance.prerequisites.length
        ? { requires: guidance.prerequisites.map((p) => p.name) }
        : {}),
    });
    used.push(item.id, ...guidance.prerequisites.map((p) => p.id));
  }
  for (const match of matches) include(match);
  return selected;
}
export async function prepareDesignWorkflow(
  library: SkillLibrary,
  snapshot: SkillSession,
  request: string,
  isActive = () => true,
) {
  const check = () => {
    if (!isActive()) throw Error("Task no longer active");
  };
  check();
  const warnings: string[] = [];
  let candidates: Candidate[] = [];
  try {
    const result = await library.search(
      snapshot,
      request.slice(0, 2000),
      0,
      24,
    );
    warnings.push(...result.errors);
    if (request.trim())
      candidates = selectCandidates(
        library.registry(snapshot),
        result.skills,
        [],
        6,
      );
  } catch (error) {
    warnings.push(String(error));
  }
  check();
  while (JSON.stringify(candidates).length > 3000) candidates.pop();
  return {
    warnings,
    candidates,
    context: JSON.stringify({
      skillCandidates: candidates,
      incompleteIndex: !!warnings.length,
    }),
  };
}

export async function planSkills(
  library: SkillLibrary,
  snapshot: SkillSession,
  run: Run,
) {
  const project = run.project!;
  const plan = project.plan;
  const stages: SkillStage[] =
    plan?.stages ??
    (project.output === "html"
      ? ["preview", "review"]
      : project.output === "figma"
        ? ["figma", "review"]
        : ["figma", "preview", "review"]);
  const intent = skillIntent(run.prompt);
  const query = [
    run.prompt.slice(0, 500),
    plan?.scene,
    project.title,
    ...(plan?.modules ?? []),
  ]
    .filter(Boolean)
    .join(" ");
  const registry = library.registry(snapshot);
  const catalog = new Map<string, Candidate>();
  const proposals = [];
  const known = readSkills(run);
  const shortlisted: string[] = [];
  for (const stage of stages) {
    if (
      (intent.dataOnly && stage !== "preview") ||
      (intent.localEdit &&
        stage === "review" &&
        !/评审|审查|audit|critique/i.test(run.prompt))
    ) {
      proposals.push({ stage, candidates: [] as Candidate[] });
      continue;
    }
    const result = await library.search(snapshot, query, 0, 18, stage);
    const relevant = result.skills.filter(
      (s) =>
        s.score > 0 &&
        (stage !== "preview" ||
          s.hints?.stages?.includes(stage) ||
          /html|preview|interactive/i.test(s.name)) &&
        (stage !== "figma" ||
          s.hints?.stages?.includes(stage) ||
          /figma|canvas|native/i.test(s.name) ||
          s.repository.startsWith("local:")) &&
        (!intent.localEdit ||
          intent.flow ||
          !/annotation|diagram/i.test(s.name)),
    );
    const focused = await library.search(snapshot, "", 0, 18, stage);
    // Prefer specialists during review. For preview, prefer the two
    // product-specific matches over a generic web method when available.
    const specialists = focused.skills.filter(
      (s) =>
        !s.hints?.match?.length &&
        s.score >= 12 &&
        (stage !== "review" || /review|critique|audit/i.test(s.name)) &&
        (stage !== "preview" || /preview|html/i.test(s.name)) &&
        !intent.dataOnly &&
        (!s.hints?.stages || s.hints.stages.includes(stage)) &&
        !/\b(?:admin|op|app|h5|android|ios)\b/i.test(s.name) &&
        (!intent.wireframe || !/color|palette|art-direction/i.test(s.name)) &&
        (intent.flow || !/flow|annotation/i.test(s.name)) &&
        (!intent.excluded.has("preview") || !/html|preview/i.test(s.name)) &&
        (!intent.excluded.has("color") || !/color|palette/i.test(s.name)),
    );
    if (intent.dataOnly && stage === "preview" && !relevant.length) {
      proposals.push({ stage, candidates: [] as Candidate[] });
      continue;
    }
    const leading =
      (stage === "review" && !intent.localEdit) ||
      (stage === "visual" &&
        !relevant.some(
          (s) =>
            s.hints?.stages?.includes(stage) ||
            s.repository.startsWith("local:"),
        ))
        ? specialists.slice(0, 1)
        : relevant.slice(0, stage === "preview" ? 2 : 1);
    const candidates = selectCandidates(
      registry,
      [...leading, ...specialists, ...relevant],
      known,
      2,
      stage,
    );
    const compatible = candidates.filter((item) => {
      const result = resolveSkill(registry, item.id, [
        ...known,
        ...shortlisted,
      ]);
      if (!result.available) return false;
      shortlisted.push(item.id, ...result.prerequisites.map((p) => p.id));
      return true;
    });
    proposals.push({ stage, candidates: compatible });
  }
  // Reserve one slot per stage before filling optional second choices.
  for (const index of [0, 1])
    for (const { candidates } of proposals) {
      const item = candidates[index];
      if (item && catalog.size < 8) catalog.set(item.id, item);
    }
  const steps = proposals.map(({ stage, candidates }) => ({
    stage,
    candidates: candidates
      .filter((item) => catalog.has(item.id))
      .map((item) => item.name),
  }));
  return { steps, skills: [...catalog.values()] };
}
