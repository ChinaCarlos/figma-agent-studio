ルートの pnpm workspace とロックファイルを使用します。Runtime は共通編成、アダプターは固有プロトコル、プラグインは React UI、MCP は stdio ツールを担います。Figma 主スレッドの変更後は再ビルドとプラグイン再起動が必要です。

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm docs:check
```

[CONTRIBUTING](contributing.md)
