import { RefreshCw, LoaderCircle, ArrowUpRight } from "lucide-react";
import { gt, valid } from "semver";
import { PRODUCT_VERSION } from "../../../shared/src/product";
import {
  releaseUpdates,
  UPDATE_GUIDE,
  type UpdateState,
} from "../../../shared/src/updates";
import { t, useLocale } from "./i18n";

export function UpdateSettings({
  state,
  connected,
  busy,
  failed,
  onCheck,
  onDetails,
}: {
  state?: UpdateState;
  connected: boolean;
  busy: boolean;
  failed: boolean;
  onCheck: () => void;
  onDetails?: () => void;
}) {
  const locale = useLocale();
  const release = state?.cache?.history[0];
  const current = {
    plugin: PRODUCT_VERSION,
    runtime: state?.current.runtime ?? "",
    mcp: state?.current.mcp ?? "",
  };
  const pending = releaseUpdates(release, current);
  const isError = failed || state?.status === "error";
  const localAhead =
    release &&
    Object.entries(current).some(
      ([key, value]) =>
        valid(value) &&
        gt(value, release.components[key as keyof typeof current]),
    );
  let message = t("打开插件后自动检查，也可手动检查更新。");
  if (!connected) message = t("连接本地服务后检查更新。");
  else if (busy) message = t("正在检查更新…");
  else if (isError) {
    const code = state?.error;
    message =
      code === "no-release"
        ? t("当前渠道暂无可用版本。")
        : code === "manifest"
          ? t("更新说明尚未就绪或格式无效，请稍后重试。")
          : code === "storage"
            ? t("检查结果无法保存，请检查本地服务目录权限。")
            : failed
              ? t("无法检查更新，请确认本地服务已更新并重试。")
              : t("无法连接 npm 或获取发布包，请稍后重试。");
  } else if (state?.status === "ready") {
    message = pending.length
      ? t("发现新版本 {0}", release!.version)
      : localAhead
        ? t("本地版本高于当前发布版。")
        : t("已是当前渠道的最新版本。");
  }
  const componentLabels = {
    plugin: t("插件"),
    runtime: "Runtime",
    mcp: t("配套 MCP"),
  };
  return (
    <section className="update-settings" aria-label={t("版本更新")}>
      <div className="update-settings-heading">
        <h3>{t("版本更新")}</h3>
        <span className="update-channel">
          {state?.channel === "stable" ? t("正式版") : t("Beta 测试版")}
        </span>
        <button type="button" disabled={!connected || busy} onClick={onCheck}>
          {busy ? (
            <LoaderCircle size={13} className="spin" />
          ) : (
            <RefreshCw size={13} />
          )}
          {t("检查更新")}
        </button>
      </div>
      <dl className="update-versions">
        {Object.entries(current).map(([key, value]) => (
          <div key={key}>
            <dt>{componentLabels[key as keyof typeof current]}</dt>
            <dd>{value || "—"}</dd>
          </div>
        ))}
      </dl>
      <p
        role="status"
        className={
          pending.length ? "update-status has-update" : "update-status"
        }
      >
        {message}
      </p>
      {state?.cache && (
        <p className="settings-note">
          {t(
            "上次成功检查：{0}",
            new Date(state.cache.lastCheckedAt).toLocaleString(locale),
          )}
          {(isError || state.status === "idle") &&
            ` · ${t("显示上次检查结果")}`}
        </p>
      )}
      {release && (
        <>
          {onDetails && (
            <button
              type="button"
              className="update-details-button"
              disabled={!connected}
              onClick={onDetails}
            >
              {t("查看版本详情与下载")}
            </button>
          )}
          {state?.notice?.version === release.version &&
            state.notice.ignored && (
              <p className="settings-note">
                {t("此版本已忽略，手动检查仍可查看。")}
              </p>
            )}
          <p className="settings-note">
            {t("npm 发布版本：{0}", release.version)}
            {pending.length > 0 &&
              ` · ${t("需要更新：{0}", pending.map((key) => componentLabels[key]).join("、"))}`}
          </p>
          <details className="update-history">
            <summary>{t("更新说明与历史版本")}</summary>
            {state!.cache!.history.map((item) => (
              <article key={item.version}>
                <strong>v{item.version}</strong>
                <time>{item.releasedAt}</time>
                <ul>
                  {(item.notes[locale] ?? item.notes.en).map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              </article>
            ))}
          </details>
        </>
      )}
      <a
        className="update-guide"
        href={UPDATE_GUIDE}
        target="_blank"
        rel="noreferrer"
      >
        {t("查看更新方式")}
        <ArrowUpRight size={13} />
      </a>
      <p className="settings-note">
        {t("更新 MCP 不会替换插件或 Runtime，请按更新指引分别更新。")}
      </p>
    </section>
  );
}
