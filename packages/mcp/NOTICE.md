# 第三方说明

基础 Figma 工具定义、Schema 与 PNG 压缩逻辑复用自 [ChinaCarlos/figma-agent-kit](https://github.com/ChinaCarlos/figma-agent-kit)，参考提交 `3bcab83b9e38989008a9d079caaa13f102c9b4a0`，MIT License，Copyright (c) 2026 figma-agent-kit contributors。本包 LICENSE 保留该版权声明。

改造包括连接 Figma Agent Studio Runtime、新增设计及 Skills 工具、截图 image 内容输出、工具操作性质声明，以及独立 npm 启动入口。

MCP SDK、MessagePack、PNG 处理及 Zod 等第三方库以 npm 依赖分发，许可证随各依赖提供。本包不捆绑 designer-skills、UI UX Pro Max、模型凭据、会话、个人配置或 Figma 设计文件。
