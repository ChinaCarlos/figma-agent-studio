import { useRef, useState, type KeyboardEvent } from "react";
import { Link, withBase, useLang } from "@rspress/core/runtime";
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  Copy,
  Sparkles,
  Layers3,
  MousePointer2,
  Workflow,
  Puzzle,
  Terminal,
  X,
  Expand,
  Github,
  Download,
  BookOpen,
  ChevronDown,
} from "lucide-react";
import { useGalleryPlayback } from "./gallery";
import { useStudioMotion } from "./motion";
import { translate } from "./i18n";
import release from "../generated/release.json";
import workspace from "../assets/workspace.webp";
const repo = "https://github.com/ChinaCarlos/figma-agent-studio";
const install =
  "git clone https://github.com/ChinaCarlos/figma-agent-studio.git\ncd figma-agent-studio\npnpm install --frozen-lockfile\npnpm build\npnpm start";
export function StudioHome() {
  const locale = useLang();
  const motion = useStudioMotion();
  const t = (source: string, ...values: string[]) =>
    translate(locale, source, ...values);
  const guide = (slug: string) =>
    `${locale === "en" ? "" : "/" + locale}/guide/${slug}.html`;
  const gallery = [
    {
      name: t("对话设计"),
      file: "02-prompt",
      title: t("把需求说清楚，让设计有据可依。"),
      description: t(
        "先规划或直接生成，选择纯原型或彩色 UI；在同一对话里持续打磨。",
      ),
    },
    {
      name: t("生成结果"),
      file: "03-results",
      title: t("设计完成，是下一次修改的开始。"),
      description: t(
        "从结果卡片定位画布中的设计，继续提出调整，保留可编辑图层。",
      ),
    },
    {
      name: t("AI 助手"),
      file: "05-assistants",
      title: t("熟悉的 AI，新的设计工作空间。"),
      description: t(
        "选择自己的 CLI 或自定义 API 助手，沿用各自的模型与认证。",
      ),
    },
    {
      name: t("Skills 技能库"),
      file: "06-skills",
      title: t("让设计方法，在需要的时候出现。"),
      description: t(
        "连接 GitHub 技能来源或上传规范文件，按需读取、缓存和手动更新。",
      ),
    },
    {
      name: t("个性化"),
      file: "04-themes",
      title: t("让工作空间，也合你的审美。"),
      description: t(
        "14 套主题、6 种界面语言，可调整窗口尺寸，也可以收起为 mini 状态栏。",
      ),
    },
    {
      name: t("MCP 连接"),
      file: "07-mcp",
      title: t("同一块画布，连接更多工作流。"),
      description: t(
        "外部 Agent 通过 MCP 使用同一个 Figma 插件，读取、编辑、截图与导出。",
      ),
    },
  ];
  const features = [
    {
      icon: Layers3,
      label: "EDITABLE BY DEFAULT",
      title: t("生成之后，仍然是你的设计。"),
      text: t(
        "页面、文字、控件与流程标注留在 Figma 中。用对话迭代，也能直接在画布里继续调整。",
      ),
      link: "examples",
      tag: t("原型 / 彩色 UI"),
    },
    {
      icon: Puzzle,
      label: "YOUR DESIGN KNOWLEDGE",
      title: t("用你的规范，做你的产品。"),
      text: t(
        "品牌规范、组件规则与设计方法按需加载。支持公开 GitHub 仓库，也能上传自己的 Skills。",
      ),
      link: "skills",
      tag: t("GitHub + 本地导入"),
    },
    {
      icon: MousePointer2,
      label: "CONTEXT THAT MATTERS",
      title: t("选中这里，就从这里改。"),
      text: t(
        "把当前 Figma 选区加入对话，再附上图片、文件或说明，让修改聚焦在指定节点范围。",
      ),
      link: "user-guide",
      tag: t("选区 / 图片 / 文件"),
    },
  ];
  const faqs = [
    [
      t("它生成的是图片还是 Figma 图层？"),
      t(
        "主要产物是可编辑的 Figma 页面、文本、矢量与控件。静态流程标注同样可编辑；不会自动生成可点击的 Figma 原型。",
      ),
    ],
    [
      t("需要同时安装 Codex、Claude Code 和 Cursor 吗？"),
      t(
        "不需要。选择一个已经安装并登录的 CLI 即可，也可以添加兼容 OpenAI Chat Completions 的 API 助手。模型账号、费用与权限由你选择的服务提供。",
      ),
    ],
    [
      t("只安装 npm 包就能开始吗？"),
      t(
        "还需要本地 Runtime 和 Figma 插件。npm 包是给外部客户端使用的 MCP 适配器；插件内置助手会自动连接工具，不需要重复安装全局 MCP。",
      ),
    ],
    [
      t("设计资料会发送到哪里？"),
      t(
        "普通配置和会话由本地 Runtime 保存，自定义 API Key 使用系统凭据服务。调用模型时，任务上下文与相关材料会按所选助手发送给对应服务商。",
      ),
    ],
  ];
  const playback = useGalleryPlayback(motion.active, gallery.length);
  const { active, setActive } = playback;
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const activeImage = withBase(
    `/screenshots/carousel-${gallery[active].file}.png`,
  );
  function switchTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % gallery.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + gallery.length) % gallery.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = gallery.length - 1;
    else return;
    event.preventDefault();
    setActive(next);
    document.getElementById(`gallery-tab-${next}`)?.focus();
  }
  async function copyInstall() {
    try {
      await navigator.clipboard.writeText(install);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  }
  return (
    <div
      className="studio-home"
      data-locale={locale}
      ref={motion.root}
      data-motion={motion.active ? "on" : "off"}
    >
      <a className="studio-skip" href="#studio-main">
        {t("跳到主要内容")}
      </a>
      <main id="studio-main">
        <div className="studio-atmosphere" aria-hidden="true">
          <div className="aurora aurora-one" />
          <div className="aurora aurora-two" />
          <div className="star-grid" />
        </div>
        <div className="motion-toolbar studio-shell">
          <span>Figma Agent Studio</span>
          <button
            type="button"
            disabled={motion.reduced}
            aria-label={t("动效设置")}
            aria-pressed={!motion.active}
            onClick={motion.toggle}
          >
            <span className="motion-indicator" />
            {t(motion.active ? "暂停动效" : "启用动效")}
          </button>
        </div>
        <section className="studio-hero studio-shell">
          <div className="hero-copy">
            <a
              className="release-pill"
              href={release.releaseUrl}
              target="_blank"
              rel="noreferrer"
            >
              <span className="release-dot" />
              {t("开源 · v")}
              {release.version} <ArrowUpRight size={13} />
            </a>
            <p className="studio-eyebrow">
              {t("FIGMA AGENT STUDIO / 原型设计助手")}
            </p>
            <h1>
              {locale === "en" ? (
                <>
                  Turn ideas into
                  <br />
                  <span className="hero-accent">editable designs</span>
                </>
              ) : (
                <>
                  {t("想法，")} <br />
                  {t("在画布上")}
                  <span className="hero-accent">
                    {t("成形")}
                    {t("。")}
                    <svg viewBox="0 0 242 18" aria-hidden="true">
                      <path d="M3 12Q110-3 239 10" />
                    </svg>
                  </span>
                </>
              )}
            </h1>
            <p className="hero-description">
              {t("连接你的 AI 与设计规范，")}
              <br className="desktop-break" />{" "}
              {t("在 Figma 里，用对话完成可编辑原型与 UI。")}
            </p>
            <div className="hero-actions">
              <Link className="studio-button primary" to={guide("quick-start")}>
                {t("开始使用")}
                <ArrowRight size={17} />
              </Link>
              <a
                className="studio-button secondary"
                href={repo}
                target="_blank"
                rel="noreferrer"
              >
                <Github size={17} />
                {t("GitHub 源码")}
                <ArrowUpRight size={14} />
              </a>
            </div>
            <p className="hero-note">
              {t("为产品、运营与设计而做。保留你的工作方式。")}
            </p>
          </div>
          <div
            className="hero-stage"
            onPointerMove={motion.tilt}
            onPointerLeave={motion.reset}
          >
            <div className="canvas-orbit" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <div className="floating-slab slab-one" aria-hidden="true" />
            <div className="floating-slab slab-two" aria-hidden="true" />
            <div className="stage-orbit" aria-hidden="true" />
            <div className="stage-label">
              <span /> YOUR NEXT IDEA, ON CANVAS
            </div>
            <div className="workspace-frame">
              <div className="window-bar">
                <div>
                  <i />
                  <i />
                  <i />
                </div>
                <span>Figma Agent Studio</span>
                <Layers3 size={13} />
              </div>
              <img
                src={workspace}
                width="1296"
                height="880"
                alt={t(
                  "Figma Agent Studio 的对话设计工作空间，包含会话栏、需求输入框和设计模式选择",
                )}
                fetchPriority="high"
              />
            </div>
            <div className="stage-caption">
              <span className="caption-icon">
                <Sparkles size={16} />
              </span>
              <div>
                <strong>{t("从一句话开始")}</strong>
                <span>{t("原型 → UI → 持续迭代")}</span>
              </div>
              <span className="native-label">
                {t("可编辑图层")}
                <Check size={12} />
              </span>
            </div>
          </div>
        </section>
        <section
          className="engine-strip studio-shell"
          aria-label={t("支持的 AI 助手")}
        >
          <span>{t("你的模型，你来选择")}</span>
          <div>
            <b>Codex</b>
            <i />
            <b>Claude Code</b>
            <i />
            <b>Cursor Agent</b>
            <i />
            <b className="api-label">
              Custom API <ArrowUpRight size={13} />
            </b>
          </div>
          <Link to={guide("multi-engine")}>
            {t("了解接入")}
            <ArrowRight size={14} />
          </Link>
        </section>
        <section className="studio-section studio-shell" id="features">
          <div className="section-heading">
            <div>
              <p className="studio-eyebrow">MADE FOR THE WAY YOU DESIGN</p>
              <h2>
                {t("把想法推进一步，")}
                <br />
                {t("把重复工作交给 AI。")}
              </h2>
            </div>
            <p>
              {t("从需求讨论到画布细节，")}
              <br />
              {t("把对话、工具和设计规范放在一起。")}
            </p>
          </div>
          <div className="feature-grid">
            {features.map(({ icon: Icon, ...feature }) => (
              <Link
                to={guide(feature.link)}
                className="feature-card"
                onPointerMove={motion.tilt}
                onPointerLeave={motion.reset}
                key={feature.title}
              >
                <div className="feature-top">
                  <Icon size={25} strokeWidth={1.6} />
                  <ArrowUpRight size={17} />
                </div>
                <p className="card-eyebrow">{feature.label}</p>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
                <span className="feature-tag">{feature.tag}</span>
              </Link>
            ))}
          </div>
          <div className="flow-note">
            <Workflow size={19} />
            <span>{t("页面、弹窗、交互路径，讲清楚再交付。")}</span>
            <Link to={guide("examples")}>
              {t("查看静态流程标注用法")}
              <ArrowRight size={14} />
            </Link>
          </div>
        </section>
        <section
          className="gallery-section"
          id="workspace"
          ref={playback.root}
          data-playing={playback.playing}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") playback.setHovered(true);
          }}
          onPointerLeave={() => playback.setHovered(false)}
          onFocusCapture={() => playback.setFocused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              playback.setFocused(false);
          }}
        >
          <div className="studio-shell">
            <div className="section-heading">
              <div>
                <p className="studio-eyebrow">A CLOSER LOOK</p>
                <h2>
                  {t("在熟悉的画布，")}
                  <br />
                  {t("打开新的工作方式。")}
                </h2>
              </div>
              <p>
                {t("真实界面，真实功能。")}
                <br />
                {t("看看每一步如何发生。")}
              </p>
            </div>
            <div
              className="gallery-tabs"
              role="tablist"
              aria-label={t("功能截图")}
            >
              {gallery.map((item, index) => (
                <button
                  key={item.file}
                  id={`gallery-tab-${index}`}
                  role="tab"
                  type="button"
                  aria-selected={index === active}
                  aria-controls="gallery-panel"
                  tabIndex={index === active ? 0 : -1}
                  onClick={() => setActive(index)}
                  onKeyDown={(event) => switchTab(event, index)}
                >
                  {item.name}
                  <span
                    className="gallery-progress"
                    key={`${active}-${playback.playing}`}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
            <div
              id="gallery-panel"
              role="tabpanel"
              aria-labelledby={`gallery-tab-${active}`}
              tabIndex={0}
              className="gallery-panel"
              key={activeImage}
            >
              <div className="gallery-description">
                <div>
                  <h3>{gallery[active].title}</h3>
                  <p>{gallery[active].description}</p>
                </div>
                <button
                  type="button"
                  className="zoom-button"
                  onClick={() => {
                    playback.setExpanded(true);
                    dialog.current?.showModal();
                  }}
                >
                  <Expand size={15} />
                  {t("放大截图")}
                </button>
              </div>
              <button
                className="screenshot-button"
                type="button"
                onClick={() => {
                  playback.setExpanded(true);
                  dialog.current?.showModal();
                }}
                aria-label={t("放大{0}截图", gallery[active].name)}
              >
                <img
                  key={activeImage}
                  src={activeImage}
                  width="1920"
                  height="1080"
                  alt={t("{0}功能的实际插件截图", gallery[active].name)}
                  loading="lazy"
                />
              </button>
            </div>
            <div className="gallery-playback">
              <span>{t("每 5 秒自动切换")}</span>
              <button
                type="button"
                aria-pressed={!playback.autoplay}
                onClick={() => playback.setAutoplay((value) => !value)}
              >
                {t(playback.autoplay ? "暂停轮播" : "继续轮播")}
              </button>
            </div>
            <p className="screenshot-note">
              {t(
                "截图来自项目已发布的演示版本，当前界面与技能数量以实际版本为准。",
              )}
            </p>
          </div>
        </section>
        <section
          className="studio-section studio-shell setup-section"
          id="start"
        >
          <div className="setup-copy">
            <p className="studio-eyebrow">LESS SETUP. MORE CREATING.</p>
            <h2>
              {t("下一份设计，")}
              <br />
              {t("从这里开始。")}
            </h2>
            <p className="setup-intro">
              {t("本地运行，连接自己的 AI。")}
              <br />
              {t("先准备 Node.js 22.12+、pnpm 10 与 Figma Desktop。")}
            </p>
            <ol className="setup-steps">
              <li>
                <span>01</span>
                <div>
                  <h3>{t("启动本地服务")}</h3>
                  <p>{t("克隆项目、安装依赖，启动 Runtime。")}</p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <h3>{t("在 Figma 打开插件")}</h3>
                  <p>{t("导入构建后的 manifest，确认画布连接。")}</p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <h3>{t("说出你的下一个想法")}</h3>
                  <p>{t("选择助手与生成效果，开始对话。")}</p>
                </div>
              </li>
            </ol>
            <Link className="text-link" to={guide("quick-start")}>
              {t("完整安装指南")}
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="setup-right">
            <div className="terminal-card">
              <div className="terminal-title">
                <span>
                  <Terminal size={16} /> Terminal
                </span>
                <button
                  type="button"
                  onClick={copyInstall}
                  aria-label={t("复制安装命令")}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}{" "}
                  {copied ? t("已复制") : t("复制")}
                </button>
              </div>
              <pre>
                <code>{install}</code>
              </pre>
              <p aria-live="polite">
                {copyFailed
                  ? t("自动复制不可用，请选中上方命令手动复制。")
                  : copied
                    ? t("安装命令已复制到剪贴板。")
                    : t("保持服务运行，然后打开 Figma 插件。")}
              </p>
            </div>
            <div className="download-card">
              <span className="download-icon">
                <Download size={21} />
              </span>
              <div>
                <h3>{t("已经启动 Runtime？")}</h3>
                <p>
                  {t("直接下载 v")}
                  {release.version} {t("插件 ZIP。")}
                </p>
              </div>
              <a
                href={release.downloadUrl}
                aria-label={t("下载 Figma 插件 ZIP")}
              >
                <ArrowDownIcon />
              </a>
            </div>
            <p className="setup-caveat">
              {t(
                "ZIP 仅包含插件；独立 npm 包为外部 MCP 适配器，均不包含 Runtime。",
              )}
              <Link to={guide("mcp")}>{t("了解三者关系")}</Link>
            </p>
          </div>
        </section>
        <section className="faq-section studio-shell">
          <div>
            <p className="studio-eyebrow">GOOD TO KNOW</p>
            <h2>
              {t("开始前，")}
              <br />
              {t("你可能想知道。")}
            </h2>
            <Link className="text-link" to={guide("faq")}>
              {t("更多常见问题")}
              <ArrowRight size={15} />
            </Link>
          </div>
          <div className="faq-list">
            {faqs.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown size={17} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="contribute-section studio-shell">
          <div>
            <p className="studio-eyebrow">BUILT IN THE OPEN</p>
            <h2>
              {t("一个开放的开始，")}
              <br />
              {t("一起把设计体验做好。")}
            </h2>
            <p>
              {t("分享真实场景，改进文档，或者贡献一次修复。")}
              <br />
              {t("欢迎产品、运营、设计师和开发者参与。")}
            </p>
          </div>
          <Link className="studio-button light" to={guide("contributing")}>
            {t("参与开源项目")}
            <ArrowUpRight size={18} />
          </Link>
          <div className="contribute-decoration" aria-hidden="true">
            ✳
          </div>
        </section>
      </main>
      <footer className="studio-footer studio-shell">
        <div className="footer-brand">
          <img src={withBase("/icon.svg")} width="28" height="28" alt="" />
          <strong>Figma Agent Studio</strong>
          <span>{t("原型设计助手")}</span>
        </div>
        <nav aria-label={t("页脚导航")}>
          <Link to={guide("quick-start")}>
            <BookOpen size={14} />
            {t("文档")}
          </Link>
          <Link to={guide("security")}>{t("数据与安全")}</Link>
          <a href={repo} target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight size={12} />
          </a>
        </nav>
        <p>MIT License · ChinaCarlos & contributors</p>
        <p>{t("社区项目，与 Figma 或模型服务商无官方隶属关系。")}</p>
      </footer>
      <dialog
        ref={dialog}
        className="screenshot-dialog"
        onClose={() => playback.setExpanded(false)}
        aria-label={t("{0}截图预览", gallery[active].name)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div>
          <button
            type="button"
            className="dialog-close"
            onClick={() => dialog.current?.close()}
            aria-label={t("关闭截图预览")}
          >
            <X size={22} />
          </button>
          <img
            src={activeImage}
            width="1920"
            height="1080"
            alt={t("{0}功能放大截图", gallery[active].name)}
          />
          <p>
            {gallery[active].name}
            {t("· 演示版本截图")}
          </p>
        </div>
      </dialog>
    </div>
  );
}
function ArrowDownIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path d="M12 4v14m-6-6 6 6 6-6M5 21h14" />
    </svg>
  );
}
