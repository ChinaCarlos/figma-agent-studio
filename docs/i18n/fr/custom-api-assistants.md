Dans Settings → AI assistants, ajoutez un assistant API. Le nom est limité à 6 caractères Unicode. Renseignez Base URL, clé et modèle d’une API compatible OpenAI Chat Completions. Testez réponse réelle, streaming et aller-retour d’appel d’outil avant de sauvegarder.

Vous pouvez créer, modifier et supprimer plusieurs profils. Supprimer l’assistant par défaut rétablit Codex et actualise les sélecteurs. Une tâche en cours peut bloquer un changement incompatible.

La clé est conservée dans le trousseau système ; settings.json contient les paramètres publics et une référence. Le Runtime local effectue les appels. Images et outils dépendent du fournisseur. L’historique API est géré avec une limite de contexte et ne réutilise pas les ID de sessions CLI.
