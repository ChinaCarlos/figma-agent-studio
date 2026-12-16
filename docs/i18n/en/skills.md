## Add knowledge, not another model

Skills describe design methods and constraints. New installations start with the designer-skills repository address only. Build the index in Settings → Skills. The agent reads relevant skills as needed. UI UX Pro Max is an optional extension. You can create wireframes and visual designs without installing it. Upgrades preserve your existing sources and preferences.

## Sources and updates

Add a public GitHub repository, branch, tag, commit or subdirectory. Private repository authentication and GitHub Enterprise are not supported. First use downloads a pinned revision and license; later reads reuse the cache. Update the index manually to discover newer content. Active tasks keep their original revision.

## Import your own

Upload UTF-8 `SKILL.md` or a ZIP containing skill directories. Each skill needs YAML `name`, `description` and instructions. Use relative resource paths and preserve the filename’s case. Upload limit: 10 MB; extracted limit: 25 MB and 1000 entries; each SKILL.md: 512 KB.

```markdown
---
name: product-ui-review
description: Review editable UI against the supplied product design system.
---

Read the user-provided design system before choosing visual tokens.
Keep text, controls and icons editable.
Inspect the rendered result and report unresolved differences.
```

Imports do not execute scripts or install dependencies. Uninstalling removes only the imported copy and is blocked while a task uses it. Files and indexes live in `.local/skills/`, not settings.json. Cached skills can work when GitHub is unavailable, but the model service must still be reachable.
