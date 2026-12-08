import {
  query,
  resolveSettings,
  deleteSession,
  getSessionInfo,
  type Query,
  type Options,
} from "@anthropic-ai/claude-agent-sdk";
import {
  reasoningEffortSchema,
  resolveModelSelection,
  type ModelCatalog,
} from "../../../shared/src/models.js";
import { turnInput } from "../attachments.js";
import { automaticTool, attachmentContent, taskMcp } from "./common.js";
import type {
  AgentEngine,
  EngineContext,
  EngineTurn,
  ProbeContext,
} from "./types.js";

function settings(cwd: string) {
  const resolved = resolveSettings({
    cwd,
    settingSources: ["user", "project", "local"],
  });
  return resolved;
}
function baseOptions(binary: string, cwd: string): Options {
  return {
    pathToClaudeCodeExecutable: binary,
    cwd,
    strictMcpConfig: true,
    mcpServers: {},
    settingSources: ["user", "project", "local"],
    settings: { disableAllHooks: true },
    extraArgs: { "system-prompt-snapshot": "off" },
  };
}
export async function claudeModels(c: ProbeContext): Promise<ModelCatalog> {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  async function* input(): AsyncGenerator<any> {
    await wait;
  }
  const agent = query({
    prompt: input(),
    options: { ...baseOptions(c.binary, c.root), persistSession: false },
  });
  const timer = setTimeout(() => {
    release();
    agent.close();
  }, 20000);
  try {
    const entries = await agent.supportedModels();
    const configuration = (await settings(c.root)).effective;
    const configuredEffort = reasoningEffortSchema.safeParse(
      configuration.effortLevel,
    );
    const models = entries.map((m) => ({
      model: m.value,
      displayName: m.displayName,
      efforts: (m.supportedEffortLevels ?? []).filter(
        (e) => reasoningEffortSchema.safeParse(e).success,
      ),
    }));
    const defaultModel =
      typeof configuration.model === "string" ? configuration.model : "default";
    const result: ModelCatalog = {
      models,
      defaultModel,
      configuredEffort: configuredEffort.success
        ? configuredEffort.data
        : undefined,
    };
    if (!models.some((m) => m.model === defaultModel))
      result.models.unshift({
        model: defaultModel,
        displayName:
          defaultModel === "default" ? "Claude Code · Default" : defaultModel,
        efforts: [],
        configuredOnly: true,
      });
    return result;
  } finally {
    clearTimeout(timer);
    release();
    agent.close();
  }
}

