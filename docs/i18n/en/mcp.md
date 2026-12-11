## Three components

The Figma plugin executes canvas operations. The local Runtime manages sessions, tasks and Skills. The npm package `figma-agent-studio-mcp` is a stdio adapter that connects external AI clients to that Runtime. It does not start or install the other two components.

Start Runtime, open the Figma plugin, then configure an external client:

```json
{
  "mcpServers": {
    "figma_studio": {
      "command": "npx",
      "args": ["-y", "figma-agent-studio-mcp@beta"]
    }
  }
}
```

For Codex: `codex mcp add figma_studio -- npx -y figma-agent-studio-mcp@beta`.

For Claude Code: `claude mcp add --scope user --transport stdio figma_studio -- npx -y figma-agent-studio-mcp@beta`.

Cursor uses the JSON above. On Windows use `cmd` with arguments `/c`, `npx`, `-y`, `figma-agent-studio-mcp@beta`. For a custom port, use the commands generated in plugin Settings → MCP configuration, which include `FIGMA_STUDIO_PORT`.

## Capabilities and updates

Tools support reading, editing, creating, screenshots, exports and on-demand Skills. Exports are exposed through MCP, not a dedicated plugin UI. Internal assistants are wired automatically; do not duplicate their setup.

Restart the external client’s MCP process to refresh the beta tag. Inspect the installed version with `npx -y figma-agent-studio-mcp@beta --version`. Updating this package does not update the Runtime or plugin.
