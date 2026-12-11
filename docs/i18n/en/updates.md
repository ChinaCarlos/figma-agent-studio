## Check and review

Opening the plugin triggers a version check after it connects to Runtime. You can also check in Settings → General. Results show component versions, release notes and history. A suitable idle moment may show an update dialog; Remind later delays it for 24 hours, and Ignore applies only to that version.

An offline check preserves the last successful result and reports the failure. Cached results are not proof of a fresh check. The website and plugin do not silently replace installed components.

## Update each component

Stop active tasks and Runtime. In the repository run `git pull --ff-only`, `pnpm install --frozen-lockfile`, `pnpm build`, then `pnpm start`. Keep settings.json and .local; resolve your own uncommitted changes before pulling. Reopen the plugin or replace its ZIP files.

For external MCP, restart the process using `npx -y figma-agent-studio-mcp@beta`; globally installed users run `npm install -g figma-agent-studio-mcp@beta`. Fixed-version configurations need an explicit version change.
