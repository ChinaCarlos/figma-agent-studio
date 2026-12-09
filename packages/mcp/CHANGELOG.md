# 更新记录

<!-- 由 version.json 自动生成，请修改 JSON 后重新构建。 -->

## 0.1.0-beta.2 — 2026-12-09

- 打开插件后自动检查 npm 更新，通用设置支持手动检查、更新说明与历史版本。
- 更新结果保存在本地 settings.json，联网失败保留上次成功结果，不影响设计任务。
- 统一插件、Runtime 和 MCP 发布版本，npm 包新增 version.json 数组与发布前一致性校验。
- 外部 MCP 安装入口使用 npm，输入区提示文字跟随主题主色。

## 0.1.0-beta.1 — 2026-12-09

- 首次独立 npm Beta 包，支持 npx 和全局安装。
- 提供 --help、--version、--port，保留 44 个设计、Skills 检索和截图导出工具。
- 需配合本地 Runtime 和 Figma 插件使用，npm 包不自动安装或启动它们。
