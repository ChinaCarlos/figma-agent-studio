# 第三方来源

## figma-agent-kit

- 来源：https://github.com/ChinaCarlos/figma-agent-kit
- 参考版本：`3bcab83b9e38989008a9d079caaa13f102c9b4a0`
- 复用内容：Figma bridge handlers、节点序列化、MCP 基础工具定义与 PNG 压缩逻辑。
- 修改：适配新本地服务与认证；补充当前 Figma typings 兼容；截图通过 MCP image 内容返回；新增独立设计工具。
- 许可证：[MIT 原文](../vendor/figma-agent-kit/LICENSE)。

## designer-skills

- 来源：https://github.com/ChinaCarlos/designer-skills
- 仅预配置来源地址，不再内置原来的 5 个技能副本。实际版本、来源和目录记录在本地 `.local/skills/sources.json`。
- 市场清单关联的 ux-pgm-skills、design-leadership-skills、ai-design-skills、inclusive-design-skills 保留 Owl-Listener 上游来源，按清单指定子目录建立索引。
- 下载时保留原始英文指令及仓库根许可证文件，不安装到全局 Codex 目录。原副本的许可证继续保留在 vendor。
- 许可证：[MIT 原文](../vendor/designer-skills/LICENSE)。

## React 插件构建

架构参考 [Figma 官方 esbuild-react 示例](https://github.com/figma/plugin-samples/tree/main/esbuild-react)：UI 使用 React/Vite 打包为单文件 HTML，Figma 主线程通过 esbuild 编译。构建脚本为本项目编写。

## UI UX Pro Max Skill

默认来源为 [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)，索引目录 `.claude/skills/ui-ux-pro-max`。本次核实版本为 `ad81b313fe9708039bde40a286605540bab736e9`，MIT License，Copyright (c) 2024 Next Level Builder。技能正文、参考文件、CSV 数据和许可证按版本缓存，不复制进插件发布包。每次使用的准确版本以设置和读取记录为准。

本项目的 `search_ui_ux_pro_max` 使用自行实现的只读 CSV 检索适配，不复制或自动执行上游 Python 搜索脚本，不宣称排序或设计系统生成与上游完全一致。返回候选结果与版本供模型判断相关性；无法匹配时明确报告。

下拉选择使用 Radix UI React Select（MIT），用于一致的键盘导航、焦点和弹层行为；弹窗使用 Radix UI React Presence（MIT）管理退出动画完成后的卸载。

自定义 API 助手使用 `@napi-rs/keyring` 2.1.2（MIT）访问操作系统凭据服务。该依赖只在本地 Runtime 使用，插件包不包含密钥或原生凭据模块。
