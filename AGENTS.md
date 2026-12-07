# Project development

Build an editable Figma design agent with a React chat UI, a local Codex host, and a separately usable MCP server. Keep the plugin and external MCP entry points functional.

- Human documentation and UI copy are Chinese. Machine prompts, skill instructions, and code identifiers are English.
- Use `bridge.config.json` for all ports. Never hard-code old bridge ports.
- Never log or send Codex credentials to the plugin. Configure MCP only for child processes.
- Display only actual agent events and public reasoning summaries. Never fabricate reasoning, progress, or successful canvas writes.
- Flow annotations are editable arrows and labels by default. Keep them with the screens in a shared section; lock only the annotation group.
- Preserve upstream license notices in `vendor/`. Selected skills are versioned project resources, not global installations.
- Run `pnpm check`. Protocol simulations are not real Figma integration tests; document that distinction.
