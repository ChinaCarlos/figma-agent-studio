import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { encode, decode } from "msgpackr";
import { PNG } from "pngjs";
import metadata from "../packages/mcp/package.json";
import { buildMcp } from "./build-mcp.js";
import { releaseHistorySchema } from "../packages/shared/src/updates.js";

const exec = promisify(execFile);
const root = resolve(import.meta.dirname, "..");
const directory = await mkdtemp(join(tmpdir(), "studio-npm-"));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const npmEnv = {
  ...process.env,
  npm_config_cache: join(directory, "npm-cache"),
};
let client: Client | undefined;
const calls: string[] = [];
const png = PNG.sync.write(new PNG({ width: 2, height: 2 }));
const mock = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const input = decode(Buffer.concat(chunks));
  const tool = req.url === "/rpc" ? input.tool : req.url;
  calls.push(tool);
  res.setHeader("content-type", "application/msgpack");
  res.end(
    encode({
      ok: true,
      data:
        tool === "/files"
          ? [{ fileKey: "npm-fixture", fileName: "Package smoke test" }]
          : tool === "get_screenshot"
            ? [{ nodeId: "1:1", data: png }]
            : tool === "/skills/search"
              ? { skills: [], total: 0 }
              : {
                  fixture: true,
                  tool,
                  nodeIds: input.nodeIds ?? [],
                  params: input.params ?? {},
                },
    }),
  );
});
try {
  await buildMcp();
  const { stdout } = await exec(
    npm,
    [
      "pack",
      "./packages/mcp",
      "--json",
      "--ignore-scripts",
      "--pack-destination",
      directory,
    ],
    { cwd: root, env: npmEnv },
  );
  const [packed] = JSON.parse(stdout);
  assert.equal(packed.name, metadata.name);
  assert.equal(packed.version, metadata.version);
  assert.deepEqual(
    packed.files.map((file: { path: string }) => file.path).sort(),
    [
      "CHANGELOG.md",
      "LICENSE",
      "NOTICE.md",
      "README.md",
      "dist/index.js",
      "package.json",
      "version.json",
    ],
  );
  const tarball = join(directory, packed.filename);
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify({ name: "isolated-mcp-check", private: true }),
  );
  // No workspace links, devDependencies, root node_modules or lifecycle scripts.
  await exec(
    npm,
    [
      "install",
      tarball,
      "--ignore-scripts",
      "--package-lock=false",
      "--no-audit",
      "--no-fund",
      "--registry=https://registry.npmjs.org/",
    ],
    { cwd: directory, env: npmEnv, timeout: 180000, maxBuffer: 1024 * 1024 },
  );
  const binary = join(
    directory,
    "node_modules",
    metadata.name,
    "dist/index.js",
  );
  const releases = releaseHistorySchema.parse(
    JSON.parse(
      await readFile(
        join(directory, "node_modules", metadata.name, "version.json"),
        "utf8",
      ),
    ),
  );
  assert.equal(releases[0].version, metadata.version);
  const version = await exec(
    npm,
    ["exec", "--offline", "--", metadata.name, "--version"],
    { cwd: directory, env: npmEnv },
  );
  assert.equal(version.stdout.trim(), metadata.version);
  assert.match(
    (await exec(process.execPath, [binary, "--help"], { cwd: directory }))
      .stdout,
    /Runtime/,
  );
  await assert.rejects(
    exec(process.execPath, [binary, "--port", "0"], { cwd: directory }),
    /1024 to 65535/,
  );
  await assert.rejects(
    exec(process.execPath, [binary, "--unknown"], { cwd: directory }),
    /Unknown arguments/,
  );
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  const port = (mock.address() as { port: number }).port;
  client = new Client({ name: "npm-package-check", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [binary, "--port", String(port)],
    cwd: directory,
    stderr: "pipe",
  });
  let errors = "";
  transport.stderr?.on("data", (chunk) => {
    errors += chunk.toString();
  });
  await client.connect(transport);
  assert.deepEqual(client.getServerVersion(), {
    name: metadata.name,
    version: metadata.version,
  });
  const catalog = (await client.listTools()).tools;
  for (const name of [
    "list_files",
    "get_capabilities",
    "get_tool_guide",
    "validate_design",
    "patch_design_draft",
    "apply_design",
    "read_design",
    "refresh_annotations",
    "search_design_skills",
    "read_design_skill",
    "search_ui_ux_pro_max",
    "get_screenshot",
    "save_screenshots",
  ])
    assert.ok(
      catalog.some((tool) => tool.name === name),
      `Missing ${name}`,
    );
  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = await client!.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    return result;
  }
  const files = await call("list_files");
  assert.match(JSON.stringify(files), /npm-fixture/);
  await call("get_document", { depth: 1 });
  await call("read_design");
  await call("search_design_skills", { query: "layout" });
  const screenshot = await call("get_screenshot", { nodeIds: ["1:1"] });
  assert.ok(
    (screenshot.content as any[]).some(
      (part) => part.type === "image" && part.mimeType === "image/png",
    ),
  );
  const exported = await call("save_screenshots", {
    nodeIds: ["1:1"],
    path: join(directory, "exports"),
  });
  const payload = JSON.parse((exported.content as any[])[0].text);
  assert.equal(payload.count, 1);
  assert.equal(PNG.sync.read(await readFile(payload.saved[0])).width, 2);
  assert.ok(
    calls.includes("/files") &&
      calls.includes("/skills/search") &&
      calls.includes("read_design"),
  );
  // Startup diagnostics belong on stderr; stdout is reserved for MCP frames.
  assert.match(
    errors,
    new RegExp(`^\\[tools\\] registered \\d+ tools on port ${port}\\n$`),
  );
  await new Promise<void>((done) => mock.close(() => done()));
  const unavailable = await client.callTool({
    name: "list_files",
    arguments: {},
  });
  assert.equal(unavailable.isError, true);
  assert.match(JSON.stringify(unavailable), /Start the local Runtime/);
  console.log(
    `npm 包验证通过：${metadata.name}@${metadata.version}，${catalog.length} 个 MCP 工具。`,
  );
  console.log(
    "已验证独立安装、CLI、stdio 握手、工具发现、模拟 Runtime 转发和 PNG 导出；未操作真实 Figma 画布。",
  );
} finally {
  await client?.close();
  if (mock.listening)
    await new Promise<void>((done) => mock.close(() => done()));
  await rm(directory, { recursive: true, force: true });
}
