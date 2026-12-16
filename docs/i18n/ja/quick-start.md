## 必要な環境

Node.js 22.12+、pnpm 10、Git、Figma Desktop を用意してください。Codex、Claude Code、Cursor Agent のいずれか 1 つをインストールしてログインするか、後で独自 API を設定します。モデルの利用権限と料金は各サービスに従います。

## Runtime を起動

```bash
git clone https://github.com/ChinaCarlos/figma-agent-studio.git
cd figma-agent-studio
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

ターミナルを開いたままにします。既定のアドレスは `http://127.0.0.1:21998` です。ブラウザーだけでは Figma のキャンバスを編集できません。

## プラグインを導入

Figma Desktop で編集可能なファイルを開き、Plugins → Development → Import plugin from manifest から `dist/plugin/manifest.json` を選択します。Figma Agent Studio を起動し、アシスタントと Figma Bridge の接続を確認してください。

設定でログイン、モデルと Skills のインデックスを確認します。目的を直接伝えてください。相談、ワイヤーフレーム、カラー UI、操作できるプレビューに応じて AI がツールを選びます。一般設定のデザインは初期状態で自動です。今回の依頼と元のデザインが優先されます。

ZIP はプラグインのみ、npm は外部 MCP アダプターです。どちらも Runtime を含みません。[MCP 設定](mcp.md) と [FAQ](faq.md) も参照してください。
