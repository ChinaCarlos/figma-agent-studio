import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse } from "smol-toml";
import { managedDesignToolConfig } from "./approvals.js";
import { taskMcp } from "./engines/common.js";
import type { SkillSession } from "./skills.js";

export class CodexAgent {
  private proc?: ChildProcessWithoutNullStreams;
  private closed?: Promise<void>;
  private stopping?: Promise<void>;
  private id = 0;
  private requests = new Map<
    number,
    {
      resolve: (x: any) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  onEvent: (method: string, params: any) => void = () => {};
  onRequest: (id: number | string, method: string, params: any) => void =
    () => {};
  onExit: (error: Error) => void = () => {};
  stderr = "";
  constructor(
    private options: {
      root: string;
      cwd: string;
      port: number;
      token: string;
      skills?: SkillSession;
      session?: import("../../shared/src/index.js").Session;
      run?: import("../../shared/src/index.js").Run;
      binary?: string;
      maintenance?: boolean;
      requestTimeoutMs?: number;
      mode?: "design" | "plan";
    },
  ) {}
  async start() {
    const args = [
      "app-server",
      "--listen",
      "stdio://",
      "--disable",
      "hooks",
      "--disable",
      "multi_agent",
    ];
    // Inherit the user's provider/auth, but load only our task-specific MCP in this child.
    try {
      const home = process.env.CODEX_HOME || join(homedir(), ".codex");
      const config = parse(
        readFileSync(join(home, "config.toml"), "utf8"),
      ) as any;
      for (const name of Object.keys(config.mcp_servers ?? {}))
        args.push("-c", `mcp_servers.${name}.enabled=false`);
    } catch {
      /* Codex handles missing or malformed user config itself. */
    }
    const mcp = taskMcp(this.options);
    if (!this.options.maintenance)
      args.push(
        "-c",
        `mcp_servers.figma_studio={command=${JSON.stringify(mcp.command)},args=${JSON.stringify(mcp.args)},enabled=true,startup_timeout_sec=20,tool_timeout_sec=150,env_vars=${JSON.stringify(Object.keys(mcp.env))}${managedDesignToolConfig(this.options.mode, this.options.token)}}`,
      );
    this.proc = spawn(
      this.options.binary || process.env.CODEX_BIN || "codex",
      args,
      {
        cwd: this.options.cwd,
        env: {
          ...process.env,
          ...mcp.env,
        },
        stdio: ["pipe", "pipe", "pipe"],
        detached: process.platform !== "win32",
      },
    );
    this.proc.stdin.on("error", () => {});
    this.closed = new Promise((resolve) =>
      this.proc!.once("close", () => resolve()),
    );
    this.proc.stderr.on("data", (chunk) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-3000);
    });
    createInterface({ input: this.proc.stdout }).on("line", (line) => {
      let msg: any;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (msg.id !== undefined && msg.method) {
        this.onRequest(msg.id, msg.method, msg.params);
        return;
      }
      if (msg.id !== undefined) {
        const pending = this.requests.get(msg.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.requests.delete(msg.id);
        msg.error
          ? pending.reject(new Error(msg.error.message))
          : pending.resolve(msg.result);
      } else if (msg.method) this.onEvent(msg.method, msg.params ?? {});
    });
    const fail = (error: Error) => {
      for (const p of this.requests.values()) {
        clearTimeout(p.timer);
        p.reject(error);
      }
      this.requests.clear();
      this.onExit(error);
    };
    this.proc.on("error", fail);
    this.proc.on("exit", (code) =>
      fail(new Error(`Codex process exited (${code ?? "signal"})`)),
    );
    await this.call("initialize", {
      clientInfo: {
        name: "figma_agent_studio",
        title: "Figma Agent Studio",
        version: "0.1.0",
      },
      capabilities: { experimentalApi: true },
    });
    this.notify("initialized", {});
  }
  call(method: string, params: any): Promise<any> {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.requests.delete(id);
        reject(new Error(`Codex ${method} timed out`));
      }, this.options.requestTimeoutMs ?? 90000);
      this.requests.set(id, { resolve, reject, timer });
      try {
        this.write({ id, method, params });
      } catch (e) {
        clearTimeout(timer);
        this.requests.delete(id);
        reject(e);
      }
    });
  }
  notify(method: string, params: any) {
    this.write({ method, params });
  }
  respond(id: number | string, result: any) {
    this.write({ id, result });
  }
  reject(id: number | string, message: string) {
    this.write({ id, error: { code: -32601, message } });
  }
  private write(message: any) {
    if (!this.proc?.stdin.writable) throw new Error("Codex is not connected");
    this.proc.stdin.write(JSON.stringify(message) + "\n");
  }
  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    const proc = this.proc;
    if (!proc) return Promise.resolve();
    this.stopping = (async () => {
      const signal = (value: NodeJS.Signals) => {
        try {
          if (process.platform !== "win32" && proc.pid)
            process.kill(-proc.pid, value);
          else proc.kill(value);
        } catch {}
      };
      proc.stdin.end();
      signal("SIGTERM");
      const timer = setTimeout(() => signal("SIGKILL"), 1500);
      await this.closed;
      clearTimeout(timer);
      this.proc = undefined;
    })();
    return this.stopping;
  }
}

