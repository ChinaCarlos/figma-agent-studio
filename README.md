# Figma Agent Studio

在 Figma 中用对话完成设计：输入想法，由本地 Codex 结合设计 Skills 生成可编辑页面、弹窗与流程标注，再通过对话继续修改。

这是一个独立的新项目。参考 [figma-agent-kit](https://github.com/ChinaCarlos/figma-agent-kit) 的 MCP 与插件执行架构，复用其基础工具代码；设计规则来自 [designer-skills](https://github.com/ChinaCarlos/designer-skills)。来源和许可证见 [第三方说明](docs/third-party.md)。

## 产品边界

- UI 专注 AI 聊天、任务计划、公开思考摘要、执行记录、设计结果和连接设置。
- 保留独立的 Figma 插件与 MCP Server；外部 Agent 可以操作同一个插件。
- 不提供图层命名、智能分组两个独立功能。
- 切图、截图和文件导出通过 MCP 提供，UI 没有导出入口。
- 默认交互产物是静态、可编辑的箭头和文字；不自动创建可点击原型。
- 公开推理摘要是否出现取决于模型与服务。界面不伪造内部思考过程。

## 启动

需要 Node.js 22+、pnpm 10 和已经配置好模型服务的官方 Codex CLI。

```bash
pnpm install
pnpm build
pnpm start
```

本地服务默认地址为 `http://127.0.0.1:21998`。打开此地址可以预览 React 聊天界面；浏览器不直接拥有 Figma 画布权限。

```bash
cat .local/pairing-token
```

将本地配对码填写到界面的“连接与设置”中。这不是模型 API Key。模型认证由本地 Codex 自行处理。

## 在 Figma 使用

1. 在 Figma Desktop 打开要编辑的设计文件。
2. 选择开发插件的“从 manifest 导入”，选择本项目的 `dist/plugin/manifest.json`。
3. 打开 **Figma Agent Studio**，输入同一份本地配对码。
4. 确认顶部显示正确的文件和页面。
5. 选择“生成到 Figma”，输入需求并发送。只讨论方案时选择“仅规划”。

模式采用并排按钮，旁边显示当前模式的作用；未连接 Figma 时禁用生成。外观设置可切换紫藤、橙霞和石墨主题。拖动插件右下角可调整宽高；也可使用紧凑 / 宽屏预设，或聚焦缩放柄后用方向键微调（Shift 加快）。主题和窗口尺寸会在下次打开时恢复。窄窗口将历史记录收进抽屉，支持关闭按钮、外侧遮罩和 Escape。

生成时保持插件打开。停止任务会终止后续操作，已经写入的图层保留；插件断开后会中止任务，重新连接并检查画布后可以继续对话。切换页面不会把后续内容自动写到新页面。

## 整理对话

“最近的对话”右侧提供新建分组和批量管理入口。分组支持重命名、折叠与展开；进入批量管理后可勾选对话，批量移动到指定分组或删除。

删除前展示所选对话和数量，确认后移入“最近删除”，可批量恢复。删除分组仅将对话移回未分组。运行中的对话不可删除，所有操作都不会删除 Figma 图层。分组及归属由本地服务持久化并同步到已连接客户端，兼容原有历史数据。

## 独立 MCP 接入

先启动本地服务并连接 Figma 插件，然后在外部 Agent 的 MCP 配置中使用下面的命令。请将示例路径换成实际项目路径。

```json
{
  "mcpServers": {
    "figma-agent-studio": {
      "command": "node",
      "args": ["/absolute/path/figma-agent-studio/dist/mcp/index.js"]
    }
  }
}
```

MCP 默认读取本项目 `.local/pairing-token` 和 `bridge.config.json`，也支持 `FIGMA_STUDIO_TOKEN`、`FIGMA_STUDIO_PORT` 环境变量。此项目不会修改全局 Codex MCP 配置。

原有读取、创建、修改、组合、截图和导出工具继续保留。新增 `apply_design`、`read_design`、`refresh_annotations`、`set_node_locked`。基本图层分组工具属于绘图能力，不对应独立的“智能分组”产品入口。

## 开发与检查

```bash
pnpm dev        # 本地服务 + UI 开发预览（21999）
pnpm check      # 类型检查、协议测试、生产构建
pnpm doctor    # 检查 Node、Codex、构建与服务
```

`pnpm dev` 前先停止已有服务，避免占用同一端口。Figma 主线程改动需要重新运行 `pnpm build` 并重开插件。浏览器 UI 检查不代替真实 Figma 绘图验收。

## 项目文档

- [产品需求与验收](docs/requirements.md)
- [架构与数据流](docs/architecture.md)
- [开发路线](docs/roadmap.md)
- [验证记录](docs/verification.md)
- [界面设计与交互约定](docs/ui-design.md)

`.local/` 保存本地配对码、任务记录和 Agent 工作目录，已加入 Git 忽略规则。不会写入或提交模型认证文件。
