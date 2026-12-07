import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve, dirname, extname } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { encode, decode } from "msgpackr";
import { z } from "zod";
import { Bridge } from "./bridge.js";
import { HistoryStore } from "./history.js";
import { CodexAgent, normalizeEvent } from "./agent.js";
import { instructions } from "./instructions.js";
import {
  READ_TOOLS,
  PROTOCOL_VERSION,
  type Session,
  type Run,
  type Target,
  type StudioState,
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
const local = join(root, ".local");
mkdirSync(local, { recursive: true, mode: 0o700 });
const tokenPath = join(local, "pairing-token");
if (!existsSync(tokenPath))
  writeFileSync(tokenPath, randomBytes(24).toString("base64url"), {
    mode: 0o600,
  });
const pairingToken = readFileSync(tokenPath, "utf8").trim();
const bridge = new Bridge();
const history = new HistoryStore(join(local, "sessions.json"));
const sessions = history.sessions;
for (const session of sessions)
  for (const run of session.runs)
    if (run.status === "running") {
      run.status = "interrupted";
      run.error = "本地服务重启，已有画布变更保留。";
    }
const peers = new Map<WebSocket, { target?: Target; authed: boolean }>();
const scopes = new Map<string, { session: Session; run: Run }>();
const approvals = new Map<
  string,
  { id: number | string; method: string; params: any }
>();
let active:
  | {
      session: Session;
      run: Run;
      agent: CodexAgent;
      turnId?: string;
      token: string;
    }
  | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let serial = Date.now();
function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    history.save();
  }, 150);
}
function state(): StudioState {
  return {
    ...history.view(),
    targets: bridge.list(),
    version: "0.1.0",
    activeRunId: active?.run.id,
    skills: JSON.parse(readFileSync(join(root, "skills/registry.json"), "utf8"))
      .skills,
  };
}
function send(ws: WebSocket, data: any) {
  if (ws.readyState === WebSocket.OPEN) ws.send(encode(data));
}
function broadcast(data: any) {
  for (const [ws, peer] of peers) if (peer.authed) send(ws, data);
}
function broadcastState() {
  broadcast({ type: "state", state: state() });
  save();
}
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
  save();
}
function finish(status: Run["status"], message?: string) {
  if (!active) return;
  const current = active;
  active = undefined;
  current.run.status = status;
  if (message) current.run.error = message;
  scopes.delete(current.token);
  approvals.clear();
  current.agent.stop();
  event(current.session, current.run, "run.finished", { status, message });
  broadcastState();
}
function validToken(token: string) {
  const a = Buffer.from(token),
    b = Buffer.from(pairingToken);
  return a.length === b.length && timingSafeEqual(a, b);
}
function tokenOf(req: IncomingMessage) {
  return req.headers.authorization?.replace(/^Bearer /, "") ?? "";
}
function authorized(req: IncomingMessage) {
  return validToken(tokenOf(req));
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
    if (size > 8 * 1024 * 1024) throw new Error("Request exceeds 8 MB");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  return req.headers["content-type"] === "application/msgpack"
    ? decode(bytes)
    : JSON.parse(bytes.toString() || "{}");
}
const targetSchema = z.object({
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
  prompt: z.string().trim().min(1).max(12000),
  mode: z.enum(["design", "plan"]),
  instanceId: z.string().optional(),
});
async function startRun(input: z.infer<typeof runSchema>) {
  if (active) throw new Error("已有任务正在执行，请等待完成或停止当前任务。");
  let session = input.sessionId
    ? sessions.find((s) => s.id === input.sessionId && !s.deletedAt)
    : undefined;
  if (input.sessionId && !session) throw new Error("Session not found");
  const target =
    input.mode === "design"
      ? bridge.select(
          undefined,
          input.instanceId ?? session?.target?.instanceId,
        )
      : undefined;
  if (
    session?.target &&
    target &&
    (session.target.fileKey !== target.fileKey ||
      session.target.pageId !== target.pageId)
  )
    throw new Error("当前会话绑定了另一个文件或页面，请新建对话。");
  if (!session) {
    session = {
      id: randomUUID(),
      designId: randomUUID(),
      title: input.prompt.slice(0, 32),
      createdAt: new Date().toISOString(),
      runs: [],
      target,
    };
    sessions.unshift(session);
  }
  if (target) session.target = target;
  const run: Run = {
    id: randomUUID(),
    prompt: input.prompt,
    mode: input.mode,
    status: "running",
    events: [],
    startedAt: new Date().toISOString(),
  };
  session.runs.push(run);
  const cwd = join(local, "tasks", session.id);
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  const token = randomBytes(24).toString("base64url");
  scopes.set(token, { session, run });
  const agent = new CodexAgent({ root, cwd, port: config.runtimePort, token });
  active = { session, run, agent, token };
  const current = active;
  event(session, run, "status", { message: "正在连接本地 Codex…" });
  broadcastState();
  agent.onExit = (error) => {
    if (active === current) finish("failed", error.message);
  };
  agent.onEvent = (method, p) => {
    if (active !== current) return;
    if (method === "turn/started") current.turnId = p.turn?.id;
    if (method === "turn/completed") {
      const status = p.turn?.status;
      finish(
        status === "completed"
          ? "completed"
          : status === "interrupted"
            ? "interrupted"
            : "failed",
        p.turn?.error?.message,
      );
      return;
    }
    const normalized = normalizeEvent(method, p);
    if (normalized)
      event(current.session, run, normalized.kind, normalized.data);
  };
  agent.onRequest = (id, method, params) => {
    if (active !== current) {
      agent.reject(id, "Task no longer active");
      return;
    }
    if (
      [
        "item/commandExecution/requestApproval",
        "item/fileChange/requestApproval",
        "item/tool/requestUserInput",
      ].includes(method)
    ) {
      const key = randomUUID();
      approvals.set(key, { id, method, params });
      event(current.session, run, "approval", { key, method, params });
    } else agent.reject(id, `Unsupported interactive request: ${method}`);
  };
  void (async () => {
    try {
      await agent.start();
      if (active !== current) return;
      const developerInstructions = await instructions(root, input.mode);
      const params = {
        cwd,
        sandbox: "workspace-write",
        approvalPolicy: "on-request",
        developerInstructions,
      };
      const response = await agent.call(
        current.session.threadId ? "thread/resume" : "thread/start",
        current.session.threadId
          ? { ...params, threadId: current.session.threadId }
          : params,
      );
      if (active !== current) return;
      current.session.threadId = response.thread.id;
      save();
      event(current.session, run, "status", {
        message: "设计 Agent 已就绪，正在处理需求。",
      });
      const text = `${input.prompt}\n\nTask context: mode=${input.mode}; designId=${current.session.designId}; target=${target ? JSON.stringify(target) : "No Figma target; planning only."}`;
      const responseTurn = await agent.call("turn/start", {
        threadId: current.session.threadId,
        input: [{ type: "text", text }],
        summary: "auto",
      });
      if (active === current) current.turnId = responseTurn.turn.id;
    } catch (error) {
      if (active === current)
        finish(
          "failed",
          error instanceof Error ? error.message : String(error),
        );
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
    if (path === "/health") {
      reply(req, res, 200, {
        ok: true,
        service: "figma-agent-studio",
        protocol: PROTOCOL_VERSION,
        version: "0.1.0",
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
    if (path === "/rpc" || path === "/files") {
      const token = tokenOf(req);
      const scope = scopes.get(token);
      if (!scope && !authorized(req)) {
        reply(req, res, 401, { ok: false, error: "Pairing token required" });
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
      if (
        scope &&
        (scope.run.status !== "running" || scope.run.mode !== "design")
      )
        throw new Error(
          "This task cannot access the Figma canvas in planning mode.",
        );
      const target = scope?.session.target ?? bridge.select(rpc.fileKey);
      if (!target) throw new Error("No Figma target");
      if (scope && rpc.fileKey && rpc.fileKey !== target.fileKey)
        throw new Error("File outside task scope");
      if (!scope && active && !READ_TOOLS.has(rpc.tool))
        throw new Error(
          "The design agent is writing; wait before making external edits.",
        );
      const params = { ...rpc.params };
      if (
        ["apply_design", "read_design", "refresh_annotations"].includes(
          rpc.tool,
        )
      )
        params.designId =
          scope?.session.designId ?? params.designId ?? "external-mcp";
      const data = await bridge.request(
        target,
        rpc.tool,
        rpc.nodeIds,
        params,
        scope?.run.id,
      );
      if (scope && !READ_TOOLS.has(rpc.tool))
        event(scope.session, scope.run, "canvas", {
          tool: rpc.tool,
          result:
            rpc.tool === "apply_design" || rpc.tool === "refresh_annotations"
              ? data
              : { summary: "Figma 已执行并返回结果" },
        });
      reply(req, res, 200, { ok: true, data });
      return;
    }
    if (!authorized(req)) {
      reply(req, res, 401, { ok: false, error: "请输入本地服务配对码。" });
      return;
    }
    if (path === "/api/state") {
      reply(req, res, 200, { ok: true, data: state() });
      return;
    }
    if (path === "/api/history" && req.method === "POST") {
      history.apply(await body(req), active?.session.id);
      broadcastState();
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
        if (current.turnId && current.session.threadId)
          void current.agent
            .call("turn/interrupt", {
              threadId: current.session.threadId,
              turnId: current.turnId,
            })
            .catch(() => {});
        finish("interrupted", "任务已停止，已经写入的图层保留。");
      }
      reply(req, res, 200, { ok: true });
      return;
    }
    if (path === "/api/approval" && req.method === "POST") {
      const input = await body(req);
      const request = approvals.get(input.key);
      if (!active || !request) throw new Error("This request has expired");
      let response: any;
      if (request.method === "item/tool/requestUserInput") {
        const answers: Record<string, { answers: string[] }> = {};
        for (const q of request.params.questions ?? [])
          answers[q.id] = { answers: [String(input.answers?.[q.id] ?? "")] };
        response = { answers };
      } else
        response = { decision: input.accept === true ? "accept" : "decline" };
      active.agent.respond(request.id, response);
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
          instanceId: z.string(),
          nodeIds: z.array(z.string()).min(1).max(50),
        })
        .parse(await body(req));
      await bridge.request(
        bridge.select(undefined, input.instanceId),
        "scroll_and_zoom_into_view",
        input.nodeIds,
        {},
      );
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
  const peer: { target?: Target; authed: boolean } = { authed: false };
  peers.set(ws, peer);
  const timer = setTimeout(() => {
    if (!peer.authed) ws.close(4001, "Authentication required");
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
      if (!peer.authed) {
        if (
          message.type !== "hello" ||
          message.protocol !== PROTOCOL_VERSION ||
          !validToken(message.token ?? "")
        ) {
          ws.close(4001, "Invalid pairing or protocol");
          return;
        }
        peer.authed = true;
        clearTimeout(timer);
        if (message.target) {
          peer.target = targetSchema.parse(message.target);
          bridge.add(peer.target, peerSend);
        }
        send(ws, { type: "ready" });
        broadcastState();
        return;
      }
      if (message.type === "target" && peer.target) {
        const target = targetSchema.parse(message.target);
        if (target.instanceId !== peer.target.instanceId)
          throw new Error("Instance identity changed");
        peer.target = target;
        bridge.add(target, peerSend);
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
        bridge.cancel(active.run.id);
        finish(
          "interrupted",
          "Figma 连接中断，请重新连接并检查已有画布后继续。",
        );
      }
    }
    broadcastState();
  });
});
server.listen(config.runtimePort, config.host, () => {
  console.log(
    `Figma Agent Studio: http://${config.host}:${config.runtimePort}`,
  );
  console.log(`配对码文件：${tokenPath}`);
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
process.on("SIGTERM", () => {
  if (active) finish("interrupted", "服务停止");
  server.close();
  for (const ws of peers.keys()) ws.close();
});
