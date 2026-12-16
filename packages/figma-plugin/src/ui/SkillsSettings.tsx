import { SkillMatchTest } from "./SkillMatchTest";
import { t, getLocale, serviceText } from "./i18n";
import { SkillUploadForm } from "./SkillUploadForm";
import React, { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import type {
  SkillInfo,
  SkillLibraryState,
  SkillSourceView,
} from "../../../shared/src/skills";
import "./skills.css";
type Api = (path: string, body?: unknown) => Promise<any>;
export function SkillsSettings({
  library,
  connected,
  api,
}: {
  library?: SkillLibraryState;
  connected: boolean;
  api: Api;
}) {
  const [url, setUrl] = useState(""),
    [ref, setRef] = useState(""),
    [subdir, setSubdir] = useState("");
  const [adding, setAdding] = useState(false),
    [error, setError] = useState("");
  const [sourceType, setSourceType] = useState<"github" | "local">("github");
  async function add(event: React.FormEvent) {
    event.preventDefault();
    setAdding(true);
    setError("");
    try {
      await api("/api/skills", { action: "add", url, ref, subdir });
      setUrl("");
      setRef("");
      setSubdir("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAdding(false);
    }
  }
  return (
    <div className="skills-settings">
      <div className="skills-intro">
        <span className="skills-symbol">
          <BookOpen size={21} />
        </span>
        <div>
          <h3>{t("让设计助手找到合适的方法")}</h3>
          <p>
            {t(
              "先查目录，用到时再下载。技能会保存在这台电脑，之后可直接复用。",
            )}
          </p>
        </div>
      </div>
      <div className="skills-stats">
        <span>
          <strong>{library?.total ?? 0}</strong>
          {t(" 已索引")}
        </span>
        <span>
          <strong>{library?.cached ?? 0}</strong>
          {t(" 已缓存")}
        </span>
        <small>{t("统计已启用来源")}</small>
      </div>
      <p className="skills-help">
        {t(
          "默认不内置技能正文。首次使用自动建立索引；更新由你手动触发，正在进行的任务保持原版本。",
        )}
      </p>
      <SkillMatchTest
        api={api}
        connected={connected}
        key={JSON.stringify(
          library?.sources.map((s) => [s.id, s.enabled, s.indexedAt]),
        )}
      />
      <div className="skill-sources">
        {library?.sources.map((source) => (
          <SourceCard
            key={source.id}
            source={source}
            connected={connected}
            api={api}
          />
        ))}
        {library && !library.sources.length && (
          <p className="skills-empty">
            {t("添加 GitHub 仓库或上传本地技能文件开始使用。")}
          </p>
        )}
      </div>
      <section className="skill-source-form">
        <h3>
          <Plus size={16} />
          {t(" 添加技能来源")}
        </h3>
        <div
          className="skill-source-types"
          role="tablist"
          aria-label={t("技能来源方式")}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
              return;
            event.preventDefault();
            const next =
              event.key === "Home"
                ? "github"
                : event.key === "End"
                  ? "local"
                  : sourceType === "github"
                    ? "local"
                    : "github";
            setSourceType(next);
            event.currentTarget
              .querySelector<HTMLButtonElement>(`#skill-source-${next}-tab`)
              ?.focus();
          }}
        >
          <button
            type="button"
            role="tab"
            id="skill-source-github-tab"
            aria-controls="skill-source-github-panel"
            aria-selected={sourceType === "github"}
            tabIndex={sourceType === "github" ? 0 : -1}
            onClick={() => setSourceType("github")}
          >
            {t("GitHub 仓库")}
          </button>
          <button
            type="button"
            role="tab"
            id="skill-source-local-tab"
            aria-controls="skill-source-local-panel"
            aria-selected={sourceType === "local"}
            tabIndex={sourceType === "local" ? 0 : -1}
            onClick={() => setSourceType("local")}
          >
            {t("本地上传")}
          </button>
        </div>
        <form
          id="skill-source-github-panel"
          role="tabpanel"
          aria-labelledby="skill-source-github-tab"
          hidden={sourceType !== "github"}
          onSubmit={add}
        >
          <label htmlFor="skill-repo">{t("GitHub 公开仓库地址")}</label>
          <input
            id="skill-repo"
            type="url"
            required
            placeholder={t("https://github.com/作者/仓库")}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={adding}
          />
          <details>
            <summary>
              {t("指定分支或子目录 ")}
              <ChevronDown size={13} />
            </summary>
            <div className="skill-source-options">
              <label>
                {t("分支 / 标签 / 提交")}
                <input
                  aria-label={t("技能仓库分支")}
                  placeholder={t("留空使用默认分支")}
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  disabled={adding}
                />
              </label>
              <label>
                {t("子目录")}
                <input
                  aria-label={t("技能仓库子目录")}
                  placeholder={t("例如 skills，留空扫描仓库")}
                  value={subdir}
                  onChange={(e) => setSubdir(e.target.value)}
                  disabled={adding}
                />
              </label>
            </div>
          </details>
          <button
            className="primary-button"
            disabled={!connected || adding || !url.trim()}
          >
            {adding ? (
              <LoaderCircle size={15} className="skill-spin" />
            ) : (
              <Plus size={15} />
            )}{" "}
            {t("添加并索引")}
          </button>
          {error && (
            <p role="alert" className="skill-error">
              {error}
            </p>
          )}
        </form>
        <div
          id="skill-source-local-panel"
          role="tabpanel"
          aria-labelledby="skill-source-local-tab"
          hidden={sourceType !== "local"}
        >
          <SkillUploadForm connected={connected} api={api} />
        </div>
      </section>
      {!connected && (
        <p role="status" className="skill-error">
          {t("本地服务未连接，连接后可管理技能。")}
        </p>
      )}
      <p className="skills-help">
        {t(
          "支持 SKILL.md 目录及 Claude 插件市场关联仓库。索引会读取文件中的名称与用途；点击下载会缓存正文和配套文件，不会执行仓库脚本。模型接口仍需联网。",
        )}
      </p>
    </div>
  );
}
function SourceCard({
  source,
  connected,
  api,
}: {
  source: SkillSourceView;
  connected: boolean;
  api: Api;
}) {
  const [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [removing, setRemoving] = useState(false);
  const [expanded, setExpanded] = useState(false),
    [entries, setEntries] = useState<SkillInfo[]>([]),
    [loading, setLoading] = useState(false);
  const [query, setQuery] = useState(""),
    [visible, setVisible] = useState(12);
  const busy = pending || Boolean(source.job),
    disabled = !connected || busy;
  useEffect(() => {
    if (!expanded || !source.indexedAt || !connected) return;
    let stale = false;
    setLoading(true);
    api(`/api/skills/catalog?sourceId=${encodeURIComponent(source.id)}`)
      .then((value) => {
        if (!stale) setEntries(value);
      })
      .catch((e) => {
        if (!stale) setError(String(e.message || e));
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [expanded, source.id, source.indexedAt, source.cachedCount, connected]);
  async function command(action: string, extra: Record<string, unknown> = {}) {
    setPending(true);
    setError("");
    try {
      await api("/api/skills", { action, sourceId: source.id, ...extra });
    } catch (e) {
      setError(serviceText(e instanceof Error ? e.message : String(e)));
    } finally {
      setPending(false);
    }
  }
  const filtered = entries.filter((e) =>
    `${e.name} ${e.description} ${e.path}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const local = source.kind === "local";
  const repository = local
    ? source.displayName || source.fileName || t("本地技能包")
    : source.url.replace("https://github.com/", "");
  return (
    <article
      className={`skill-source ${source.enabled ? "" : "skill-source-disabled"}`}
      aria-label={t("技能来源 {0}", repository)}
    >
      <div className="skill-source-heading">
        <div>
          {local ? (
            <strong className="skill-local-name">{repository}</strong>
          ) : (
            <a href={source.url} target="_blank" rel="noreferrer">
              {repository}
              <ExternalLink size={12} />
            </a>
          )}
          <small>
            {local
              ? `${t("本地技能包")} · ${source.fileName}`
              : source.ref || t("默认分支")}
            {source.subdir ? ` · ${source.subdir}` : ""}
          </small>
        </div>
        <button
          className="skill-toggle"
          role="switch"
          aria-checked={source.enabled}
          aria-label={t("启用 {0}", repository)}
          onClick={() => void command("enable", { enabled: !source.enabled })}
          disabled={!connected || pending}
        >
          <i />
        </button>
      </div>
      <p className="skill-source-summary">
        {local
          ? t("{0} 个技能 · 已安装", source.skillCount)
          : source.indexedAt
            ? t(
                "{0} 个技能 \u00B7 {1} 个已缓存 \u00B7 {2} 个仓库",
                source.skillCount,
                source.cachedCount,
                source.repositories.length,
              )
            : t("尚未建立索引 \u00B7 使用时自动获取")}
      </p>
      {source.indexedAt && (
        <small className="skill-updated">
          {local ? t("导入于") : t("索引更新于")}{" "}
          {new Date(source.indexedAt).toLocaleString(getLocale(), {
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </small>
      )}
      <div className="skill-actions">
        {!local && (
          <>
            <button disabled={disabled} onClick={() => void command("index")}>
              <RefreshCw size={14} />
              {source.indexedAt ? t("更新索引") : t("建立索引")}
            </button>
            <button
              disabled={disabled}
              onClick={() => void command("download")}
            >
              <ArrowDownToLine size={14} />
              {t("下载全部")}
            </button>
          </>
        )}
        <button
          className="skill-remove"
          aria-label={
            local ? t("卸载 {0}", repository) : t("移除 {0}", repository)
          }
          disabled={disabled}
          onClick={() => setRemoving((v) => !v)}
        >
          <Trash2 size={14} />
          {local && t("卸载")}
        </button>
      </div>
      {removing && (
        <div className="skill-remove-confirm">
          <p>
            {local
              ? t(
                  "卸载此技能包？将删除导入副本，后续任务不再使用；原始文件不受影响。",
                )
              : t("移除此来源？后续任务不再使用，已有缓存会保留。")}
          </p>
          <div>
            <button disabled={disabled} onClick={() => setRemoving(false)}>
              {t("取消")}
            </button>
            <button
              className="skill-confirm-remove"
              disabled={disabled}
              onClick={() => void command("remove")}
            >
              {local ? t("确认卸载") : t("确认移除")}
            </button>
          </div>
        </div>
      )}
      {source.job && (
        <div className="skill-job" role="status">
          <span>
            <LoaderCircle size={13} className="skill-spin" />
            {source.job.message}
          </span>
          {source.job.total > 0 && (
            <>
              <progress max={source.job.total} value={source.job.completed} />
              <small>
                {source.job.completed} / {source.job.total}
              </small>
            </>
          )}
        </div>
      )}
      {(error || source.error) && (
        <p role="alert" className="skill-error">
          {error || source.error}
        </p>
      )}
      {source.warnings.length > 0 && (
        <details className="skill-warnings">
          <summary>
            {source.warnings.length}
            {t(" 个文件未纳入索引")}
          </summary>
          {source.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </details>
      )}
      {source.indexedAt && (
        <>
          <button
            className="skill-browse"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? t("收起技能目录") : t("浏览技能与版本")}
            <ChevronDown
              size={14}
              style={{ transform: expanded ? "rotate(180deg)" : undefined }}
            />
          </button>
          {expanded && (
            <div className="skill-catalog">
              {!local && (
                <div className="skill-versions">
                  {source.repositories.map((r, i) => (
                    <span key={i} title={r.revision}>
                      {r.url.replace("https://github.com/", "")}{" "}
                      <code>{r.revision.slice(0, 7)}</code>
                    </span>
                  ))}
                </div>
              )}
              <label className="skill-search">
                <Search size={14} />
                <input
                  aria-label={t("搜索 {0} 技能", repository)}
                  placeholder={t("搜索技能名称或用途")}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setVisible(12);
                  }}
                />
              </label>
              {loading && (
                <span role="status" className="skills-help">
                  {t("正在读取目录…")}
                </span>
              )}
              {!loading && !filtered.length && (
                <p className="skills-empty">
                  {t("没有匹配的技能，试试英文关键词。")}
                </p>
              )}
              {filtered.slice(0, visible).map((entry) => (
                <div className="skill-entry" key={entry.id}>
                  <div>
                    <strong>{entry.name}</strong>
                    <p>{entry.description}</p>
                    <small title={`${entry.repository}/${entry.path}`}>
                      {entry.path}
                    </small>
                  </div>
                  <button
                    disabled={disabled || entry.cached}
                    aria-label={`${local ? t("已安装") : entry.cached ? t("已缓存") : t("下载")} ${entry.name}`}
                    onClick={() =>
                      void command("download", { skillId: entry.id })
                    }
                  >
                    {entry.cached ? (
                      <Check size={14} />
                    ) : (
                      <ArrowDownToLine size={14} />
                    )}
                    <span>
                      {local
                        ? t("已安装")
                        : entry.cached
                          ? t("已缓存")
                          : t("下载")}
                    </span>
                  </button>
                </div>
              ))}
              {filtered.length > visible && (
                <button
                  className="skill-browse"
                  onClick={() => setVisible((v) => v + 12)}
                >
                  {t("显示更多（剩余 {0}）", filtered.length - visible)}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}
