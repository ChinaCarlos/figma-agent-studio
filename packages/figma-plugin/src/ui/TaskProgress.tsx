import { actions } from "./activity-labels";
import React from "react";
import { ListChecks, ChevronDown } from "lucide-react";
import { t } from "./i18n";
import type { Run } from "../../../shared/src/index";

const labels: Record<string, string> = {
  plan: "规划",
  structure: "结构",
  visual: "视觉",
  figma: "Figma",
  interaction: "交互",
  preview: "预览",
  review: "评审",
  simple: "简单",
  standard: "普通",
  complex: "复杂",
  discovering: "检索技能",
  planned: "已确定计划",
  reading: "读取技能",
  canvas: "画布写入",
  checking: "回读与校验",
  retrying: "校验遇到问题",
  saved: "已保存预览",
  completed: "任务结束",
  failed: "任务失败",
  interrupted: "已停止",
};
const label = (value: string) => t(labels[value] ?? value);
export function TaskProgress({ run }: { run: Run }) {
  const plan = run.project?.plan;
  const coverage = [...run.events]
    .reverse()
    .find((e) => e.kind === "task.coverage")?.data;
  const actionNames = (items: string[]) =>
    items.map((key) => t(actions[key] ?? key)).join(" / ");
  const history = run.events.filter((e) => e.kind === "task.phase");
  const stages = run.events.find((e) => e.kind === "task.stages")?.data.steps;
  const suggested = run.events.find((e) => e.kind === "skill.recommended")?.data
    .names;
  const searches = run.events.filter((e) => e.kind === "skill.search");
  if (!plan && !suggested?.length && !searches.length && !stages?.length)
    return null;
  return (
    <details className="loaded-skills task-progress">
      <summary>
        <ListChecks size={13} aria-hidden="true" />
        <span>
          {t("计划与技能推荐")}
          {history.length ? " · " + label(history.at(-1)!.data.phase) : ""}
        </span>
        <ChevronDown
          size={12}
          className="loaded-skills-chevron"
          aria-hidden="true"
        />
      </summary>
      <div>
        {plan && (
          <>
            <strong>
              {plan.scene} · {label(plan.complexity)}
            </strong>
            {!!plan.modules.length && (
              <p>
                {t("模块")} · {plan.modules.join(" / ")}
              </p>
            )}
            {!!plan.states?.length && (
              <p>
                {t("页面状态")} · {plan.states.join(" / ")}
              </p>
            )}
            {!!plan.checks?.length && (
              <p>
                {t("验收项")} · {plan.checks.join(" / ")}
              </p>
            )}
          </>
        )}
        {coverage && (
          <>
            {!!coverage.bound.length && (
              <p>
                {t("已绑定")} · {actionNames(coverage.bound)}
              </p>
            )}
            {!!coverage.missing.length && (
              <p role="alert">
                {t("缺少绑定")} · {actionNames(coverage.missing)}
              </p>
            )}
            {!!coverage.review.length && (
              <p>
                {t("待核对")} · {actionNames(coverage.review)}
              </p>
            )}
            <p>{t("仅检查静态绑定，实际操作需在预览中验证。")}</p>
          </>
        )}
        {!!suggested?.length && (
          <p>
            {t("初始推荐")} · {suggested.join(", ")}
          </p>
        )}
        {stages?.map((s: { stage: string; candidates: string[] }) => (
          <p key={s.stage}>
            <b>{label(s.stage)}</b>
            {s.candidates.length ? " · " + s.candidates.join(", ") : ""}
          </p>
        ))}
        {searches.map((e) => (
          <p key={e.id}>
            {t("检索技能")}
            {e.data.stage ? " · " + label(e.data.stage) : ""} · {e.data.total} ·{" "}
            {e.data.names.join(", ")}
          </p>
        ))}
        {history.length > 0 && (
          <p>
            {t("执行记录")} ·{" "}
            {history.map((e) => label(e.data.phase)).join(" → ")}
          </p>
        )}
      </div>
    </details>
  );
}
