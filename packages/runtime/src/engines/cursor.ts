import { parse as parseJsonc, type ParseError } from "jsonc-parser";
import { mkdir, readFile, writeFile, rm, mkdtemp } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { StdioRpc } from "./rpc.js";
import { attachmentContent, taskMcp, automaticTool } from "./common.js";
import { turnInput } from "../attachments.js";
import type { ModelCatalog } from "../../../shared/src/models.js";
import type {
  AgentEngine,
  EngineContext,
  EngineTurn,
  ProbeContext,
} from "./types.js";

// A private per-chat config/store prevents ACP model changes from changing the
// user's global Cursor defaults. The inherited config copy is removed on exit.
async function prepareConfig(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const source =
    process.env.CURSOR_CONFIG_DIR ||
    (process.env.XDG_CONFIG_HOME
      ? join(process.env.XDG_CONFIG_HOME, "cursor")
      : join(homedir(), ".cursor"));
  try {
    await writeFile(
      join(directory, "cli-config.json"),
      await readFile(join(source, "cli-config.json")),
      { mode: 0o600 },
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
// ACP merges configured servers with those supplied by the client. Disable
// known user/project servers only in this child's CURSOR_DATA_DIR. The ACP
// session then injects figma_studio with the current task token.
async function isolateMcp(directory: string, root: string, cwd: string) {
  const names = new Set<string>();
  for (const file of [
    join(homedir(), ".cursor", "mcp.json"),
    join(root, ".cursor", "mcp.json"),
    join(cwd, ".cursor", "mcp.json"),
  ]) {
    try {
      const errors: ParseError[] = [];
      const config = parseJsonc(await readFile(file, "utf8"), errors, {
        allowTrailingComma: true,
      });
      if (errors.length) throw Error("Invalid MCP config");
      for (const name of Object.keys(config?.mcpServers ?? {}))
        if (name !== "figma_studio") names.add(name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw Error(
          "Cannot isolate Cursor MCP configuration. Check mcp.json syntax.",
        );
    }
  }
  for (const workspace of new Set([root, cwd])) {
    const slug = workspace
      .replace(/[^a-zA-Z0-9]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");
    const path = join(directory, "projects", slug);
    await mkdir(path, { recursive: true, mode: 0o700 });
    await writeFile(
      join(path, "mcp-disabled.json"),
      JSON.stringify([...names]),
      { mode: 0o600 },
    );
  }
}
function initialize(rpc: StdioRpc) {
  return rpc.call("initialize", {
    protocolVersion: 1,
    clientCapabilities: {},
    clientInfo: { name: "figma-agent-studio", version: "0.1.0" },
  });
}
export function cursorCatalog(response: any): ModelCatalog {
  const source = response.models;
  if (!Array.isArray(source?.availableModels) || !source.currentModelId)
    throw Error(
      "Cursor ACP did not provide model capabilities. Update Cursor CLI.",
    );
  const models = source.availableModels
    .filter((m: any) => typeof m.modelId === "string")
    .map((m: any) => ({
      model: m.modelId,
      displayName: m.name || m.modelId,
      efforts: [],
    }));
  if (!models.some((m: any) => m.model === source.currentModelId))
    throw Error("Cursor default model is unavailable");
  return { models, defaultModel: source.currentModelId };
}
export async function cursorModels(c: ProbeContext) {
  const base = join(c.local, "engine-probes");
  await mkdir(base, { recursive: true, mode: 0o700 });
  const cwd = await mkdtemp(join(base, "cursor-"));
  const config = join(cwd, "config");
  const rpc = new StdioRpc();
  try {
    await prepareConfig(config);
    await isolateMcp(config, c.root, cwd);
    rpc.start(c.binary, ["acp"], cwd, {
      ...process.env,
      CURSOR_CONFIG_DIR: config,
      CURSOR_DATA_DIR: config,
    });
    await initialize(rpc);
    return cursorCatalog(
      await rpc.call("session/new", { cwd, mcpServers: [] }),
    );
  } finally {
    await rpc.stop();
    await rm(cwd, { recursive: true, force: true });
  }
}
export function normalizeCursorUpdate(
  update: any,
): { kind: string; data: any } | undefined {
  if (!update || typeof update !== "object") return;
  if (
    update.sessionUpdate === "agent_message_chunk" &&
    update.content?.type === "text"
  )
    return {
      kind: "message.delta",
      data: { itemId: "cursor-response", text: update.content.text },
    };
  if (["tool_call", "tool_call_update"].includes(update.sessionUpdate))
    return {
      kind: "activity",
      data: {
        itemId: update.toolCallId,
        type:
          update.sessionUpdate === "tool_call"
            ? /^figma_studio: /.test(update.title ?? "")
              ? "mcpToolCall"
              : "agentToolCall"
            : undefined,
        tool: update.title?.replace(/^figma_studio: /, ""),
        status:
          update.status === "completed"
            ? "completed"
            : update.status === "failed"
              ? "failed"
              : "inProgress",
        output: update.content
          ?.filter(
            (x: any) => x.type === "content" && x.content?.type === "text",
          )
          .map((x: any) => x.content.text)
          .join("\n")
          .slice(-16000),
      },
    };
  if (update.sessionUpdate === "plan")
    return {
      kind: "plan",
      data: {
        plan: (update.entries ?? []).map((e: any) => ({
          step: e.content,
          status: e.status,
        })),
      },
    };
  // ACP thought chunks are not public summaries; do not expose them.
}
export function cursorScopedTool(title: string): string | undefined {
  const match = /^figma_studio(?:-([a-z_]+))?: ([a-z_]+)$/.exec(title);
  return match && (!match[1] || match[1] === match[2]) ? match[2] : undefined;
}
export class CursorEngine implements AgentEngine {
  private rpc = new StdioRpc();
  private cancelled = false;
  private config: string;
  private nativeId?: string;
  constructor(private c: EngineContext) {
    this.config = join(c.cwd, ".cursor-agent");
  }
  async run(turn: EngineTurn) {
    const c = this.c;
    await prepareConfig(this.config);
    await isolateMcp(this.config, c.root, c.cwd);
    if (this.cancelled) {
      await this.stop();
      return;
    }
    this.rpc.onRequest = async (method, params) => {
      if (method !== "session/request_permission")
        throw Error("Unsupported ACP request");
      const options = params.options ?? [];
      const tool = cursorScopedTool(params.toolCall?.title ?? "");
      const automatic =
        tool && automaticTool(`mcp__figma_studio__${tool}`, c.run.mode)
          ? options.find((o: any) => o.kind === "allow_once")
          : undefined;
      if (automatic)
        return {
          outcome: { outcome: "selected", optionId: automatic.optionId },
        };
      const answer = await c.approve("agent/requestApproval", {
        message: params.toolCall?.title ?? "Cursor action",
        input: params.toolCall?.rawInput,
        options,
      });
      const option = answer.optionId
        ? options.find(
            (o: any) =>
              o.optionId === answer.optionId &&
              ["allow_once", "reject_once"].includes(o.kind),
          )
        : options.find(
            (o: any) =>
              o.kind === (answer.accept ? "allow_once" : "reject_once"),
          );
      return {
        outcome: option
          ? { outcome: "selected", optionId: option.optionId }
          : { outcome: "cancelled" },
      };
    };
    let loaded = false;
    let responseText = "";
    this.rpc.onNotification = (method, params) => {
      if (!loaded || this.cancelled || method !== "session/update") return;
      const event = normalizeCursorUpdate(params.update);
      if (event?.kind === "message.delta") responseText += event.data.text;
      if (event) c.emit(event.kind, event.data);
    };
    this.rpc.start(c.binary, ["acp"], c.cwd, {
      ...process.env,
      CURSOR_CONFIG_DIR: this.config,
      CURSOR_DATA_DIR: this.config,
    });
    const capabilities = await initialize(this.rpc);
    if (
      (c.run.attachments ?? []).some((a) => a.kind === "image") &&
      !capabilities.agentCapabilities?.promptCapabilities?.image
    )
      throw Error("This Cursor CLI does not support images");
    const mcp = taskMcp(c);
    const params = {
      cwd: c.cwd,
      mcpServers: [
        {
          name: "figma_studio",
          command: mcp.command,
          args: mcp.args,
          env: Object.entries(mcp.env).map(([name, value]) => ({
            name,
            value,
          })),
        },
      ],
    };
    const response = c.session.threadId
      ? await this.rpc.call("session/load", {
          ...params,
          sessionId: c.session.threadId,
        })
      : await this.rpc.call("session/new", params);
    this.nativeId = c.session.threadId ?? response.sessionId;
    if (!this.nativeId) throw Error("Cursor did not return a session ID");
    c.remember(this.nativeId);
    const catalog = cursorCatalog(response);
    const model = turn.selection.model ?? catalog.defaultModel;
    if (turn.selection.effort)
      throw Error("Cursor reasoning is selected through its model variants");
    if (!catalog.models.some((m) => m.model === model))
      throw Error("所选模型已不可用，请刷新模型列表并重新选择。");
    if (model !== catalog.defaultModel)
      await this.rpc.call("session/set_model", {
        sessionId: this.nativeId,
        modelId: model,
      });
    await this.rpc.call("session/set_mode", {
      sessionId: this.nativeId,
      modeId: c.run.mode === "plan" ? "plan" : "agent",
    });
    c.configured({ model });
    const hash = createHash("sha256").update(turn.instructions).digest("hex");
    const prefix =
      c.session.instructionHash === hash
        ? ""
        : `Design assistant instructions for this session:\n${turn.instructions}\n\n`;
    const text = (
      turnInput(prefix + turn.text, c.local, c.session.id, c.run)[0] as any
    ).text;
    loaded = true;
    if (this.cancelled) return;
    const result = await this.rpc.call(
      "session/prompt",
      {
        sessionId: this.nativeId,
        prompt: [
          { type: "text", text },
          ...attachmentContent(c).map((image) => ({
            type: "image",
            data: image.data,
            mimeType: image.mime,
          })),
        ],
      },
      0,
    );
    if (result.stopReason !== "end_turn")
      throw Error(`Cursor stopped: ${result.stopReason ?? "unknown"}`);
    if (
      /Error: \[unauthenticated\]|Please sign in to continue/.test(responseText)
    )
      throw Error(
        "Cursor authentication was rejected. Run cursor-agent login and refresh the model list.",
      );
    if (responseText)
      c.emit("message.completed", {
        itemId: "cursor-response",
        text: responseText,
      });
    c.remember(this.nativeId, hash);
  }
  async stop() {
    this.cancelled = true;
    if (this.nativeId)
      try {
        this.rpc.notify("session/cancel", { sessionId: this.nativeId });
      } catch {}
    await this.rpc.stop();
    await rm(join(this.config, "cli-config.json"), { force: true });
  }
}
