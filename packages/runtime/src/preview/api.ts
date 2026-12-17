import { auditDesign } from "../quality.js";
import { inspectStyles, settingsOf } from "../design-system.js";
import {
  componentRoles,
  patchSchema,
  contractTools,
  roleStyle,
} from "../../../shared/src/design-system.js";
import { checkCanvas } from "./routing.js";
import {
  previewReport,
  assessBindings,
  screenNames,
} from "../../../shared/src/preview-report.js";
import { z } from "zod/v3";
import {
  makeSpec,
  previewPatch,
  previewTools,
  type PreviewSettings,
  type PreviewSnapshot,
  type PreviewSource,
} from "../../../shared/src/preview.js";
import { type Run, type Session } from "../../../shared/src/index.js";
import { chooseProject, projectCatalog, hasCanvasWrite } from "./routing.js";
import { PreviewManager } from "./manager.js";
export const previewCommand = z
  .object({
    action: z.enum([
      "start",
      "stop",
      "stopAll",
      "port",
      "read",
      "patch",
      "restore",
      "reset",
      "remove",
      "sync",
      "export",
    ]),
    sessionId: z.string().optional(),
    projectId: z.string().optional(),
    instance: z.string().optional(),
    version: z.number().int().optional(),
    base: z.number().int().optional(),
    patch: previewPatch.optional(),
    port: z.number().int().min(1024).max(65535).optional(),
  })
  .strict();

export const previewCall = z.object({
  tool: z.string().refine((t) => previewTools.includes(t)),
  input: previewPatch.extend({ base: z.number().int().optional() }).default({}),
});

