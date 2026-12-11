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

設定で AI のログインとモデルを確認し、Skills のインデックスを作成します。「Figma に生成」とカラー UI またはワイヤーフレームを選び、小さな要件から試してください。計画モードではキャンバスを変更しません。プラグインは実行中も開いたままにします。

ZIP はプラグインのみ、npm は外部 MCP アダプターです。どちらも Runtime を含みません。[MCP 設定](mcp.md) と [FAQ](faq.md) も参照してください。
