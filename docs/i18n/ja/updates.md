プラグインを開いて Runtime に接続すると更新を確認します。設定 → 通用から手動確認も可能です。タスクなどを妨げないタイミングで通知し、24 時間後の再通知やその版の無視を選べます。通信失敗時は前回の結果を残し、今回成功したと偽りません。

Runtime とタスクを停止して git pull --ff-only、pnpm install --frozen-lockfile、pnpm build、pnpm start を実行します。settings.json と .local を残してください。プラグインは再度開くか ZIP を置き換えます。

外部 MCP は beta タグを使うプロセスを再起動します。グローバル導入時は npm install -g figma-agent-studio-mcp@beta。固定版は設定を書き換えます。各コンポーネントの更新は別々です。
