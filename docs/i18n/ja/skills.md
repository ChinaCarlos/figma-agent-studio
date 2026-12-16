## 必要な知識を読み込む

Skills は設計手法や制約を記述した文書です。新規インストール時は designer-skills のリポジトリ URL だけが登録されています。設定でインデックスを作成すると、AI が必要なスキルを検索して読み込みます。UI UX Pro Max は任意の拡張機能で、導入しなくてもワイヤーフレームやカラー UI を作成できます。アップデート後も登録済みのソースと設定は維持されます。

公開 GitHub リポジトリ、ブランチ、タグ、コミット、サブディレクトリを指定できます。非公開リポジトリ認証と GitHub Enterprise は未対応です。初回は固定リビジョンをダウンロードしてキャッシュします。更新は手動で、実行中タスクは元の版を使います。

## 独自の規範

UTF-8 の SKILL.md または ZIP をアップロードします。YAML の name、description と本文が必須です。相対パスとファイル名の大文字・小文字を保ってください。

```markdown
---
name: product-ui-review
description: Review editable UI against the supplied product design system.
---

Read the user-provided design system before choosing visual tokens.
Keep text, controls and icons editable.
Inspect the rendered result and report unresolved differences.
```

アップロードは 10 MB、展開後は 25 MB / 1000 エントリー、SKILL.md 単体は 512 KB まで。スクリプト実行や依存関係の導入は行いません。アンインストールは取り込んだコピーだけを削除し、使用中は拒否されます。

保存先は `.local/skills/` です。キャッシュ済みのものは GitHub に接続できなくても読めますが、モデルサービスは利用可能である必要があります。
