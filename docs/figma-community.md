# Figma Community 发布介绍与素材

## 插件身份与构建

插件名称为 **Figma Agent Studio**，中文名称为“原型设计助手”。Figma 插件 ID 固定为字符串 `1712386332913413893`。

`scripts/build.ts` 是 manifest 的生成入口。执行 `pnpm build` 或 `pnpm check` 后，`dist/plugin/manifest.json` 自动包含：

```json
{
  "name": "Figma Agent Studio",
  "id": "1712386332913413893"
}
```

上面仅列出名称与 ID，其他 manifest 字段仍由构建脚本生成。不要仅修改 `dist/plugin/manifest.json`，否则下次构建会覆盖手动修改。

从旧开发占位 ID 切换到此 ID 后，若 Figma 的开发插件列表仍关联旧条目，请重新导入当前构建的 `dist/plugin/manifest.json`。普通配置和会话继续由本地 Runtime 保存。

## 发布表单文案

### Name

Figma Agent Studio

### Tagline

从想法到可编辑的原型与 UI，让 AI 成为你的设计搭档。

### Description

Figma Agent Studio 是面向产品、运营和设计人员的 AI 设计助手。通过自然语言对话，在 Figma 中生成和优化可编辑的页面、弹窗与流程标注。

支持 Codex、Claude Code、Cursor 及自定义 AI 助手，可按需添加 Skills，让设计更贴合你的需求。

使用前需安装并启动配套本地服务。

### Tags

建议优先使用 `AI`、`Prototyping`、`UI Design`，再按需添加 `User Flow`、`Design Tools`。

## 发布图片

成品位于 [release-assets/figma-community](../release-assets/figma-community/)，沿用已生成的紫色视觉方案。截图展示的是制作时的界面，具体版本、模型与技能数量以实际运行结果为准。

| 用途 | 文件 | 尺寸 |
| --- | --- | --- |
| 插件图标 | [icon-128.png](../release-assets/figma-community/icon-128.png) | 128 × 128 |
| 封面 | [thumbnail-1920x1080.png](../release-assets/figma-community/thumbnail-1920x1080.png) | 1920 × 1080 |
| 从一句话开始 | [carousel-01-home.png](../release-assets/figma-community/carousel-01-home.png) | 1920 × 1080 |
| 规划与生成模式 | [carousel-02-prompt.png](../release-assets/figma-community/carousel-02-prompt.png) | 1920 × 1080 |
| 可编辑设计结果 | [carousel-03-results.png](../release-assets/figma-community/carousel-03-results.png) | 1920 × 1080 |
| 语言与主题 | [carousel-04-themes.png](../release-assets/figma-community/carousel-04-themes.png) | 1920 × 1080 |
| 多种 AI 助手 | [carousel-05-assistants.png](../release-assets/figma-community/carousel-05-assistants.png) | 1920 × 1080 |
| Skills 技能库 | [carousel-06-skills.png](../release-assets/figma-community/carousel-06-skills.png) | 1920 × 1080 |
| MCP 连接 | [carousel-07-mcp.png](../release-assets/figma-community/carousel-07-mcp.png) | 1920 × 1080 |
| 设计上下文 | [carousel-08-context.png](../release-assets/figma-community/carousel-08-context.png) | 1920 × 1080 |

## 后续发布

新的构建使用固定 ID；已发布的历史 ZIP 保留原样。下一次发布 ZIP 前递增版本并更新版本记录，再按 [发布指南](mcp-release.md) 打包，避免覆盖已有版本。

固定 ID 与提交发布素材不代表 Figma Community 已审核或上线。社区发布需在 Figma 对应插件的发布页面完成；本地 ZIP 安装方式见 [插件安装与更新](plugin-install.md)。
