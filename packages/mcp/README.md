# figma-agent-studio-mcp

Figma Agent Studio（原型设计助手）的独立 MCP Server，供 Codex、Claude Code、Cursor 等 MCP 客户端调用。通过本机 Runtime 操作 Figma 插件，支持读取与编辑图层、生成页面和静态流程标注、检索 Skills、截图和切图导出。

这是 **stdio MCP 适配器**，需要另行运行 [Figma Agent Studio Runtime](https://github.com/ChinaCarlos/figma-agent-studio#启动)。本包不会启动 Runtime，不包含或安装 Figma 插件，也不读取旧版 Figma Agent Kit 插件。插件内的聊天助手已自动接入 MCP，无需额外安装本包。

## 准备

1. 安装 Node.js 22 或更新版本。
2. 按主项目说明运行 `pnpm install && pnpm build && pnpm start`。
3. 在 Figma Desktop 导入主项目 `dist/plugin/manifest.json` 并打开 **Figma Agent Studio**。仅检索 Skills 时无需连接画布。
4. 给外部 AI 客户端添加下面的 MCP 配置，然后重载客户端。

## 安装与连接

当前为 Beta，使用明确的 `@beta` 标签：

```bash
npx -y figma-agent-studio-mcp@beta
```

无参数运行后会等待 MCP 客户端通过 stdin 发送请求，不显示聊天界面，这是正常行为。可用 `npx -y figma-agent-studio-mcp@beta --help` 查看说明，`--version` 查看包版本。

Cursor 的 `~/.cursor/mcp.json` 或其他支持 `mcpServers` 的客户端：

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

Codex CLI：

```bash
codex mcp add figma_studio -- npx -y figma-agent-studio-mcp@beta
```

Claude Code：

```bash
claude mcp add --scope user --transport stdio figma_studio -- npx -y figma-agent-studio-mcp@beta
```

如果已配置同名 `figma_studio`，只更新该项，保留其他 MCP 配置。Windows 客户端若不能直接启动 `npx`，使用 `command: "cmd"`，参数前加 `"/c", "npx"`。需要固定版本时用 `figma-agent-studio-mcp@0.1.0-beta.6`；使用 `@beta` 的客户端可在重启时获取该标签指向的版本。

也可以全局安装后将客户端的 command 设为 `figma-agent-studio-mcp`：

```bash
npm install -g figma-agent-studio-mcp@beta
```

## 端口与凭据

默认端口来自项目 `bridge.config.json` 的构建值，当前为 `21998`；连接地址限定为本机 `127.0.0.1`。源码构建运行时可读取项目配置，npm 安装后不依赖原仓库或当前工作目录。连接已修改端口的 Runtime 时，可在 MCP 配置加入：

```json
"env": { "FIGMA_STUDIO_PORT": "21998" }
```

也支持在 args 尾部追加 `"--port", "21998"`，命令行优先于环境变量。端口须与正在运行的 Runtime 一致。修改服务端口仍按主项目说明编辑 `bridge.config.json` 并重新构建插件和服务。

外部 MCP 不需要 API Key、配对码或 `FIGMA_STUDIO_TASK_TOKEN`。内部任务令牌由 Runtime 为其子进程生成，不要复制到外部客户端。模型认证仍由各 AI 客户端处理。

## 工具与验证

- 基础图层读取、创建、修改、组合、样式和变量操作。
- `apply_design`、`read_design`、`refresh_annotations`、`set_node_locked`：可编辑页面与静态箭头标注。
- `search_design_skills`、`read_design_skill` 使用本地服务管理的 Skills 来源与缓存。
- `search_ui_ux_pro_max` 用于可选扩展。请先用 `search_design_skills` 确认已启用的来源中有 `ui-ux-pro-max`，再按返回的 ID 检索。没有此扩展时直接跳过。
- `get_screenshot`、`save_screenshots`：查看截图和保存切图，保留 PNG 压缩能力。

工具列表以客户端实际发现的结果为准。MCP 握手和工具发现成功只说明进程启动正常；调用 `list_files` 能确认 Runtime 连通性，返回已连接文件后才能操作画布。连接失败会提示启动本地服务或检查端口，空列表表示尚未连接 Figma 插件。

普通设置仍由 Runtime 的 `settings.json` 管理，Skills、会话和附件不写入 npm 包目录。本包没有安装后脚本，不自动执行下载的 Skills 脚本或修改全局客户端配置。

## Studio 交互预览

Studio 设计任务提供以下 12 个任务与预览工具，助手根据本轮需求按需调用。独立 MCP 客户端不提供这组工具。

| 场景                     | 调用顺序                                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 入口                     | 用 `get_preview_status` 查看会话内项目，再调用 `begin_design_task` 一次。来源可选 `new / design / selection / saved`，交付可选 `figma / figma_and_html / html`。续改需明确项目 ID |
| 从引用创建               | `inspect_preview_source` 查看画板，`read_preview_source` 获取可绑定的图层键，`validate_preview` 校验后用相同参数调用 `create_preview_from_selection`                              |
| 从当前对话生成的设计创建 | 画板完成后调用 `validate_preview` 和 `create_preview`                                                                                                                             |
| 迭代已有预览             | `read_preview` 读取版本，`validate_preview` 校验，再调用 `update_preview` 并传入 `base`。只改数据或场景可用 `set_preview_data`、`set_preview_scenario`                            |
| 同步已有预览             | `sync_preview_from_figma` 重新读取原画板，返回变动和移除的画板键。未发生变化时沿用原版                                                                                            |

选区预览任务只读原稿。仅修改预览时禁止读取原稿和执行同步。首次生成时误调用读取或同步工具会返回空项目及下一步提示。预览端口由 Runtime 管理，详见[使用说明](https://github.com/ChinaCarlos/figma-agent-studio/blob/main/docs/interactive-preview.md)。

## 版本更新记录

发布包包含 [version.json](./version.json)，顶层为按版本从新到旧排列的 JSON 数组，记录组件版本、渠道、日期与更新说明。插件打开后由本地 Runtime 自动检查 npm，也可在“设置 → 通用 → 版本更新”手动检查。检查器只读取发布信息；更新 MCP 不会替换插件或 Runtime，具体步骤见 [更新指南](https://github.com/ChinaCarlos/figma-agent-studio/blob/main/docs/updates.md)。

## 来源与许可证

项目：[ChinaCarlos/figma-agent-studio](https://github.com/ChinaCarlos/figma-agent-studio)。基础工具与 PNG 压缩逻辑源自 [figma-agent-kit](https://github.com/ChinaCarlos/figma-agent-kit)，保留 MIT 版权声明，详见 [NOTICE.md](./NOTICE.md) 和 [LICENSE](./LICENSE)。

### 设计预检与草稿修复

本地开发版支持以下流程。使用旧 npm 版本时，先通过工具列表核对可用功能。

1. 使用 `get_capabilities` 查看当前文件和写入范围。可用 `get_tool_guide` 查询画板、节点、渐变、图片、流转、草稿与技能参数示例。
2. 调用 `validate_design`，传入完整的 `design`。检查 `valid`、`errors`、`warnings` 与 `fixes`。预检不会交付画布。
3. 用 `patch_design_draft` 修改对应的路径，传入上一次返回的 `draftId` 和 `edits`。例如将字号修正为 16 时，单项修改为 `{"path":"screens[0].children[0].fontSize","value":16}`。移除多余字段时使用 `op=remove`。
4. 预检通过后，使用最新的 `draftId` 调用 `apply_design`。同一请求不能同时提供设计数据与草稿 ID。直接提交完整设计的旧入口仍可用，也会经过预检。
5. 草稿绑定当前进程和目标，15 分钟过期。外部客户端在每一步沿用相同的 `fileKey` 和 `designId`。如果画布已经变化，请重新读取并预检。

读取技能可传唯一名称或准确 ID。遇到同名技能时选择返回的具体版本，不能混用。
