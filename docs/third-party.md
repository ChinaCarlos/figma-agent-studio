# 第三方来源

## figma-agent-kit

- 来源：https://github.com/ChinaCarlos/figma-agent-kit
- 参考版本：`3bcab83b9e38989008a9d079caaa13f102c9b4a0`
- 复用内容：Figma bridge handlers、节点序列化、MCP 基础工具定义与 PNG 压缩逻辑。
- 修改：适配新本地服务与认证；补充当前 Figma typings 兼容；截图通过 MCP image 内容返回；新增独立设计工具。
- 许可证：[MIT 原文](../vendor/figma-agent-kit/LICENSE)。

## designer-skills

- 来源：https://github.com/ChinaCarlos/designer-skills
- 固定版本记录在 `skills/registry.json`。
- 选用：user-flow-diagram、wireframe-spec、design-token、component-spec、figma-flow-annotations。
- 原英文技能指令保留，不安装到全局 Codex 目录。
- 许可证：[MIT 原文](../vendor/designer-skills/LICENSE)。

## React 插件构建

架构参考 [Figma 官方 esbuild-react 示例](https://github.com/figma/plugin-samples/tree/main/esbuild-react)：UI 使用 React/Vite 打包为单文件 HTML，Figma 主线程通过 esbuild 编译。构建脚本为本项目编写。
