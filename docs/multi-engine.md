# 多 Agent 引擎

## 共用与独立边界

共用 React 聊天、任务生命周期、会话分组、附件、Skills 来源和缓存、生成工作流、Figma Bridge / MCP、画布归属校验及真实操作记录。一个 Runtime 同时执行一个任务；多引擎表示可以选择不同执行器，不表示并发启动三种助手。

| 能力         | Codex                           | Claude Code                             | Cursor Agent                              |
| ------------ | ------------------------------- | --------------------------------------- | ----------------------------------------- |
| 调用方式     | 官方 app-server，stdio JSON-RPC | 官方 Agent SDK，启动本机 claude         | ACP，stdio JSON-RPC                       |
| 模型目录     | model/list + config/read        | supportedModels + resolveSettings       | session/new 或 session/load 返回的 models |
| 推理强度     | 原生 effort                     | 模型支持的 effort                       | 使用 CLI 返回的模型变体；无独立强度控件   |
| 续聊         | thread/resume                   | resume                                  | session/load，忽略回放通知                |
| 权限         | 命令、文件与 MCP elicitation    | canUseTool、AskUserQuestion             | session/request_permission 原生选项       |
| 图片         | localImage 路径                 | base64 image block                      | ACP image block，检查能力声明             |
| 本地会话删除 | thread/delete                   | SDK deleteSession + getSessionInfo 核实 | 删除任务目录内独立 ACP 会话存储           |

适配接口位于 `packages/runtime/src/engines/types.ts`。`registry.ts` 处理检测、路径配置、按引擎缓存模型目录及原生清理；`codex.ts`、`claude.ts`、`cursor.ts` 分别处理协议。SDK 依赖的 Zod 4 与原项目 schema 并存：原 schema 显式使用 `zod/v3`，保持已有 Figma 校验语义。

## 配置与界面

设置分为通用、AI 助手、MCP 配置和 Skills 四类。语言、窗口大小与主题合并在通用；会话列表以当前主题配色的小标签标明引擎。

输入框右下方选择助手、模型与受支持的强度。首次使用时，新对话默认助手为 Codex；用户可在“设置 → AI 助手”修改，选择会保存到本地，重新打开后继续生效。该设置页提供三个 CLI 的检测结果、安装 / 登录提示及可执行文件路径，并支持多个自定义 API 助手，不修改用户的全局 CLI 配置。

自定义助手使用 `api-<uuid>` 标识；名称最多 6 个字符，由用户手动填写。`api.ts` 通过 Runtime 的 HTTP/SSE 调用 OpenAI Chat Completions，再以 MCP Client 执行同一套 Skills 和设计工具。密钥存入系统凭据服务；配置、删除和本地上下文管理详见 [自定义 API 助手](custom-api-assistants.md)。上表为 CLI 能力，API 续聊由宿主管理，未提供独立推理强度和终端工具。

服务安装目录的 `settings.json` 保存默认引擎、每个助手的模型偏好及 CLI 路径；不读取或迁移旧缓存。当前对话所属引擎优先于新对话默认值。未指定 CLI 路径时仍支持 CODEX_BIN、CLAUDE_BIN、CURSOR_BIN 环境变量。保存只更新变化字段，并广播给已连接的界面；延迟响应不能覆盖更新的本地选择。详见 [本地配置](settings.md)。

`/api/models?engine=...` 读取所选引擎目录，POST 强制刷新；目录成功缓存 5 分钟。安装检查与模型检查分开，不能以“CLI 已安装”或“账号已登录”推断推理可用。检查失败保留真实错误，重新登录后可点击输入框旁的模型刷新按钮。

## 上下文和切换

Session.engine / Run.engine 标识执行器；缺省为 Codex，兼容历史记录。threadId 表示该引擎原生会话 ID，不能跨引擎使用。

同引擎续聊使用原生历史，不重新拼接所有对话。Codex 继续原有规则摘要与增量注入；Claude 通过当前 systemPrompt append 提供固定规则和 Skills，并关闭旧的 system prompt snapshot；Cursor 仅在初次或规则摘要变化时添加当前指令。

跨引擎通过 `/api/session/handoff` 创建新 Studio 会话，保留 designId 和目标、记录 parentSessionId，复制近六轮有界文本及附件。新会话不复制原生 ID、规则摘要或运行中的权限。附件使用独立副本，原对话删除后仍可用，连续转交也保留副本。摘要不是完整原生历史，复杂长期任务可补充关键约束；新引擎修改前须回读当前设计。

