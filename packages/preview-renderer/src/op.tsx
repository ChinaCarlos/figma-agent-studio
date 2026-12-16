import React, { useState } from "react";
import { icon, Alert, Button, DatePicker, Input, Select, Modal } from "./kit";
import {
  CircleAlert,
  Copy,
  User,
  Flame,
  FileText,
  Users,
  Settings,
  MessageSquare,
  Mic,
  ShieldCheck,
  ChevronDown,
} from "lucide-react";
import type { Control, PreviewSpec } from "../../shared/src/preview";
import type { DesignNode } from "../../shared/src/index";
import { t } from "../../figma-plugin/src/ui/i18n";
type Row = PreviewSpec["rows"][number];
type Item = NonNullable<Control["items"]>[number];

export function matches(row: Row, query: Row) {
  return Object.entries(query).every(([k, v]) => {
    if (v === "") return true;
    const date = k.match(/^(.*)__(from|to)$/);
    if (date) {
      const day = String(row[date[1]] ?? "").slice(0, 10);
      return (
        !!day && (date[2] === "from" ? day >= String(v) : day <= String(v))
      );
    }
    return String(row[k] ?? "")
      .toLowerCase()
      .includes(String(v).trim().toLowerCase());
  });
}
// Upgrade legacy OP shells only when the expected structural keys are present.
export function semanticRegion(
  n: DesignNode,
  s: string,
  spec: PreviewSpec,
): Control | undefined {
  const nodes = n.children ?? [],
    base = { node: n.key, screen: s };
  const target = (label: string) =>
    spec.design.screens.find((p) => p.title === label)?.key;
  if (n.key === "menu") {
    const groups = nodes.filter((c) => /^menu_label_\d+$/.test(c.key)),
      active = nodes.find((c) => c.key === "nav_active");
    if (groups.length) {
      const items: Item[] = groups
        .slice(0, -1)
        .map((g) => ({ label: g.text ?? g.key, target: target(g.text ?? "") }));
      for (const nav of nodes.filter((c) => /^nav_\d+$/.test(c.key)))
        items.push({
          label: nav.text ?? nav.key,
          target: target(nav.text ?? ""),
          group: groups.at(-1)?.text,
          selected: active?.y === nav.y,
        });
      return {
        ...base,
        kind: "menu",
        label: nodes.find((c) => c.key === "brand")?.text,
        items,
      };
    }
  }
  if (n.key === "tabs") {
    const items = nodes
      .filter((c) => /^tab_\d+$/.test(c.key))
      .map((v, k) => ({
        label: v.text ?? v.key,
        selected: !k,
        target: target(v.text ?? ""),
      }));
    if (items.length) return { ...base, kind: "tabs", items, field: "tab" };
  }
  if (n.key === "filters") {
    const filters = nodes
      .filter((v) => v.key.endsWith("_label"))
      .map((v) => {
        const field = v.key.slice(0, -6),
          options = Array.from(
            new Set(
              spec.rows
                .map((row) => row[field])
                .filter((v) => v !== undefined)
                .map(String),
            ),
          );
        return {
          field,
          label: (v.text ?? field).replace(/[：:]$/, ""),
          kind: /date|time/.test(field)
            ? ("range" as const)
            : /status|type/.test(field)
              ? ("select" as const)
              : ("input" as const),
          options,
        };
      });
    if (filters.length) return { ...base, kind: "filters", filters };
  }
}

