## What you need

Use Node.js 22.12+, pnpm 10, Git and Figma Desktop. Install and sign in to one supported CLI (Codex, Claude Code or Cursor Agent), or configure your own API assistant later. You do not need all three CLIs. Model access and billing come from your provider.

## Start the local Runtime

```bash
git clone https://github.com/ChinaCarlos/figma-agent-studio.git
cd figma-agent-studio
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Keep the terminal running. The default address is `http://127.0.0.1:21998`; ports come from `bridge.config.json`. A browser can preview the chat UI but cannot edit the Figma canvas on its own.

## Import the plugin

In Figma Desktop, open an editable file. Choose **Plugins → Development → Import plugin from manifest** and select `dist/plugin/manifest.json`. Open Figma Agent Studio and check the assistant and Figma Bridge indicators. Keep the plugin open during tasks.

## Configure and create

Check login, model availability and the Skills index in Settings. Describe your goal directly. Ask for analysis, a wireframe, polished UI or a working preview, individually or together. Studio selects the tools. The optional design preference under General defaults to automatic. Your current request and existing design take priority.

The plugin ZIP contains no Runtime. The npm MCP package is an adapter for external clients; in-plugin assistants connect automatically. See [MCP setup](mcp.md) and [troubleshooting](faq.md).
