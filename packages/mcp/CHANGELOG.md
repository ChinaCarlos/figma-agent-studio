# 更新记录

## 0.1.0-beta.1 — 2026-12-09

- 首次独立 npm Beta 包，支持 `npx` 和全局安装。
- 提供 `--help`、`--version`、`--port`，包版本与 MCP 握手版本保持一致。
- 从 `bridge.config.json` 嵌入默认端口，安装后无需仓库源码；保留内部任务环境变量。
- 保留原型 / UI 绘图、静态流程标注、Skills 检索、截图和切图导出工具。
- 需配合已启动的 Figma Agent Studio Runtime 使用，本包不自动启动服务或插件。
