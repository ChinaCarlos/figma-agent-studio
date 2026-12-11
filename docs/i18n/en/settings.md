## Files and responsibilities

Ordinary preferences live in `settings.json` beside `bridge.config.json` in the Runtime installation directory. They include language, theme, mode, output style, window size, engine preferences, executable paths, public API assistant configuration and update state. The plugin and browser use the same Runtime settings.

Conversations, attachments, drafts and task files live in `.local/`. Skills use `.local/skills/`. API keys stay in the OS credential store; CLI authentication belongs to the respective CLI.

## Backup and upgrade

Keep settings.json and .local when upgrading Runtime. Reinstalling only the plugin does not remove these files. Deleting the service directory does. Copying settings.json to another machine does not transfer API keys or guarantee valid executable paths.

Prefer editing in the UI. For manual changes, stop Runtime first and keep valid JSON. Invalid files stop startup rather than being silently replaced. Failed saves are reported; a disconnected plugin cannot save new preferences.
