import {
  readdir,
  readFile,
  writeFile,
  mkdir,
  rm,
  cp,
  access,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(root, "docs-site");
const { Converter } = await import(
  path.join(site, "node_modules/opencc-js/dist/esm/full.js")
);
const traditional = Converter({ from: "cn", to: "twp" });
await rm(path.join(site, "pages/en"), { recursive: true, force: true });
await mkdir(path.join(site, "pages/zh"), { recursive: true });
await writeFile(
  path.join(site, "pages/zh/index.md"),
  "---\npageType: home\ntitle: Figma Agent Studio\ndescription: 从想法到可编辑原型与 UI。\n---\n",
);
const languages = ["en", "zh-TW", "ja", "ru", "fr"];
const messages = {};
for (const lang of languages.filter((x) => x !== "zh-TW"))
  messages[lang] = JSON.parse(
    await readFile(path.join(site, "locales", lang + ".json"), "utf8"),
  );
messages["zh-TW"] = Object.fromEntries(
  Object.keys(messages.en).map((key) => [key, traditional(key)]),
);
for (const lang of languages)
  for (const key of Object.keys(messages.en))
    if (!messages[lang][key])
      throw new Error(`Missing ${lang} translation: ${key}`);
await mkdir(path.join(site, "generated"), { recursive: true });
await writeFile(
  path.join(site, "generated/messages.json"),
  JSON.stringify(messages, null, 2),
);
const t = (lang, source) =>
  lang === "zh"
    ? source
    : (messages[lang]?.[source] ?? messages.en[source] ?? source);
const titles = {
  "interactive-preview": "HTML 交互预览",
  "quick-start": "快速开始",
  "user-guide": "完整使用手册",
  skills: "Skills 技能库",
  mcp: "MCP 安装与工具",
  faq: "常见问题",
  "custom-api-assistants": "自定义 API 助手",
  "multi-engine": "多 Agent 引擎",
  settings: "本地配置与备份",
  "plugin-install": "插件安装与更新",
  updates: "版本更新",
  contributing: "参与贡献",
  security: "数据与安全",
  examples: "使用场景与示例",
  "foundation-design": "基础设计工作流",
  development: "开发指南",
  website: "官网与部署",
  architecture: "架构与数据流",
  "mcp-release": "发布指南",
  roadmap: "路线图",
  "code-of-conduct": "社区行为约定",
  "third-party": "第三方与许可证",
  requirements: "产品需求与验收",
  "ui-design": "界面设计与交互约定",
  verification: "验证记录",
  "figma-community": "Figma Community 发布介绍与素材",
};
const repo = "https://github.com/ChinaCarlos/figma-agent-studio";
const documents = (await readdir(path.join(root, "docs")))
  .filter((name) => name.endsWith(".md"))
  .map((name) => [`docs/${name}`, name]);
documents.push(
  ["CONTRIBUTING.md", "contributing.md"],
  ["SECURITY.md", "security.md"],
  ["CODE_OF_CONDUCT.md", "code-of-conduct.md"],
  ["packages/mcp/README.md", "mcp.md"],
);
const routes = new Map(
  documents.map(([source, name]) => [
    source,
    `/zh/guide/${name.replace(/\.md$/, ".html")}`,
  ]),
);
routes.set("README.md", "/zh/");
const guide = path.join(site, "pages/zh/guide");
await rm(guide, { recursive: true, force: true });
await mkdir(guide, { recursive: true });
for (const [source, name] of documents) {
  let body = await readFile(path.join(root, source), "utf8");
  const missing = [];
  body = body.replace(
    /(!?\[[^\]\n]*\]\()([^\s)]+)(\))/g,
    (match, before, target, after) => {
      if (/^(?:[a-z][a-z\d+.-]*:|#|\/)/i.test(target)) return match;
      const [filename, fragment] = target.split("#");
      const resolved = path.posix.normalize(
        path.posix.join(path.posix.dirname(source), decodeURI(filename)),
      );
      const anchor = fragment ? `#${fragment}` : "";
      if (!routes.has(resolved)) missing.push(resolved);
      const href =
        routes.get(resolved) ??
        `${repo}/blob/main/${resolved.split("/").map(encodeURIComponent).join("/")}`;
      return `${before}${href}${anchor}${after}`;
    },
  );
  for (const target of missing) {
    await access(path.join(root, target)).catch(() => {
      throw new Error(`Broken source link in ${source}: ${target}`);
    });
  }
  const title = body.match(/^# (.+)$/m)?.[1] ?? name;
  const sourceUrl = `${repo}/blob/main/${source}`;
  body = `---\ntitle: ${JSON.stringify(title)}\n---\n\n${body}\n\n---\n\n[在 GitHub 查看或改进本文](${sourceUrl})\n`;
  await writeFile(path.join(guide, name), body);
}
for (const lang of languages) {
  const localeRoot = path.join(site, "pages", lang === "en" ? "" : lang);
  await rm(path.join(localeRoot, "guide"), { recursive: true, force: true });
  await mkdir(path.join(localeRoot, "guide"), { recursive: true });
  await writeFile(
    path.join(localeRoot, "index.md"),
    `---\npageType: home\ntitle: Figma Agent Studio\ndescription: ${JSON.stringify(t(lang, "连接你的 AI 与设计规范，") + " " + t(lang, "在 Figma 里，用对话完成可编辑原型与 UI。"))}\n---\n`,
  );
  for (const [source, name] of documents) {
    const slug = name.replace(/\.md$/, "");
    const title = t(lang, titles[slug] ?? slug);
    let body;
    if (lang === "zh-TW") {
      const original = await readFile(path.join(guide, name), "utf8");
      // Preserve fenced code, inline code and command examples verbatim.
      body = original
        .split(/(```[\s\S]*?```|`[^`\n]+`)/g)
        .map((part, i) => (i % 2 ? part : traditional(part)))
        .join("");
      body = body.replace(/\]\(\/zh\/guide\//g, `](/${lang}/guide/`);
    } else {
      const translation = path.join(root, "docs/i18n", lang, name);
      const exists = await access(translation).then(
        () => true,
        () => false,
      );
      const content = await readFile(
        exists
          ? translation
          : path.join(root, "docs/i18n", lang, "reference.md"),
        "utf8",
      );
      const note = exists
        ? ""
        : `> ${t(lang, "此页为本地化使用摘要，详细技术资料请参阅中文原文。")}\n\n`;
      const sourcePath = exists ? `docs/i18n/${lang}/${name}` : source;
      body = `---\ntitle: ${JSON.stringify(title)}\n---\n\n# ${title}\n\n${note}${content}\n\n---\n\n[${t(lang, "查看完整中文文档")}](/zh/guide/${slug}.html) · [${t(lang, "在 GitHub 查看或改进本文")}](${repo}/blob/main/${sourcePath})\n`;
    }
    await writeFile(path.join(localeRoot, "guide", name), body);
  }
}
const releases = JSON.parse(
  await readFile(path.join(root, "packages/mcp/version.json"), "utf8"),
);
const latest = releases[0];
await mkdir(path.join(site, "generated"), { recursive: true });
await writeFile(
  path.join(site, "generated/release.json"),
  JSON.stringify(
    {
      version: latest.version,
      channel: latest.channel,
      releaseUrl: `${repo}/releases/tag/figma-agent-studio-mcp-v${latest.version}`,
      downloadUrl: `${repo}/releases/download/figma-agent-studio-mcp-v${latest.version}/figma-agent-studio-plugin-${latest.version}.zip`,
    },
    null,
    2,
  ),
);
await writeFile(
  path.join(guide, "changelog.md"),
  `# 更新记录\n\n来自 npm 包随附的 version.json；历史记录描述当时状态，当前安装与下载方式以使用文档为准。\n\n${releases.map((release) => `## ${release.version}\n\n${release.releasedAt} · ${release.channel}\n\n${release.notes["zh-CN"].map((note) => `- ${note}`).join("\n")}`).join("\n\n")}\n`,
);
for (const lang of languages) {
  const title = t(lang, "更新记录");
  const note =
    lang === "zh-TW"
      ? "以下是各版本發布時的記錄，現行安裝方式請以使用指南為準。"
      : {
          en: "Release notes are preserved in their original English. Current installation instructions take precedence.",
          ja: "リリース時の英語記録をそのまま表示します。現在の導入手順はガイドを参照してください。",
          ru: "Заметки сохранены на исходном английском. Актуальная установка описана в руководстве.",
          fr: "Les notes sont conservées en anglais. Consultez les guides pour l’installation actuelle.",
        }[lang];
  await writeFile(
    path.join(site, "pages", lang === "en" ? "" : lang, "guide/changelog.md"),
    `# ${title}\n\n${note}\n\n${releases.map((release) => `## ${release.version}\n\n${release.releasedAt} · ${release.channel}\n\n${(lang === "zh-TW" ? release.notes["zh-CN"].map(traditional) : release.notes.en).map((n) => "- " + n).join("\n")}`).join("\n\n")}\n`,
  );
}
await mkdir(path.join(site, "pages/public/screenshots"), { recursive: true });
for (const filename of await readdir(
  path.join(root, "release-assets/figma-community"),
)) {
  if (/^carousel-.*\.png$/.test(filename)) {
    await cp(
      path.join(root, "release-assets/figma-community", filename),
      path.join(site, "pages/public/screenshots", filename),
    );
  }
}
await cp(
  path.join(root, "release-assets/figma-community/icon.svg"),
  path.join(site, "pages/public/icon.svg"),
);
console.log(
  `Synced ${documents.length} documents, release history and public screenshots.`,
);
