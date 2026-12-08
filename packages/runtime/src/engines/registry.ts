import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import {
  ENGINE_NAMES,
  cliEngineIdSchema,
  isCustomEngine,
  engineName,
  type CliEngineId,
  engineSettingsSchema,
  type EngineId,
  type EngineSettings,
  type EngineStatus,
} from "../../../shared/src/engines.js";
import { CodexEngine, codexModels } from "./codex.js";
import { ClaudeEngine, claudeModels, deleteClaudeSession } from "./claude.js";
import { CursorEngine, cursorModels } from "./cursor.js";
import { ApiAssistantStore } from "../api-assistants.js";
import { ApiEngine } from "./api.js";
import { CodexAgent } from "../agent.js";
import { ModelCatalogCache } from "../models.js";
import { publicError } from "./common.js";
import type { AgentEngine, EngineContext } from "./types.js";

const execute = promisify(execFile);
const defaults: Record<CliEngineId, string> = {
  codex: "codex",
  "claude-code": "claude",
  cursor: "cursor-agent",
};
const envKeys: Record<CliEngineId, string> = {
  codex: "CODEX_BIN",
  "claude-code": "CLAUDE_BIN",
  cursor: "CURSOR_BIN",
};
export async function detectEngine(
  id: CliEngineId,
  binary: string,
): Promise<EngineStatus> {
  const base = { id, name: ENGINE_NAMES[id], binary, auth: "unknown" as const };
  try {
    const result = await execute(binary, ["--version"], {
      timeout: 4000,
      maxBuffer: 16384,
    });
    if (!result.stdout.trim()) throw Error("CLI did not return its version");
    const status: EngineStatus = {
      ...base,
      status: "available",
      version: result.stdout.trim().slice(0, 120),
    };
    if (id !== "codex") {
      try {
        const args =
          id === "cursor"
            ? ["status", "--format", "json"]
            : ["auth", "status", "--json"];
        const result = await execute(binary, args, {
          timeout: 7000,
          maxBuffer: 65536,
        });
        const value = JSON.parse(result.stdout);
        status.auth =
          value.loggedIn === true || value.status === "authenticated"
            ? "authenticated"
            : value.loggedIn === false || value.status === "unauthenticated"
              ? "required"
              : "unknown";
      } catch (error) {
        try {
          const value = JSON.parse(String((error as any).stdout ?? "{}"));
          if (value.loggedIn === false || value.status === "unauthenticated")
            status.auth = "required";
        } catch {} // Keep installation separate from an inconclusive auth check.
      }
    }
    return status;
  } catch (error) {
    return {
      ...base,
      status:
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? "missing"
          : "error",
      message: "CLI 未安装、路径错误或无法启动。",
    };
  }
}
export class EngineRegistry {
  readonly apiAssistants: ApiAssistantStore;
  settings: EngineSettings = { binaries: {} };
  private values: EngineStatus[] = [];
  private checkedAt = 0;
  private modelFailures = new Map<EngineId, string>();
  private pending?: Promise<EngineStatus[]>;
  private catalogs = new Map<EngineId, ModelCatalogCache>();
  constructor(
    private root: string,
    private local: string,
    private port: number,
  ) {
    this.apiAssistants = new ApiAssistantStore(local);
    try {
      this.settings = engineSettingsSchema.parse(
        JSON.parse(readFileSync(join(local, "engines.json"), "utf8")),
      );
    } catch {}
  }
  binary(id: CliEngineId) {
    return (
      this.settings.binaries[id] || process.env[envKeys[id]] || defaults[id]
    );
  }
  async statuses(force = false) {
    if (this.pending) return this.pending;
    if (!force && this.values.length && Date.now() - this.checkedAt < 15000)
      return this.view();
    this.pending = Promise.all(
      cliEngineIdSchema.options.map((id) => detectEngine(id, this.binary(id))),
    )
      .then((result) => {
        this.values = result.map((status) => {
          const error = this.modelFailures.get(status.id);
          return error
            ? {
                ...status,
                message: error,
                auth: /auth|login|log in|401|403/i.test(error)
                  ? ("required" as const)
                  : status.auth,
              }
            : status;
        });
        this.checkedAt = Date.now();
        return this.view();
      })
      .finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }
  view(): EngineStatus[] {
    return [
      ...this.values,
      ...this.apiAssistants.list().map((p): EngineStatus => ({
        id: p.id,
        name: p.name,
        status: "available",
        auth: "unknown",
        binary: "",
      })),
    ];
  }
  name(id: EngineId) {
    return engineName(id, this.apiAssistants.list());
  }
  configure(input: unknown) {
    const value = engineSettingsSchema.parse(input);
    for (const binary of Object.values(value.binaries))
      if (
        binary &&
        ((!isAbsolute(binary) && !/^[a-zA-Z0-9._-]+$/.test(binary)) ||
          /[\r\n\0]/.test(binary))
      )
        throw Error("CLI 路径必须是可执行文件路径，不能包含命令参数。");
    const file = join(this.local, "engines.json");
    writeFileSync(file + ".tmp", JSON.stringify(value), { mode: 0o600 });
    renameSync(file + ".tmp", file);
    this.settings = value;
    this.catalogs.clear();
    this.modelFailures.clear();
    this.checkedAt = 0;
  }
  async models(id: EngineId, force = false) {
    if (isCustomEngine(id)) {
      const p = this.apiAssistants.find(id);
      if (!p) throw Error("自定义助手已被删除，请选择其他助手。");
      return {
        models: [{ model: p.model, displayName: p.model, efforts: [] }],
        defaultModel: p.model,
      };
    }
    if (!this.catalogs.has(id))
      this.catalogs.set(
        id,
        new ModelCatalogCache(() =>
          ({
            codex: codexModels,
            "claude-code": claudeModels,
            cursor: cursorModels,
          })[id]({
            root: this.root,
            local: this.local,
            port: this.port,
            binary: this.binary(id),
          }),
        ),
      );
    try {
      const result = await this.catalogs.get(id)!.get(force);
      this.modelFailures.delete(id);
      const status = this.values.find((s) => s.id === id);
      if (status) {
        delete status.message;
        if (status.auth === "required") status.auth = "unknown";
      }
      return result;
    } catch (error) {
      this.modelFailures.set(id, publicError(error));
      const status = this.values.find((s) => s.id === id);
      if (status) {
        status.message = publicError(error);
        if (/auth|login|log in|401|403/i.test(status.message))
          status.auth = "required";
      }
      throw Error(publicError(error));
    }
  }
  create(id: EngineId, context: Omit<EngineContext, "binary">): AgentEngine {
    if (isCustomEngine(id)) return new ApiEngine(context, this.apiAssistants);
    const full = { ...context, binary: this.binary(id) };
    return id === "codex"
      ? new CodexEngine(full)
      : id === "claude-code"
        ? new ClaudeEngine(full)
        : new CursorEngine(full);
  }
  async deleteNative(id: EngineId, threadId: string, cwd: string) {
    if (isCustomEngine(id)) return; // API history is managed in the task directory.
    if (id === "cursor") return; // ACP history belongs to this task directory and is removed with it.
    if (id === "claude-code") return deleteClaudeSession(threadId, cwd);
    const agent = new CodexAgent({
      root: this.root,
      cwd,
      port: this.port,
      token: "",
      binary: this.binary(id),
      maintenance: true,
    });
    try {
      await agent.start();
      try {
        await agent.call("thread/delete", { threadId });
      } catch (error) {
        if (
          (error as Error).message !==
          `no rollout found for thread id ${threadId}`
        )
          throw error;
      }
    } finally {
      await agent.stop();
    }
  }
}
