<div align="center">

<img src="release-assets/figma-community/icon.svg" width="72" height="72" alt="Figma Agent Studio" />

# Figma Agent Studio

**原型设计助手 · 从想法到可编辑原型 / UI**

为产品、运营和设计人员打造的开源 Figma AI 工作空间。用自然语言描述需求，连接你自己的 AI 助手与设计 Skills，在 Figma 中生成、检查并继续修改。

[![Website](https://img.shields.io/badge/官网-使用文档-7357F5)](https://chinacarlos.github.io/figma-agent-studio/)
[![npm beta](https://img.shields.io/npm/v/figma-agent-studio-mcp/beta?label=MCP%20beta&color=7357F5)](https://www.npmjs.com/package/figma-agent-studio-mcp)
[![CI](https://github.com/ChinaCarlos/figma-agent-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/ChinaCarlos/figma-agent-studio/actions/workflows/ci.yml)
[![Pages](https://github.com/ChinaCarlos/figma-agent-studio/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ChinaCarlos/figma-agent-studio/actions/workflows/deploy-pages.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-222222)](LICENSE)

[快速开始](docs/quick-start.md) · [使用文档](https://chinacarlos.github.io/figma-agent-studio/zh/guide/quick-start.html) · [插件下载](https://github.com/ChinaCarlos/figma-agent-studio/releases) · [反馈问题](https://github.com/ChinaCarlos/figma-agent-studio/issues/new/choose) · [参与贡献](CONTRIBUTING.md)

</div>

![Figma Agent Studio 对话设计界面](release-assets/figma-community/carousel-01-home.png)

> 项目处于 Beta 阶段。上图为已发布版本的演示截图；主分支会继续迭代，界面与技能数量以实际版本为准。模型服务需要你自己的账号或 API 配置。

[beta.6 更新记录](packages/mcp/CHANGELOG.md) · [安装与升级](docs/updates.md) · [设计预检与局部修复](docs/user-guide.md#设计预检与局部修复)

## 可以做什么

| 场景           | 能力                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 从需求开始     | 先讨论方案，或直接生成原生可编辑的 Figma 页面、弹窗与组件                                                               |
| 按需选择风格   | 灰度原型用于结构评审，彩色 UI 用于配色、字体和图标的进一步设计                                                          |
| 沿用项目规范 | 同一项目复用颜色、字体、圆角与组件状态，展开[项目设计规范](docs/user-guide.md#项目设计规范)可查看参数来源、版本并复制 JSON |
| 继续改设计     | 引用选中图层，附上截图或文件，在当前对话中描述局部修改                                                                  |
| 讲清交互       | 用可编辑的静态箭头与文字标注页面和弹窗流转                                                                              |
| 体验真实操作   | 用自然语言按需生成[本地 HTML 交互预览](docs/interactive-preview.md)，在浏览器试用表单和弹窗。同一会话可分别维护多个项目 |
| 使用自己的 AI  | Codex、Claude Code、Cursor Agent CLI，以及多个兼容 API 的自定义助手                                                     |
| 使用自己的规范 | GitHub 技能索引、按需下载、本地缓存，也支持上传 SKILL.md / ZIP                                                          |
| 接入外部工具   | 独立 MCP Server 提供 Figma 读取、编辑、截图和导出能力                                                                   |
| 日常工作       | 会话分组与批量管理、14 套主题、6 种界面语言、可伸缩窗口及 mini 模式                                                     |

静态流程标注不等于可点击的 Figma 原型。AI 输出仍需设计评审；插件展示真实运行事件和模型提供的公开摘要，不展示或虚构内部思考过程。

## 快速开始

需要 **Node.js 22.12+、pnpm 10、Git、Figma Desktop**。选择并登录一个支持的 CLI（默认 Codex），或者启动后在设置里添加自己的 API 助手。

```bash
git clone https://github.com/ChinaCarlos/figma-agent-studio.git
cd figma-agent-studio
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

1. 保持终端中的 Runtime 运行，默认地址为 `http://127.0.0.1:21998`。
2. 在 Figma Desktop 中选择 **Plugins → Development → Import plugin from manifest**，导入 `dist/plugin/manifest.json`。
3. 打开 **Figma Agent Studio**，检查顶部助手与 Figma Bridge 状态。
4. 在“设置 → AI 助手”检查登录和模型；在“Skills 技能库”建立索引。
5. 直接描述需求并发送。助手按任务选择分析、画图或网页预览。在“设置 → 通用”可选长期风格偏好。

已有 Runtime 的用户，也可从 [Releases](https://github.com/ChinaCarlos/figma-agent-studio/releases) 下载构建好的插件 ZIP。**ZIP 仅包含插件，npm 包仅包含 MCP 适配器，两者都不能代替 Runtime。** 详细步骤见 [快速开始](docs/quick-start.md) 和 [插件安装与更新](docs/plugin-install.md)。Runtime 首页提供聊天界面。要生成画板请打开 Figma 插件，已保存的交互预览可在浏览器单独体验。

## 一套画布，连接自己的助手

```text
Figma 插件（React 对话 UI + 画布执行）
                    ↕ 本机连接
本地 Runtime（会话 / Skills / 配置 / 任务范围）
       ↕                  ↕                  ↕
Codex / Claude / Cursor   自定义 API 助手      外部 MCP 客户端
```

CLI 引擎使用各自的官方协议与本机认证，互不共享原生会话 ID；API 助手由 Runtime 调用用户配置的地址。普通设置在服务目录 `settings.json`，会话与 Skills 在 `.local/`，自定义 API Key 在操作系统凭据服务。模型调用会按所选服务发送任务上下文，详见 [数据与安全](SECURITY.md)。

## 外部 MCP 接入（可选）

插件内的助手会自动接入设计工具。只有在外部 Codex、Claude Code 或 Cursor 中使用这套 Figma 工具时，才需要手动配置 MCP：

```json
{
  "mcpServers": {
    "figma_studio": {
      "command": "npx",
      "args": ["-y", "figma-agent-studio-mcp@beta"]
    }
  }
}
```

先启动 Runtime、打开插件，再启动 MCP 客户端。Windows、自定义端口与各客户端安装命令见 [MCP 安装说明](packages/mcp/README.md)。

## 文档导航

在「设置 → Skills → 技能匹配测试」输入整句需求，可查看已启用来源的匹配原因和版本。对话中的「计划与技能推荐」可展开查看阶段与检查项，实际读取的技能单独列出。HTML 预览保存前会检查计划中声明的必需操作，实际点击效果在浏览器验证。后续设计规范、质量检查和交互验证见 [Agent 开发 TODO](docs/TODO.md)。

官网默认英文与暗黑主题，支持六种语言、功能截图预览与全文搜索；可切换中文阅读。

| 入门与使用                             | 配置与扩展                                       | 开发与维护                            |
| -------------------------------------- | ------------------------------------------------ | ------------------------------------- |
| [快速开始](docs/quick-start.md)        | [多引擎](docs/multi-engine.md)                   | [贡献指南](CONTRIBUTING.md)           |
| [完整使用手册](docs/user-guide.md)     | [自定义 API 助手](docs/custom-api-assistants.md) | [开发指南](docs/development.md)       |
| [使用场景与提示示例](docs/examples.md) | [Skills 使用指南](docs/skills.md)                | [架构与数据流](docs/architecture.md)  |
| [常见问题](docs/faq.md)                | [本地配置与备份](docs/settings.md)               | [官网与自动部署](docs/website.md)     |
| [插件安装](docs/plugin-install.md)     | [版本检查与更新](docs/updates.md)                | [发布 MCP / ZIP](docs/mcp-release.md) |

## 开发

```bash
pnpm dev          # Runtime + 插件 UI 开发服务
pnpm check        # 发布元数据、类型、测试与产品构建
pnpm doctor       # 环境与 CLI 检查
pnpm docs:dev     # 官网与文档（端口来自 bridge.config.json）
pnpm docs:check   # 官网类型、构建与静态链接检查
```

运行 `pnpm dev` 前停止占用同一端口的 Runtime。Figma 主线程变更后需要重新构建并打开插件；网页交互测试不能替代实际画布验收。

```text
packages/
  figma-plugin/   Figma 主线程与 React UI
  runtime/        本地服务、会话与各 Agent 适配器
  mcp/            可独立发布的 stdio MCP
  shared/         共享协议与类型
docs/            中文使用与开发文档（唯一正文来源）
docs-site/       Rspress 官网、主题与页面入口
scripts/         构建、校验、发布与文档同步
tests/           自动化测试
vendor/          上游来源与许可证
```

欢迎提交问题、改进文档或贡献代码。请先阅读 [贡献指南](CONTRIBUTING.md) 与 [社区行为约定](CODE_OF_CONDUCT.md)；安全问题请按 [安全政策](SECURITY.md) 私下报告。当前规划见 [路线图](docs/roadmap.md)，验证范围见 [验证记录](docs/verification.md)。

## 许可证与致谢

本项目采用 [MIT License](LICENSE)，保留 [figma-agent-kit](https://github.com/ChinaCarlos/figma-agent-kit) 的基础桥接代码与版权声明。新安装仅预填 [designer-skills](https://github.com/ChinaCarlos/designer-skills) 仓库地址，技能按需下载。[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 是用户可自行添加的扩展。官网使用 [Rspress](https://rspress.rs/)，结构参考 figma-agent-kit 文档站。其他依赖与复用范围见 [第三方说明](docs/third-party.md)。

本项目是社区项目，与 Figma、OpenAI、Anthropic 或 Cursor 无官方隶属关系。
