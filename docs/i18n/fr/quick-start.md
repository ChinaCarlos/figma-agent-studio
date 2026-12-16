## Prérequis

Installez Node.js 22.12+, pnpm 10, Git et Figma Desktop. Connectez un seul CLI pris en charge : Codex, Claude Code ou Cursor Agent. Vous pouvez aussi ajouter votre propre assistant API. Les droits d’accès et la facturation dépendent du fournisseur de modèle.

## Lancer le Runtime

```bash
git clone https://github.com/ChinaCarlos/figma-agent-studio.git
cd figma-agent-studio
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Gardez le terminal ouvert. L’adresse par défaut est http://127.0.0.1:21998. Le navigateur affiche le chat, mais ne peut pas modifier seul le canevas Figma.

## Importer et créer

Dans un fichier Figma modifiable, choisissez Plugins → Development → Import plugin from manifest et sélectionnez dist/plugin/manifest.json. Ouvrez Figma Agent Studio et vérifiez les indicateurs de l’assistant et du Bridge.

Vérifiez la connexion, le modèle et l’index Skills dans les réglages. Décrivez votre objectif. Demandez une analyse, une maquette filaire, une interface soignée ou un aperçu interactif. L’assistant choisit les outils. Le style défini dans les réglages généraux est automatique par défaut et cède la priorité à la demande en cours et à la maquette existante.

Le ZIP contient uniquement le plugin ; le paquet npm est un adaptateur MCP. Aucun n’inclut le Runtime. Consultez [MCP](mcp.md) et la [FAQ](faq.md).
