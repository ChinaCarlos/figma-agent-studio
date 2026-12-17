import { prepareWrite, resolveSkillId, drafts } from "./preflight.js";
import { capabilities } from "./capabilities.js";
import { preflightTools } from "../../shared/src/tool-contracts.js";
import { settingsOf } from "./design-system.js";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import {
  uploadsSchema,
  decodeUploads,
  saveUploads,
  taskDirectory,
  attachmentPath,
} from "./attachments.js";
import { historyCommandSchema } from "../../shared/src/history.js";
import { join, resolve, dirname, extname } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { encode, decode } from "msgpackr";
import { z } from "zod/v3";
import { Bridge } from "./bridge.js";
import { SettingsStore } from "./settings.js";
import { ComposerStore, composerSchema } from "./composer.js";
import {
  selectionReferencesSchema,
  selectionReferenceSchema,
  selectionRootIds,
  selectionPrompt,
} from "../../shared/src/selection-context.js";
import { UpdateChecker } from "./updates.js";
import mcpMetadata from "../../mcp/package.json";
import { HistoryStore } from "./history.js";
import { createHandoff } from "./handoff.js";
import { EngineRegistry } from "./engines/registry.js";
import { publicError } from "./engines/common.js";
import type { AgentEngine, ApprovalAnswer } from "./engines/types.js";
import { engineIdSchema, isCustomEngine } from "../../shared/src/engines.js";
import { apiAssistantCommandSchema } from "../../shared/src/api-assistants.js";
import { probeApi, readApiModels } from "./engines/api-client.js";
import { instructions, turnInstructions } from "./instructions.js";
import { modelSelectionSchema } from "../../shared/src/models.js";
import { npmMcpServer } from "../../shared/src/mcp-installation.js";
import { advanceTask } from "./task-lifecycle.js";
import {
  planSkills,
  readSkills,
  resolveSkill,
  prepareDesignWorkflow,
} from "./design-workflow.js";
import { searchDesignPatterns } from "./design-patterns.js";
import { SkillLibrary, type SkillSession } from "./skills.js";
import { PRODUCT_VERSION } from "../../shared/src/product.js";
import { skillCommandSchema, skillSearch } from "../../shared/src/skills.js";
import { MANAGED_NODE_EDIT_TOOLS } from "../../shared/src/design-edits.js";
import {
  designSchema,
  READ_TOOLS,
  PROTOCOL_VERSION,
  type Session,
  type Run,
  type Target,
  type StudioState,
  type CodexStatus,
} from "../../shared/src/index.js";

let root = resolve(import.meta.dirname);
while (!existsSync(join(root, "bridge.config.json"))) {
  const parent = dirname(root);
  if (parent === root) throw new Error("Project configuration not found");
  root = parent;
}
const config = JSON.parse(
  readFileSync(join(root, "bridge.config.json"), "utf8"),
);
import {
  checkCanvas,
  hasCanvasWrite,
  restrictions,
  taskInstructions,
  taskMode,
} from "./preview/routing.js";
import {
  mergePreferences,
  preferencesPatchSchema,
} from "../../shared/src/settings.js";
import { captureImages, selectionSnapshot } from "./preview/source.js";
import { PreviewManager } from "./preview/manager.js";
import { createPreviewApi } from "./preview/api.js";
const local = join(root, ".local");
if (config.host !== "127.0.0.1")
  throw new Error("The runtime must listen on 127.0.0.1.");
mkdirSync(local, { recursive: true, mode: 0o700 });
const bridge = new Bridge();
const history = new HistoryStore(join(local, "sessions.json"));
const composers = new ComposerStore(join(local, "composer-drafts.json"));
const skillLibrary = new SkillLibrary(join(local, "skills"));
const settings = new SettingsStore(root);
const updates = new UpdateChecker(settings, {
  runtime: PRODUCT_VERSION,
  mcp: mcpMetadata.version,
});
const engineRegistry = new EngineRegistry(
  root,
  local,
  config.runtimePort,
  settings,
);
const sessions = history.sessions;
for (const session of sessions)
  for (const run of session.runs)
    if (run.status === "running") {
      run.status = "interrupted";
      run.error = "本地服务重启，已有画布变更保留。";
    }
const peers = new Map<WebSocket, { target?: Target; ready: boolean }>();
let codex: CodexStatus = { status: "checking" };
async function refreshCodex(force = false) {
  const engines = await engineRegistry.statuses(force);
  codex = engines.find((engine) => engine.id === "codex")!;
  broadcast({ type: "codex.status", codex });
  broadcast({ type: "engines.status", engines });
  return codex;
}
const scopes = new Map<
  string,
  { session: Session; run: Run; skills: SkillSession }
>();
const approvals = new Map<
  string,
  { resolve: (answer: ApprovalAnswer) => void }
>();
let active:
  | {
      session: Session;
      run: Run;
      agent: AgentEngine;
      finishing?: boolean;
      token: string;
    }
  | undefined;
const previews = new PreviewManager(
  root,
  () => settings.read("preferences").preview,
  [config.runtimePort, config.uiPort, config.docsPort],
  () => broadcast({ type: "preview.state", previews: previews.view() }),
  (id) => active?.session.id === id,
);
for (const s of sessions) {
  if (s.deletedAt) continue;
  const ids = new Set([s.id]);
  for (const run of s.runs) if (run.project) ids.add(run.project.projectId);
  for (const id of ids) previews.recover(id);
}
const previewApi = createPreviewApi(previews, {
  session: (id) => sessions.find((s) => s.id === id),
  prefs: () => settings.read("preferences").preview,
  locale: () => settings.read("preferences").language,
  valid: (r) => active?.run === r && !active.finishing,
  event,
  patch: async (s, r, input, dry) => {
    const target = await resolveTaskTarget(s, r);
    if (!target?.designSystemVersion)
      throw Error("Reopen the updated Figma plugin to patch a managed design");
    if (active?.run !== r || active.finishing) throw Error("Task ended");
    return bridge.request(
      target,
      "studio.patch",
      [],
      {
        designId: r.project!.designId,
        input,
        dry,
        system: settingsOf(previews.systems.current(r)!),
      },
      r.id,
    );
  },
  snapshot: async (s, r, previous) => {
    if (!s.target) throw Error("No Figma target");
    const target = r
      ? await resolveTaskTarget(s, r)
      : bridge.resolveSessionTarget(s.target);
    const references = r?.selectionReferences ?? [];
    const ids = selectionRootIds(references);
    if (
      references.some(
        (ref) => ref.pageId !== target.pageId || ref.fileKey !== target.fileKey,
      )
    )
      throw Error("Preview source page changed");
    if (ids.length || previous?.nodeIds.length) {
      return selectionSnapshot(
        target,
        ids.length ? ids : previous!.nodeIds,
        (tool, nodes, params) =>
          bridge.request(target, tool, nodes, params, r?.id),
        ids.length ? undefined : previous,
      );
    }
    if (target.previewSnapshotVersion !== 1)
      throw Error("请重新打开新版 Figma 插件后再生成交互预览。");
    const snapshot: import("../../shared/src/preview.js").PreviewSnapshot =
      await bridge.request(
        target,
        "studio.snapshot",
        [],
        { designId: s.designId },
        r?.id,
      );
    const assets = new Map<string, string>();
    for (const screen of snapshot.design.screens) {
      function visit(n: import("../../shared/src/index.js").DesignNode) {
        const key = screen.key + "/" + n.key;
        if (n.imageHash && snapshot.ids?.[key])
          assets.set(key, snapshot.ids[key]);
        n.children?.forEach(visit);
      }
      screen.children.forEach(visit);
    }
    if (assets.size)
      snapshot.images = await captureImages(assets, (tool, nodes, params) =>
        bridge.request(target, tool, nodes, params, r?.id),
      );
    return snapshot;
  },
});
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let reconnectGrace:
  { runId: string; timer: ReturnType<typeof setTimeout> } | undefined;
