The website uses Rspress 2 and GitHub Actions Pages. English is the default; six languages cover the homepage, navigation and core guides. Detailed engineering references retain a clearly linked Chinese source. Translations are maintained in docs/i18n; the generated pages directory must not be edited.

```bash
pnpm docs:dev
pnpm docs:check
pnpm docs:preview
```

Push relevant changes to main to deploy the site. Pull requests only run checks. Pages must use GitHub Actions as its source. Website deployment does not publish npm or replace plugin ZIPs.
