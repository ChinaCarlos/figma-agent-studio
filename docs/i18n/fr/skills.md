## Des méthodes à la demande

Les Skills décrivent des méthodes et des contraintes de conception. À la première installation, seule l’adresse du dépôt designer-skills est préconfigurée. Créez l’index dans les réglages pour que l’agent consulte les instructions utiles à chaque étape. UI UX Pro Max est une extension facultative. Vous pouvez créer des maquettes filaires et des interfaces en couleur sans l’installer. Les mises à jour conservent vos sources et vos préférences.

Ajoutez un dépôt GitHub public, une branche, un tag, un commit ou un sous-dossier. L’authentification des dépôts privés et GitHub Enterprise ne sont pas pris en charge. Le premier accès télécharge une révision précise ; les suivants utilisent le cache. La mise à jour est manuelle et une tâche active conserve sa version.

## Importer vos règles

Chargez un SKILL.md UTF-8 ou un ZIP de dossiers Skills. Le YAML doit contenir name, description et un corps d’instructions. Utilisez des chemins relatifs.

```markdown
---
name: product-ui-review
description: Review editable UI against the supplied product design system.
---

Read the user-provided design system before choosing visual tokens.
Keep text, controls and icons editable.
Inspect the rendered result and report unresolved differences.
```

Limites : 10 Mo à l’envoi, 25 Mo et 1000 entrées après extraction, 512 Ko par SKILL.md. Aucun script n’est exécuté. La désinstallation efface la copie importée, sans toucher au fichier original ; elle est bloquée pendant son utilisation.

Les fichiers sont dans .local/skills/. Le cache complet reste lisible sans GitHub, mais le service de modèle doit être accessible.
