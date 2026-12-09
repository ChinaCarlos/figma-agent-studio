# 版本检查与更新

从 `0.1.0-beta.2` 起，插件、Runtime 和配套 MCP 使用统一发布版本。打开插件后，连接本地服务成功时自动检查一次 npm；“设置 → 通用 → 版本更新”可随时手动检查，查看更新说明、历史版本及各组件当前版本。Beta 构建检查 Beta 与正式版中的较新版本，正式构建只接受正式版；不会把 npm 暂存版本当成更新。

切换会话、开关设置和 WebSocket 重连不重复发起自动检查。真正重新打开插件会再次联网；同时发起的检查共用一次请求。检查不调用 AI 模型、不消耗模型 Token、不修改 Figma 画布，也不自动下载并替换正在运行的程序。

## 检查结果

- 有更新时，设置入口显示主题色小圆点，通用设置显示新版本及需要更新的组件。
- 检查中显示 Loading，按钮暂不可用。只有本次联网检查成功且没有更新，才显示已是最新版。
- 本地开发构建比 npm 发布版更新时，会明确显示“本地版本高于当前发布版”。
- 无网络、npm 暂存处理中、缺少或损坏更新说明时，显示实际失败状态并保留上次成功结果。缓存不代表本次检查成功。
- 本地服务未连接时等待连接，不影响其他界面；旧服务没有检查接口时需要先更新服务。

成功结果保存到 Runtime 根目录 `settings.json` 的 `updates` 字段，包含渠道、成功检查时间、发布版本和更新说明数组。当前运行版本始终读取实际构建信息。Skills、会话及附件的存储不变。

## 更新产品

当前以源码方式安装 Runtime 和 Figma 开发插件。完成或停止正在进行的 AI 任务，停止 Runtime，再在项目目录执行：

```bash
git pull --ff-only
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

重新打开 Figma 开发插件，加载新的 `dist/plugin`。保留服务目录中的 `settings.json` 和 `.local/`；不要通过删除整个目录的方式升级。若仓库有自己的未提交改动，应先整理这些改动，避免拉取失败或覆盖自己的工作。

“插件”是当前界面的构建版本，“Runtime”是当前连接的服务版本，“配套 MCP”是服务配套的本地 MCP 版本。这不表示每个外部 Codex / Claude Code / Cursor 客户端的 MCP 进程已经更新。

## 更新外部客户端的 MCP

使用设置页生成的 `npx -y figma-agent-studio-mcp@beta` 配置时，退出并重启客户端的 MCP 进程，让 npx 重新解析发布标签。可在终端检查：

```bash
npx -y figma-agent-studio-mcp@beta --version
```

全局安装的用户执行 `npm install -g figma-agent-studio-mcp@beta`，然后重启客户端。固定版本的用户需要手动修改配置中的版本号。仅更新 npm MCP 不会替换插件或 Runtime；请根据界面提示分别更新。

## 维护发布记录

`packages/mcp/version.json` 是更新记录的唯一数据源，顶层必须是 JSON 数组。新版本放在最前，历史版本不重复，按 SemVer 从新到旧排列。每条包含 `version`、`channel`、`releasedAt`、`components`、`notes`。更新说明至少提供 `zh-CN` 和 `en`，其他界面语言没有对应说明时回退英文；内容作为普通文本展示。

每次发布同时修改根 `package.json`、MCP 的 `package.json` 及数组第一条。插件 / Runtime 组件版本须与根版本一致，MCP 版本须与包版本一致，发布渠道须与 npm 标签一致。`pnpm check:release` 检查这些约束，MCP 构建自动从 JSON 生成中文 `CHANGELOG.md`，`pnpm verify:mcp` 验证实际安装包内存在并能读取 JSON。详见 [MCP 发布指南](mcp-release.md)。

检查器从官方 npm Registry 读取版本元数据及对应发布包，校验 SHA-512 后仅在内存中读取 `package/version.json`，不解压文件到磁盘，不执行包里的脚本。版本未变化时复用已验证的说明缓存，仍会联网重新检查 npm 标签。请求有超时和大小上限，失败不会清空上次结果。
