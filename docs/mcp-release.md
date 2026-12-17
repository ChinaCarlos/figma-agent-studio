# MCP npm 发布指南

独立发布 `packages/mcp`，包名为 `figma-agent-studio-mcp`。根 `package.json` 保持 `private: true`（防止误发整个工作区到 npm；GitHub 仓库已公开），UI、Runtime、用户配置与 Skills 文件不随该包分发。当前版本 `0.1.0-beta.6` 使用 `beta` 标签；从 beta.2 开始，插件、Runtime 与 MCP 采用统一发布版本。

## 发布内容与运行条件

包内仅有 `package.json`、`dist/index.js`、中文 README、CHANGELOG、LICENSE、NOTICE 和 `version.json`。运行依赖通过 npm 安装；构建会将共享 Schema、基础 Figma 工具及默认桥接配置编入入口文件，不依赖源码仓库路径。保留上游 figma-agent-kit 的 MIT 版权声明。

用户需安装 Node.js 22+，并另外启动本项目 Runtime、打开 Figma 插件。`npx -y figma-agent-studio-mcp@beta` 仅启动 stdio MCP 进程。它不会启动 HTTP 服务或 Figma 插件，不能直接将 Runtime 的 HTTP 地址作为远程 MCP 地址填写。

普通配置仍存 Runtime 安装目录的 `settings.json`，API Key 仍存系统凭据服务，Skills 仍由 Runtime 单独管理。npm 缓存与全局包目录都不是这些数据的新存储位置。

## 本地检查与打包