// Keep public summaries and observable work; never forward raw reasoning blocks.
export function normalizeEvent(
  method: string,
  p: any,
): { kind: string; data: any } | null {
  if (method === "turn/started")
    return { kind: "status", data: { message: "请求已提交，等待模型响应…" } };
  if (method === "item/reasoning/summaryPartAdded")
    return { kind: "reasoning.part", data: { itemId: p.itemId } };
  if (method === "item/mcpToolCall/progress")
    return {
      kind: "tool.progress",
      data: { itemId: p.itemId, message: p.message },
    };
  if (method === "item/agentMessage/delta")
    return { kind: "message.delta", data: { itemId: p.itemId, text: p.delta } };
  if (method === "item/reasoning/summaryTextDelta")
    return {
      kind: "reasoning.delta",
      data: { itemId: p.itemId, text: p.delta },
    };
  if (method === "turn/plan/updated")
    return { kind: "plan", data: { plan: p.plan, explanation: p.explanation } };
  if (method === "item/commandExecution/outputDelta")
    return {
      kind: "command.output",
      data: { itemId: p.itemId, text: p.delta },
    };
  if (method === "turn/diff/updated")
    return { kind: "diff", data: { diff: p.diff } };
  if (method === "error")
    return {
      kind: "error",
      data: {
        message: p.error?.message || p.message || "Codex error",
        retrying: p.willRetry,
      },
    };
  if (method === "item/started" || method === "item/completed") {
    const item = p.item ?? {};
    if (item.type === "agentMessage")
      return {
        kind: method.endsWith("completed")
          ? "message.completed"
          : "message.started",
        data: { itemId: item.id, text: item.text ?? "", phase: item.phase },
      };
    if (item.type === "reasoning")
      return method.endsWith("completed")
        ? {
            kind: "reasoning.completed",
            data: { itemId: item.id, text: (item.summary ?? []).join("\n") },
          }
        : { kind: "reasoning.started", data: { itemId: item.id } };
    if (["mcpToolCall", "commandExecution", "fileChange"].includes(item.type))
      return {
        kind: "activity",
        data: {
          itemId: item.id,
          type: item.type,
          tool: item.tool,
          command: item.command,
          status: method.endsWith("completed")
            ? item.status || "completed"
            : "inProgress",
          changes: item.changes,
          error:
            item.error ??
            (item.type === "mcpToolCall" && item.status === "failed"
              ? {
                  message:
                    (item.result?.content ?? [])
                      .filter(
                        (content: any) =>
                          content.type === "text" &&
                          typeof content.text === "string",
                      )
                      .map((content: any) => content.text)
                      .join("\n")
                      .slice(0, 8000) || "MCP 工具执行失败，未返回具体原因。",
                }
              : undefined),
          output:
            typeof item.aggregatedOutput === "string"
              ? item.aggregatedOutput.slice(-16000)
              : undefined,
          exitCode: item.exitCode,
          durationMs: item.durationMs,
        },
      };
  }
  return null;
}
