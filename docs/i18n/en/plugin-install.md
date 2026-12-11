## Install

First start the local Runtime. Build from source and import `dist/plugin/manifest.json`, or download a plugin ZIP from the public GitHub Releases page and extract it into a permanent directory. In Figma Desktop choose Plugins → Development → Import plugin from manifest, then run Figma Agent Studio.

## Update

Finish active tasks and close the plugin. Keep a backup, then replace the files in the original imported directory with the new ZIP contents. Reopen the plugin. If the path changes, import the new manifest again. Check component versions in Settings → General.

The ZIP does not include Runtime or MCP. Each release keeps its own files; downloads alone do not install an update. Compare the ZIP SHA-256 with the release’s SHA256SUMS. If a link returns 404, verify the release tag and asset name; repository membership is no longer required.
