# 官网与 GitHub Pages

官网地址：<https://chinacarlos.github.io/figma-agent-studio/>。官网采用 Rspress 2，默认英文与暗黑主题，首页为 React 组件，使用项目已有功能截图；文档支持全文搜索、侧栏、目录和代码复制。

## 内容组织

- `docs/*.md`：使用和开发文档的唯一正文来源。
- `README.md`：仓库入口和快速开始。
- 根目录 `CONTRIBUTING.md` / `SECURITY.md` / `CODE_OF_CONDUCT.md`：社区政策。
- `docs-site/theme/`：首页、视觉样式与导航扩展。
- `docs-site/rspress.config.ts`：站点路径、导航、搜索和构建配置。
- `scripts/sync-docs-site.mjs`：同步正文、版本记录与截图，改写本地链接。
- `.github/workflows/deploy-pages.yml`：Pages 自动构建与部署。

`docs-site/pages/guide/`、各语言页面目录、`generated/`、构建产物与同步图片均为生成内容，不进入 Git。不要直接编辑这些目录，构建时会重新生成。原图保存在 `release-assets/figma-community/`，可以从截图来源追溯。

## 本地预览

```bash
pnpm install --frozen-lockfile
pnpm docs:dev
```

端口读取 `bridge.config.json` 的 `docsPort`（默认 22000），访问终端给出的 `/figma-agent-studio/` 路径。文档同步在启动或构建时执行；编辑根文档后需重新运行该命令或 `node scripts/sync-docs-site.mjs`。首页组件和样式由开发服务器实时刷新。

```bash
pnpm docs:check
pnpm docs:preview
```

`docs:check` 执行官网 TypeScript 检查、生产构建、正文链接检查及输出 HTML 链接 / 资源校验。没有启动无头浏览器。网页交互仍需要在实际浏览器执行。

## GitHub Pages 配置

仓库 Settings → Pages → Build and deployment 的 Source 选择 **GitHub Actions**。首次启用需要仓库管理权限。

推送 `main` 的官网、文档、截图、版本数据或相关依赖会触发部署；也可在 Actions 的 **Deploy documentation to GitHub Pages** 中手动运行。Pull Request 由 CI 构建检查，不发布到正式站点。

工作流使用 `configure-pages`、`upload-pages-artifact` 和 `deploy-pages`，部署目录为 `docs-site/doc_build`。构建任务只有读取仓库权限，部署任务使用 `pages: write` 与 `id-token: write`，不需要手工配置 Token。新部署失败时检查 Actions，不能仅凭推送成功认定官网已更新。

站点基路径固定为 `/figma-agent-studio/`，启用静态 HTML 路由以支持子页面直接访问和刷新。更改仓库名或域名时，同步更新 base、siteOrigin、README、Open Graph 信息与仓库 Homepage。

## 版本与下载

首页版本来自 `packages/mcp/version.json` 的最新已记录版本，下载指向对应 GitHub Release 附件。发布时先确保版本记录与附件一致；历史预发布版本不能依赖 `/releases/latest`。

官网部署不发布 npm、不覆盖插件 ZIP，也不重启用户的 Runtime。插件与 MCP 发版仍遵循 [独立发布流程](mcp-release.md)。

## 多语言与视觉维护

提供 English、简体中文、繁體中文（台灣）、日本語、Русский、Français。默认路径为英文，其他语言使用 `/zh/`、`/zh-TW/`、`/ja/`、`/ru/`、`/fr/`；切换入口保留当前文档位置。中文完整正文保持在原目录；英文、日文、俄文、法文的安装及核心操作指南在 `docs/i18n/<语言>/` 维护。尚未逐段翻译的深入工程文档会明确说明并链接完整中文原文，不把中文正文冒充译文。版本历史保留原始中英文说明。

繁体中文使用 OpenCC 台湾词汇转换中文正文，代码块与行内代码保持原样。首页与导航的词条在 `docs-site/locales/`，缺少对应语言词条会导致构建失败；新增正文后应保持各语言路径一致。

首页动效采用 CSS 3D 变换和 Pointer Events，包括画布视差、卡片追光、3D 截图切换、背景光晕。右上动效开关保存在浏览器本地，系统减少动态效果时停用动画，触屏减少持续效果。文档区保留稳定阅读布局。品牌图标源文件为 `release-assets/figma-community/icon.svg`，没有底色，供浅色和暗色界面共用。

功能截图默认每 5 秒切换，选中标签显示进度。悬停、键盘焦点、图片放大、页面隐藏、区域离开视口或关闭动效时暂停；提供独立的暂停 / 继续轮播按钮，手动切换后重新计时。
