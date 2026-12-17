# Figma 插件安装与更新

本 ZIP 是已经构建好的 Figma 开发插件，不需要重新编译。它不包含本地 Runtime 或 MCP 服务；请先按项目说明安装并启动 Runtime。

## 首次安装

1. 将 ZIP 解压到长期使用的固定目录，不要直接从压缩包内打开文件。
2. 在 Figma Desktop 的 Plugins → Development → Import plugin from manifest 中选择解压目录内的 `manifest.json`。
3. 运行 Figma Agent Studio，连接本地 Runtime。

## 更新已有插件

1. 完成当前设计任务，关闭 Figma 插件窗口。
2. 保留旧版本备份。将新 ZIP 解压到原来导入插件的目录，替换同名的 `manifest.json`、`code.js`、`index.html` 等文件。
3. 保持目录路径不变，再打开插件。若改变了目录位置，需要重新导入新的 `manifest.json`。
4. 在“设置 → 通用 → 版本更新”核对插件与服务版本。需要更新 Runtime 或外部 MCP 时，按各自说明处理。

插件不能自行安装或替换文件。仅下载 ZIP 不表示安装完成；普通配置由本地 Runtime 的 `settings.json` 保存，不在此 ZIP 中。不要删除服务目录中的 `settings.json` 或 `.local/`。

## beta.6 配套服务

请使用同一版本的 [Runtime 源码](https://github.com/ChinaCarlos/figma-agent-studio/tree/figma-agent-studio-mcp-v0.1.0-beta.6)，在项目根目录执行 `pnpm install --frozen-lockfile`、`pnpm build` 和 `pnpm start`。重新打开插件，在设置中查看构建信息。旧插件只能进行静态预检，升级后可检查字体、图片和手动修改冲突。

使用外部 MCP 客户端时，启动命令为 `npx -y figma-agent-studio-mcp@0.1.0-beta.6`。插件内的助手使用 Runtime 配套的 MCP。

## 下载与校验

项目仓库与 Release 附件已公开，无需具有仓库权限的 GitHub 账号即可下载。请从 [GitHub Releases](https://github.com/ChinaCarlos/figma-agent-studio/releases) 选择对应版本；若显示 404，检查版本标签与文件名是否存在，或返回发布页重新选择。插件不会索取或保存 GitHub Token。

每个 GitHub Release 使用独立版本标签及 ZIP 文件名，历史包不覆盖。Release 同时提供 `version.json`、`downloads.json` 和 `SHA256SUMS`。可将 ZIP 的 SHA-256 与校验文件比较。

- macOS：`shasum -a 256 figma-agent-studio-plugin-<版本号>.zip`
- Windows PowerShell：`Get-FileHash .\figma-agent-studio-plugin-<版本号>.zip -Algorithm SHA256`

主项目与服务安装：https://github.com/ChinaCarlos/figma-agent-studio

组件更新说明：https://github.com/ChinaCarlos/figma-agent-studio/blob/main/docs/updates.md