在仓库根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm verify:mcp
pnpm pack:mcp
```

`pnpm check` 包含类型检查、自动化测试和完整产品构建。`pnpm verify:mcp` 会构建并打包 MCP，在独立临时项目和全新 npm 缓存中安装真实压缩包，验证命令入口、版本、参数校验、stdio 握手、工具发现、模拟 Runtime 转发、PNG 截图及导出、Runtime 不可达时的错误提示；最后删除临时目录与缓存。这项验证不操作真实 Figma 画布。

`pnpm pack:mcp` 在仓库根目录生成 `.tgz`；压缩包已加入 Git 忽略。检查发布清单可执行：

```bash
npm publish ./packages/mcp --dry-run --access public --tag beta --registry=https://registry.npmjs.org/
```

构建同时更新 `packages/mcp/dist/index.js` 和原有 `dist/mcp/index.js`，内部 Agent 继续使用后者。设置页为外部客户端生成 npm / npx 安装配置，源码入口仅用于内部调用与开发调试。不要手工编辑构建文件。

## 首次发布

首次发布需要拥有目标包名发布权限的 npm 账号。在自己的终端登录，按 npm 提示完成浏览器验证或双重认证；不要将 npm Token 或验证码写进仓库或聊天：

```bash
npm login --registry=https://registry.npmjs.org/
npm whoami --registry=https://registry.npmjs.org/
pnpm release:mcp
```

`release:mcp` 先执行全量检查与独立包验证，再通过已登录的 gh 核验 GitHub 插件 ZIP 已可下载且与本地构建的 SHA-256 一致，最后调用 `npm publish`。因此需要先完成文末的 GitHub Release 上传步骤，并确保 gh auth login 已登录有权限的账号；CI 使用 GITHUB_TOKEN，不传给插件。不存在或内容不一致时拒绝发布 npm。当前 `publishConfig.tag` 为 `beta`，客户端建议明确使用 `@beta` 或固定版本。发布后确认注册表结果：

```bash
npm view figma-agent-studio-mcp@0.1.0-beta.6 version bin dist.integrity --registry=https://registry.npmjs.org/
npm dist-tag ls figma-agent-studio-mcp --registry=https://registry.npmjs.org/
npx -y figma-agent-studio-mcp@beta --version
```

只有 npm 注册表能查询到对应版本，才能认定发布成功；本地打包、dry-run 或工作流文件存在都不等于已发布。

首次发布可能返回 `Your package is being processed`，并暂时显示 `0.0.0-stage` 占位版本。此时请求已经接收，但目标版本还不能安装；等待 npm 处理后再执行上面的注册表与安装检查，不要重复发布同一版本。

本次首次发布的注册表同时给目标版本设置了 `latest` 和 `beta` 标签；`latest` 是可变别名，不代表版本已通过正式版验收。产品发布阶段以实际版本号和更新记录为准。后续有正式版本后，分别维护 `latest` 与 `beta`。

`npm whoami` 成功只代表已经登录。如果发布返回 `Two-factor authentication or granular access token with bypass 2fa enabled is required`，需要先在 npm 账号设置中启用双重认证，再按客户端提示验证；使用自动化 Token 时则需满足 npm 的发布认证要求。重新打包或更换包名不能解决这项账号要求。

## 后续版本与 GitHub Actions

1. 同步修改根 `package.json` 与 `packages/mcp/package.json` 的版本，并在 `packages/mcp/version.json` 数组开头添加新记录；填写组件版本、渠道、日期及中英文说明，保留历史。构建会自动生成 CHANGELOG，不手工维护两份记录。
2. `pnpm check:release` 校验版本、渠道、数组顺序和发布清单；通过全量检查及独立包验证后，将源码提交并推送到 GitHub。
3. 配置发布认证后，创建并推送与包版本完全一致的 Git 标签，例如当前版本 `figma-agent-studio-mcp-v0.1.0-beta.6`。
4. `.github/workflows/release-mcp.yml` 校验标签、重新验证后发布，预发布版本使用 `beta`，正式版本使用 `latest`。工作流根据仓库可见性决定是否启用 `--provenance`；当前仓库已公开，会请求 npm 来源证明。

发布认证可在 npm 包设置中为 `ChinaCarlos/figma-agent-studio` 的 `release-mcp.yml` 配置 GitHub Actions Trusted Publisher（OIDC）；或在 GitHub Actions Secret 中设置有该包发布权限、符合账号双重认证策略的 `NPM_TOKEN`。不要把 Token 放进工作流或项目 `.npmrc`。首次创建包通常先采用本机登录发布，再为后续版本配置可信发布。

首次发布若已在本地完成，不要再推送同版本发布标签触发重复发布。npm 已存在的版本不可覆盖；修改代码后应递增版本。准备正式发布时同时将 `publishConfig.tag` 改为 `latest`。CI 认证未配置或校验失败时工作流应失败，不以跳过发布冒充成功。

## 发布构建时间

在发布提交上执行 `export SOURCE_DATE_EPOCH=$(git log -1 --format=%ct)`，让本次终端的构建、打包与 GitHub 发布任务使用相同的提交时间。切换发布提交时重新设置，结束后执行 `unset SOURCE_DATE_EPOCH`。开发构建默认记录当前时间。

## GitHub 分版本插件 ZIP

`pnpm pack:plugin` 完整构建后将插件打包到 `dist/releases/<版本号>/`，也可在 `pnpm check` 已构建成功后执行 `pnpm exec tsx scripts/package-plugin.ts`。生成四个发布附件：

- `figma-agent-studio-plugin-<版本号>.zip`：只包含 manifest、代码、界面、构建版本和中文安装说明。
- `version.json`：与 npm 一致的版本记录数组。
- `downloads.json`：版本、固定下载地址、ZIP 大小和 SHA-256。
- `SHA256SUMS`：可供命令行核验的 ZIP 校验值。

相同内容重新打包可以复用；同版本内容变化会报错，需递增版本后重新构建。打包目录不进入 Git，不包含用户配置、缓存、凭据或 Skills。

自动流程先创建 GitHub Release 上传四个附件，再发布 npm。若同名 Release 已存在，验证已上传 ZIP 与当前构建是否一致，保留原文件，并跳过自动 npm 发布；此时 npm 步骤由发布者手动继续。内容不一致时失败，不覆盖历史。采用本地 npm 登录发布时，同样先完成检查和打包，提交并推送源码，再为该提交创建对应标签的 Release 并上传上述附件；确认下载可用后才执行 npm 发布。不要使用 `--clobber` 覆盖旧包。已手动发布的版本不要再推送标签触发重复发布；自动流程失败后先核实已有资产和 npm 状态，再继续未完成步骤。

GitHub ZIP 与 Figma Community 更新是不同渠道。本地开发插件需用户替换文件并重新打开，首次使用需导入 manifest，见 [插件安装与更新](plugin-install.md)。