export function previewPrompt(
  prefs: PreviewSettings & { only: boolean },
  pinned = false,
  readOnly = false,
) {
  return `LIVE PREVIEW requested. Choose scene=op, h5 or app-h5 from the current design and task. Preserve the existing scene for partial edits. ${prefs.only ? "Edit the existing HTML preview only. Do not change Figma." : pinned ? "Use inspect_preview_source and read_preview_source for the pinned Section or frames. A selection may come from any conversation. Prefer the returned keys over read_design. Study relevant screenshots when supported. Reuse actual colors, fonts, content, layout and navigation. Do not change Figma." : readOnly ? "Use the existing managed design read-only. Never change Figma." : "Finish the managed Figma design first. Then use the Studio preview tools."}
Call get_preview_status first. ${prefs.only ? "Read the saved project with read_preview. Never call source or canvas tools." : pinned ? "Use inspect_preview_source then read_preview_source. Work only with the pinned keys and never call apply_design or read_design." : "Read the completed Studio design before binding."} If project is null, skip read_preview and sync_preview_from_figma. Otherwise call read_preview and keep project.version for the update.
Provide concise public progress updates during the same conversation for the design, binding, validation, and preview result, including what is still missing. Do not reveal private reasoning or invent test results. This must be a working interactive mock application. Before saving, call validate_preview with the complete proposed patch, fix diagnostics, then ${prefs.only ? "call update_preview with base=project.version" : "call " + (pinned ? "create_preview_from_selection" : "create_preview") + " for a new project or update_preview with base=project.version for an existing project"} using the validated patch. Include every visible business control and dialog on every screen. Provide inputs, select options, actions, submit validation, actual data mutations and cancel/back exits. A static picture, decorative hotspots or page switching alone will not pass. For binding, consult applicable project standards using the preview stage recommendations or search_design_skills. Read relevant references only when available. Use the supplied local brand standards. For an OP HTML preview the host loads pinned Ant Design 4 and matching icons with local fallback. Never supply scripts, HTML or CDN URLs. For a supported button icon use the icon property (e.g. SearchOutlined) with a readable label. Use semantic menu, tabs and filters. Bind the actual list and submission actions so the host can simulate loading, success, empty results, failure and retry. For an existing three-panel OP query state gallery bind exactly one button or tap to each real panel root. Set feedbackState to loading, empty and error, with actions navigate, reset and query respectively. Target the same table screen in all three bindings. Supply concise button labels. Never stretch hint text into a CTA or draw duplicate controls. The renderer owns state layout. Verify normal query, no match, retry and all three shortcuts. Do not create static status panels as a substitute for the working flow. Keep overlay transitions in the host and use close for cancellation. Include a known match and no-match query and a failed submit followed by retry in the verification plan. Menu items have label, group, selected and target screen, tabs use target or field and item value to filter rows. For filters specify filters:[{field,label,kind:input|select|range,options?}] mapping to matching row fields. Include matching mock dates, tab names, status values and IDs. Avoid a second search inside the table when a filters region exists. Map repeated OP rows as a table with explicit operations filter,add,edit,delete,batch,toggle. Bind field to the toggle's boolean column. For generated IDs use columns with editable:false and autoIncrement:true. Set defaultValue for initial statuses or other system values. Supply createTarget/editTarget/removeTarget for designed overlay forms. Use kind=overlay for dialogs. For OP table removal, when the overlay has a single panel root, bind that panel once with kind=confirmation, label containing {count}, message describing impact, optional note, okText, field (row ID) and nameField (row name). This built-in control handles cancel and confirmRemove itself. Do not bind its descendants or hard-code names and counts. Use kind=identity for record summaries inside OP forms with field and nameField. For other custom overlays bind the individual controls. Use real control kinds for textarea, autocomplete, multiple, datetime, time, range, slider, alert, tag, badge, progress, tooltip, popover, popconfirm, collapse and dropdown. Supply options for choices and message for explanatory content. Use disabled for read-only fields. Do not substitute a static label for an interaction. Bind input/select/date fields to column keys, save and confirmRemove to commit the pending row or selected rows, close to cancel. Otherwise the renderer supplies standard working dialogs. H5: use rewardAmount for claim credits, cost for draw, purchase or exchange debits. Supply transactionId to share uses across screens, stock and limit for per-session caps. Bind counters with matching transactionId, field=stock (repeat starting stock) or uses. Use list field=wins for records. For confirmation navigate to an overlay and bind the transaction only to confirm, counter with field wins, list, modal exits and failure cases. Use only real screen/node keys. Supply only declarative bindings, never code. Each controls entry references screen and bare node key. Bind tap for a styled clickable frame, button for an Ant button, input/number/select/switch to field names, query to filter, table to the data region with columns and supported operations, counter with draw/claim/exchange to simulate rewards. Replace only the intended subtree. For search use a named input field that exists in rows, a query action, and a table or list showing the filtered rows. Bind visible list result counts to a counter with field=filteredRows and a label containing {count}. On mobile use an input role with one placeholder text child and an optional vector icon. Use target screen keys for navigate. Use edits for preview-only visual changes. Supplied arrays replace previous arrays. Provide meaningful fictional rows, rewards and balance when appropriate. No production APIs or external links. Validate and report actual bindings and limitations. Never claim browser interactions were tested by generating a preview.`;
}
export function comparePreview(
  previous: import("../../../shared/src/preview.js").PreviewSpec | undefined,
  next: import("../../../shared/src/preview.js").PreviewSpec,
) {
  const pages = new Map(
    previous?.design.screens.map((s) => [s.key, JSON.stringify(s)]),
  );
  const changedScreens = next.design.screens
    .filter((s) => pages.get(s.key) !== JSON.stringify(s))
    .map((s) => s.key);
  const removedScreens = [...pages.keys()].filter(
    (k) => !next.design.screens.some((s) => s.key === k),
  );
  return {
    changedScreens,
    removedScreens,
    unchanged: !!previous && JSON.stringify(previous) === JSON.stringify(next),
  };
}
export function createPreviewApi(
  manager: PreviewManager,
  env: {
    session: (id: string) => Session | undefined;
    patch?: (
      s: Session,
      r: Run,
      input: z.infer<typeof patchSchema>,
      dry: boolean,
    ) => Promise<any>;
    prefs: () => PreviewSettings;
    locale: () => string;
    snapshot: (
      session: Session,
      run?: Run,
      previous?: PreviewSource,
    ) => Promise<PreviewSnapshot>;
    valid: (run: Run) => boolean;
    event: (s: Session, r: Run, kind: string, data: any) => void;
  },
) {
  async function capture(
    id: string,
    s: Session,
    prefs: PreviewSettings,
    run?: Run,
    patch: z.infer<typeof previewPatch> = {},
    force = false,
  ) {
    const old = manager.current(id) ? manager.get(id) : undefined;
    const source =
      !old || force ? await env.snapshot(s, run, old?.source) : old;
    const sameSource =
      JSON.stringify(source.source?.nodeIds) ===
      JSON.stringify(old?.source?.nodeIds);
    const spec = makeSpec(
      source,
      prefs,
      env.locale(),
      patch,
      sameSource ? old : undefined,
    );
    const contract = run && manager.systems.current(run);
    if (
      run?.project?.source === "saved" &&
      old &&
      !run.events.some((e) => e.kind === "design.draft")
    ) {
      spec.system = old.system;
      spec.theme = old.theme;
      return spec;
    }
    if (contract) {
      spec.system = settingsOf(contract);
      if (spec.scene === "op") {
        const {
          accent,
          primary,
          check,
          background,
          accentHover,
          primaryHover,
          primaryActive,
          checkHover,
          checkActive,
        } = contract.tokens;
        spec.theme = {
          accent,
          primary,
          check,
          background,
          accentHover,
          primaryHover,
          primaryActive,
          checkHover,
          checkActive,
        };
      }
    } else if (spec.scene === "op") spec.theme = spec.theme ?? manager.theme();
    return spec;
  }
  async function tool(s: Session, r: Run, raw: unknown) {
    if (r.mode !== "design" || r.status !== "running" || !env.valid(r))
      throw Error("Inactive design scope");
    const request = z
      .object({ tool: z.string(), input: z.unknown() })
      .parse(raw);
    if (request.tool === "begin_design_task") {
      if (r.project)
        throw Error("A project is already bound. Check get_preview_status.");
      const project = chooseProject(s, r, manager, request.input);
      r.project = project;
      const saved = manager.current(project.projectId)
        ? manager.get(project.projectId)
        : undefined;
      const contract = manager.systems.begin(
        s.id,
        r,
        () => saved?.theme ?? manager.theme(),
        saved?.system,
      );
      if (project.output !== "html") r.outputStyle = project.style;
      if (project.output !== "figma")
        r.preview = { ...env.prefs(), only: project.source === "saved" };
      env.event(s, r, "task.planned", { project, preview: r.preview });
      const pinned = project.source === "selection";
      const canvas =
        project.output === "html"
          ? ""
          : pinned
            ? "Inspect the pinned nodes. Only change their properties within the attached scope. Verify with readback before preview."
            : "Use validate_design then apply_design with the latest valid draftId in the bound project. Inspect read_design and screenshots to verify your work. For existing projects read before editing.";
      return {
        designSystem: {
          ...settingsOf(contract),
          direction: contract.direction,
          native: s.target?.designSystemVersion === 1,
        },
        projectId: project.projectId,
        output: project.output,
        source: project.source,
        version: manager.current(project.projectId)?.version,
        workflow: [
          "Use the supplied project design system. Use a relevant loaded skill profile.tokens as a skill layer with the exact skill label via update_design_contract before drawing. Never mix stylistic alternatives. Keep explicit user requirements and existing project conventions. Use title and children for screens. After writing, call inspect_design_styles and review audit.issues. Resolve unintended differences locally, keep intentional overrides and missing evidence explicit. For new visual work establish a direction before rendering. If needed inspect_design_styles, then update_design_contract using only sourced values. Use get_component_specs and assign role, variant and state. Omit literal overrides on token-driven properties. When native=false reopen the latest plugin to use extended drawing features or use legacy fields. Only for native managed Figma writes, use preview_design_changes then apply_design_patch with stable keys for localized changes. Never use these tools for selection, HTML-only or saved sources. For saved data edits keep the existing design. For a selection preview inspect the attached evidence first. Keep unrelated manual edits. For a new multi-page UI inspect one representative screen before continuing.",
          canvas,
          r.preview
            ? previewPrompt(r.preview, pinned, project.output === "html")
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      };
    }
    if (contractTools.includes(request.tool)) {
      const p = r.project,
        current = manager.systems.current(r);
      if (!p || !current) throw Error("Call begin_design_task first");
      if (request.tool === "get_design_contract")
        return {
          ...current,
          history: manager.systems
            .versions(s.id, p.projectId)
            .map(({ revision, changed }) => ({ revision, changed })),
        };
      if (request.tool === "get_component_specs")
        return {
          tokens: current.tokens,
          roles: Object.fromEntries(
            componentRoles.options.map((role) => [
              role,
              roleStyle(role, current.tokens),
            ]),
          ),
        };
      if (request.tool === "update_design_contract") {
        const next = manager.systems.update(s.id, r, request.input);
        env.event(s, r, "design.draft", {
          revision: next.revision,
          changed: next.changed,
          conflicts: next.conflicts,
        });
        return next;
      }
      if (request.tool === "inspect_design_styles") {
        const prev = manager.current(p.projectId)
          ? manager.get(p.projectId)
          : undefined;
        if (p.source !== "saved") checkCanvas(r, false);
        const snapshot =
          p.source === "saved"
            ? prev
            : await env.snapshot(
                { ...s, designId: p.designId },
                r,
                prev?.source,
              );
        if (!snapshot || !env.valid(r)) throw Error("No design evidence");
        const audit = auditDesign(
          snapshot.design,
          current,
          r,
          p.source === "saved" ? "preview" : "canvas",
          snapshot.explicitStyles,
        );
        env.event(s, r, "design.audit", audit);
        return {
          audit,
          source: p.source === "saved" ? "saved" : "figma",
          styles: inspectStyles(snapshot.design),
        };
      }
      const dry = request.tool === "preview_design_changes";
      checkCanvas(r, !dry);
      if (
        p.source === "selection" ||
        r.selectionReferences?.length ||
        !env.patch
      )
        throw Error("Requires a managed design");
      const patch = patchSchema.parse(request.input);
      if (patch.base !== current.revision)
        throw Error("Read the current design revision");
      const result = await env.patch(s, r, patch, dry);
      if (!env.valid(r)) throw Error("Task ended");
      if (!dry) {
        env.event(s, r, "canvas", { tool: request.tool, result });
        manager.systems.commit(s.id, r);
        env.event(s, r, "design.applied", current);
      }
      return result;
    }
    const { tool, input } = previewCall.parse(raw);
    const id = r.project?.projectId ?? s.id;
    const meta = manager.current(id);
    if (tool === "get_preview_status")
      return {
        projects: projectCatalog(s, manager).map(
          ({ designId, ...item }) => item,
        ),
        selected: r.project && {
          projectId: id,
          output: r.project.output,
          source: r.project.source,
        },
        project: r.project ? (meta ?? null) : null,
        active:
          !!r.project &&
          manager.view().services.some((i) => i.projectId === id),
      };
    const prefs = r.preview;
    if (!prefs || !r.project)
      throw Error(
        "Choose an HTML deliverable with begin_design_task before using preview tools.",
      );
    const bound = { ...s, designId: r.project.designId };
    if (
      r.project?.output === "figma_and_html" &&
      !hasCanvasWrite(r) &&
      tool !== "read_preview"
    )
      throw Error(
        "Write and verify the requested design before binding its preview.",
      );
    if (prefs.only && (!meta || tool === "sync_preview_from_figma"))
      throw Error(
        "Preview-only tasks require an existing preview and cannot access Figma",
      );
    const pinned = r.project.source === "selection";
    if (tool === "inspect_preview_source" || tool === "read_preview_source") {
      if (prefs.only) throw Error("Preview-only tasks cannot access Figma");
      const source = await env.snapshot(
        bound,
        r,
        meta ? manager.get(id).source : undefined,
      );
      if (!env.valid(r)) throw Error("Task ended");
      const screens = source.design.screens.map(
        ({ key, title, width, height, kind }) => ({
          key,
          title,
          width,
          height,
          kind,
        }),
      );
      const kind = source.source?.kind ?? "studio";
      env.event(s, r, "preview.step", {
        stage: "source",
        tool,
        titles: screenNames(source.design.screens),
        screens: screens.length,
        kind,
      });
      return tool === "inspect_preview_source"
        ? { kind, screens, title: source.design.title, project: meta ?? null }
        : { kind, design: source.design, ids: source.ids };
    }
    if (tool === "read_preview") {
      if (!meta)
        return {
          project: null,
          exists: false,
          next: pinned ? "create_preview_from_selection" : "create_preview",
        };
      const { images, ...data } = manager.get(id);
      return { project: meta, ...data };
    }
    if (tool === "sync_preview_from_figma" && !meta)
      return {
        project: null,
        synced: false,
        next: pinned ? "create_preview_from_selection" : "create_preview",
      };
    if (tool === "create_preview_from_selection" && !pinned)
      throw Error("Select a Section or Frame for preview");
    if (tool === "create_preview_from_selection" && meta)
      throw Error("Use update_preview");
    if (tool === "create_preview" && pinned)
      throw Error("Use create_preview_from_selection for an attached source");
    if (tool === "create_preview" && meta) throw Error("Use update_preview");
    if (
      !meta &&
      ![
        "create_preview",
        "create_preview_from_selection",
        "validate_preview",
      ].includes(tool)
    )
      throw Error("Use create_preview first");
    const { base, ...patch } = input;
    if (
      ["update_preview", "set_preview_data", "set_preview_scenario"].includes(
        tool,
      ) &&
      base === undefined
    )
      throw Error("Supply the base version from read_preview");
    const force =
      tool === "sync_preview_from_figma" ||
      (!prefs.only &&
        (tool === "update_preview" || tool === "validate_preview"));
    env.event(s, r, "preview.step", { stage: "capture", tool });
    const spec = await capture(id, bound, prefs, r, patch, force);
    if (!env.valid(r)) throw Error("Task ended");
    const system = manager.systems.current(r);
    if (system)
      env.event(
        s,
        r,
        "design.audit",
        auditDesign(spec.design, system, r, "preview", spec.explicitStyles),
      );
    const coverage = assessBindings(
      spec,
      r.project?.plan?.requiredActions,
      r.prompt,
    );
    env.event(s, r, "task.coverage", coverage);
    if (coverage.missing.length)
      throw Error(
        "Missing required HTML actions: " +
          coverage.missing.join(", ") +
          ". Bind these controls and validate again.",
      );
    if (env.valid(r))
      env.event(s, r, "preview.step", {
        stage: "valid",
        tool,
        report: previewReport(spec),
        screens: spec.design.screens.length,
        controls: spec.controls.length,
        rows: spec.rows.length,
      });
    if (!env.valid(r)) throw Error("Task ended");
    if (tool === "validate_preview")
      return {
        valid: true,
        coverage,
        controls: spec.controls.length,
        report: previewReport(spec),
      };
    if (
      r.project.output === "figma_and_html" &&
      r.events.some((e) => e.kind === "design.draft") &&
      !r.events.some(
        (e) =>
          e.kind === "design.applied" &&
          e.data.revision === spec.system?.revision,
      )
    )
      throw Error(
        "Apply the changed design contract to Figma before saving the preview",
      );
    const prior = meta ? manager.get(id) : undefined;
    const delta = comparePreview(prior, spec);
    if (base !== undefined && base !== (meta?.version ?? 0))
      throw Error("Preview changed. Reload and retry.");
    const project =
      meta && delta.unchanged
        ? meta
        : manager.save(id, spec, r.id, base ?? meta?.version ?? 0, {
            sessionId: s.id,
            designId: bound.designId,
          });
    if (
      spec.system &&
      (r.project.source !== "saved" ||
        r.events.some((e) => e.kind === "design.draft"))
    ) {
      manager.systems.commit(s.id, r);
      if (
        !r.events.some(
          (e) =>
            e.kind === "design.applied" &&
            e.data.revision === spec.system?.revision,
        )
      )
        env.event(s, r, "design.applied", manager.systems.current(r));
    }
    env.event(s, r, "preview.saved", {
      version: project.version,
      tool,
      changed: spec.design.screens
        .filter((p) => delta.changedScreens.includes(p.key))
        .map((p) => p.title.slice(0, 72)),
      removed: prior?.design.screens
        .filter((p) => delta.removedScreens.includes(p.key))
        .map((p) => p.title.slice(0, 72)),
      unchanged: delta.unchanged,
      controls: spec.controls.length,
      rows: spec.rows.length,
    });
    return { ...project, ...delta, coverage };
  }
  async function complete(s: Session, r: Run) {
    if (!r.preview || !r.project || !env.valid(r)) return;
    const id = r.project.projectId;
    if (!r.events.some((e) => e.kind === "preview.saved"))
      throw Error("助手未保存交互预览，请重新生成。");
    if (!env.valid(r) || r.events.some((e) => e.kind === "preview.closed"))
      return;
    await manager.start(id);
    if (env.valid(r))
      env.event(s, r, "preview.ready", { openMode: "browser", projectId: id });
  }
  async function ui(raw: unknown) {
    const c = previewCommand.parse(raw);

    if (c.action === "port" && c.port) {
      await manager.check(c.port);
      return true;
    }
    if (c.action === "stopAll") {
      manager.stopAll();
      return true;
    }
    const s = c.sessionId && env.session(c.sessionId);
    if (!s || s.deletedAt || s.deletionPending) throw Error("Unknown session");
    const projects = manager
      .view()
      .projects.filter((p) => p.sessionId === s.id);
    const meta = c.projectId
      ? projects.find((p) => p.projectId === c.projectId)
      : projects.length === 1
        ? projects[0]
        : undefined;
    if (!meta) throw Error("Specify a preview project in this conversation");
    const id = meta.projectId;
    switch (c.action) {
      case "start":
        return manager.start(id);
      case "stop":
        if (!c.instance) throw Error("Missing service id");
        manager.stop(id, c.instance);
        return true;
      case "read":
        return { meta: manager.current(id), spec: manager.get(id, c.version) };
      case "export":
        return manager.frame(manager.get(id));
      case "reset":
        manager.reset(id);
        return true;
    }
    if (s.runs.some((r) => r.status === "running"))
      throw Error("Finish the current task first");
    if (c.action === "remove") {
      manager.remove(id);
      return true;
    }
    if (c.base === undefined) throw Error("Missing base version");
    if (c.action === "restore" && c.version)
      return manager.save(id, manager.get(id, c.version), undefined, c.base);
    if (c.action === "sync" || c.action === "patch") {
      const spec = await capture(
        id,
        { ...s, designId: meta.designId ?? s.designId },
        env.prefs(),
        undefined,
        c.patch,
        c.action === "sync",
      );
      const prior = manager.get(id);
      if (c.base !== manager.current(id)?.version)
        throw Error("Preview changed. Reload and retry.");
      const delta = comparePreview(prior, spec);
      return {
        ...(delta.unchanged
          ? manager.current(id)
          : manager.save(id, spec, undefined, c.base)),
        ...delta,
      };
    }
    throw Error("Invalid preview operation");
  }
  return { ui, tool, complete };
}