export function Navigation({
  control: c,
  action,
}: {
  control: Control;
  action: (item: Item) => void;
}) {
  const items = c.items ?? [];
  const [active, select] = useState(() =>
    Math.max(
      0,
      items.findIndex((i) => i.selected),
    ),
  );
  const [expanded, toggle] = useState(items[active]?.group ?? "");
  const icons = [FileText, Users, ShieldCheck, MessageSquare, Settings, Mic];
  function entry(item: Item, index: number, nested = false) {
    const Icon = icons[index % icons.length];
    const tab = c.kind === "tabs";
    return (
      <button
        key={index}
        type="button"
        title={item.label}
        aria-current={index === active ? "page" : undefined}
        className={nested ? "child" : ""}
        onClick={() => {
          if (!tab && index === active && !item.target) return;
          if (!item.target && tab) select(index);
          action(item);
        }}
      >
        {!tab && !nested && <Icon size={16} />}
        <span>{item.label}</span>
      </button>
    );
  }
  if (c.kind === "tabs")
    return (
      <nav className="op-tabs flex items-stretch">
        {items.map((i, k) => entry(i, k))}
      </nav>
    );
  const groups = new Set<string>();
  return (
    <nav className="op-menu flex h-full flex-col">
      {c.label && (
        <div className="op-brand flex items-center gap-2">
          <Flame size={40} strokeWidth={2.4} />
          <strong>{c.label}</strong>
        </div>
      )}
      <div className="op-links min-h-0 flex-1 overflow-y-auto">
        {items.map((item, index) => {
          const group = item.group;
          if (!group) return entry(item, index);
          if (groups.has(group)) return null;
          groups.add(group);
          const Icon = icons[index % icons.length];
          return (
            <React.Fragment key={group}>
              <button
                type="button"
                aria-expanded={expanded === group}
                onClick={() => toggle(expanded === group ? "" : group)}
              >
                <Icon size={16} />
                <span>{group}</span>
                <ChevronDown size={14} />
              </button>
              {expanded === group &&
                items.map((a, k) => a.group === group && entry(a, k, true))}
            </React.Fragment>
          );
        })}
      </div>
    </nav>
  );
}
export function FilterBar({
  c,
  search,
  busy,
  clear,
}: {
  busy: boolean;
  clear: () => void;
  c: Control;
  search: (values: Row) => void;
}) {
  const [draft, set] = useState<Row>({});
  const Search = icon("SearchOutlined");
  const update = (key: string, v: string) =>
    set((old) => ({ ...old, [key]: v }));
  return (
    <form
      className="op-filters flex flex-wrap items-center"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) search({ ...draft });
      }}
    >
      {c.filters?.map((f) => (
        <div className="op-field" key={f.field}>
          <label htmlFor={"field-" + f.field}>
            {f.label.replace(/[：:]$/, "")}：
          </label>
          {f.kind === "range" ? (
            <DatePicker.RangePicker
              format="YYYY-MM-DD"
              allowClear
              onChange={(_, v) =>
                set((old) => ({
                  ...old,
                  [f.field + "__from"]: v[0],
                  [f.field + "__to"]: v[1],
                }))
              }
            />
          ) : f.kind === "select" ? (
            <Select
              id={"field-" + f.field}
              aria-label={f.label}
              allowClear
              placeholder={t("全部")}
              options={f.options?.map((value) => ({ label: value, value }))}
              onChange={(v) => update(f.field, v ?? "")}
            />
          ) : (
            <Input
              id={"field-" + f.field}
              aria-label={f.label}
              placeholder={f.label}
              allowClear
              onChange={(e) => update(f.field, e.target.value)}
            />
          )}
        </div>
      ))}
      <Button
        type="primary"
        loading={busy}
        htmlType="submit"
        icon={Search ? <Search /> : undefined}
      >
        {c.label ?? t("查询")}
      </Button>
      <Button htmlType="button" disabled={busy} onClick={clear}>
        {t("重置")}
      </Button>
    </form>
  );
}

export function RecordIdentity({
  control,
  row,
}: {
  control: Control;
  row: Row;
}) {
  const [notice, setNotice] = useState("");
  const field = control.field ?? "id";
  const id = String(row[field] ?? "").trim();
  const name = String(row[control.nameField ?? "name"] ?? "").trim();
  React.useEffect(() => {
    setNotice("");
  }, [id]);
  React.useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2000);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!id && !name)
    return <span className="op-muted">{t("输入编号后显示模拟资料")}</span>;
  return (
    <div className="op-identity">
      <span aria-hidden="true">
        {Array.from(name)[0] || <User size={18} />}
      </span>
      <div>
        {name && <strong>{name}</strong>}
        {id && (
          <button
            type="button"
            title={t("复制编号 {0}", id)}
            aria-label={t("复制编号 {0}", id)}
            onClick={async (e) => {
              e.stopPropagation();
              try {
                await navigator.clipboard.writeText(id);
                setNotice(t("已复制"));
              } catch {
                setNotice(t("复制失败，请重试"));
              }
            }}
          >
            {field.toUpperCase()} {id} <Copy size={13} />
          </button>
        )}
        {notice && <small role="status">{notice}</small>}
      </div>
    </div>
  );
}

export function RemovalDialog({
  control,
  width,
  records,
  cancel,
  confirm,
  open = true,
  busy = false,
  afterClose,
}: {
  open?: boolean;
  busy?: boolean;
  afterClose?: () => void;
  control: Control;
  width: number;
  records: Row[];
  cancel: () => void;
  confirm: () => void;
}) {
  const title =
    control.label?.replaceAll("{count}", String(records.length)) ??
    t("确认移除 {0} 项？", records.length);
  return (
    <Modal
      open={open}
      confirmLoading={busy}
      afterClose={afterClose}
      cancelButtonProps={{ disabled: busy }}
      centered
      width={width}
      className="op-confirm"
      maskClosable={false}
      title={
        <span className="op-confirm-title">
          <CircleAlert size={21} aria-hidden="true" />
          {title}
        </span>
      }
      onCancel={cancel}
      onOk={confirm}
      cancelText={t("取消")}
      okText={control.okText || t("移除")}
      okType="default"
      okButtonProps={{ danger: true, disabled: !records.length }}
    >
      <Alert type="warning" message={control.message} />
      {records.length > 0 && (
        <div className="op-people">
          {records.map((row, i) => (
            <RecordIdentity key={i} control={control} row={row} />
          ))}
        </div>
      )}
      {control.note && <div className="op-muted">{control.note}</div>}
    </Modal>
  );
}
