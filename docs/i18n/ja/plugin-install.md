先に Runtime を起動します。ソースをビルドして dist/plugin/manifest.json を導入するか、公開 Releases から ZIP を固定ディレクトリに展開してください。Figma Desktop の Plugins → Development → Import plugin from manifest で選択します。

更新時はタスクを終了しプラグインを閉じ、バックアップ後に同じディレクトリのファイルを置き換えます。移動した場合は manifest を再インポートしてください。再起動後、設定で各コンポーネントの版を確認します。

ZIP に Runtime や MCP は含まれません。各版の添付ファイルは保持されます。SHA256SUMS で整合性を確認できます。404 は版・ファイル名を確認し、プラグインに GitHub Token を渡さないでください。
