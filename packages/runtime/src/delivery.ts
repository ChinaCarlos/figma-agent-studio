import type { Run } from "../../shared/src/index.js";
import { hasCanvasWrite, restrictions } from "./preview/routing.js";

export function blockedResponse(text: string) {
  // Only classify a short, standalone provider notice, never quoted instructions.
  const message = text
    .trim()
    .replace(/\*\*/g, "")
    .replace(/^(?:⚠️?|❌|✖|!|#+)\s*/u, "");
  return (
    message.length < 750 &&
    /^(?:(?:error|cursor|claude|codex)[:\s]+)?(?:upgrade your plan to continue\b|you(?:'ve| have) (?:hit|reached|exceeded) (?:your |the )?(?:free |current |monthly |daily )?(?:usage |request |rate )?limit\b|(?:usage|rate) limit (?:exceeded|reached)\b|insufficient (?:credits|quota)\b|please sign in to continue\b|额度已用尽|请升级套餐以继续)/i.test(
      message,
    )
  );
}
function explicitDelivery(input: string) {
  if (
    restrictions(input).plan ||
    /(?:分析|能否|可否|是否|如何|怎么|解释|只读|先不|不要(?:改|画|生成)|不需要(?:改|画|生成)|how (?:do|can|to)|explain|review only)/i.test(
      input,
    )
  )
    return false;
  return /(?:画|绘制|生成|制作|新建|修改|创建|设计|做)(?:[^。！？\n]{0,100})(?:界面|页面|画板|原型|设计稿|设计图|预览|弹窗|首页|列表页|figma|html|\bui\b|屏幕)|\b(?:draw|generate|build|create|design|update|edit)\b.{0,100}\b(?:screen|page|mockup|prototype|html|figma|preview|dialog|ui)\b/i.test(
    input,
  );
}
export function assessDelivery(run: Run) {
  const canvas = hasCanvasWrite(run);
  const saved = run.events.some((e) => e.kind === "preview.saved");
  const text = String(
    [...run.events].reverse().find((e) => e.kind === "message.completed")?.data
      .text ?? "",
  ).trim();
  const notice = blockedResponse(text);
  const bound = run.project;
  const missing = bound
    ? (bound.output !== "html" && !canvas) ||
      (bound.output !== "figma" && !saved)
    : run.mode === "design" &&
      !canvas &&
      !saved &&
      explicitDelivery(run.prompt);
  const clarification =
    !bound &&
    !canvas &&
    !saved &&
    !notice &&
    run.status !== "failed" &&
    /[?？]\s*$/.test(text);
  const reason = notice
    ? "provider"
    : missing && !clarification
      ? "missing"
      : undefined;
  return {
    canvas,
    saved,
    reason,
    state:
      run.status === "interrupted"
        ? "stopped"
        : reason || run.status === "failed"
          ? canvas || saved
            ? "partial"
            : "failed"
          : clarification
            ? "clarify"
            : canvas || saved
              ? "delivered"
              : "reply",
  };
}
