import { defineConfig } from "@rspress/core";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { locales, translate } from "./theme/i18n";
import bridge from "../bridge.config.json";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repo = "https://github.com/ChinaCarlos/figma-agent-studio";
const item = (text: string, slug: string) => ({ text, link: `/guide/${slug}` });

const config = {
  root: "pages",
  base: "/figma-agent-studio/",
  siteOrigin: "https://chinacarlos.github.io",
  title: "Figma Agent Studio",
  description:
    "Connect your AI and design skills to create editable Figma prototypes, UI and flow annotations.",
  lang: "en",
  icon: "/icon.svg",
  logo: "/icon.svg",
  logoText: "Figma Agent Studio",
  globalStyles: path.join(directory, "theme/styles.css"),
  route: { cleanUrls: false, localeRedirect: "never" },
  markdown: { link: { checkDeadLinks: true } },
  head: [
    [
      "meta",
      {
        property: "og:image",
        content:
          "https://chinacarlos.github.io/figma-agent-studio/screenshots/carousel-01-home.png",
      },
    ],
    ["meta", { name: "theme-color", content: "#7752ed" }],
    ["meta", { name: "twitter:card", content: "summary_large_image" }],
  ],
  locales,
  themeConfig: {
    darkMode: "dark",
    nav: [
      {
        text: "使用指南",
        link: "/guide/quick-start",
        activeMatch:
          "/guide/(quick-start|user-guide|examples|plugin-install|faq)",
      },
      { text: "Skills", link: "/guide/skills" },
      { text: "MCP", link: "/guide/mcp" },
      { text: "参与贡献", link: "/guide/contributing" },
      { text: "下载", link: `${repo}/releases` },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "开始使用",
          items: [
            item("快速开始", "quick-start"),
            item("插件安装与更新", "plugin-install"),
            item("使用场景与示例", "examples"),
            item("完整使用手册", "user-guide"),
            item("常见问题", "faq"),
          ],
        },
        {
          text: "配置与扩展",
          items: [
            item("多 Agent 引擎", "multi-engine"),
            item("自定义 API 助手", "custom-api-assistants"),
            item("Skills 技能库", "skills"),
            item("HTML 交互预览", "interactive-preview"),
            item("基础设计工作流", "foundation-design"),
            item("MCP 安装与工具", "mcp"),
            item("本地配置与备份", "settings"),
            item("版本更新", "updates"),
          ],
        },
        {
          text: "开源与开发",
          items: [
            item("参与贡献", "contributing"),
            item("开发指南", "development"),
            item("架构与数据流", "architecture"),
            item("官网与部署", "website"),
            item("发布指南", "mcp-release"),
            item("更新记录", "changelog"),
            item("路线图", "roadmap"),
            item("数据与安全", "security"),
            item("社区行为约定", "code-of-conduct"),
            item("第三方与许可证", "third-party"),
          ],
        },
      ],
    },
    socialLinks: [{ icon: "github", mode: "link", content: repo }],
    enableAppearanceAnimation: true,
    footer: { message: "MIT License · ChinaCarlos & contributors" },
  },
  builderConfig: {
    server: { host: bridge.host, port: bridge.docsPort, strictPort: true },
  },
} satisfies import("@rspress/core").UserConfig;

export default defineConfig({
  ...config,
  themeConfig: {
    ...config.themeConfig,
    locales: locales.map(({ lang, label }) => ({
      lang,
      label,
      description:
        translate(lang, "连接你的 AI 与设计规范，") +
        " " +
        translate(lang, "在 Figma 里，用对话完成可编辑原型与 UI。"),
      nav: config.themeConfig.nav.map((item) => ({
        ...item,
        text: translate(lang, item.text),
        link:
          item.link.startsWith("/") && lang !== "en"
            ? "/" + lang + item.link
            : item.link,
      })),
      sidebar: {
        [lang === "en" ? "/guide/" : "/" + lang + "/guide/"]:
          config.themeConfig.sidebar["/guide/"].map((group) => ({
            ...group,
            text: translate(lang, group.text),
            items: group.items.map((item) => ({
              ...item,
              text: translate(lang, item.text),
              link: lang === "en" ? item.link : "/" + lang + item.link,
            })),
          })),
      },
    })),
  },
});
