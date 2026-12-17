import React from "react";
import {
  Alert,
  AutoComplete,
  Badge,
  Button,
  Collapse,
  DatePicker,
  Dropdown,
  Input,
  Popconfirm,
  Popover,
  Progress,
  Select,
  Slider,
  Tag,
  TimePicker,
  Tooltip,
} from "./kit";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
dayjs.extend(customParseFormat);
import type { Control } from "../../shared/src/preview";
import { t } from "../../figma-plugin/src/ui/i18n";

type Value = string | number | boolean;
export function AdditionalControl({
  control: c,
  label,
  value,
  change,
  act,
}: {
  control: Control;
  label: string;
  value: Value;
  change: (value: Value) => void;
  act: () => void;
}) {
  const options = c.options?.map((value) => ({ value, label: value }));
  const props = { "aria-label": label, disabled: c.disabled };
  const tone = c.tone ?? "info";
  const text = String(value);
  const format = (v: string, fmt: string) => {
    const d = dayjs(v, fmt, true);
    return d.isValid() ? d : null;
  };
  switch (c.kind) {
    case "textarea":
      return (
        <Input.TextArea
          {...props}
          placeholder={label}
          value={text}
          onChange={(e) => change(e.target.value)}
        />
      );
    case "autocomplete":
      return (
        <AutoComplete
          {...props}
          options={options}
          placeholder={label}
          value={text}
          onChange={change}
          showSearch={{
            filterOption: (q, o) =>
              String(o?.value).toLowerCase().includes(q.toLowerCase()),
          }}
        />
      );
    case "multiple":
      return (
        <Select
          {...props}
          placeholder={label}
          allowClear
          mode="multiple"
          maxTagCount="responsive"
          value={text ? text.split("、") : []}
          options={options}
          onChange={(vs) => change(vs.join("、"))}
        />
      );
    case "datetime":
      return (
        <DatePicker
          {...props}
          showTime
          value={format(text, "YYYY-MM-DD HH:mm:ss")}
          onChange={(_, v) => change(v ?? "")}
        />
      );
    case "time":
      return (
        <TimePicker
          {...props}
          value={format(text, "HH:mm:ss")}
          onChange={(_, v) => change(v ?? "")}
        />
      );
    case "range": {
      const [from, to] = text.split(" / ");
      return (
        <DatePicker.RangePicker
          {...props}
          value={
            from && to
              ? [format(from, "YYYY-MM-DD"), format(to, "YYYY-MM-DD")]
              : null
          }
          onChange={(dates, values) => change(dates ? values.join(" / ") : "")}
        />
      );
    }
    case "slider":
      return (
        <Slider
          disabled={c.disabled}
          min={c.min ?? 0}
          value={Number(value) || 0}
          onChange={change}
        />
      );
    case "alert":
      return <Alert type={tone} showIcon title={c.message} />;
    case "tag":
      return (
        <Tag color={tone === "info" ? "var(--accent)" : tone}>
          {text || label}
        </Tag>
      );
    case "badge":
      return (
        <Badge
          status={tone === "info" ? "default" : tone}
          text={text || label}
        />
      );
    case "progress":
      return (
        <Progress
          strokeColor="var(--primary)"
          percent={Math.max(0, Math.min(100, Number(value || label) || 0))}
        />
      );
    case "tooltip":
      return (
        <Tooltip title={c.message} trigger={["hover", "focus"]}>
          <Button {...props}>{label}</Button>
        </Tooltip>
      );
    case "popover":
      return (
        <Popover trigger="click" content={c.message}>
          <Button {...props}>{label}</Button>
        </Popover>
      );
    case "popconfirm":
      return (
        <Popconfirm
          title={c.message}
          onConfirm={act}
          disabled={c.disabled}
          okButtonProps={{ danger: c.tone === "error" }}
          cancelText={t("取消")}
          okText={c.okText}
        >
          <Button {...props} danger={c.tone === "error"}>
            {label}
          </Button>
        </Popconfirm>
      );
    case "collapse":
      return (
        <Collapse
          items={[
            {
              key: "details",
              label,
              collapsible: c.disabled ? "disabled" : undefined,
              children: c.message,
            },
          ]}
        />
      );
    case "dropdown":
      return (
        <Dropdown
          disabled={c.disabled}
          trigger={["click"]}
          menu={{
            items: options?.map((o) => ({ label: o.label, key: o.value })),
            onClick: ({ key }) => change(key),
          }}
        >
          <Button {...props}>{text || label} ▾</Button>
        </Dropdown>
      );
    default:
      return null;
  }
}
