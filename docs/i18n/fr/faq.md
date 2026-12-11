## Le navigateur est connecté, mais pas Figma

Les connexions sont distinctes. Le navigateur accède au Runtime ; le Bridge exige un plugin ouvert dans le bon fichier et la bonne page. Vérifiez le manifest et les deux indicateurs.

## Le CLI existe, mais le modèle échoue

Un exécutable ne garantit ni authentification, ni proxy, ni quota, ni accès au modèle. Relancez le diagnostic dans les réglages et le terminal. Testez une vraie réponse et un appel d’outil ; une liste de modèles réussie ne suffit pas.

## Port occupé ou ZIP introuvable

Ne lancez pas Runtime deux fois. Ports par défaut : Runtime 21998, UI 21999, site 22000, dans bridge.config.json. Reconstruisez après modification. Le dépôt est public : en cas de 404, vérifiez version et nom du fichier dans Releases. Ne fournissez aucun GitHub Token au plugin.

## Raisonnement, hors ligne et mises à jour

Seuls les événements réels et les résumés publics sont affichés. Le cache Skills fonctionne sans GitHub, mais un modèle cloud exige une connexion. La vérification des versions est automatique ; le remplacement des fichiers reste manuel.

Pour signaler un problème, joignez un résultat pnpm doctor expurgé, les versions, le système et les étapes. Ne joignez pas settings.json, .local ou les fichiers d’authentification.
