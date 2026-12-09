import metadata from "../package.json";
import { bridgePort } from "./client.js";

try {
  const args = process.argv.slice(2);
  if (args.length === 1 && ["--version", "-v"].includes(args[0])) {
    console.log(metadata.version);
  } else if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
    console.log(`${metadata.name} ${metadata.version}

用法：figma-agent-studio-mcp [--port <端口>]

通过 stdio 提供 MCP 工具，连接本机 Figma Agent Studio Runtime。
请先启动 Runtime，并在 Figma 中打开 Figma Agent Studio 插件。
本命令不会自动启动 Runtime，也不会安装或启动 Figma 插件。

选项：
  --port <端口>  覆盖 FIGMA_STUDIO_PORT，默认使用 bridge.config.json 的构建配置
  -h, --help     显示说明
  -v, --version  显示版本

外部客户端无需 API Key、配对码或内部任务令牌。
无参数启动时 stdout 仅用于 MCP 协议，请由 MCP 客户端调用。`);
  } else {
    if (args.length) {
      if (args.length !== 2 || args[0] !== "--port")
        throw Error("Unknown arguments. Use --help for usage.");
      process.env.FIGMA_STUDIO_PORT = String(bridgePort(args[1]));
    }
    await import("./index.js");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "MCP startup failed.");
  process.exitCode = 1;
}
