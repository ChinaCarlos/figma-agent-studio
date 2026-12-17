import React from "react";
import { Button, Empty, Spin, Result, Select, icon } from "./kit";
import { t } from "../../figma-plugin/src/ui/i18n";

export function Picker({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: { label: string; value: string }[];
  onChange: (key: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      aria-label={label}
      className="preview-picker"
      classNames={{ popup: { root: "preview-options" } }}
      popupMatchSelectWidth={false}
      virtual={false}
      value={value}
      disabled={disabled}
      options={options}
      onChange={onChange}
    />
  );
}

export function Feedback({
  state,
  title,
  reset,
  compact = false,
  label,
  iconName,
}: {
  state: string;
  title: string;
  reset: () => void;
  compact?: boolean;
  label?: string;
  iconName?: string;
}) {
  const Icon = iconName ? icon(iconName) : undefined;
  const waiting = state === "loading",
    empty = state === "empty";
  return (
    <div
      role="status"
      className={"preview-feedback" + (compact ? " compact" : "")}
    >
      <div className="feedback-graphic">
        {waiting ? (
          <Spin size="large" />
        ) : empty ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={false} />
        ) : (
          <Result status={state === "denied" ? "warning" : "error"} />
        )}
      </div>
      <strong>{title}</strong>
      <Button
        icon={Icon ? <Icon /> : undefined}
        type={waiting || empty ? "default" : "primary"}
        onClick={reset}
      >
        {label || (empty ? t("清空筛选") : waiting ? t("返回列表") : t("重试"))}
      </Button>
    </div>
  );
}
