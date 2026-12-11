À l’ouverture, le plugin vérifie les versions après sa connexion au Runtime. Une vérification manuelle est disponible dans les réglages généraux. La notification attend un moment approprié ; vous pouvez la reporter de 24 heures ou ignorer cette version. Une panne réseau conserve l’ancien résultat en signalant l’échec.

Arrêtez tâches et Runtime, puis exécutez git pull --ff-only, pnpm install --frozen-lockfile, pnpm build et pnpm start. Gardez settings.json et .local et traitez vos changements non commités avant de tirer. Rouvrez le plugin ou remplacez son ZIP.

Pour MCP, relancez le processus avec le tag beta. En installation globale : npm install -g figma-agent-studio-mcp@beta. Une version fixe doit être modifiée explicitement. Les autres composants ne sont pas mis à jour automatiquement.
