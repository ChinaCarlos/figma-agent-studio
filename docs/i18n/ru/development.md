Используйте корневой pnpm workspace и lockfile. Runtime объединяет задачи, адаптеры хранят протоколы, плагин — React UI, MCP — stdio-инструменты. Изменения основного потока Figma требуют сборки и повторного открытия плагина.

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm docs:check
```

[CONTRIBUTING](contributing.md)
