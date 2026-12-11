# 开发指南

## 环境与入口

使用 Node.js 22.12+ 和根目录声明的 pnpm 10.12.1。项目采用 pnpm workspace，锁文件在根目录。首次运行 `pnpm install --frozen-lockfile`，不要分别在子目录生成新的锁文件。

```bash
pnpm dev
```

这会启动 Runtime 和插件 UI 开发预览。端口统一来自 `bridge.config.json`。已有 Runtime 占用端口时先停止旧进程；不要影响用户正在运行的设计任务。

## 目录职责

| 路径                        | 作用                                                    |
| --------------------------- | ------------------------------------------------------- |
| `packages/figma-plugin/src` | Figma 主线程、Bridge handlers、React UI                 |
| `packages/runtime/src`      | 本机 HTTP / WebSocket、任务编排、Skills、会话及引擎适配 |
| `packages/mcp`              | 发布到 npm 的 stdio MCP 入口                            |
| `packages/shared/src`       | 前后端共享协议、类型、能力定义                          |
| `docs`                      | 中文文档唯一正文来源                                    |
| `docs-site`                 | Rspress 官网与自定义 React 首页                         |
| `scripts` / `tests`         | 构建、发布、验证脚本与测试                              |
| `vendor`                    | 第三方来源和版权声明                                    |

具体协议和数据流见 [架构](architecture.md)。

## 修改与验证

```bash
pnpm check        # 发布元数据 + TypeScript + 测试 + 产品构建
pnpm docs:check   # 官网类型 + 静态构建 + 链接与资源检查
```

UI 代码可在开发预览中检查；Figma 主线程修改后执行 `pnpm build` 并重新打开开发插件。测试需要区分协议模拟、浏览器交互和真实 Figma 画布验证。未做的项目应明确记录。

新增 UI 文案通过共享翻译目录提供六种语言。人类说明写中文；代码、机器提示和 Skill 指令使用英文。CLI 适配器复用公共编排，保留各自原生协议，不直连模型厂商 API。自定义 API 助手使用专用适配器。

## 数据与配置

不要提交 `settings.json`、`.local/`、密钥、CLI 认证、个人路径和客户设计资料。不要让插件获取模型凭据。普通配置、技能和会话存储边界见 [配置说明](settings.md)。

## 文档与发布

官网自动同步 `docs/*.md` 和社区文档，不编辑生成目录。见 [官网维护](website.md)。产品发布需要统一版本并保留历史 ZIP，见 [发布指南](mcp-release.md)。官网部署不会发 npm 包，也不会替换已发布插件。

参与流程、PR 需要提供的验证证据见 [贡献指南](../CONTRIBUTING.md)。
