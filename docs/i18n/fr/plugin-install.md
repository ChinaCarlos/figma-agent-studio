Lancez d’abord Runtime. Construisez les sources et importez dist/plugin/manifest.json, ou décompressez le ZIP public de Releases dans un dossier permanent. Dans Figma Desktop : Plugins → Development → Import plugin from manifest.

Pour mettre à jour, terminez les tâches, fermez le plugin, conservez une sauvegarde et remplacez les fichiers dans le dossier initial. Si le chemin change, importez le nouveau manifest. Rouvrez le plugin et vérifiez les versions des composants.

Le ZIP ne contient ni Runtime ni MCP. Les archives historiques sont conservées. Comparez le SHA-256 avec SHA256SUMS. Une erreur 404 nécessite de vérifier version et nom du fichier, pas de fournir un GitHub Token.
