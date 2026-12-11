Use the root pnpm workspace and lockfile. Shared orchestration lives in Runtime, native protocols in engine adapters, React UI in the plugin and stdio tools in the MCP package. Figma main-thread changes need a rebuild and reopening the plugin.

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm docs:check
```

[CONTRIBUTING](contributing.md)
