import { stepLabel, toolLabel } from "./activity-labels";
import { t, serviceText } from "./i18n";
import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { Run } from "../../../shared/src/index";
export function progressLabel(run: Run) {
  const pending = new Set<string>();
  for (const e of run.events) {
    if (e.kind === "approval") pending.add(e.data.key);
    if (e.kind === "approval.resolved") pending.delete(e.data.key);
  }
  if (pending.size) return t("等待你的确认");
  for (const e of [...run.events].reverse()) {
    if (e.kind === "preview.step") return stepLabel(e.data);
    if (e.kind === "preview.ready")
      return e.data.openMode === "generate"
        ? t("已保存交互预览")
        : t("浏览器预览已就绪");
    if (e.kind === "preview.failed") return t("预览未生成");
    if (e.kind === "skill.loaded") return t("已读取规范 · {0}", e.data.name);
    if (e.kind === "preview.saved")
      return e.data.unchanged ? t("画板没有变化") : t("已保存交互预览");
    if (e.kind === "activity")
      return e.data.status === "inProgress"
        ? ["mcpToolCall", "agentToolCall"].includes(e.data.type)
          ? t("正在执行 {0}", toolLabel(e.data.tool))
          : e.data.type === "fileChange"
            ? t("正在修改文件")
            : t("正在执行命令")
        : e.data.tool
          ? toolLabel(e.data.tool) +
            " · " +
            (e.data.status === "failed" ? t("失败") : t("已返回"))
          : t("正在继续处理");
    if (e.kind === "message.delta") return t("正在生成回复");
    if (e.kind === "tool.progress") return e.data.message || t("正在调用工具");
    if (e.kind === "reasoning.started") return t("模型正在思考");
    if (e.kind === "reasoning.delta") return t("正在思考");
    if (e.kind === "status") return serviceText(e.data.message);
    if (e.kind === "error")
      return e.data.retrying ? t("连接重试中") : t("正在处理响应");
  }
  return t("正在启动任务");
}
export function RunProgress({ run }: { run: Run }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(
    0,
    Math.floor((now - Date.parse(run.startedAt)) / 1000),
  );
  return (
    <div className="run-progress" role="status">
      <LoaderCircle size={14} className="spin" />
      <span>{progressLabel(run)}</span>
      <time aria-label={t("已用时间")}>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </time>
    </div>
  );
}
