## Компоненты

Плагин работает с холстом, Runtime управляет задачами и Skills, а npm-пакет figma-agent-studio-mcp связывает внешние AI-клиенты с Runtime через stdio. Он не устанавливает и не запускает остальные компоненты.

Сначала Runtime, затем плагин Figma, потом внешний клиент:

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

Codex: `codex mcp add figma_studio -- npx -y figma-agent-studio-mcp@beta`.

Claude Code: `claude mcp add --scope user --transport stdio figma_studio -- npx -y figma-agent-studio-mcp@beta`. Cursor использует JSON выше.

В Windows команда cmd с аргументами /c, npx, -y и именем пакета. Для другого порта копируйте конфигурацию из настроек плагина: она содержит FIGMA_STUDIO_PORT.

Доступны чтение, создание, правки, снимки, экспорт и Skills. Встроенные ассистенты подключаются автоматически. Обновление npm требует перезапуска MCP-процесса и не обновляет Runtime или плагин.
