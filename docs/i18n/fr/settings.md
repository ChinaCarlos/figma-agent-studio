Les préférences sont dans settings.json, à côté de bridge.config.json dans le dossier Runtime : langue, thème, modes, fenêtre, modèles, chemins CLI, paramètres API publics et mises à jour. Le navigateur et le plugin lisent le même fichier.

Conversations, pièces jointes et brouillons sont dans .local ; les Skills dans .local/skills ; les clés API dans le trousseau système. Chaque CLI gère son authentification.

Conservez settings.json et .local lors des mises à jour. Réinstaller le plugin ne les supprime pas, effacer le dossier du service les supprime. Copier les réglages ne transfère pas les clés. Pour une modification manuelle, arrêtez Runtime et gardez un JSON valide. Les échecs sont signalés, pas masqués par une réinitialisation.
