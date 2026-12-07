# 技术架构

## 模块

| 目录                                 | 职责                                             |
| ------------------------------------ | ------------------------------------------------ |
| `packages/figma-plugin/src/ui`       | React 聊天界面，连接本地服务，转发插件消息       |
| `packages/figma-plugin/src/main`     | Figma 主线程入口，串行执行与页面校验             |
| `packages/figma-plugin/src/renderer` | 稳定键更新、页面生成、静态流程箭头               |
| `packages/figma-plugin/src/legacy`   | 有来源标注的原项目基础操作                       |
| `packages/runtime/src`               | HTTP/WS、本地配对、Codex 进程、任务日志与取消    |
| `packages/mcp/src`                   | 可独立启动的 stdio MCP，复用旧工具并新增设计工具 |
| `packages/shared/src`                | 设计 Schema、协议类型、校验与合并规则            |
| `skills`                             | 从 designer-skills 固定版本引入的英文规则        |

## 数据流

```mermaid
flowchart LR
  UI[React 聊天界面] <-->|HTTP / MessagePack WS| Host[本地 Agent 主机]
  Host <-->|stdio| Codex[官方 Codex app-server]
  Codex <-->|MCP stdio| MCP[MCP Server]
  MCP <-->|MessagePack HTTP| Host
  UI <-->|postMessage| Main[Figma 插件主线程]
  Main <--> Canvas[Figma 画布]
```

本地服务拥有监听端口。MCP 只是本地服务的客户端，不自行竞争端口。浏览器预览没有 Figma API 权限，必须连接真正的插件后才能写画布。

## Codex 集成

每轮由主机启动官方 `codex app-server`，使用真实客户端名称 `figma_agent_studio`。继承用户的模型服务配置与认证；通过子进程参数关闭其他已配置 MCP，只加载本任务的项目 MCP。没有写全局配置。

首次使用 `thread/start`，后续使用持久化的 thread ID 执行 `thread/resume`。stdout 按 JSONL 解析通知和双向请求。最终 assistant item 覆盖同 ID 的增量文本。原始推理内容不会进入 UI；只转发公开摘要。

当前只实现 app-server 适配器。公司代理是否允许这种调用方式必须由真实请求验证，不把普通 CLI 成功当作 app-server 已验证。exec 兼容适配器在路线图中列出。

## 本地通信和任务范围

生产服务端口 21998，UI 开发端口 21999，均来自 `bridge.config.json`。Codex 和 MCP 通过 stdio，不额外开放端口。生产构建将 UI 脚本和样式内联，不依赖 CDN。

服务只绑定 IPv4 loopback。UI 首次填写随机配对码，通过 WebSocket 首帧认证；HTTP 使用 Bearer。Agent 的 MCP 使用短期任务凭据，任务结束即失效，且固定目标文件、页面和设计 ID。公开 health 接口不返回凭据或任务记录。

第一版单个主机同时执行一个设计 Agent 任务。Agent 写入期间拒绝外部 MCP 写入，以免同一画布交错更新。插件主线程也串行执行工具请求。

## 生成与恢复

模型调用 `apply_design` 传入结构化页面和节点，Schema 校验后执行，不运行模型生成的任意脚本。先加载字体，之后按稳定键更新受管理节点。未变化的页面跳过更新。节点范围、层级深度和存储大小有界限。

每个任务记录 run ID，每个桥接请求记录 request ID。响应必须来自对应插件实例。断开连接会拒绝待执行请求，停止 Agent，不自动重放可能已经执行的写入。已经完成的图层会保留，部分完成标记可以通过 `read_design` 查看。

这是可恢复的分批执行，不是 Figma 数据库级事务。当前版本不提供跨任务一键回滚；可以使用 Figma 编辑器撤销，也可以先回读后针对性修复。

## 思考和结果

对外展示任务计划、公开摘要、实际工具调用、回复和返回结果。CLI 文件 diff 只代表本地文件变化；画布卡片来自 Figma 执行回执。没有真实节点回执时不会生成“画板已完成”卡片。
