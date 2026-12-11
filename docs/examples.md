# 使用场景与提示示例

先明确输出模式、页面范围和验收标准，通常比单纯增加 Skills 数量更有效。下面的提示模板使用英文，可按需求替换内容；交互界面支持中文输入。

## 产品：先把结构和状态讲清楚

选择“纯原型”和“生成到 Figma”，适合评审需求、表单及状态流转。

```text
Create editable grayscale wireframes for a mobile event registration flow:
event details, registration form and success confirmation.
Include validation, loading, empty and failure states where relevant.
Use realistic example copy and label the key static transitions.
Place screens and annotations in one Section. Keep annotation lines away
from content and lock only the annotation group. Preserve existing designs.
```

验收时检查必填规则、失败后重试、返回路径，避免只有理想成功页。

## 运营：把活动需求变成可讨论方案

复杂活动先选择“仅规划”，确认页面和模块边界，再生成代表页面。

```text
Plan a limited-time voice-room item sale for a mobile H5 page.
Define the offer, eligibility, inventory, payment states and purchase records.
List the screens and dialogs with entry, exit and failure behavior.
Ask about missing business rules rather than inventing prices or policies.
Do not modify the canvas in this planning step.
```

规则明确后再切换生成模式。AI 不会连接真实支付或业务接口，产物用于设计评审。

## 设计：遵循现成规范做彩色 UI

先添加自己的规范 Skills，引用 Figma 代表页，再生成一个范围明确的新页面。

```text
Design one mobile membership page using the referenced product design system.
Read the relevant brand skill and inspect the reference nodes before styling.
Reuse observed typography, spacing, corner radii, colors and icon treatment.
Keep layers editable. Inspect the actual render, fix visible mismatches,
and report which tokens came from evidence versus your own assumptions.
```

提供设计稿不等于已经提炼出完整系统。字体缺失、图片授权或参考不足时，应明确记录限制。

## 精确修改当前选区

选中图层，在输入区点击“添加当前 Figma 选区”。多个节点可勾选后添加，再输入：

```text
Refine only the referenced card and its descendants.
Improve title/body hierarchy and align the primary action with the content.
Preserve the current copy, component identity and surrounding layout.
Inspect the result and summarize the changes.
```

引用是固定节点范围，不随后续选区自动变更；发送前会重新核对文件、页面和节点。

## 用 MCP 接入已有工作流

已经在 Codex、Claude Code 或 Cursor 中工作的用户，可以配置独立 MCP 读取画布、编辑设计或导出截图。先确认 Runtime 与插件在线，再让外部助手发现工具。示例配置见 [MCP 安装](../packages/mcp/README.md)。

## 每次生成后检查

- 页面内容是否覆盖需求与主要异常状态。
- 文本、按钮和图标是否为可编辑图层。
- 真实截图中是否有重叠、截断、对比度或间距问题。
- 流程箭头是否可读、与页面同组移动且不遮挡点击。
- 修改范围是否保持在指定节点内。

模型回复中的“完成”不能代替查看真实画布。工具记录、结构回读与截图分别提供不同证据。
