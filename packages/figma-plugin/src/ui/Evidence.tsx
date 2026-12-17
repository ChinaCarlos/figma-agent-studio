import React from "react";
import type { Run, StudioState } from "../../../shared/src/index";
import { t } from "./i18n";

export function BuildInfo({ state }: { state: StudioState }) {
  const b = state.builds;
  if (!b) return null;
  const entries: [string, string | undefined][] = [
    ["Runtime", b.runtime],
    ["MCP", b.mcp],
    ["HTML", b.preview],
    [t("插件文件"), b.plugin],
    ...state.targets.map((v): [string, string | undefined] => [
      v.fileName,
      v.buildId,
    ]),
  ];
  const mismatch = entries.some(([, id]) => id && id !== b.runtime);
  const unknown = entries.some(([, id]) => !id) || !state.targets.length;
  return (
    <details className="update-settings" open={mismatch || undefined}>
      <summary>
        {t("构建信息")} ·{" "}
        {t(mismatch ? "版本不一致" : unknown ? "待核对" : "版本一致")}
      </summary>
      <dl className="update-versions">
        {entries.map(([k, v], i) => (
          <div key={i}>
            <dt>{k}</dt>
            <dd>{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {b.builtAt && <small>{new Date(b.builtAt).toLocaleString()}</small>}
      {(unknown || mismatch) && (
        <p className="settings-note">
          {t("请重启本地服务并重新打开开发插件，核对构建号。")}
        </p>
      )}
      {state.skillLibrary?.sources
        .filter((s) => s.enabled)
        .map((s) => (
          <p key={s.id} className="settings-note">
            {s.displayName || s.fileName || s.url} · {s.skillCount} ·{" "}
            {s.repositories[0]?.revision.slice(0, 9)}
          </p>
        ))}
    </details>
  );
}

export function Evidence({ run }: { run: Run }) {
  const last = (kind: string) =>
    [...run.events].reverse().find((e) => e.kind === kind)?.data;
  const result = last("task.delivery");
  const audit = last("design.audit");
  const spec = [...run.events]
    .reverse()
    .find((e) => e.kind === "design.audit" && e.data.source === "spec")?.data;
  const names: Record<string, string> = {
    partial: "部分完成",
    failed: "任务失败",
    clarify: "待确认",
    delivered: "已交付",
    stopped: "已停止",
  };
  if (!audit && !names[result?.state]) return null;
  return (
    <details className="loaded-skills task-progress">
      <summary>
        <span>
          {t("交付检查")} · {t(names[result?.state] ?? "回读与校验")}
        </span>
      </summary>
      <div>
        {result && (
          <p>
            {[result.canvas && t("画布写入"), result.saved && t("已保存预览")]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {audit && (
          <>
            <p>
              {t("组件角色")} {audit.tagged}/{audit.total} · {t("规范差异")}{" "}
              {audit.differences} · {t("显式覆盖")}{" "}
              {audit.overrides ?? spec?.overrides ?? "—"} · {audit.source}
            </p>
            <p>
              {t("规范来源")} · {audit.sources.join(", ") || "—"}
            </p>
            {audit.issues.map((item: any, i: number) => (
              <p key={i}>
                {item.node} · {item.field} · {String(item.actual ?? "—")} →{" "}
                {String(item.expected ?? "—")}
              </p>
            ))}
          </>
        )}
      </div>
    </details>
  );
}
