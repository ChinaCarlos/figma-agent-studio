import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installSnippet,
  installationPrompt,
  type McpInstallation,
} from "../packages/shared/src/mcp-installation.js";
const exec = promisify(execFile);

test("installation commands preserve arguments with spaces, apostrophes and shell metacharacters", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "mcp-install-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const binary = join(dir, "client's executable.cjs");
  await writeFile(
    binary,
    "#!/usr/bin/env node\nconsole.log(JSON.stringify(process.argv.slice(2)))\n",
    { mode: 0o700 },
  );
  const info: McpInstallation = {
    name: "figma_studio",
    shell: "posix",
    clients: { codex: binary, "claude-code": binary },
    server: {
      command: "/path with spaces/node",
      args: ["/project's $(printf UNEXPECTED)/dist/mcp/index.js"],
      env: { FIGMA_STUDIO_PORT: "32123" },
    },
  };
  for (const client of ["codex", "claude-code"] as const) {
    const result = JSON.parse(
      (await exec("/bin/sh", ["-c", installSnippet(info, client)])).stdout,
    );
    assert.deepEqual(result.slice(-3), [
      "--",
      info.server.command,
      ...info.server.args,
    ]);
    assert.ok(result.includes("FIGMA_STUDIO_PORT=32123"));
    assert.equal(result.includes("--scope"), client === "claude-code");
    assert.doesNotMatch(installSnippet(info, client), /TASK_TOKEN|API_KEY/);
  }
  assert.deepEqual(JSON.parse(installSnippet(info, "cursor")), {
    mcpServers: { figma_studio: info.server },
  });
  const prompt = installationPrompt(info, "cursor");
  assert.match(prompt, /Preserve all other MCP entries/);
  assert.match(prompt, /Do not generate, edit, or delete Figma layers/);
  assert.match(prompt, /32123/);
  assert.match(prompt, /~\/.cursor\/mcp.json/);
});
test("Windows installation text uses PowerShell invocation and literal string escaping", () => {
  const info: McpInstallation = {
    name: "figma_studio",
    shell: "powershell",
    clients: { codex: "C:\\Program Files\\codex.exe", "claude-code": "claude" },
    server: {
      command: "C:\\Node\\node.exe",
      args: ["C:\\user's files\\mcp.js"],
      env: { FIGMA_STUDIO_PORT: "32123" },
    },
  };
  const command = installSnippet(info, "codex");
  assert.ok(command.startsWith("& 'C:\\Program Files\\codex.exe'"));
  assert.ok(command.includes("'C:\\user''s files\\mcp.js'"));
});
