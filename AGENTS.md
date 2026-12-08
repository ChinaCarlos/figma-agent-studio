# Project development

Build an editable Figma design agent with a React chat UI, a local multi-engine CLI host, and a separately usable MCP server. Keep the plugin and external MCP entry points functional.

- Human documentation is Chinese. UI copy uses the shared translation catalogue, defaults to English, and supports Simplified Chinese, Traditional Chinese (Taiwan), Japanese, Russian, and French. Machine prompts, skill instructions, and code identifiers are English.
- Use `bridge.config.json` for all ports. Never hard-code old bridge ports.
- Never log or send Codex credentials to the plugin. Configure MCP only for child processes.
- Display only actual agent events and public reasoning summaries. Never fabricate reasoning, progress, or successful canvas writes.
- Flow annotations are editable arrows and labels by default. Keep them with the screens in a shared section; lock only the annotation group.
- Preserve upstream license notices in `vendor/`. Skills are user-managed GitHub sources or local SKILL.md/ZIP imports with revision-pinned local storage, not bundled or global installations. Importing never executes scripts; uninstalling a local package removes its imported copy and is blocked while an active task uses it.
- Run `pnpm check`. Protocol simulations are not real Figma integration tests; document that distinction.

- Share task orchestration, Skills, Figma scopes, attachments and normalized UI events across engines. Keep Codex app-server, Claude Code SDK and Cursor ACP protocol logic in their own adapters; these CLI adapters must not call vendor HTTP endpoints directly. User-configured API assistants call their selected endpoint only from the local Runtime, with credentials held in the OS credential store. Never include secrets in UI state, logs, transcripts or Git. Legacy sessions without an engine belong to Codex; cross-engine continuation requires a new session. Custom assistant names are limited to six Unicode code points.
