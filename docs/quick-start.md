# 快速开始

你需要同时运行 **本地 Runtime + Figma 插件**。外部 MCP 是可选入口，不是 Runtime 安装器。首次体验推荐从源码构建，确保三个组件使用同一份代码。

## 准备环境

- Node.js 22.12 或更新的受支持版本，pnpm 10，Git。
- Figma Desktop，以及可以编辑的 Figma 文件。
- 一个已安装并登录的 AI CLI，或自己的兼容 OpenAI Chat Completions API 配置。默认助手是 Codex；无需同时安装三个 CLI。

CLI 的安装和登录请遵循 [Codex](https://developers.openai.com/codex/cli/)、[Claude Code](https://code.claude.com/docs/en/quickstart) 或 [Cursor Agent](https://cursor.com/docs/cli/overview) 官方文档。模型费用和授权由对应服务商管理。

先确认环境：

```bash
node --version
pnpm --version
git --version
```

## 1. 安装并启动本地服务

```bash
git clone https://github.com/ChinaCarlos/figma-agent-studio.git
cd figma-agent-studio
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

保持终端运行。默认 Runtime 为 `http://127.0.0.1:21998`，端口由 `bridge.config.json` 管理。浏览器访问此地址可以查看聊天界面，但浏览器本身不能操作 Figma。

源码主分支可能包含尚未正式发版的改进。需要复现某个发布版时，在 Releases 中查看对应标签，使用该标签源码及同版本 ZIP。

## 2. 导入 Figma 插件

1. 在 Figma Desktop 打开一个设计文件。
2. 进入 **Plugins → Development → Import plugin from manifest**。
3. 选择刚构建的 `dist/plugin/manifest.json`。
4. 运行 **Figma Agent Studio**，保持插件打开。
5. 检查顶部的助手状态与 Figma Bridge 状态，以及目标文件和页面。

如果已经启动 Runtime，也可以下载 [GitHub Releases](https://github.com/ChinaCarlos/figma-agent-studio/releases) 的插件 ZIP，解压后导入它的 manifest。ZIP 不包含 Runtime。详见 [插件安装与更新](plugin-install.md)。

## 3. 连接助手与设计规范

在“设置 → AI 助手”重新检测 CLI，确认登录、模型可用。没有 CLI 时，可添加 [自定义 API 助手](custom-api-assistants.md)，填写地址、密钥、模型并测试；名称最多 6 个字符。

在“设置 → Skills 技能库”建立默认来源索引，也可添加自己的公开 GitHub 仓库或上传技能包。索引后只按任务读取相关技能，不会一次注入整个仓库。详见 [Skills 使用指南](skills.md)。

## 4. 完成第一份设计

输入框选择“生成到 Figma”和“彩色 UI”。可以从一个范围清晰的页面开始：

```text
Design a mobile reading app home screen for a 390px-wide viewport.
Use realistic book titles, a clear type hierarchy and a warm editorial palette.
Create editable Figma layers. First refine one representative screen,
then inspect the rendered result and report any remaining issues.
Preserve existing designs and select relevant skills as needed.
```

希望先确认方案时选择“仅规划”；希望评审信息结构时选择“纯原型”。生成后检查真实画面，再选中需要调整的图层，用“添加当前 Figma 选区”引用它并继续修改。更多例子见 [使用场景](examples.md)。

## 5. 按需连接外部 MCP

只在外部客户端调用这套画布工具时需要这一步，插件内助手会自动接入：

```bash
codex mcp add figma_studio -- npx -y figma-agent-studio-mcp@beta
```

运行顺序仍然是 Runtime → Figma 插件 → 外部 MCP 客户端。其他客户端、Windows 和端口参数见 [MCP 说明](../packages/mcp/README.md)。

## 遇到问题

先运行 `pnpm doctor`，区分服务连接、CLI 登录、模型调用与画布连接。网页显示已连接，不意味着 Figma Bridge 已连接。具体排查见 [常见问题](faq.md)。
