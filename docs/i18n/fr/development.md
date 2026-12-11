Utilisez le workspace pnpm et le lockfile racine. Runtime partage l’orchestration, les adaptateurs isolent les protocoles, le plugin fournit React UI et MCP les outils stdio. Les changements du thread Figma exigent une reconstruction et une réouverture du plugin.

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm docs:check
```

[CONTRIBUTING](contributing.md)
