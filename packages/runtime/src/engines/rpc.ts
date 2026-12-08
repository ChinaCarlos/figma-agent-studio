import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";

// JSON-RPC transport for CLI protocols, never an HTTP model client.
export class StdioRpc {
  private proc?: ChildProcessWithoutNullStreams;
  private nextId = 0;
  private pending = new Map<
    number,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
      timer?: ReturnType<typeof setTimeout>;
    }
  >();
  private closed?: Promise<void>;
  private stopping?: Promise<void>;
  onNotification: (method: string, params: any) => void = () => {};
  onRequest: (method: string, params: any) => Promise<any> = async () => {
    throw Error("Unsupported client request");
  };
  start(
    binary: string,
    args: string[],
    cwd: string,
    env: NodeJS.ProcessEnv = process.env,
  ) {
    this.proc = spawn(binary, args, {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    const proc = this.proc;
    proc.stdin.on("error", () => {});
    proc.stderr.on("data", () => {}); // Provider diagnostics may contain credentials.
    const fail = (error: Error) => {
      for (const request of this.pending.values()) {
        clearTimeout(request.timer);
        request.reject(error);
      }
      this.pending.clear();
    };
    proc.on("error", fail);
    this.closed = new Promise((resolve) =>
      proc.once("close", () => {
        fail(Error("Agent CLI process closed"));
        resolve();
      }),
    );
    createInterface({ input: proc.stdout }).on("line", (line) => {
      let message: any;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (message.method && message.id !== undefined) {
        void this.onRequest(message.method, message.params ?? {})
          .then(
            (result) => this.write({ id: message.id, result }),
            () =>
              this.write({
                id: message.id,
                error: {
                  code: -32601,
                  message: "Client request declined or unsupported",
                },
              }),
          )
          .catch(() => {});
      } else if (message.method)
        this.onNotification(message.method, message.params ?? {});
      else {
        const request = this.pending.get(message.id);
        if (!request) return;
        clearTimeout(request.timer);
        this.pending.delete(message.id);
        message.error
          ? request.reject(Error(message.error.message || "CLI request failed"))
          : request.resolve(message.result);
      }
    });
  }
  call(method: string, params: any, timeout = 30000): Promise<any> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = timeout
        ? setTimeout(() => {
            this.pending.delete(id);
            reject(Error(`Agent ${method} timed out`));
          }, timeout)
        : undefined;
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.write({ id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }
  notify(method: string, params: any) {
    this.write({ method, params });
  }
  private write(message: any) {
    if (!this.proc?.stdin.writable) throw Error("Agent CLI is not connected");
    this.proc.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n",
    );
  }
  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    const proc = this.proc;
    if (!proc) return Promise.resolve();
    this.proc = undefined;
    this.stopping = (async () => {
      proc.stdin.end();
      const kill = (signal: NodeJS.Signals) => {
        try {
          if (process.platform !== "win32" && proc.pid)
            process.kill(-proc.pid, signal);
          else proc.kill(signal);
        } catch {}
      };
      kill("SIGTERM");
      const timer = setTimeout(() => kill("SIGKILL"), 1500);
      await this.closed;
      clearTimeout(timer);
    })();
    return this.stopping;
  }
}
