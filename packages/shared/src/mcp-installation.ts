import { ENGINE_NAMES, type CliEngineId } from "./engines.js";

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
First verify that the Node executable and MCP script below exist. ${engine === "cursor" ? "Merge the following JSON into ~/.cursor/mcp.json (or the user's configured Cursor MCP file); do not replace the entire file." : "Use the CLI's supported MCP configuration commands. The following command adds a user-level stdio server; if that name already exists, update just that entry instead of creating a duplicate."}

${installSnippet(info, engine)}

The local Figma Agent Studio service must be running and its Figma plugin open. The service port is ${info.server.env.FIGMA_STUDIO_PORT}. This is a stdio MCP server, not an HTTP MCP endpoint. No API key, pairing code, or internal task token is required for this external-client setup.
After configuration, verify that the client discovers the server and its tools. Report the actual result and whether a client restart is needed. Do not generate, edit, or delete Figma layers during installation verification.`;
}
