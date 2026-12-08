import { t } from "./i18n";
import { useRef } from "react";
import { MessageSquare, Layers, LockKeyhole } from "lucide-react";
export function ModeSwitch({
  mode,
  canGenerate,
  onChange,
  disabled,
}: {
  mode: "plan" | "design";
  canGenerate: boolean;
  onChange: (mode: "plan" | "design") => void;
  disabled: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={root}
      className="mode-switch"
      role="radiogroup"
      aria-label={t("任务模式")}
      aria-describedby="mode-description"
      onKeyDown={(e) => {
        if (
          !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) ||
          disabled
        )
          return;
        e.preventDefault();
        const next =
          (e.key === "ArrowRight" || e.key === "End") && canGenerate
            ? "design"
            : "plan";
        onChange(next);
        root.current
          ?.querySelector<HTMLButtonElement>(`[data-mode="${next}"]`)
          ?.focus();
      }}
    >
      <button
        type="button"
        role="radio"
        data-mode="plan"
        aria-checked={mode === "plan"}
        tabIndex={mode === "plan" ? 0 : -1}
        disabled={disabled}
        onClick={() => onChange("plan")}
      >
        <MessageSquare size={14} aria-hidden="true" />
        {t("仅规划")}
      </button>
      <button
        type="button"
        role="radio"
        data-mode="design"
        aria-checked={mode === "design"}
        tabIndex={mode === "design" ? 0 : -1}
        disabled={disabled || !canGenerate}
        onClick={() => onChange("design")}
      >
        <Layers size={14} aria-hidden="true" />
        {t("生成到 Figma")}
        {!canGenerate && <LockKeyhole size={12} aria-hidden="true" />}
      </button>
    </div>
  );
}
