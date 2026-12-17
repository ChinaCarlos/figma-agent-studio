# Skills 使用指南

Skills 是 AI 按需读取的设计方法与约束，不是 Figma 插件，也不是模型。它们能指导页面结构、视觉规范和检查步骤；工具负责把实际设计写入画布。

## 建立来源索引

打开“设置 → Skills 技能库”。新安装仅预填 designer-skills 的公开仓库地址，技能正文按需下载。点击“建立索引”读取技能名称、用途、路径和提交版本。数量随仓库变化，界面显示当前实际结果。

添加来源时支持 GitHub 公开仓库、指定分支 / 标签 / 提交及子目录。目前不支持私有仓库认证与 GitHub Enterprise。来源可以启用、停用、移除；变更不会改写全局 CLI 的技能目录。

UI UX Pro Max 是可选扩展。纯原型和彩色 UI 都可以独立生成。如果需要它的配色、字体或图标资料，在“添加技能来源 → GitHub 仓库”填写 `https://github.com/nextlevelbuilder/ui-ux-pro-max-skill`，子目录填 `.claude/skills/ui-ux-pro-max`，点击“添加并索引”。已有来源会保留原来的启用状态，停用后从下一次任务起生效。

## AI 如何选择

在“设置 → Skills → 技能匹配测试”输入整句需求，例如“帮我画一个会员管理后台，支持筛选和编辑弹窗”。这里使用已启用的本地索引，显示前六条、命中词、来源、版本和重名备选。测试不会下载文件或请求模型。新仓库尚未完成索引时，请先建立索引。界面展示原始匹配，实际推荐还会检查冲突、依赖和阶段。

1. 每轮从当前来源里挑选最多六条摘要。名称、描述、路径、可选关键词和常见跨语言设计词都会参与检索。启动不预读任何技能正文，包含 prototype-strategy 在内的所有方法都可缺省。
2. 只问方案时可直接回答。生成或修改时，助手按目的选择来源、交付物和步骤。聊天中展开“计划与技能推荐”可查看助手提供的公开计划、候选和执行记录。步骤允许省略，旧客户端仍可提交基础任务。
3. 模型从阶段候选中选择，或用 search_design_skills 继续检索，确定需要时才用 read_design_skill 读取正文和相关参考文件。优先保留项目规范。描述、缓存命中和推荐都不能证明已采用该技能，实际读取记录单独列出。
4. 同名优先最新导入的本地包，远程同名按来源顺序。备选仍有独立 ID。停用或卸载首选后，下一轮使用剩余来源。旧任务继续使用已锁定的索引。空库和可选扩展缺失均可继续。

### 用具体需求检查推荐

| 试着输入                         | 重点检查                                         |
| -------------------------------- | ------------------------------------------------ |
| 只画 App 灰度线框，不要 HTML     | 线框和移动端方法优先，排除预览推荐               |
| H5 抽奖，中奖后弹窗展示奖品      | 保留活动交互和弹层方法，避免把弹窗当成多模态输入 |
| 只改预览中的模拟数据，别改 Figma | 计划的推荐集中在预览阶段，复用已有项目           |
| 只改弹窗里的确认按钮，其余不变   | 优先考虑组件和弹层，减少无关的视觉评审           |

检索根据常见表达和已启用技能的元数据调整候选。实际写入范围由任务绑定和工具权限决定。若搜不到团队规范，先核对对应来源是否启用、索引是否更新，再检查关键词和适用阶段。

## 可选的技能元数据

普通 SKILL.md 只需要原有名称、描述与正文。若要改善整句搜索或声明依赖，可在 YAML 中增加 metadata。下面的示例依赖一个基础技能，使用时请替换成实际技能名，或删除不需要的字段。

```markdown
---
name: member-console
description: Design a membership dashboard with filters and edit dialogs.
metadata:
  studio-keywords: "会员管理, 运营后台, member administration"
  studio-match: "会员管理, 会员后台, member administration"
  studio-stages: "structure, figma, interaction"
  studio-requires: "product-foundation"
  studio-recommends: "table-patterns"
  studio-conflicts: "legacy-console"
  studio-fallback: "generic-dashboard"
---

Use the existing product styles and check empty and error states.
```

阶段可用 plan、structure、visual、figma、interaction、preview 和 review。每个字段接受逗号分隔的字符串或列表，最多 16 项，每项最多 120 个字符。requires 按依赖顺序提示，recommends 按需补充，conflicts 避免互相矛盾，fallback 在依赖缺失、冲突或循环时提供替代。依赖不会触发自动安装或脚本执行。旧版索引仍可按名称与说明匹配，GitHub 新增元数据后需更新索引，本地包可上传有变更的版本。

