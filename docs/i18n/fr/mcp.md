## Trois composants

Le plugin agit sur Figma, le Runtime gère tâches et Skills, et le paquet figma-agent-studio-mcp relie les clients IA externes au Runtime via stdio. Il ne lance ni n’installe les deux autres composants.

Démarrez Runtime, puis le plugin, puis configurez le client externe :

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

Codex : `codex mcp add figma_studio -- npx -y figma-agent-studio-mcp@beta`.

Claude Code : `claude mcp add --scope user --transport stdio figma_studio -- npx -y figma-agent-studio-mcp@beta`. Cursor utilise le JSON ci-dessus.

Sur Windows, utilisez cmd avec /c, npx, -y et le nom du paquet. Pour un autre port, copiez la configuration générée dans les réglages du plugin, contenant FIGMA_STUDIO_PORT.

Les outils couvrent lecture, création, modification, captures, export et Skills. Les assistants intégrés sont connectés automatiquement. Redémarrez le processus MCP après une mise à jour. Mettre à jour npm ne met pas à jour Runtime ni le plugin.
