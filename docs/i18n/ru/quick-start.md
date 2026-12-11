## Подготовка

Нужны Node.js 22.12+, pnpm 10, Git и Figma Desktop. Установите и авторизуйте один CLI: Codex, Claude Code или Cursor Agent. Можно вместо него добавить API-ассистента. Доступ и оплату модели предоставляет выбранный провайдер.

## Запуск Runtime

```bash
git clone https://github.com/ChinaCarlos/figma-agent-studio.git
cd figma-agent-studio
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Оставьте терминал открытым. Адрес по умолчанию — http://127.0.0.1:21998. Браузер показывает чат, но сам не получает доступ к холсту Figma.

## Плагин и первый макет

В Figma Desktop откройте редактируемый файл, выберите Plugins → Development → Import plugin from manifest и укажите dist/plugin/manifest.json. Запустите Figma Agent Studio, проверьте индикаторы ассистента и Figma Bridge.

В настройках проверьте модель и вход, затем создайте индекс Skills. Выберите Create in Figma и Colored UI либо Wireframe. Начните с небольшой задачи и проверьте реальный результат. Режим Plan обсуждает проект без изменения холста. Держите плагин открытым во время работы.

ZIP содержит только плагин, а npm-пакет — MCP-адаптер. Runtime устанавливается отдельно. См. [MCP](mcp.md) и [частые вопросы](faq.md).
