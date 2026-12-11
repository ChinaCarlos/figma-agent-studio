## 3 つの役割

プラグインが Figma を操作し、Runtime が会話・タスク・Skills を管理します。npm の figma-agent-studio-mcp は外部 AI クライアント向け stdio アダプターで、他の 2 つを起動しません。

Runtime → Figma プラグイン → 外部クライアントの順に起動し、設定します。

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

Codex は `codex mcp add figma_studio -- npx -y figma-agent-studio-mcp@beta`。Claude Code は `claude mcp add --scope user --transport stdio figma_studio -- npx -y figma-agent-studio-mcp@beta`。Cursor は上記 JSON を使用します。

Windows では command を cmd、引数を /c、npx、-y、パッケージ名にします。ポート変更時はプラグイン設定が生成する FIGMA_STUDIO_PORT 付きの設定を使ってください。

読み取り、編集、作成、スクリーンショット、書き出し、Skills を利用できます。プラグイン内の AI は自動接続します。MCP 更新後はクライアントを再起動します。npm 更新は Runtime やプラグインの更新とは別です。
