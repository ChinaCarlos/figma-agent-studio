サイトは Rspress 2 と GitHub Actions Pages を使用します。既定は英語、トップ・ナビ・主要ガイドは 6 言語です。詳細技術資料は中国語原文を明示してリンクします。翻訳は docs/i18n に保存し、生成ページを直接編集しません。

```bash
pnpm docs:dev
pnpm docs:check
pnpm docs:preview
```

main の関連変更でサイトをデプロイし、PR は検査のみ行います。Pages の Source は GitHub Actions にします。サイトのデプロイは npm 公開や ZIP の置き換えを行いません。