## 权限和生命周期

三个适配器接入相同任务令牌和 MCP 服务。规划模式只能读取 Skills；Figma 范围仍由 Runtime 和插件共同校验。设计模式中受管理设计工具可按已有授权直接执行，其他操作产生真实待确认记录；没有添加 --force、--yolo 或全局免审批。

Codex 子进程关闭其他本机 MCP 和 hooks；Claude 使用 strictMcpConfig 与关闭 hooks 的子进程设置。Cursor ACP 会合并配置中的服务，因此在独立 CURSOR_DATA_DIR 中禁用已知用户 / 项目 MCP，再注入当前任务服务，解析兼容 JSONC 注释及尾逗号。Cursor 缺少与 strictMcpConfig 完全等价的协议能力，公司策略、云端配置或 CLI hooks 仍由 Cursor 自身管理，不能把三种 CLI 的整个操作系统沙箱宣称为完全一致。

Cursor 的配置与 ACP 存储限定在 `.local/tasks/<sessionId>/.cursor-agent/`，临时配置副本权限为 0600，停止后删除 cli-config.json，原生会话存储保留以便续聊。模型检测使用独立临时目录，完成后清理。异常断电可能留下该私有副本；整个 `.local` 不提交 Git，也不返回插件。不得共享该目录。

停止先撤销任务令牌、解除待确认请求，再中断引擎。Codex / Cursor 清理子进程组并等待退出，超时升级终止；Claude 使用 SDK AbortController 和 close。已经写入的 Figma 图层不会假装回滚。未知请求明确拒绝，不无限挂起。

只展示真实回复、计划、工具执行和公开摘要；Claude thinking blocks、Cursor agent_thought_chunk 不作为“思考过程”转发。原生错误、模型访问失败和用户拒绝不伪装成成功。

## 删除范围

共用删除确认、失败重试和任务文件清理；按引擎调用上表的原生本地删除。nativeDeletedAt 记录已经完成的清理步骤，旧 codexDeletedAt 保持兼容，避免重试重复清理。

Claude SDK 的删除范围是对应本地 transcript 与 subagent transcript；Cursor 只清理本插件管理的 ACP 数据，不能误删用户在 Cursor 中的其他聊天。不承诺清除供应商云端历史、全局遥测或每个 CLI 的所有缓存。Figma 生成图层不在会话删除范围内。

## 验证与版本

2026-12-08 使用本机 Codex 0.155.1、Claude Code 2.1.337（Agent SDK 0.3.337）、Cursor Agent 2026.10.22-27dcf5f 验证。

- Codex 与 Claude Code 已经通过真实规划调用；Claude 两轮续聊保留校验词，转交到 Codex 后正确读取摘要。
- Claude 实际调用共享 search_design_skills 并返回技能结果，未修改 Figma 画布。
- Cursor ACP 返回 56 个模型选项，真实回复与原生续聊通过；实际调用共享 search_design_skills 返回技能结果。初期出现过认证错误，重新检查后恢复，因此安装 / 登录检测仍与真实模型调用分开呈现。
- 协议测试覆盖模型隔离、无效配置、原生权限选项、进程关闭、超时、图片编码、上下文续接、失败结果、附件复制和回放过滤；协议模拟不等于真实 Figma 集成验收。
- 新界面通过现有 Codex 内置预览页操作检查；Figma 主线程从宿主恢复窗口的数据流另由插件入口测试覆盖。重新加载开发插件后使用新 UI。

补充验证：为三种引擎分别创建隔离的临时原生会话，获得真实回复后执行原生清理与工作目录清理，均通过；未删除用户既有对话或画布内容。完整 pnpm check 通过类型检查、自动化测试及构建。

MCP 配置页可按客户端复制 npm 安装命令 / JSON，以及英文安装提示词；外部客户端统一运行 `npx -y figma-agent-studio-mcp@beta`，Windows 使用 `cmd /c npx`，端口来自当前 Runtime 配置。Codex 与 Claude Code 的安装命令保留当前选择的 CLI 可执行路径。需要 Node.js 22+，首次启动需联网下载 npm 包，本地 Runtime 和 Figma 插件仍需分别启动。完整安装示例见 [MCP 包说明](../packages/mcp/README.md)。

插件内部三种 CLI 引擎仍直接调用本地 `dist/mcp/index.js` 并传递内部任务凭据；外部安装配置不包含模型密钥或任务令牌。复制本身不会执行安装或更改全局 MCP。
