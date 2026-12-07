import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { encode, decode } from "msgpackr";
export class BridgeClient {
  constructor(
    public port: number,
    private token: string,
  ) {}
  async rpc(path: string, body: any) {
    const response = await fetch(`http://127.0.0.1:${this.port}${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.token}`,
        "content-type": "application/msgpack",
      },
      body: Buffer.from(encode(body)),
      signal: AbortSignal.timeout(150000),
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
  const config = JSON.parse(
    readFileSync(resolve(root, "bridge.config.json"), "utf8"),
  );
  const token =
    process.env.FIGMA_STUDIO_TOKEN ||
    readFileSync(resolve(root, ".local/pairing-token"), "utf8").trim();
  return new BridgeClient(
    Number(process.env.FIGMA_STUDIO_PORT || config.runtimePort),
    token,
  );
}