function adoptReconnectedTarget(target: Target) {
  if (
    !active?.session.target ||
    !reconnectGrace ||
    reconnectGrace.runId !== active.run.id
  )
    return;
  const bound = active.session.target;
  if (bound.fileKey !== target.fileKey || bound.pageId !== target.pageId)
    return;
  active.session.target = target;
  clearTimeout(reconnectGrace.timer);
  reconnectGrace = undefined;
  event(active.session, active.run, "status", {
    message: "Figma 插件已重新连接，继续当前任务。",
  });
}
async function resolveTaskTarget(session: Session, run: Run) {
  const deadline = Date.now() + 8000;
  while (true) {
    try {
      return bridge.resolveSessionTarget(session.target!);
    } catch (error) {
      if (
        reconnectGrace?.runId !== run.id ||
        Date.now() >= deadline ||
        run.status !== "running"
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
}
let serial = Date.now();
function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    history.save();
  }, 150);
}
import { auditDesign } from "./quality.js";
import { assessDelivery } from "./delivery.js";
import { builds } from "./builds.js";
function state(): StudioState {
  return {
    ...history.view(),
    builds: builds(root),
    previews: previews.view(),
    codex,
    engines: engineRegistry.view(),
    settings: settings.snapshot(),
    updates: updates.view(),
    engineSettings: engineRegistry.settings,
    apiAssistants: engineRegistry.apiAssistants.list(),
    mcpInstallation: {
      name: "figma_studio",
      server: npmMcpServer(config.runtimePort, process.platform),
      clients: {
        codex: engineRegistry.binary("codex"),
        "claude-code": engineRegistry.binary("claude-code"),
      },
      shell: process.platform === "win32" ? "powershell" : "posix",
    },
    targets: bridge.list(),
    version: PRODUCT_VERSION,
    activeRunId: active?.run.id,
    skills: [],
    skillLibrary: skillLibrary.view(),
  };
}
function send(ws: WebSocket, data: any) {
  if (ws.readyState === WebSocket.OPEN) ws.send(encode(data));
}
function broadcast(data: any) {
  for (const [ws, peer] of peers) if (peer.ready) send(ws, data);
}
function broadcastState() {
  broadcast({ type: "state", state: state() });
  save();
}
settings.onChange = () =>
  broadcast({ type: "settings.state", settings: settings.snapshot() });
updates.onChange = () =>
  broadcast({ type: "updates.state", updates: updates.view() });
skillLibrary.onChange = () =>
  broadcast({ type: "skills.state", skills: skillLibrary.view() });
