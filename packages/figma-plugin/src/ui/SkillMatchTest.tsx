import React, { useState } from "react";
import { Search, LoaderCircle } from "lucide-react";
import { t, serviceText } from "./i18n";
import type { SkillMatch } from "../../../shared/src/skills";

type Match = SkillMatch & { issues: string[] };
export function SkillMatchTest({
  api,
  connected,
}: {
  api: (path: string, body?: unknown) => Promise<any>;
  connected: boolean;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<Match[]>();
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!connected || busy || !query.trim()) return;
    setError("");
    setBusy(true);
    setMatches(undefined);
    try {
      const result = await api("/api/skills/match", {
        query: query.trim(),
        limit: 6,
      });
      setMatches(result.skills);
    } catch (err) {
      setError(serviceText(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }
  function source(repository: string, revision: string) {
    return (
      (repository.startsWith("local:")
        ? t("本地上传")
        : repository.replace("https://github.com/", "")) +
      " · " +
      revision.slice(0, 8)
    );
  }
  return (
    <details className="skill-match">
      <summary>{t("技能匹配测试")}</summary>
      <p>{t("只查已启用的本地索引，不下载技能或调用模型。")}</p>
      <form onSubmit={submit}>
        <input
          type="text"
          aria-label={t("测试需求")}
          maxLength={500}
          value={query}
          disabled={busy}
          placeholder={t("例如，画一个会员管理后台")}
          onChange={(e) => {
            setQuery(e.target.value);
            setMatches(undefined);
            setError("");
          }}
        />
        <button
          className="primary-button"
          type="submit"
          disabled={!query.trim() || busy || !connected}
        >
          {busy ? (
            <LoaderCircle className="skill-spin" size={14} />
          ) : (
            <Search size={14} />
          )}
          {t("匹配")}
        </button>
      </form>
      {error && (
        <p role="alert" className="skill-error">
          {error}
        </p>
      )}
      <div aria-live="polite">
        {matches?.length === 0 && (
          <p>{t("没有匹配项，请尝试其他关键词或更新索引。")}</p>
        )}
        {matches?.map((item, index) => (
          <div key={item.id} className="skill-hit">
            <strong title={item.description}>
              {index + 1}. {item.name}
            </strong>
            <small>{source(item.repository, item.revision)}</small>
            <div>{item.matched.join(" · ") || item.name}</div>
            {item.issues.length > 0 && (
              <small className="skill-error">
                {t("依赖异常")} · {item.issues.join(" / ")}
              </small>
            )}
            {item.alternatives.length > 0 && (
              <details>
                <summary>
                  {t("另有 {0} 个同名版本", item.alternatives.length)}
                </summary>
                {item.alternatives.map((alt) => (
                  <small key={alt.id}>
                    {source(alt.repository, alt.revision)}
                  </small>
                ))}
              </details>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
