Le site utilise Rspress 2 et GitHub Actions Pages. L’anglais est la langue par défaut ; accueil, navigation et guides principaux existent en six langues. Les références techniques détaillées pointent explicitement vers leur original chinois. Les traductions sont dans docs/i18n ; ne modifiez pas les pages générées.

```bash
pnpm docs:dev
pnpm docs:check
pnpm docs:preview
```

Les changements de main déploient le site ; les PR ne font que les vérifications. Configurez Pages avec GitHub Actions. Le déploiement du site ne publie pas npm et ne remplace pas les ZIP du plugin.
