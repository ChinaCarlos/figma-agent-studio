# 贡献指南

欢迎改进 Figma Agent Studio 的设计体验、引擎兼容、文档和测试。项目当前处于 Beta；提交较大的功能改造前，建议先用 Feature Request 说明场景与边界，减少重复工作。

## 报告问题

使用 [Bug 模板](https://github.com/ChinaCarlos/figma-agent-studio/issues/new?template=bug_report.yml)，提供环境、组件版本、助手类型、最小复现步骤、预期和实际结果。日志与截图需要脱敏；不要提交密钥、完整配置文件、原生会话目录或无权公开的设计稿。安全问题请按 [安全政策](SECURITY.md) 私下报告。

## 本地开发

```bash
git clone https://github.com/ChinaCarlos/figma-agent-studio.git
cd figma-agent-studio
pnpm install --frozen-lockfile
pnpm dev
```

外部贡献者先 Fork 并从自己的仓库克隆。Node.js 需要 22.12+，pnpm 使用根目录声明的版本。Figma 主线程改动需重新构建及重开插件，详细说明见 [开发指南](docs/development.md)。

## 提交 Pull Request

1. 从最新 `main` 创建一个描述性分支，每个 PR 尽量聚焦一个问题。
2. 保持公共编排复用，CLI 原生协议放在独立适配器。
3. 修改用户行为时更新文档；新增 UI 文案通过共享翻译目录支持全部界面语言。
4. 执行 `pnpm check`。涉及官网或文档再执行 `pnpm docs:check`。
5. 提供实际验证结果：命令测试、网页交互、真实 Figma 检查应分别注明；没有执行的检查不能写通过。
6. 提交清晰的变更说明，描述触发条件、结果、限制，必要时附脱敏截图。

GitHub CI 检查代码与文档构建，只有 `main` 的官网工作流会部署 Pages，PR 不拥有部署权限。维护者按改动范围审阅，不承诺固定响应时间。

## 代码与文档约定

- 人类文档使用中文，代码标识、机器提示和 Skills 指令使用英文。
- 所有本地端口由 `bridge.config.json` 统一定义。
- 不记录或返回模型凭据，API Key 使用操作系统凭据服务。
- 展示真实工具事件和公开摘要，不伪造画布写入或思考过程。
- 保留第三方版权声明，新增依赖说明来源和用途。
- 普通配置、会话、Skills 缓存不进入版本控制。
- 官网正文维护在 `docs/`，`docs-site/pages/guide/` 是构建生成物。

提交贡献即表示你有权提交该内容，并同意按本项目 [MIT 许可证](LICENSE) 分发；第三方素材仍遵守其原有许可证。社区交流遵守 [行为约定](CODE_OF_CONDUCT.md)。
