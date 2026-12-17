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

const fixLabels: Record<string, string> = {
  TITLE: "转换画板名称",
  KIND: "转换画板类型",
  COLOR: "规范颜色格式",
  STOP_START: "补齐渐变起点",
  STOP_END: "补齐渐变终点",
};
export function PreflightEvidence({ run }: { run: Run }) {
  const checks = run.events
    .filter((e) => e.kind === "design.preflight")
    .map((e) => e.data);
  const last = checks.at(-1);
  if (!last) return null;
  const fixes = checks.flatMap((c) => c.fixes);
  return (
    <details className="loaded-skills task-progress design-check">
      <summary>
        <span
          className={
            !last.valid
              ? run.status === "failed"
                ? "run-error"
                : "tool-pending"
              : last.warnings.length
                ? "tool-notice"
                : "tool-fixed"
          }
        >
          {last.valid ? t("预检通过") : t("待修正 {0} 项", last.errors.length)}
          {fixes.length > 0 && " · " + t("已自动修正 {0} 项", fixes.length)}
          {last.warnings.length > 0 &&
            " · " + t("提醒 {0} 项", last.warnings.length)}
        </span>
      </summary>
      <div>
        {fixes.map((f, i) => (
          <p key={i}>
            {t(fixLabels[f.code] ?? f.code)} · {f.path}
          </p>
        ))}
        {checks.some((c) => c.errors.length || c.warnings.length) && (
          <details className="command-log">
            <summary>{t("查看技术详情")}</summary>
            {checks.map((c, i) => (
              <div key={i}>
                {[...c.errors, ...c.warnings].map((e, j) => (
                  <p key={j}>
                    #{i + 1} · {e.code} · {e.path} · {e.suggestion}
                  </p>
                ))}
              </div>
            ))}
          </details>
        )}
      </div>
    </details>
  );
}