团队专用的风格可以用 `studio-match` 限定推荐范围。针对非空需求，命中任意一个短语或明确点名技能即可进入候选筛选。普通技能不需要填写。尽量使用产品名与具体业务词，避免单独使用“页面”“按钮”等通用词。短语匹配不能理解全部否定语义，建议在匹配测试里同时检查正例与反例。

### 按名称读取技能

`read_design_skill` 可以传入 `name` 或 `id`，每次只选一个。旧调用把名称填进 `id` 也能解析。唯一名称仅在当前启用的索引快照中解析。存在同名技能时会返回各候选的来源、修订和 ID，选择准确 ID 后再读取。未知名称不会自动安装技能。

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

## 技能如何参与项目设计规范

完成项目绑定后，助手可以直接使用基础样式。需要精确对齐时，再读目标产品或组件对应的技能。已安装、下载或匹配到技能，都不能单独证明本轮使用了它。只有本轮实际读取过的技能，才能按名称作为规范来源。Runtime 在有版本信息时同时记录版本。

- 明确的用户要求优先。对已采用的项目值，低优先级建议不会直接覆盖。新项目按实读的技能、参考稿、截图估计、推断和基础值逐项补齐。手动修改过的图层另做冲突检查。
- 参考图的高频值只作为候选。需要结合按钮、输入框和背景等实际用途判断。截图估算和模型推断分别记录。
- 角色默认值允许个别节点显式覆盖。需要跟随主色的按钮不要重复写死填充色。图层的几何尺寸仍需在设计中给出。
- 按需更新来源索引，重新读取匹配的版本。本地导入的同名包会优先匹配，可重新导入新版或停用旧包。更新技能不会改写既有画布或历史规范。

工具详情见[项目设计规范的生命周期](architecture.md#项目设计规范的生命周期)。

### 可选的结构化规则

将以下文件放在与 `SKILL.md` 同级的 `rules/studio.json` 中，连同说明一起导入 ZIP。单文件导入仍然可用。这里给出一份移动端示例。

```json
{
  "tokens": {
    "primary": "#2255CC",
    "onPrimary": "#FFFFFF",
    "controlRadius": 12,
    "controlHeight": 44
  },
  "requiredRoles": ["input", "button"],
  "minTap": 44,
  "minBody": 14
}
```

- 文件最多 8192 个字符，四个顶层字段均可省略。颜色使用六位十六进制。未知字段、格式错误或超限会返回规则错误提示，正文仍可读取。规则只描述数据，不执行脚本。
- 助手读过主文件后，可将 `profile.tokens` 中的值写入项目设计约定，来源使用 `skill`，标签填写准确的技能名。与规则声明不一致的数值须按真实来源单独声明。仅在推荐列表出现的技能不能作为来源。
- 规则检查依赖本轮读取的修订版与约定来源匹配。`requiredRoles` 最多 24 项，检查整份设计是否使用了对应角色。`minTap` 在 16 到 100 之间，按按钮宽高较小值检查。`minBody` 在 8 到 40 之间，只检查正文角色。字号与尺寸单位均为像素。
- 对话中的“交付检查”列出规范来源、标注的组件数、显式覆盖与待核对的差异。来源为 `spec` 表示输入参数，`canvas` 表示画布回读，`preview` 表示预览数据。设计师仍需确认特殊插画、局部配色和实机触控效果。

## OP 预览规范

助手按需求决定要不要使用预览技能。先查询 `get_preview_status`，再用 `begin_design_task` 绑定本轮项目和交付内容。纯画图无需加载预览规范。新会话引用已有画板时用 `inspect_preview_source` 和 `read_preview_source` 获取可绑定的键，经过 `validate_preview` 校验后用 `create_preview_from_selection` 保存。仅修改预览时读取 `read_preview`，校验后用当前版本更新，避免访问画布。完整流程见 [MCP 使用说明](https://github.com/ChinaCarlos/figma-agent-studio/blob/main/packages/mcp/README.md)。

所有后台优先交付可编辑的 Ant Design 功能原型。按任务检索 `op-admin-design` 规划页面与流程，生成交互预览时再检索 `op-html-preview`。两者均可从 designer-skills 安装，实际读取以任务事件为准。后台默认样式由运行时提供，即使未安装扩展也适用。具体约定见[交互预览](interactive-preview.md)和 [Ant Design 官方 Skill](https://github.com/ant-design/ant-design-cli/blob/main/skills/antd/SKILL.md)。

## 停用、卸载与调优

先停用可暂时从候选目录排除。卸载本地包需要确认，删除的是导入副本，不删除你原来的 ZIP。正在运行的任务引用该包时，任务结束后再卸载；更新本地包采用卸载后重新导入。

生成质量不佳时，先明确目标是灰度原型还是彩色 UI，提供真实设计规范与代表页面，检查实际读取记录，再补充缺失技能。避免同时注入大量冲突的品牌规则。不要在公开技能仓库中上传客户未授权的设计稿、凭据或个人数据。
