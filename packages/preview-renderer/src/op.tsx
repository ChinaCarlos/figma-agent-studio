import React, { useState } from "react";
import {
  AntApp,
  Avatar,
  Form,
  Menu,
  Tabs,
  icon,
  Alert,
  Button,
  DatePicker,
  Input,
  Select,
  Modal,
} from "./kit";
import {
  AppstoreOutlined,
  UserOutlined,
  CopyOutlined,
  ExclamationCircleOutlined,
} from "@ant-design/icons";

import type { MenuProps } from "antd";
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
  function choose(key: string) {
    const index = Number(key);
    if (!items[index]) return;
    select(index);
    action(items[index]);
  }
  if (c.kind === "tabs")
    return (
      <Tabs
        className="op-tabs"
        activeKey={String(active)}
        onChange={choose}
        items={items.map((item, i) => ({ key: String(i), label: item.label }))}
      />
    );
  const groups = new Set<string>();
  const menu: NonNullable<MenuProps["items"]> = [];
  items.forEach(({ label, group }, i) => {
    if (!group) menu.push({ key: String(i), label });
    else if (!groups.has(group)) {
      groups.add(group);
      menu.push({
        key: "group:" + group,
        label: group,
        icon: <AppstoreOutlined />,
        children: items.flatMap((child, k) =>
          child.group === group ? [{ key: String(k), label: child.label }] : [],
        ),
      });
    }
  });
  const group = items[active]?.group;
  return (
    <nav className="op-menu">
      {c.label && <strong className="op-brand">{c.label}</strong>}
      <Menu
        mode="inline"
        items={menu}
        selectedKeys={[String(active)]}
        defaultOpenKeys={group ? ["group:" + group] : []}
        onClick={({ key }) => choose(key)}
      />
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
    <Form
      className="op-filters flex flex-wrap items-center"
      onFinish={() => {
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
    </Form>
  );
}

export function RecordIdentity({
  control,
  row,
}: {
  control: Control;
  row: Row;
}) {
  const { message } = AntApp.useApp();
  const field = control.field ?? "id";
  const id = String(row[field] ?? "").trim();
  const name = String(row[control.nameField ?? "name"] ?? "").trim();
  if (!id && !name)
    return <span className="op-muted">{t("输入编号后显示模拟资料")}</span>;
  return (
    <div className="op-identity">
      <Avatar
        aria-hidden="true"
        size={40}
        icon={!name ? <UserOutlined /> : undefined}
      >
        {Array.from(name)[0]}
      </Avatar>
      <div>
        {name && <strong>{name}</strong>}
        {id && (
          <Button
            type="link"
            size="small"
            title={t("复制编号 {0}", id)}
            aria-label={t("复制编号 {0}", id)}
            onClick={async (e) => {
              e.stopPropagation();
              try {
                await navigator.clipboard.writeText(id);
                message.success(t("已复制"));
              } catch {
                message.error(t("复制失败，请重试"));
              }
            }}
          >
            {field.toUpperCase()} {id} <CopyOutlined />
          </Button>
        )}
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
      mask={{ closable: false }}
      title={
        <span className="op-confirm-title">
          <ExclamationCircleOutlined aria-hidden="true" />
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
      <Alert type="warning" title={control.message} />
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