function event(session: Session, run: Run, kind: string, data: any) {
  const e = {
    id: ++serial,
    time: new Date().toISOString(),
    runId: run.id,
    kind,
    data,
  };
  run.events.push(e);
  if (run.events.length > 5000) run.events.splice(0, run.events.length - 5000);
  broadcast({ type: "event", sessionId: session.id, event: e });
  const phase = advanceTask(run, kind, data);
  if (phase) event(session, run, "task.phase", { phase });
  save();
}
async function finish(status: Run["status"], message?: string) {
  if (!active || active.finishing) return;
  const current = active;
  if (reconnectGrace?.runId === current.run.id) {
    clearTimeout(reconnectGrace.timer);
    reconnectGrace = undefined;
  }
  current.finishing = true;
  scopes.delete(current.token);
  drafts.clear(current.run.id);
  for (const approval of approvals.values())
    approval.resolve({ accept: false });
  approvals.clear();
  await current.agent.stop().catch(() => {});
  const delivery = assessDelivery({ ...current.run, status });
  if (
    (status === "completed" ||
      (status === "failed" && delivery.reason === "provider")) &&
    delivery.reason
  ) {
    status = "failed";
    message =
      delivery.reason === "provider"
        ? "助手返回了套餐、额度或登录限制，请检查当前助手。"
        : "未收到本轮要求的交付结果，请检查连接及任务记录。";
  }
  event(current.session, current.run, "task.delivery", delivery);
  current.run.status = status;
  if (message) current.run.error = message;
  if (active === current) active = undefined;
  event(current.session, current.run, "run.finished", { status, message });
  broadcastState();
}
function tokenOf(req: IncomingMessage) {
  return req.headers.authorization?.replace(/^Bearer /, "") ?? "";
}
function reply(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  data: any,
) {
  const binary = req.headers["content-type"] === "application/msgpack";
  res.writeHead(status, {
    "content-type": binary
      ? "application/msgpack"
      : "application/json; charset=utf-8",
  });
  res.end(binary ? encode(data) : JSON.stringify(data));
}
async function body(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 36 * 1024 * 1024) throw new Error("附件请求超过大小限制。");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  return req.headers["content-type"] === "application/msgpack"
    ? decode(bytes)
    : JSON.parse(bytes.toString() || "{}");
}
const targetSchema = z.object({
  buildId: z.string().max(60).optional(),
  scopedEditsVersion: z.literal(1).optional(),
  selectionContextVersion: z.literal(1).optional(),
  preflightVersion: z.literal(1).optional(),
  designSystemVersion: z.literal(1).optional(),
  previewSnapshotVersion: z.literal(1).optional(),
  previewSelectionVersion: z.literal(1).optional(),
  instanceId: z.string().min(1).max(100),
  fileKey: z.string().max(200),
  fileName: z.string().max(300),
  pageId: z.string().max(100),
  pageName: z.string().max(300),
  selection: z
    .array(z.object({ id: z.string(), name: z.string(), type: z.string() }))
    .max(200),
});
const runSchema = z.object({
  sessionId: z.string().optional(),
  prompt: z.string().trim().max(12000),
  attachments: uploadsSchema,
  references: selectionReferencesSchema,
  mode: z.enum(["design", "plan"]).optional(), // Respect explicit plan scope from older clients.
  instanceId: z.string().optional(),
  modelSelection: modelSelectionSchema.default({}),
  engine: engineIdSchema.optional(),
});
async function startRun(input: z.infer<typeof runSchema>) {
  await refreshCodex();
  if (active) throw new Error("已有任务正在执行，请等待完成或停止当前任务。");
  if (engineRegistry.apiAssistants.busy)
    throw Error("助手配置正在保存或删除，请稍后重试。");
  let session = input.sessionId
    ? sessions.find((s) => s.id === input.sessionId && !s.deletedAt)
    : undefined;
  if (input.sessionId && !session) throw new Error("Session not found");
  if (session?.deletionPending || (session && history.deleting.has(session.id)))
    throw new Error("该对话等待完成删除，请重试删除或新建对话。");
  const engine = input.engine ?? session?.engine ?? "codex";
  if (session && (session.engine ?? "codex") !== engine)
    throw new Error("切换助手需要创建关联对话，不能复用其他 CLI 的会话。");
  const status = engineRegistry.view().find((value) => value.id === engine);
  if (status?.status !== "available" || status.auth === "required")
    throw new Error(
      status?.message || "所选助手尚未就绪，请检查安装和登录状态。",
    );
  const profile = isCustomEngine(engine)
    ? engineRegistry.apiAssistants.find(engine)
    : undefined;
  if (isCustomEngine(engine)) {
    if (!profile) throw Error("自定义助手已被删除，请选择其他助手。");
    if (
      session?.assistantRevision &&
      session.assistantRevision !== profile.revision
    )
      throw Error("助手配置已更新，请新建对话后调用；原对话仍可查看。");
    if (
      input.modelSelection.model &&
      input.modelSelection.model !== profile.model
    )
      throw Error("模型配置已变化，请在输入框选择默认模型。");
  }
  const uploads = decodeUploads(input.attachments);
  if (!input.prompt && !uploads.length)
    throw new Error("请输入消息或添加附件。");
  const limits = restrictions(input.prompt);
  const availablePreview =
    session &&
    previews.view().projects.some((p) => p.sessionId === session!.id);
  const preference = settings.read("preferences").designPreference;
  const hasBridge = bridge.list().length > 0;
  const mode = taskMode({
    planOnly: input.mode === "plan" || limits.plan,
    tools: !profile || !!profile.test?.tools,
    bridge: hasBridge,
    saved: !!availablePreview,
  });
  const target =
    mode === "design" && !limits.noFigma && hasBridge
      ? input.instanceId
        ? bridge.select(undefined, input.instanceId)
        : session?.target
          ? bridge.resolveSessionTarget(session.target)
          : bridge.select()
      : undefined;
  if (
    session?.target &&
    target &&
    (session.target.fileKey !== target.fileKey ||
      session.target.pageId !== target.pageId)
  )
    throw new Error("当前会话绑定了另一个文件或页面，请新建对话。");
  const references = [];
  for (const reference of input.references) {
    if (target) {
      if (target.selectionContextVersion !== 1)
        throw Error("请重开新版 Figma 插件后添加选区。");
      if (
        reference.fileKey !== target.fileKey ||
        reference.pageId !== target.pageId
      )
        throw Error("引用属于其他文件或页面，请切回原页面或移除引用。");
      const fresh = await bridge.request(
        target,
        "capture_selection",
        reference.nodes.map((n) => n.id),
        { preview: false },
      );
      references.push({ ...reference, nodes: fresh.nodes });
    } else references.push(reference);
  }
  // Capture requests may yield while another client starts a run.
  if (active) throw Error("已有任务正在执行，请等待完成或停止当前任务。");
  if (
    session &&
    (session.deletedAt ||
      session.deletionPending ||
      history.deleting.has(session.id))
  )
    throw Error("该对话不可用或正在删除，请新建对话。");
  if (!session) {
    session = {
      id: randomUUID(),
      designId: randomUUID(),
      engine,
      engineName: engineRegistry.name(engine),
      assistantRevision: profile?.revision,
      title: (input.prompt || uploads[0]?.attachment.name || "附件对话").slice(
        0,
        32,
      ),
      createdAt: new Date().toISOString(),
      runs: [],
      target,
    };
  }
  if (target) session.target = target;
  const run: Run = {
    id: randomUUID(),
    prompt: input.prompt,
    engineName: engineRegistry.name(engine),
    engine,
    mode,
    status: "running",
    events: [],
    startedAt: new Date().toISOString(),
  };
  run.attachments = saveUploads(local, session.id, run.id, uploads);
  run.selectionReferences = references;
  if (!sessions.includes(session)) sessions.unshift(session);
  session.runs.push(run);
  const cwd = taskDirectory(local, session.id);
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  const token = randomBytes(24).toString("base64url");
  const skills = skillLibrary.session();
  scopes.set(token, { session, run, skills });
  const agent = engineRegistry.create(engine, {
    root,
    local,
    cwd,
    port: config.runtimePort,
    token,
    skills,
    session,
    run,
    emit: (kind, data) => {
      if (active === current && !current.finishing)
        event(current.session, run, kind, data);
    },
    configured: (selection) => {
      if (active === current && !current.finishing) {
        run.cliModel = selection;
        broadcastState();
      }
    },
    remember: (id, hash) => {
      if (active === current && !current.finishing) {
        current.session.threadId = id;
        if (hash) current.session.instructionHash = hash;
        save();
      }
    },
    approve: (method, params) =>
      new Promise((resolve) => {
        if (active !== current || current.finishing) {
          resolve({ accept: false });
          return;
        }
        const key = randomUUID();
        approvals.set(key, { resolve });
        event(current.session, run, "approval", { key, method, params });
      }),
  });
  active = { session, run, agent, token };
  const current = active;
  event(session, run, "status", {
    message: `正在连接 ${engineRegistry.name(engine)}…`,
  });
  broadcastState();
  void (async () => {
    try {
      event(current.session, run, "status", {
        message: "正在准备按需 Skills 目录…",
      });
      const workflow = await prepareDesignWorkflow(
        skillLibrary,
        skills,
        run.prompt,
        () => active === current && !current.finishing,
      );
      if (active !== current || current.finishing) return;
      if (workflow.warnings.length)
        event(current.session, run, "status", {
          message: `部分 Skills 未能加载：${workflow.warnings.join("；")}`,
        });
      event(current.session, run, "skill.recommended", {
        names: workflow.candidates.map((candidate) => candidate.name),
      });
      const developerInstructions = instructions();
      const text = [
        current.session.handoffContext && !current.session.threadId
          ? current.session.handoffContext
          : "",
        input.prompt || "请分析所附材料并帮助我完善设计需求。",
        "Task context: " +
          JSON.stringify({
            mode,
            capabilities: capabilities(run, target),
            designPreference: preference,
            target: target ?? null,
          }),
        turnInstructions(mode, preference),
        workflow.context,
        mode === "design"
          ? taskInstructions(current.session, run, previews)
          : "",
        mode === "plan" && profile && !profile.test?.tools
          ? "This assistant has no verified tool support. Explain the limitation if the requested work requires tools."
          : "",
        !target && !limits.plan && !limits.noFigma
          ? "No canvas is connected. Offer analysis or edit a saved preview when available. Never claim a Figma write."
          : "",
        selectionPrompt(references),
      ]
        .filter(Boolean)
        .join("\n\n");
      await agent.run({
        text,
        instructions: developerInstructions,
        selection: input.modelSelection,
      });
      if (
        active === current &&
        run.project &&
        run.project.output !== "html" &&
        !hasCanvasWrite(run)
      )
        throw Error("本轮未收到 Figma 写入结果，请检查画布连接和任务记录。");
      if (
        active === current &&
        !current.finishing &&
        run.project &&
        !run.selectionReferences?.length &&
        (run.project.source === "new" || run.project.source === "design") &&
        hasCanvasWrite(run)
      ) {
        const latest = [...run.events]
          .reverse()
          .find(
            (e) =>
              e.kind === "canvas" ||
              (e.kind === "design.audit" && e.data.source === "canvas"),
          );
        const system = previews.systems.current(run);
        if (system && latest?.kind === "canvas") {
          try {
            const canvasTarget = await resolveTaskTarget(current.session, run);
            if (active !== current || current.finishing) return;
            const snapshot: import("../../shared/src/preview.js").PreviewSnapshot =
              await bridge.request(
                canvasTarget,
                "studio.snapshot",
                [],
                { designId: run.project.designId },
                run.id,
              );
            if (active !== current || current.finishing) return;
            const audit = auditDesign(
              snapshot.design,
              system,
              run,
              "canvas",
              snapshot.explicitStyles,
            );
            event(current.session, run, "design.audit", audit);
            event(current.session, run, "canvas.checked", {
              tool: "studio.snapshot",
            });
          } catch {
            if (active !== current || current.finishing) return;
            event(current.session, run, "status", {
              message: "画布回读未完成，请核对实际图层。",
            });
          }
        }
      }
      if (active === current && !current.finishing && run.preview) {
        try {
          await previews.exclusive(() =>
            previewApi.complete(current.session, run),
          );
        } catch (error) {
          const prior = [...run.events]
            .reverse()
            .find(
              (e) => e.kind === "preview.step" && e.data.stage !== "capture",
            );
          const message =
            !run.events.some((e) => e.kind === "preview.saved") &&
            prior?.data.stage === "retry"
              ? prior.data.message
              : publicError(error);
          event(current.session, run, "preview.failed", { message });
          await finish("failed");
          return;
        }
      }
      if (active === current) await finish("completed");
    } catch (error) {
      if (active === current) await finish("failed", publicError(error));
    }
  })();
  return { sessionId: session.id, runId: run.id };
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  const allowedOrigins = new Set([
    "null",
    "https://www.figma.com",
    "https://www.figma.com/",
    "https://figma.com",
    `http://127.0.0.1:${config.uiPort}`,
    `http://127.0.0.1:${config.runtimePort}`,
    `http://localhost:${config.runtimePort}`,
    `http://localhost:${config.uiPort}`,
  ]);
  if (origin && !allowedOrigins.has(origin)) {
    reply(req, res, 403, { ok: false, error: "Origin not allowed" });
    return;
  }
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  try {
    const boundTask = scopes.get(tokenOf(req));
    const clientBuild = req.headers["x-studio-build"];
    if (
      boundTask &&
      typeof clientBuild === "string" &&
      !boundTask.run.events.some((e) => e.kind === "mcp.build")
    ) {
      event(boundTask.session, boundTask.run, "mcp.build", {
        id: clientBuild.slice(0, 60),
      });
    }
    if (path === "/capabilities" && req.method === "POST") {
      if (req.headers.authorization && !boundTask)
        throw Error("Task scope has expired");
      const { fileKey } = z
        .object({ fileKey: z.string().optional() })
        .parse(await body(req));
      let target: Target | undefined;
      try {
        target = boundTask
          ? boundTask.session.target
            ? bridge.resolveSessionTarget(boundTask.session.target)
            : undefined
          : bridge.select(fileKey);
      } catch {}
      reply(req, res, 200, {
        ok: true,
        data: {
          ...capabilities(boundTask?.run, target),
          skillsEnabled: (
            boundTask?.skills ?? skillLibrary.session()
          ).sources.filter((x) => x.index).length,
        },
      });
      return;
    }
    if (path === "/preview" && req.method === "POST") {
      const scope = scopes.get(tokenOf(req));
      if (
        !scope ||
        scope.run.mode !== "design" ||
        scope.run.status !== "running"
      )
        throw Error("Inactive preview scope");
      const raw = await body(req);
      const result = await previews
        .exclusive(() => previewApi.tool(scope.session, scope.run, raw))
        .catch((error) => {
          if (
            active?.run === scope.run &&
            scope.run.preview &&
            raw?.tool !== "begin_design_task" &&
            raw?.tool !== "get_preview_status"
          )
            event(scope.session, scope.run, "preview.step", {
              stage: "retry",
              tool: typeof raw?.tool === "string" ? raw.tool : undefined,
              message: publicError(error),
            });
          throw error;
        });
      if (raw.tool === "begin_design_task" && scope.run.project) {
        // A recommendation failure must never invalidate a successfully bound project.
        let recommendations;
        try {
          recommendations = await planSkills(
            skillLibrary,
            scope.skills,
            scope.run,
          );
        } catch {
          recommendations = { steps: [], skills: [], unavailable: true };
        }
        if (!scopes.has(tokenOf(req))) throw Error("Task ended");
        event(scope.session, scope.run, "task.stages", {
          steps: recommendations.steps,
        });
        reply(req, res, 200, {
          ok: true,
          data: {
            ...result,
            recommendations,
            capabilities: capabilities(scope.run, scope.session.target),
          },
        });
        return;
      }
      reply(req, res, 200, { ok: true, data: result });
      return;
    }
    if (path === "/health") {
      await refreshCodex();
      reply(req, res, 200, {
        ok: true,
        service: "figma-agent-studio",
        protocol: PROTOCOL_VERSION,
        version: PRODUCT_VERSION,
        codex,
      });
      return;
    }
    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "Referrer-Policy": "no-referrer",
      });
      res.end(readFileSync(join(root, "dist/plugin/index.html")));
      return;
    }
    if (
      ["/skills/search", "/skills/read", "/skills/patterns"].includes(path) &&
      req.method === "POST"
    ) {
      const scope = scopes.get(tokenOf(req));
      if (req.headers.authorization && !scope) {
        reply(req, res, 401, { ok: false, error: "Task scope has expired" });
        return;
      }
      const snapshot = scope?.skills ?? skillLibrary.session();
      let data;
      if (path === "/skills/patterns") {
        data = await searchDesignPatterns(
          skillLibrary,
          snapshot,
          await body(req),
        );
        if (scope && scopes.has(tokenOf(req)))
          event(scope.session, scope.run, "skill.patterns", {
            query: data.query,
            domain: data.domain,
            ...data.skill,
            warnings: data.warnings,
          });
      } else if (path === "/skills/search") {
        const input = skillSearch.parse(await body(req));
        const result = await skillLibrary.search(
          snapshot,
          input.query,
          input.offset,
          input.limit,
          input.stage,
        );
        const registry = skillLibrary.registry(snapshot);
        const loaded = readSkills(scope?.run);
        data = {
          ...result,
          skills: result.skills.map((skill) => ({
            ...skill,
            description: skill.description.slice(0, 350),
            guidance: resolveSkill(registry, skill.id, loaded),
          })),
        };
        if (scope && scopes.has(tokenOf(req)))
          event(scope.session, scope.run, "skill.search", {
            stage: input.stage,
            total: result.total,
            names: result.skills.slice(0, 6).map((item) => item.name),
          });
      } else {
        const input = resolveSkillId(
          skillLibrary.registry(snapshot),
          await body(req),
        );
        const resource = await skillLibrary.read(
          snapshot,
          input.id,
          input.path,
        );
        const registry = skillLibrary.registry(snapshot);
        const primary = resource.path === registry.byId.get(input.id)?.path;
        data = {
          ...resource,
          guidance: resolveSkill(registry, input.id, readSkills(scope?.run)),
        };
        if (scope && scopes.has(tokenOf(req)))
          event(scope.session, scope.run, "skill.loaded", {
            ...("profile" in resource && resource.profile
              ? { profile: resource.profile }
              : {}),
            primary,
            id: data.id,
            name: data.name,
            repository: data.repository,
            revision: data.revision,
            path: data.path,
            cacheHit: data.cacheHit,
          });
      }
      reply(req, res, 200, { ok: true, data });
      return;
    }
    if (path === "/rpc" || path === "/files") {
      const token = tokenOf(req);
      const scope = scopes.get(token);
      if (req.headers.authorization && !scope) {
        reply(req, res, 401, { ok: false, error: "Task scope has expired" });
        return;
      }
      if (path === "/files") {
        reply(req, res, 200, {
          ok: true,
          data: scope
            ? scope.session.target
              ? [scope.session.target]
              : []
            : bridge.list(),
        });
        return;
      }
      const rpc = z
        .object({
          tool: z.string().max(100),
          fileKey: z.string().optional(),
          nodeIds: z.array(z.string()).max(500).optional(),
          params: z.record(z.unknown()).optional(),
        })
        .parse(await body(req));
      if (scope) {
        checkCanvas(scope.run, !READ_TOOLS.has(rpc.tool));
        if (!scope.session.target) throw Error("No Figma target");
        if (
          rpc.tool === "read_design" &&
          (!scope.run.project || scope.run.project.source === "selection")
        )
          throw Error(
            "read_design requires a managed project. For pinned sources use read_preview_source or get_node.",
          );
      }
      const target = scope?.session.target
        ? await resolveTaskTarget(scope.session, scope.run)
        : bridge.select(rpc.fileKey);
      // A task may be stopped while waiting for the plugin to reconnect.
      if (
        scope &&
        (scopes.get(token) !== scope || scope.run.status !== "running")
      )
        throw Error("Task scope has expired");
      if (!target) throw new Error("No Figma target");
      if (scope && rpc.fileKey && rpc.fileKey !== target.fileKey)
        throw new Error("File outside task scope");
      if (!scope && active && !READ_TOOLS.has(rpc.tool))
        throw new Error(
          "The design agent is writing; wait before making external edits.",
        );
      const referenceRootIds = selectionRootIds(
        scope?.run.selectionReferences ?? [],
      );
      if (
        scope &&
        referenceRootIds.length &&
        !READ_TOOLS.has(rpc.tool) &&
        !MANAGED_NODE_EDIT_TOOLS.has(rpc.tool) &&
        !["set_selection", "scroll_and_zoom_into_view"].includes(rpc.tool)
      )
        throw Error(
          "本轮已限定选区，请使用节点属性工具局部修改；不能重建、删除或修改其他图层。",
        );
      if (rpc.tool === "studio.patch" || rpc.tool === "studio.validate")
        throw Error("Patch via the scoped design tools");
      let params: Record<string, unknown> = { ...rpc.params };
      const system = scope && previews.systems.current(scope.run);
      const fullDesign =
        rpc.tool === "apply_design" || preflightTools.includes(rpc.tool);
      if (fullDesign && system && target.designSystemVersion)
        params.system = settingsOf(system);
      if (
        fullDesign ||
        ["read_design", "refresh_annotations"].includes(rpc.tool)
      )
        params.designId =
          scope?.run.project?.designId ??
          scope?.session.designId ??
          params.designId ??
          "external-mcp";
      let preflight;
      if (fullDesign) {
        const valid = () =>
          scope
            ? scopes.get(token) === scope &&
              scope.run.status === "running" &&
              system === previews.systems.current(scope.run)
            : !active;
        const { report, commit } = await prepareWrite(
          rpc.tool,
          params,
          target,
          scope?.run,
          system,
          (tool, p) => bridge.request(target, tool, [], p, scope?.run.id),
          valid,
        );
        if (!valid()) throw Error("Task scope or revision changed");
        if (scope) {
          const { draftId, audit, ...summary } = report;
          event(scope.session, scope.run, "design.preflight", {
            ...summary,
            tool: rpc.tool,
          });
        }
        if (!commit) {
          reply(req, res, 200, { ok: true, data: report });
          return;
        }
        preflight = report;
        params = commit;
      }
      let data = await bridge.request(
        target,
        rpc.tool,
        rpc.nodeIds,
        params,
        scope?.run.id,
        scope && MANAGED_NODE_EDIT_TOOLS.has(rpc.tool)
          ? {
              designId: scope.run.project?.designId ?? scope.session.designId,
              ...(referenceRootIds.length ? { referenceRootIds } : {}),
            }
          : undefined,
      );
      if (
        scope &&
        scopes.has(token) &&
        scope.run.project &&
        ["read_design", "get_screenshot", "get_node"].includes(rpc.tool) &&
        hasCanvasWrite(scope.run)
      )
        event(scope.session, scope.run, "canvas.checked", { tool: rpc.tool });
      if (scope && scopes.has(token) && rpc.tool === "apply_design" && system) {
        previews.systems.commit(scope.session.id, scope.run);
        event(scope.session, scope.run, "design.applied", system);
        const parsed = designSchema.safeParse(params.design);
        if (parsed.success) {
          const audit = auditDesign(parsed.data, system, scope.run, "spec");
          event(scope.session, scope.run, "design.audit", audit);
          data = { ...data, audit };
        }
      }
      if (scope && scopes.has(token) && !READ_TOOLS.has(rpc.tool))
        event(scope.session, scope.run, "canvas", {
          tool: rpc.tool,
          result:
            rpc.tool === "apply_design" || rpc.tool === "refresh_annotations"
              ? data
              : { summary: "Figma 已执行并返回结果" },
        });
      reply(req, res, 200, {
        ok: true,
        data: preflight ? { ...data, preflight } : data,
      });
      return;
    }
    // Internal task credentials are valid only on the scoped MCP endpoints.
    if (req.headers.authorization) {
      reply(req, res, 403, {
        ok: false,
        error: "Task credentials cannot control the runtime UI.",
      });
      return;
    }
    if (path === "/api/preview" && req.method === "POST") {
      if (!req.headers["content-type"]?.startsWith("application/json"))
        throw Error("Expected JSON request");
      const raw = await body(req);
      const data = await previews.exclusive(async () => {
        const current = active;
        const result = await previewApi.ui(raw);
        if (
          current?.run.preview &&
          (raw.action === "stopAll" ||
            (raw.action === "stop" &&
              raw.sessionId === current.session.id &&
              (!raw.projectId ||
                raw.projectId === current.run.project?.projectId)))
        )
          event(current.session, current.run, "preview.closed", {});
        return result;
      });
      reply(req, res, 200, { ok: true, data });
      return;
    }
    if (
      path === "/api/composer" &&
      ["GET", "POST"].includes(req.method ?? "")
    ) {
      const query = new URL(req.url!, "http://localhost").searchParams;
      const context = z
        .object({
          fileKey: z.string().min(1).max(200),
          pageId: z.string().min(1).max(100),
        })
        .parse(Object.fromEntries(query));
      const key = composers.key(context.fileKey, context.pageId);
      let draft = composers.read(key);
      if (req.method === "POST") {
        const input = z
          .object({
            revision: z.number().int().nonnegative(),
            draft: composerSchema,
          })
          .parse(await body(req));
        if (
          input.draft.sessionId &&
          !sessions.some(
            (s) =>
              s.id === input.draft.sessionId &&
              !s.deletedAt &&
              !s.deletionPending &&
              (!s.target ||
                (s.target.fileKey === context.fileKey &&
                  s.target.pageId === context.pageId)),
          )
        )
          throw Error("该对话不可用或属于其他页面，请新建对话。");
        // Re-read after awaiting the request body. Another window may have written it.
        const latest = composers.read(key);
        if (input.revision !== latest.revision) {
          reply(req, res, 409, { ok: false, error: "DRAFT_CONFLICT" });
          return;
        }
        draft = composers.write(key, input.revision, input.draft);
      } else if (!draft.revision) {
        draft.sessionId =
          sessions.find(
            (s) =>
              !s.deletedAt &&
              !s.deletionPending &&
              s.target?.fileKey === context.fileKey &&
              s.target.pageId === context.pageId,
          )?.id ?? null;
      }
      reply(req, res, 200, { ok: true, data: draft });
      return;
    }
    if (path === "/api/selection/capture" && req.method === "POST") {
      const input = z
        .object({
          instanceId: z.string(),
          pageId: z.string(),
          id: z.string().min(1).max(100),
          nodeIds: z.array(z.string()).max(32).optional(),
        })
        .parse(await body(req));
      const target = bridge.select(undefined, input.instanceId);
      if (target.pageId !== input.pageId)
        throw Error("引用属于其他页面，请切回原页面。");
      if (target.selectionContextVersion !== 1)
        throw Error("请重开新版 Figma 插件后添加选区。");
      const captured = await bridge.request(
        target,
        "capture_selection",
        input.nodeIds,
        {},
      );
      const reference = selectionReferenceSchema.parse({
        ...captured,
        id: input.id,
        fileKey: target.fileKey,
        fileName: target.fileName,
        pageId: target.pageId,
        pageName: target.pageName,
        preview: captured.image
          ? `data:image/png;base64,${Buffer.from(captured.image).toString("base64")}`
          : undefined,
      });
      reply(req, res, 200, { ok: true, data: reference });
      return;
    }
    if (path === "/api/updates" && req.method === "GET") {
      reply(req, res, 200, { ok: true, data: updates.view() });
      return;
    }
    if (path === "/api/updates/check" && req.method === "POST") {
      reply(req, res, 200, { ok: true, data: await updates.check() });
      return;
    }
    if (path === "/api/updates/notice" && req.method === "POST") {
      if (!req.headers["content-type"]?.startsWith("application/json"))
        throw Error("Expected JSON request");
      reply(req, res, 200, {
        ok: true,
        data: updates.remember(await body(req)),
      });
      return;
    }
    if (
      path === "/api/settings" &&
      ["GET", "POST"].includes(req.method ?? "")
    ) {
      if (req.method === "POST") {
        if (!req.headers["content-type"]?.startsWith("application/json"))
          throw Error("Expected JSON request");
        const patch = preferencesPatchSchema.parse(await body(req));
        if (patch.preview)
          await previews.exclusive(async () =>
            previews.configure(
              mergePreferences(settings.read("preferences"), patch).preview,
              () => settings.patch(patch),
            ),
          );
        else settings.patch(patch);
      }
      reply(req, res, 200, { ok: true, data: settings.snapshot() });
      return;
    }
    if (path === "/api/diagnostics" && req.method === "POST") {
      await refreshCodex(true);
      reply(req, res, 200, {
        ok: true,
        data: {
          codex,
          engines: engineRegistry.view(),
          engineSettings: engineRegistry.settings,
        },
      });
      return;
    }
    if (path === "/api/api-assistants" && req.method === "POST") {
      if (!req.headers["content-type"]?.startsWith("application/json"))
        throw Error("Expected JSON request");
      const input = apiAssistantCommandSchema.parse(await body(req));
      if (active && (input.action === "save" || input.action === "delete"))
        throw Error("任务运行中，请先完成或停止任务再修改助手。");
      let result: unknown;
      if (input.action === "save")
        result = await engineRegistry.apiAssistants.save(input.draft);
      else if (input.action === "delete")
        await engineRegistry.apiAssistants.remove(input.id);
      else if (input.action === "test")
        result = await engineRegistry.apiAssistants.probe(
          input.draft,
          probeApi,
        );
      else {
        const { config: profile, apiKey } =
          await engineRegistry.apiAssistants.resolve(input.draft);
        result = await readApiModels(profile, apiKey);
      }
      broadcastState();
      reply(req, res, 200, {
        ok: true,
        data: {
          result,
          apiAssistants: engineRegistry.apiAssistants.list(),
          engines: engineRegistry.view(),
        },
      });
      return;
    }
    if (path === "/api/engines" && req.method === "POST") {
      if (active) throw Error("任务运行中，暂时不能修改 CLI 路径。");
      engineRegistry.configure(await body(req));
      await refreshCodex(true);
      broadcastState();
      reply(req, res, 200, {
        ok: true,
        data: {
          engines: engineRegistry.view(),
          engineSettings: engineRegistry.settings,
        },
      });
      return;
    }
    if (path === "/api/session/handoff" && req.method === "POST") {
      if (active) throw Error("请先完成或停止当前任务。");
      const input = z
        .object({ sessionId: z.string(), engine: engineIdSchema })
        .parse(await body(req));
      const source = sessions.find(
        (s) => s.id === input.sessionId && !s.deletedAt && !s.deletionPending,
      );
      if (!source) throw Error("Session not found");
      if (
        isCustomEngine(input.engine) &&
        !engineRegistry.apiAssistants.find(input.engine)
      )
        throw Error("自定义助手已被删除，请选择其他助手。");
      const next = await createHandoff(
        local,
        source,
        input.engine,
        engineRegistry.name(input.engine),
      );
      next.assistantRevision = engineRegistry.apiAssistants.find(
        input.engine,
      )?.revision;
      sessions.unshift(next);
      broadcastState();
      reply(req, res, 200, {
        ok: true,
        data: { sessionId: next.id, state: state() },
      });
      return;
    }
    if (path === "/api/state") {
      reply(req, res, 200, { ok: true, data: state() });
      return;
    }
    if (
      path === "/api/models" &&
      (req.method === "GET" || req.method === "POST")
    ) {
      await refreshCodex();
      const engine = engineIdSchema.parse(
        new URL(req.url!, "http://127.0.0.1").searchParams.get("engine") ||
          "codex",
      );
      try {
        reply(req, res, 200, {
          ok: true,
          data: await engineRegistry.models(engine, req.method === "POST"),
        });
      } finally {
        broadcast({ type: "engines.status", engines: engineRegistry.view() });
      }
      return;
    }
    if (path === "/api/skills" && req.method === "GET") {
      reply(req, res, 200, { ok: true, data: skillLibrary.view() });
      return;
    }
    if (path === "/api/skills/match" && req.method === "POST") {
      const input = skillSearch.parse(await body(req));
      const snapshot = skillLibrary.session();
      const result = await skillLibrary.search(
        snapshot,
        input.query,
        input.offset,
        input.limit,
        input.stage,
        true,
      );
      reply(req, res, 200, {
        ok: true,
        data: {
          ...result,
          skills: result.skills.map((skill) => ({
            ...skill,
            issues: resolveSkill(skillLibrary.registry(snapshot), skill.id)
              .issues,
          })),
        },
      });
      return;
    }
    if (path === "/api/skills/catalog" && req.method === "GET") {
      const id =
        new URL(req.url!, "http://127.0.0.1").searchParams.get("sourceId") ||
        "";
      reply(req, res, 200, { ok: true, data: skillLibrary.catalog(id) });
      return;
    }
    if (path === "/api/skills" && req.method === "POST") {
      const input = skillCommandSchema.parse(await body(req));
      if (input.action === "upload") {
        await skillLibrary.importFile(input);
      } else if (input.action === "add") {
        const id = skillLibrary.add(input);
        void skillLibrary.refresh(id).catch(() => {});
      } else if (input.action === "index") {
        if (!skillLibrary.view().sources.some((s) => s.id === input.sourceId))
          throw new Error("技能来源不存在。");
        void skillLibrary.refresh(input.sourceId).catch(() => {});
      } else if (input.action === "download") {
        const source = skillLibrary
          .view()
          .sources.find((s) => s.id === input.sourceId);
        if (!source || source.job)
          throw new Error("来源不存在或正在处理，请稍后重试。");
        void skillLibrary
          .download(input.sourceId, input.skillId)
          .catch(() => {});
      } else if (input.action === "enable")
        skillLibrary.enable(input.sourceId, input.enabled);
      else
        skillLibrary.remove(
          input.sourceId,
          [...scopes.values()].map((scope) => scope.skills),
        );
      reply(req, res, 200, { ok: true, data: skillLibrary.view() });
      return;
    }
    if (path === "/api/attachment" && req.method === "GET") {
      const query = new URL(req.url!, "http://127.0.0.1").searchParams;
      const session = sessions.find(
        (s) =>
          s.id === query.get("sessionId") && !s.deletedAt && !s.deletionPending,
      );
      const run = session?.runs.find((r) => r.id === query.get("runId"));
      const attachment = run?.attachments?.find(
        (a) => a.id === query.get("id"),
      );
      if (!session || !run || !attachment)
        throw new Error("附件不存在或已删除。");
      const bytes = readFileSync(
        attachmentPath(local, session.id, run.id, attachment),
      );
      res.writeHead(200, {
        "content-type": attachment.mime,
        "content-length": bytes.length,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "content-disposition": `${attachment.kind === "image" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
      });
      res.end(bytes);
      return;
    }
    if (path === "/api/history" && req.method === "POST") {
      const command = historyCommandSchema.parse(await body(req));
      if (command.action === "deleteSessions") {
        try {
          await history.deletePermanently(
            command,
            active?.session.id,
            async (threadId, session) =>
              engineRegistry.deleteNative(
                session.engine ?? "codex",
                threadId,
                taskDirectory(local, session.id),
              ),
            async (id) => {
              await rm(taskDirectory(local, id), {
                recursive: true,
                force: true,
              });
              await previews.exclusive(async () => previews.removeSession(id));
              composers.removeSession(id);
            },
          );
        } finally {
          broadcastState();
        }
      } else {
        history.apply(command, active?.session.id);
        broadcastState();
      }
      reply(req, res, 200, { ok: true, data: state() });
      return;
    }
    if (path === "/api/run" && req.method === "POST") {
      reply(req, res, 200, {
        ok: true,
        data: await startRun(runSchema.parse(await body(req))),
      });
      return;
    }
    if (path === "/api/stop" && req.method === "POST") {
      if (active) {
        const current = active;
        bridge.cancel(current.run.id);
        await finish("interrupted", "任务已停止，已经写入的图层保留。");
      }
      reply(req, res, 200, { ok: true });
      return;
    }
    if (path === "/api/approval" && req.method === "POST") {
      const input = await body(req);
      const request = approvals.get(input.key);
      if (!active || !request) throw new Error("This request has expired");
      request.resolve({
        accept: input.accept === true,
        answers: input.answers,
        optionId: input.optionId,
      });
      approvals.delete(input.key);
      event(active.session, active.run, "approval.resolved", {
        key: input.key,
      });
      reply(req, res, 200, { ok: true });
      return;
    }
    if (path === "/api/focus" && req.method === "POST") {
      const input = z
        .object({
          sessionId: z.string().optional(),
          instanceId: z.string().optional(),
          fileKey: z.string().optional(),
          pageId: z.string().optional(),
          nodeIds: z.array(z.string()).min(1).max(50),
        })
        .refine((value) => Boolean(value.sessionId || value.instanceId))
        .parse(await body(req));
      const session = input.sessionId
        ? sessions.find((s) => s.id === input.sessionId && !s.deletedAt)
        : undefined;
      if (input.sessionId && !session?.target)
        throw new Error("未找到该会话绑定的 Figma 文件，请刷新对话后重试。");
      const target = session?.target
        ? bridge.resolveSessionTarget(session.target)
        : bridge.select(undefined, input.instanceId);
      if (
        (input.fileKey && input.fileKey !== target.fileKey) ||
        (input.pageId && input.pageId !== target.pageId)
      )
        throw Error("引用属于其他文件或页面，请切回原页面或移除引用。");
      await bridge.request(
        target,
        "scroll_and_zoom_into_view",
        input.nodeIds,
        {},
      );
      if (session && session.target?.instanceId !== target.instanceId) {
        session.target = target;
        save();
        broadcastState();
      }
      reply(req, res, 200, { ok: true });
      return;
    }
    reply(req, res, 404, { ok: false, error: "Not found" });
  } catch (error) {
    reply(req, res, 400, {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 16 * 1024 * 1024,
});
server.on("upgrade", (req, socket, head) => {
  const origin = req.headers.origin;
  if (
    req.url !== "/ws" ||
    (origin &&
      ![
        "null",
        "https://www.figma.com",
        "https://figma.com",
        `http://127.0.0.1:${config.uiPort}`,
        `http://127.0.0.1:${config.runtimePort}`,
        `http://localhost:${config.runtimePort}`,
        `http://localhost:${config.uiPort}`,
      ].includes(origin))
  ) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
});
wss.on("connection", (ws) => {
  const peerSend = (data: unknown) => send(ws, data);
  const peer: { target?: Target; ready: boolean } = { ready: false };
  peers.set(ws, peer);
  const timer = setTimeout(() => {
    if (!peer.ready) ws.close(4001, "Protocol handshake required");
  }, 5000);
  let alive = true;
  ws.on("pong", () => {
    alive = true;
  });
  const heartbeat = setInterval(() => {
    if (!alive) {
      ws.terminate();
      return;
    }
    alive = false;
    ws.ping();
  }, 20000);
  ws.on("message", (raw) => {
    try {
      const message = decode(Buffer.from(raw as Buffer));
      if (!peer.ready) {
        if (message.type !== "hello" || message.protocol !== PROTOCOL_VERSION) {
          ws.close(4001, "Invalid protocol");
          return;
        }
        if (message.target) {
          peer.target = targetSchema.parse(message.target);
          bridge.add(peer.target, peerSend);
          adoptReconnectedTarget(peer.target);
        }
        peer.ready = true;
        clearTimeout(timer);
        send(ws, { type: "ready" });
        broadcastState();
        void refreshCodex();
        return;
      }
      if (message.type === "target") {
        const target = targetSchema.parse(message.target);
        if (peer.target && target.instanceId !== peer.target.instanceId)
          throw new Error("Instance identity changed");
        peer.target = target;
        bridge.add(target, peerSend);
        adoptReconnectedTarget(target);
        broadcastState();
      }
      if (message.type === "bridge.response" && peer.target)
        bridge.reply(peer.target.instanceId, message, peerSend);
    } catch {
      send(ws, { type: "error", message: "Invalid bridge message" });
    }
  });
  ws.on("close", () => {
    clearTimeout(timer);
    clearInterval(heartbeat);
    peers.delete(ws);
    if (peer.target && bridge.remove(peer.target.instanceId, peerSend)) {
      if (active?.session.target?.instanceId === peer.target.instanceId) {
        const current = active;
        if (reconnectGrace) clearTimeout(reconnectGrace.timer);
        event(current.session, current.run, "status", {
          message: "等待 Figma 插件重新连接…",
        });
        reconnectGrace = {
          runId: current.run.id,
          timer: setTimeout(() => {
            if (active === current) {
              bridge.cancel(current.run.id);
              void finish(
                "interrupted",
                "Figma 连接中断，请重新连接并检查已有画布后继续。",
              );
            }
          }, 10000),
        };
      }
    }
    broadcastState();
  });
});
server.listen(config.runtimePort, config.host, () => {
  console.log(
    `Figma Agent Studio: http://${config.host}:${config.runtimePort}`,
  );
  console.log("网页与 Figma 插件将自动连接。");
  void refreshCodex();
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
async function shutdown() {
  server.close();
  if (active) await finish("interrupted", "服务停止");
  await previews.dispose();
  for (const ws of peers.keys()) ws.close();
  server.closeAllConnections();
  history.save();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