export function normalizeClaudeMessage(
  message: any,
): { kind: string; data: any }[] {
  const result: { kind: string; data: any }[] = [];
  if (message.type === "assistant") {
    const id = message.message?.id ?? message.uuid;
    const content = message.message?.content ?? [];
    const text = content
      .filter((x: any) => x.type === "text")
      .map((x: any) => x.text)
      .join("\n");
    if (text)
      result.push({ kind: "message.completed", data: { itemId: id, text } });
    for (const tool of content.filter((x: any) => x.type === "tool_use"))
      result.push({
        kind: "activity",
        data: {
          itemId: tool.id,
          type: tool.name.startsWith("mcp__")
            ? "mcpToolCall"
            : tool.name === "Bash"
              ? "commandExecution"
              : "agentToolCall",
          tool: tool.name.replace(/^mcp__figma_studio__/, ""),
          command: tool.input?.command,
          status: "inProgress",
        },
      });
  }
  if (message.type === "user")
    for (const tool of (message.message?.content ?? []).filter(
      (x: any) => x.type === "tool_result",
    ))
      result.push({
        kind: "activity",
        data: {
          itemId: tool.tool_use_id,
          status: tool.is_error ? "failed" : "completed",
          output: (typeof tool.content === "string"
            ? tool.content
            : (tool.content ?? [])
                .filter((x: any) => x.type === "text")
                .map((x: any) => x.text)
                .join("\n")
          ).slice(-16000),
        },
      });
  if (message.type === "system" && message.subtype === "api_retry")
    result.push({
      kind: "status",
      data: { message: `CLI retry ${message.attempt ?? ""}` },
    });
  return result;
}
export class ClaudeEngine implements AgentEngine {
  private agent?: Query;
  private abort = new AbortController();
  constructor(
    private c: EngineContext,
    private services = { query, models: claudeModels },
  ) {}
  async run(turn: EngineTurn) {
    const c = this.c;
    const catalog = await this.services.models(c);
    if (this.abort.signal.aborted) return;
    const model = resolveModelSelection(catalog, turn.selection);
    c.configured(model);
    const content: any[] = [
      {
        type: "text",
        text: (turnInput(turn.text, c.local, c.session.id, c.run)[0] as any)
          .text,
      },
      ...attachmentContent(c).map((image) => ({
        type: "image",
        source: { type: "base64", media_type: image.mime, data: image.data },
      })),
    ];
    async function* input(): AsyncGenerator<any> {
      yield {
        type: "user",
        message: { role: "user", content },
        parent_tool_use_id: null,
        session_id: c.session.threadId ?? "",
      };
    }
    this.agent = this.services.query({
      prompt: input(),
      options: {
        ...baseOptions(c.binary, c.cwd),
        abortController: this.abort,
        resume: c.session.threadId,
        model: model.model === "default" ? undefined : model.model,
        effort: model.effort as Options["effort"],
        includePartialMessages: true,
        permissionMode: c.run.mode === "plan" ? "plan" : "default",
        mcpServers: { figma_studio: { type: "stdio", ...taskMcp(c) } },
        systemPrompt: {
          type: "preset",
          preset: "claude_code",
          append: turn.instructions,
        },
        canUseTool: async (tool, input, options) => {
          if (automaticTool(tool, c.run.mode))
            return { behavior: "allow", updatedInput: input };
          const questions =
            tool === "AskUserQuestion"
              ? ((input.questions as any[]) ?? []).map((q: any, i: number) => ({
                  id: String(i),
                  question: q.question,
                }))
              : undefined;
          const answer = await c.approve(
            questions ? "agent/requestUserInput" : "agent/requestApproval",
            { message: tool, tool, input, command: input.command, questions },
          );
          if (options.signal.aborted)
            return { behavior: "deny", message: "Task stopped" };
          if (questions && answer.answers)
            return {
              behavior: "allow",
              updatedInput: {
                ...input,
                answers: Object.fromEntries(
                  questions.map((q: any) => [
                    q.question,
                    String(answer.answers?.[q.id] ?? ""),
                  ]),
                ),
              },
            };
          return answer.accept
            ? { behavior: "allow", updatedInput: input }
            : { behavior: "deny", message: "User declined this action" };
        },
      },
    });
    let messageId = "claude-response",
      completed = false;
    for await (const message of this.agent) {
      const m = message as any;
      if (m.session_id) c.remember(m.session_id);
      if (m.type === "system" && m.subtype === "init")
        c.configured({ ...model, model: m.model ?? model.model });
      if (m.type === "stream_event") {
        if (m.event.type === "message_start") messageId = m.event.message.id;
        if (
          m.event.type === "content_block_delta" &&
          m.event.delta?.type === "text_delta"
        )
          c.emit("message.delta", {
            itemId: messageId,
            text: m.event.delta.text,
          });
      }
      for (const event of normalizeClaudeMessage(m))
        c.emit(event.kind, event.data);
      if (m.type === "result") {
        if (m.is_error || m.subtype !== "success")
          throw Error((m.errors ?? [m.result ?? m.subtype]).join("\n"));
        completed = true;
        break;
      }
    }
    if (!completed && !this.abort.signal.aborted)
      throw Error("Claude Code ended without a result");
  }
  async stop() {
    this.abort.abort();
    this.agent?.close();
  }
}
export async function deleteClaudeSession(id: string, cwd: string) {
  const session = await getSessionInfo(id, { dir: cwd });
  if (!session) return;
  await deleteSession(id, { dir: cwd });
  if (await getSessionInfo(id, { dir: cwd }))
    throw Error("Claude Code session cleanup incomplete");
}
