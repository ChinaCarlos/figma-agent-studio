import type { StylePreference } from "../../shared/src/generation.js";
import type { SkillLibrary, SkillSession } from "./skills.js";

// Discovery hints only. Their bodies/references are never preloaded.
const discovery = [
  "ui-art-direction",
  "design-reference-intake",
  "figma-native-ui",
  "wireframe-spec",
  "layout-grid",
  "typography-scale",
  "color-system",
  "icon-system",
  "component-spec",
  "critique-composition",
  "user-flow-diagram",
  "figma-flow-annotations",
  "op-admin-design",
  "interactive-html-preview",
  "op-html-preview",
  "mobile-app-foundation",
];
type Loaded = Awaited<ReturnType<SkillLibrary["read"]>>;

export async function prepareDesignWorkflow(
  library: Pick<SkillLibrary, "search" | "read">,
  snapshot: SkillSession,
  style: StylePreference,
  onLoaded: (skill: Loaded) => void,
  isActive: () => boolean = () => true,
) {
  const check = () => {
    if (!isActive()) throw new Error("Task no longer active");
  };
  check();
  const warnings: string[] = [];
  const loaded: Loaded[] = [];
  const candidates = await Promise.all(
    ["prototype-strategy", ...discovery].map(async (name) => {
      try {
        const result = await library.search(snapshot, name, 0, 50);
        const matches = result.skills.filter((skill) => skill.name === name);
        return (
          matches.find((skill) => skill.repository.startsWith("local:")) ??
          matches[0]
        );
      } catch (error) {
        warnings.push(
          `Skill discovery unavailable (${name}): ${String(error)}`,
        );
        return undefined;
      }
    }),
  );
  check();
  const strategy = candidates[0];
  if (strategy) {
    try {
      const resource = await library.read(snapshot, strategy.id);
      check();
      if (!resource.content || resource.content.length > 12000)
        throw new Error(
          "The routing skill must be text and fit 12,000 characters; use references for optional detail.",
        );
      loaded.push(resource);
      onLoaded(resource);
    } catch (error) {
      check();
      warnings.push(`Routing skill unavailable: ${String(error)}`);
    }
  } else
    warnings.push(
      "prototype-strategy is unavailable; discover relevant methods as needed.",
    );
  check();
  const catalog = candidates
    .slice(1)
    .filter((skill) => skill !== undefined)
    .map(({ id, name, description, repository, revision, path }) => ({
      id,
      name,
      description: description.slice(0, 320),
      repository,
      revision,
      path,
    }));
  return {
    names: loaded.map((skill) => skill.name),
    warnings,
    context: `Optional visual preference, subordinate to the current task: ${style}. Skill policy: on-demand. Only the routing resource below was preloaded; catalog entries are metadata, NOT loaded or applied skills. Use the current user request to choose the task, scope and stage. For a targeted edit, preserve the current visual direction and load only the specialty needed. For a new visual screen, choose one art-direction method, then read construction and review methods when reaching those stages. For wireframes, use structural methods without decorative visual direction. For plan-only work, do not load Figma execution resources unless explaining their implementation is the requested task.
For a project with HTML interactions, discover relevant local product standards first. Then read the relevant OP or general preview skill for the binding stage, if available. For a Figma-only design skip HTML resources. Prefer the exact IDs in this catalog for matching names (explicit local imports take precedence); search_design_skills can discover other skills, including future user-provided brand or app design standards. Read each selected body via read_design_skill before following it; read only stage-relevant references. Do not load this entire catalog, or repeat bodies already present in the conversation at the same revision. A cached download is not proof that a body is in the model context. If a reference is missing after context compaction, reload it. Pin the shared visual contract across stages instead of letting each skill redesign the product. Extensions mentioned by a skill may be absent. Use an extension only when relevant and available in this task. Otherwise continue with the available methods and user references without prompting for installation. Public progress should identify the current stage and why a selected skill helps, not private reasoning. Only report names actually read, with honest source revisions and limitations.
${JSON.stringify({ loadedCount: loaded.length, resources: loaded.map(({ name, id, repository, revision, path, content }) => ({ name, id, repository, revision, path, content })), catalog, warnings })}`,
  };
}
