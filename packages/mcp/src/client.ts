import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { encode, decode } from "msgpackr";
import { buildId } from "../../shared/src/build.js";
import defaultConfig from "../../../bridge.config.json";

export function bridgePort(value: unknown): number {
  if (!/^[0-9]+$/.test(String(value)))
    throw new Error("FIGMA_STUDIO_PORT must be an integer from 1024 to 65535.");
  const port = Number(value);
  if (port < 1024 || port > 65535)
    throw new Error("FIGMA_STUDIO_PORT must be an integer from 1024 to 65535.");
  return port;
}
export class BridgeClient {
  constructor(
    public port: number,
    private token = "",
  ) {}
  async rpc(path: string, body: any) {
    const response = await fetch(`http://127.0.0.1:${this.port}${path}`, {
      method: "POST",
      headers: {
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        "content-type": "application/msgpack",
        "x-studio-build": buildId,
      },
      body: Buffer.from(encode(body)),
      signal: AbortSignal.timeout(150000),
    }).catch(() => {
      throw new Error(
        `Cannot reach Figma Agent Studio at 127.0.0.1:${this.port}. Start the local Runtime and check FIGMA_STUDIO_PORT. The npm MCP package does not start the Runtime.`,
      );
    });
    const value = decode(Buffer.from(await response.arrayBuffer()));
    if (!response.ok || !value.ok)
      throw new Error(value.error || `Bridge HTTP ${response.status}`);
    return value.data;
  }
  send(
    tool: string,
    nodeIds?: string[],
    params?: Record<string, unknown>,
    fileKey?: string,
  ) {
    return this.rpc("/rpc", { tool, nodeIds, params, fileKey });
  }
  listFiles() {
    return this.rpc("/files", {});
  }
}
export function createClient() {
  const root = resolve(import.meta.dirname, "../..");
  // The repository build can read its live config. npm installs have no
  // repository root, so use the default embedded from bridge.config.json.
  let port = process.env.FIGMA_STUDIO_PORT;
  if (port === undefined) {
    let config = defaultConfig;
    try {
      config = JSON.parse(
        readFileSync(resolve(root, "bridge.config.json"), "utf8"),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    port = String(config.runtimePort);
  }
  const token = process.env.FIGMA_STUDIO_TASK_TOKEN || "";
  return new BridgeClient(bridgePort(port), token);
}
