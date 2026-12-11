## The browser connects, but Figma does not

These are different connections. The browser talks to Runtime; Figma Bridge requires the plugin to remain open in the correct file and page. Check the imported manifest and the two indicators separately.

## The CLI exists, but the model fails

An executable does not prove authentication, proxy access, quota or model permissions. Recheck the assistant in Settings and verify the same CLI in a terminal. API assistants should pass a real response and tool-call test; a successful model-list request is insufficient.

## Port conflict or download 404

Avoid starting Runtime twice. Defaults are Runtime 21998, UI development 21999 and website 22000, all in `bridge.config.json`. Rebuild after changing ports. The repository is public; if a ZIP link returns 404, check the version and filename on Releases. Never provide a GitHub token to the plugin.

## No complete reasoning trace?

The interface shows real progress, tool calls and public summaries the provider exposes. It does not invent or reveal private internal reasoning.

## Can I work offline or update automatically?

Cached Skills can be read without GitHub; uncached files and cloud model calls still need connectivity. The plugin checks for updates but cannot replace its own files. Follow the component-specific update steps.

## Report an issue

Run `pnpm doctor` and include system, component versions, engine, steps and expected/actual results. Remove secrets and private design data. Never attach settings.json, .local or raw CLI credentials.
