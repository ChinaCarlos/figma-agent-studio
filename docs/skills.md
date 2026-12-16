# Skills 使用指南

Skills 是 AI 按需读取的设计方法与约束，不是 Figma 插件，也不是模型。它们能指导页面结构、视觉规范和检查步骤；工具负责把实际设计写入画布。

## 建立来源索引

打开“设置 → Skills 技能库”。新安装仅预填 designer-skills 的公开仓库地址，技能正文按需下载。点击“建立索引”读取技能名称、用途、路径和提交版本。数量随仓库变化，界面显示当前实际结果。

添加来源时支持 GitHub 公开仓库、指定分支 / 标签 / 提交及子目录。目前不支持私有仓库认证与 GitHub Enterprise。来源可以启用、停用、移除；变更不会改写全局 CLI 的技能目录。

UI UX Pro Max 是可选扩展。纯原型和彩色 UI 都可以独立生成。如果需要它的配色、字体或图标资料，在“添加技能来源 → GitHub 仓库”填写 `https://github.com/nextlevelbuilder/ui-ux-pro-max-skill`，子目录填 `.claude/skills/ui-ux-pro-max`，点击“添加并索引”。已有来源会保留原来的启用状态，停用后从下一次任务起生效。

## AI 如何选择

任务开始只预读轻量的 `prototype-strategy`。AI 看到候选目录，根据任务阶段检索并读取具体正文：

1. 明确用户、任务、页面和关键状态。
2. 优先读取用户指定的品牌与产品规范。
3. 按需补充布局、配色、排版、图标或流程规则。
4. 先完善代表页面，检查实际渲染结果，再扩展其余页面。

读取记录显示实际调用过的技能，不能用“安装数量”判断生成质量。更详细的阶段与检查规则见 [基础设计工作流](foundation-design.md)。

## 下载与更新

首次读取某个技能时下载其版本固定的目录及许可证，之后使用本地缓存。可手动下载单项或全部下载。点击“更新索引”获取远端新版本，新的正文在下次使用时按需下载；正在运行的任务继续使用原版本。

GitHub 不可达时只能使用已有索引和完整缓存；模型服务本身仍需要可用。Skills 索引、来源、缓存和导入副本位于 `.local/skills/`，不会保存到普通配置 `settings.json`。

## 导入自己的技能

在“添加技能来源 → 本地上传”选择 UTF-8 编码的 `SKILL.md`，或包含一个 / 多个技能的 ZIP。文件名需要保持大小写；资源引用使用相对路径。

```text
my-design-skill/
├── SKILL.md
├── references/
│   └── design-tokens.md
└── assets/
    └── example.png
```

可复制的最小模板：

```markdown
---
name: product-ui-review
description: Review editable mobile UI against the supplied product design system.
---

# Product UI Review

Use this skill when creating or reviewing mobile product screens.

1. Read the user-provided design system before choosing visual tokens.
2. Keep text, controls and icons editable in Figma.
3. Inspect hierarchy, spacing, contrast and all relevant component states.
4. Capture the actual rendered result and report unresolved differences.

Read `references/design-tokens.md` when product tokens are available.
```

上传最多 10 MB；解压后最多 25 MB、1000 个文件和目录；单份 SKILL.md 最多 512 KB。必须包含有效的 `name`、`description` 和正文。导入只保存文件，不执行包内脚本、不安装依赖。

## OP 预览规范

助手按需求决定要不要使用预览技能。先查询 `get_preview_status`，再用 `begin_design_task` 绑定本轮项目和交付内容。纯画图无需加载预览规范。新会话引用已有画板时用 `inspect_preview_source` 和 `read_preview_source` 获取可绑定的键，经过 `validate_preview` 校验后用 `create_preview_from_selection` 保存。仅修改预览时读取 `read_preview`，校验后用当前版本更新，避免访问画布。完整流程见 [MCP 使用说明](https://github.com/ChinaCarlos/figma-agent-studio/blob/main/packages/mcp/README.md)。

生成后台 HTML 时，助手会收到按 `OP HTML preview` 检索相关技能的提示。将企业配色、菜单层级、筛选字段、分页和弹窗行为写入本地技能及其参考文件。可配合[交互预览的本机主题](interactive-preview.md)控制按钮与选择器状态。实际读取以任务事件为准，导入不会自动运行脚本或写入主题文件。

## 停用、卸载与调优

先停用可暂时从候选目录排除。卸载本地包需要确认，删除的是导入副本，不删除你原来的 ZIP。正在运行的任务引用该包时，任务结束后再卸载；更新本地包采用卸载后重新导入。

生成质量不佳时，先明确目标是灰度原型还是彩色 UI，提供真实设计规范与代表页面，检查实际读取记录，再补充缺失技能。避免同时注入大量冲突的品牌规则。不要在公开技能仓库中上传客户未授权的设计稿、凭据或个人数据。
