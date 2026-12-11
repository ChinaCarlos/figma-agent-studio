## Источники знаний

Skills описывают методы и правила дизайна. По умолчанию настроены адреса designer-skills и UI UX Pro Max, но их тексты не встроены. Создайте индекс в настройках. Агент выбирает нужные Skills по этапам, а не загружает все инструкции сразу.

Поддерживаются публичные GitHub-репозитории, ветки, теги, коммиты и подкаталоги. Авторизация частных репозиториев и GitHub Enterprise не поддерживается. Первая загрузка закрепляет ревизию; затем используется кэш. Индекс обновляется вручную, текущие задачи сохраняют прежнюю версию.

## Свой пакет

Загрузите SKILL.md в UTF-8 или ZIP с папками навыков. Нужны YAML name, description и текст инструкций. Ссылки на ресурсы — относительные.

```markdown
---
name: product-ui-review
description: Review editable UI against the supplied product design system.
---

Read the user-provided design system before choosing visual tokens.
Keep text, controls and icons editable.
Inspect the rendered result and report unresolved differences.
```

Лимиты: 10 МБ на загрузку, 25 МБ и 1000 элементов после распаковки, 512 КБ на SKILL.md. Скрипты не исполняются. Удаление убирает только импортированную копию и блокируется, пока её использует задача.

Файлы находятся в .local/skills/. Полный кэш можно читать без GitHub, но модельный сервис должен оставаться доступным.
