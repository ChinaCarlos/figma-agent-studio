import { ENGINE_NAMES, type CliEngineId } from "./engines.js";

export const MCP_NPM_PACKAGE = "figma-agent-studio-mcp@beta";

export type McpInstallation = {
  name: "figma_studio";
  server: {
    command: string;
    args: string[];
    env: { FIGMA_STUDIO_PORT: string };
  };
  clients: { codex: string; "claude-code": string };
  shell: "posix" | "powershell";
};

export function npmMcpServer(
  port: number,
  platform: string,
): McpInstallation["server"] {
  const windows = platform === "win32";
  return {
    command: windows ? "cmd" : "npx",
    args: [...(windows ? ["/c", "npx"] : []), "-y", MCP_NPM_PACKAGE],
    env: { FIGMA_STUDIO_PORT: String(port) },
  };
}

export function installSnippet(info: McpInstallation, engine: CliEngineId) {
  if (engine === "cursor")
    return JSON.stringify(
      { mcpServers: { [info.name]: info.server } },
      null,
      2,
    );
  const args =
    engine === "codex"
      ? [
          info.clients.codex,
          "mcp",
          "add",
          info.name,
          "--env",
          `FIGMA_STUDIO_PORT=${info.server.env.FIGMA_STUDIO_PORT}`,
          "--",
          info.server.command,
          ...info.server.args,
        ]
      : [
          info.clients["claude-code"],
          "mcp",
          "add",
          "--scope",
          "user",
          "--transport",
          "stdio",
          info.name,
          "--env",
          `FIGMA_STUDIO_PORT=${info.server.env.FIGMA_STUDIO_PORT}`,
          "--",
          info.server.command,
          ...info.server.args,
        ];
  const quote =
    info.shell === "powershell"
      ? (value: string) => `'${value.replace(/'/g, "''")}'`
      : (value: string) =>
          /^[A-Za-z0-9_./:@=-]+$/.test(value)
            ? value
            : `'${value.replace(/'/g, `'"'"'`)}'`;
  return (info.shell === "powershell" ? "& " : "") + args.map(quote).join(" ");
}

export function installationPrompt(info: McpInstallation, engine: CliEngineId) {
  return `Configure the local Figma Agent Studio MCP server for ${ENGINE_NAMES[engine]} on this computer.
Preserve all other MCP entries. Add or update only the server named ${info.name}. Do not change authentication, model settings, or approval policies. Do not install unrelated packages.
First verify that Node.js 22 or newer and npm/npx are available on PATH, and that the selected client is installed. Use the published npm package ${MCP_NPM_PACKAGE}; no local MCP script path is required. The first launch needs network access to download the package and its dependencies. ${engine === "cursor" ? "Merge the following JSON into ~/.cursor/mcp.json (or the user's configured Cursor MCP file); do not replace the entire file." : "Use the CLI's supported MCP configuration commands. The following command adds a user-level stdio server; if that name already exists, update just that entry instead of creating a duplicate."}

${installSnippet(info, engine)}

The local Figma Agent Studio Runtime must be running and its Figma plugin open. The npm package does not install or start the Runtime or the Figma plugin. The service port is ${info.server.env.FIGMA_STUDIO_PORT}. Preserve FIGMA_STUDIO_PORT from the provided configuration. This is a stdio MCP server, not an HTTP MCP endpoint. No API key, pairing code, or internal task token is required for this external-client setup.
After configuration, verify that the client discovers the server and its tools, then call list_files to check Runtime connectivity. An empty file list means no Figma plugin is connected. Report the actual result and whether a client restart is needed. Do not generate, edit, or delete Figma layers during installation verification.`;
}
