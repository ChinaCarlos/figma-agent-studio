import { transaction, newRow } from "./mock";
import { applyTokens, nodeStyle } from "./design-system";
import { Picker, Feedback } from "./feedback";
import {
  feedbackBoard,
  feedbackStates,
} from "../../shared/src/preview-feedback";
import {
  Navigation,
  FilterBar,
  semanticRegion,
  matches,
  RecordIdentity,
  RemovalDialog,
} from "./op";
import React, {
  useState,
  useEffect,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  DatePicker,
  AntApp,
  prepareOP,
  icon,
  Spin,
  Upload,
  Radio,
  Checkbox,
  Input,
  InputNumber,
  Select,
  Switch,
  Modal,
  Table,
  Button,
  Form,
  ConfigProvider,
} from "./kit";
import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import "dayjs/locale/zh-tw";
import "dayjs/locale/ja";
import "dayjs/locale/fr";
import "dayjs/locale/ru";
import { AdditionalControl } from "./controls";
import zhCN from "antd/es/locale/zh_CN";
import enUS from "antd/es/locale/en_US";
import frFR from "antd/es/locale/fr_FR";
import jaJP from "antd/es/locale/ja_JP";
import ruRU from "antd/es/locale/ru_RU";
import zhTW from "antd/es/locale/zh_TW";
import "antd/dist/reset.css";
import "./style.css";
import {
  rendered,
  descriptor,
  type PreviewSpec,
  type Control,
} from "../../shared/src/preview";
import type { DesignNode } from "../../shared/src/index";
import { t, setLocale } from "../../figma-plugin/src/ui/i18n";
type Row = PreviewSpec["rows"][number];
const root = createRoot(document.getElementById("root")!);
let socket: WebSocket | undefined,
  latest: PreviewSpec | undefined,
  reset = 0,
  version = 0,
  versions: number[] = [],
  device = "auto";
function writeServer(data: object) {
  if (socket?.readyState === 1)
    socket.send(JSON.stringify({ base: version, ...data }));
}
let last = 0;
function active() {
  if (Date.now() - last < 1000) return;
  last = Date.now();
  if (socket?.readyState === 1) socket.send("active");
}
for (const type of [
  "pointerdown",
  "keydown",
  "input",
  "wheel",
  "touchstart",
  "scroll",
])
  addEventListener(type, active, { passive: true, capture: true });

type RequestAction = (kind: "query" | "submit", done: () => void) => void;
function DataTable({
  control: c,
  rows,
  setRows,
  query,
  openPanel,
  defaults,
  busy,
  feedback,
  request,
  visibleRows,
  clearQuery,
}: {
  busy: string;
  feedback?: ReactNode;
  request: RequestAction;
  visibleRows: Map<string, number[]>;
  clearQuery: () => void;
  defaults: Row;
  openPanel: (target: string, ids: number[]) => void;
  control: Control;
  rows: Row[];
  setRows: (rows: Row[]) => void;
  query: Row;
}) {
  const [form] = Form.useForm();
  const [removing, setRemoving] = useState<React.Key[]>([]);
  const { message: notify } = AntApp.useApp();
  const [editing, edit] = useState<number>();
  useEffect(() => {
    check([]);
  }, [rows]);
  const [checked, check] = useState<React.Key[]>([]);
  const [filter, setFilter] = useState("");
  const [filterInput, setFilterInput] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
    check([]);
  }, [query, filter]);
  const ops = c.operations ?? [],
    fields = c.columns ?? [];
  function open(index: number) {
    if (busy) return;
    const target = index === -1 ? c.createTarget : c.editTarget;
    if (target) {
      openPanel(target, index === -1 ? [] : [index]);
      return;
    }
    form.resetFields();
    form.setFieldsValue(index >= 0 ? rows[index] : newRow(c, rows, defaults));
    edit(index);
  }
  function remove(keys: React.Key[]) {
    if (c.removeTarget) {
      openPanel(c.removeTarget, keys.map(Number));
      return;
    }
    setRemoving(keys);
  }
  const data = rows
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row }) =>
        Object.entries(defaults).every(
          ([key, v]) => String(row[key]) === String(v),
        ) &&
        matches(row, query) &&
        Object.values(row)
          .join(" ")
          .toLowerCase()
          .includes(filter.toLowerCase()),
    );
  const size = c.pageSize ?? 10;
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(data.length / size)),
  );
  const key = descriptor(c);
  React.useLayoutEffect(() => {
    visibleRows.set(
      key,
      data
        .slice((currentPage - 1) * size, currentPage * size)
        .map((r) => r.index),
    );
    return () => {
      visibleRows.delete(key);
    };
  }, [data, currentPage, size, key, visibleRows]);
  const Plus = icon("PlusOutlined");
  return (
    <div className="data-grid overflow-auto rounded-lg bg-white shadow-sm">
      <Modal
        title={t("确认移除 {0} 项？", removing.length)}
        open={!!removing.length}
        centered
        okText={t("移除")}
        cancelText={t("取消")}
        okButtonProps={{ danger: true }}
        confirmLoading={busy === "submit"}
        cancelButtonProps={{ disabled: !!busy }}
        onCancel={() => {
          if (!busy) setRemoving([]);
        }}
        onOk={() =>
          request("submit", () => {
            setRows(rows.filter((_, i) => !removing.includes(i)));
            check([]);
            setRemoving([]);
            notify.success(t("已移除"));
          })
        }
      />
      {feedback || (
        <>
          {" "}
          <div className="bar flex items-center justify-end gap-2">
            {ops.includes("filter") && (
              <Input.Search
                allowClear
                style={{ width: 220 }}
                value={filterInput}
                onChange={(e) => setFilterInput(e.target.value)}
                onSearch={(v) =>
                  request("query", () => {
                    setFilter(v);
                    notify.success(t("查询成功"));
                  })
                }
                placeholder={t("搜索")}
              />
            )}
            {ops.includes("batch") && (
              <Button
                danger
                disabled={!!busy || !checked.length}
                onClick={() => remove(checked)}
              >
                {t("批量移除")} {checked.length || ""}
              </Button>
            )}
            {ops.includes("add") && (
              <Button
                type="primary"
                icon={Plus ? <Plus /> : undefined}
                disabled={!!busy}
                onClick={() => open(-1)}
              >
                {t("新增")}
              </Button>
            )}
          </div>
          <Table
            loading={busy === "query"}
            locale={
              Object.keys(query).length || filter
                ? {
                    emptyText: (
                      <Feedback
                        state="empty"
                        title={t("暂无数据")}
                        reset={() => {
                          setFilter("");
                          setFilterInput("");
                          clearQuery();
                        }}
                      />
                    ),
                  }
                : undefined
            }
            rowKey="index"
            dataSource={data}
            scroll={{ x: "max-content" }}
            pagination={{
              showTotal: (count) => t("共计 {0} 条", count),
              current: currentPage,
              pageSize: size,
              showSizeChanger: false,
              onChange: (p) => {
                setPage(p);
                check([]);
              },
            }}
            rowSelection={
              ops.includes("batch")
                ? { selectedRowKeys: checked, onChange: check }
                : undefined
            }
          >
            {fields.map((col) => (
              <Table.Column
                key={col.field}
                ellipsis
                title={col.title}
                render={(_, r: { row: Row }) => String(r.row[col.field] ?? "—")}
              />
            ))}
            {ops.some((o) => ["edit", "delete", "toggle"].includes(o)) && (
              <Table.Column
                title={t("操作")}
                fixed="end"
                render={(_, r: { index: number; row: Row }) => (
                  <div className="bar">
                    {ops.includes("toggle") && (
                      <Switch
                        checked={!!r.row[c.field ?? "active"]}
                        onChange={(v) =>
                          request("submit", () => {
                            setRows(
                              rows.map((row, i) =>
                                r.index === i
                                  ? { ...row, [c.field ?? "active"]: v }
                                  : row,
                              ),
                            );
                            notify.success(t("已保存"));
                          })
                        }
                      />
                    )}
                    {ops.includes("edit") && (
                      <Button type="link" onClick={() => open(r.index)}>
                        {t("编辑")}
                      </Button>
                    )}
                    {ops.includes("delete") && (
                      <Button
                        type="link"
                        danger
                        onClick={() => remove([r.index])}
                      >
                        {t("移除")}
                      </Button>
                    )}
                  </div>
                )}
              />
            )}
          </Table>
        </>
      )}
      <Modal
        width={560}
        title={editing === -1 ? t("新增") : t("编辑")}
        open={editing !== undefined}
        confirmLoading={busy === "submit"}
        onCancel={() => {
          if (!busy) edit(undefined);
        }}
        onOk={() => form.submit()}
        okText={t("保存")}
        cancelText={t("取消")}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) =>
            request("submit", () => {
              setRows(
                editing === -1
                  ? [newRow(c, rows, { ...defaults, ...values }), ...rows]
                  : rows.map((row, i) =>
                      i === editing ? { ...row, ...values } : row,
                    ),
              );
              edit(undefined);
              check([]);
              setPage(1);
              notify.success(t("已保存"));
            })
          }
        >
          {fields
            .filter((col) => col.editable !== false && !col.autoIncrement)
            .map((col) => (
              <Form.Item
                key={col.field}
                name={col.field}
                label={col.title}
                rules={[
                  { required: true, message: t("请填写此字段") },
                  ...(col.min !== undefined
                    ? [{ type: "number" as const, min: col.min }]
                    : []),
                ]}
              >
                {col.options ? (
                  <Select
                    disabled={editing !== -1 && col.editable === false}
                    options={col.options.map((value) => ({
                      label: value,
                      value,
                    }))}
                  />
                ) : col.min !== undefined ||
                  typeof rows[0]?.[col.field] === "number" ? (
                  <InputNumber
                    disabled={editing !== -1 && col.editable === false}
                    min={col.min}
                    style={{ width: "100%" }}
                  />
                ) : (
                  <Input disabled={editing !== -1 && col.editable === false} />
                )}
              </Form.Item>
            ))}
        </Form>
      </Modal>
    </div>
  );
}

function App({ spec }: { spec: PreviewSpec }) {
  const { message: notify, modal } = AntApp.useApp();
  useEffect(() => {
    const error = () => notify.error(t("更新失败，请刷新后重试"));
    addEventListener("conflict", error);
    return () => removeEventListener("conflict", error);
  }, [notify]);
  const [sim, simulate] = useState(""),
    [zoom, scale] = useState("auto"),
    [width, setWidth] = useState(innerWidth);
  const [viewport, choose] = useState(device),
    [show, dialog] = useState(false),
    [data, dataEdit] = useState("");
  const scenario = sim || spec.scenario;
  useEffect(() => {
    const resize = () => setWidth(innerWidth);
    addEventListener("resize", resize);
    return () => removeEventListener("resize", resize);
  }, []);
  const design = rendered(spec);
  const visibleRows = React.useRef(new Map<string, number[]>());
  const [images, setImage] = useState<Record<string, string>>({});
  const [ids, setIds] = useState<number[]>([]);
  const [draftBefore, setBefore] = useState<Row>({});
  const [path, setPath] = useState<string[]>([]);
  const [rows, setRows] = useState(spec.rows),
    [draft, write] = useState<Row>({}),
    [query, apply] = useState<Row>({});
  const filteredRows = React.useMemo(
    () => rows.filter((row) => matches(row, query)),
    [rows, query],
  );
  const [amount, setAmount] = useState(spec.balance);
  const [busy, setBusy] = useState<"" | "query" | "submit">("");
  const [failed, setFailed] = useState(false);
  const retryQuery = React.useRef<() => void>(() => {});
  const [issue, setIssue] = useState<{ id: string; text: string }>();
  const [filterKey, resetFilters] = useState(0);
  const requestTimer = React.useRef<number | undefined>(undefined);
  const [closing, setClosing] = useState(false);
  const onClosed = React.useRef<() => void>(() => {});
  useEffect(
    () => () => {
      window.clearTimeout(requestTimer.current);
      requestTimer.current = undefined;
    },
    [spec],
  );
  useEffect(() => {
    setBusy("");
    setFailed(false);
  }, [spec]);
  function request(
    kind: "query" | "submit",
    done: () => void,
    fail = scenario === "nextError",
  ) {
    if (requestTimer.current !== undefined) return;
    setFailed(false);
    setBusy(kind);
    if (fail) simulate("normal");
    requestTimer.current = window.setTimeout(() => {
      requestTimer.current = undefined;
      setBusy("");
      if (fail) {
        if (kind === "query") {
          retryQuery.current = () => request("query", done, false);
          setFailed(true);
        }
        notify.error(t("请求失败"));
        return;
      }
      done();
    }, 600);
  }
  const [uses, setUses] = useState<Record<string, number>>({});
  const [wins, record] = useState<string[]>([]);
  useEffect(() => setRows(spec.rows), [JSON.stringify(spec.rows)]);
  useEffect(() => {
    setAmount(spec.balance);
    setUses({});
    record([]);
  }, [spec.balance]);

  const first =
    design.screens.find((s) => s.kind === "page") ?? design.screens[0];
  const byKey = (key: string) => design.screens.find((s) => s.key === key);
  const current = byKey(path.at(-1) ?? "") ?? first;
  const overlay = current.kind === "overlay";
  const base = overlay
    ? (byKey(
        [...path].reverse().find((k) => byKey(k)?.kind === "page") ?? "",
      ) ?? first)
    : current;
  useEffect(() => {
    setIssue(undefined);
    window.scrollTo(0, 0);
  }, [current.key, base.width, base.height]);
  const go = (key: string) => setPath((old) => [...old.slice(-24), key]);
  function back(target?: string) {
    if (requestTimer.current !== undefined || closing) return;
    const dismiss = () => {
      setClosing(false);
      setPath((old) => (target ? [target] : old.slice(0, -1)));
      setIds([]);
      write(draftBefore);
    };
    if (!overlay) {
      dismiss();
      return;
    }
    onClosed.current = dismiss;
    setClosing(true);
  }
  function jump(key: string) {
    if (requestTimer.current !== undefined) return;
    if (scenario !== "nextError") simulate("normal");
    setFailed(false);
    const table = spec.controls.find(
      (c) =>
        c.kind === "table" &&
        [c.createTarget, c.removeTarget, c.editTarget].includes(key),
    );
    if (table) {
      const visible = visibleRows.current.get(descriptor(table));
      const defaults = initialTab(table.screen);
      const index = visible
        ? visible[0]
        : rows.findIndex((row) =>
            Object.entries(defaults).every(
              ([k, v]) => String(row[k]) === String(v),
            ),
          );
      const selected =
        table.createTarget === key || index === undefined || index < 0
          ? []
          : [index];
      if (table.createTarget !== key && !selected.length) {
        notify.warning(t("暂无数据"));
        return;
      }
      setBefore(overlay ? draftBefore : draft);
      setIds(selected);
      write(selected.length ? { ...rows[selected[0]] } : {});
      setPath([table.screen, key]);
    } else {
      setIds([]);
      if (overlay) write(draftBefore);
      setPath(byKey(key)?.kind === "overlay" ? [first.key, key] : [key]);
    }
  }
  function chooseScenario(state: string) {
    setFailed(false);
    if (state !== "nextError" && state !== "normal") {
      const list = spec.controls.find((c) => c.kind === "table");
      if (list) {
        setPath([list.screen]);
        setIds([]);
        if (overlay) write(draftBefore);
      }
    }
    simulate(state);
  }
  function search(values: Row, target?: string) {
    if (requestTimer.current !== undefined) return;
    simulate(scenario === "nextError" ? scenario : "normal");
    request("query", () => {
      apply({ ...values });
      if (target) go(target);
      notify.success(t("查询成功"));
    });
  }
  function clearQuery() {
    if (requestTimer.current !== undefined) return;
    resetFilters((k) => k + 1);
    search({});
  }
  function openPanel(target: string, indices: number[]) {
    setIds(indices);
    setBefore(draft);
    write(indices.length === 1 ? { ...rows[indices[0]] } : {});
    go(target);
  }
  function commit(next: Row[], target?: string) {
    request("submit", () => {
      setRows(next);
      notify.success(t("已保存"));
      back(target);
    });
  }
  const controls = new Map(spec.controls.map((c) => [descriptor(c), c]));
  function initialTab(screen: string): Row {
    const c = spec.controls.find(
      (c) => c.kind === "tabs" && c.screen === screen,
    );
    const item = c?.items?.find((i) => i.selected) ?? c?.items?.[0];
    return c && item && !item.target
      ? { [c.field ?? "tab"]: item.value ?? item.label }
      : {};
  }
  const [tabs, selectTab] = useState<Row>(() => initialTab(base.key));
  const gallery =
    spec.scene === "op" ? feedbackBoard(base, spec.controls) : undefined;
  const listPage = gallery ? (byKey(gallery.target) ?? base) : base;
  // Keep a tab's state while its overlay is open, but never filter another page with it.
  const lastPage = React.useRef(listPage.key);
  useEffect(() => {
    if (listPage.key === lastPage.current) return;
    lastPage.current = listPage.key;
    selectTab(initialTab(listPage.key));
    apply({});
  }, [listPage.key]);
  const [section, currentSection] = useState("");
  function nav(item: NonNullable<Control["items"]>[number], c: Control) {
    if (requestTimer.current !== undefined) return;
    setFailed(false);
    simulate("normal");
    if (item.target) {
      go(item.target);
      return;
    }
    if (c.kind === "tabs") {
      const field = c.field ?? "tab";
      selectTab((old) => ({ ...old, [field]: item.value ?? item.label }));
      apply({});
    } else currentSection(item.label);
  }
  const scenarioNames: Record<string, string> = {
    loading: t("加载中"),
    empty: t("暂无数据"),
    denied: t("暂无权限"),
    offline: t("网络异常"),
    error: t("请求失败"),
    ended: t("活动已结束"),
    insufficient: t("余额不足"),
  };
  const direct = scenario !== "normal" && scenario !== "nextError";
  const tableFeedback = failed ? "error" : direct ? scenario : "";
  const inlineFeedback =
    spec.scene === "op" &&
    spec.controls.some((c) => c.kind === "table" && c.screen === base.key);
  function reportField(control: Control, text: string) {
    if (spec.scene !== "op") {
      notify.error(text);
      return;
    }
    const id = control.screen + "/" + control.node;
    setIssue({ id, text });
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          '[data-node="' +
            CSS.escape(id) +
            '"] :is(input, textarea, button, [tabindex="0"])',
        )
        ?.focus(),
    );
  }
  function node(n: DesignNode, s: string): ReactNode {
    if ((n as any).hidden) return null;
    const id = s + "/" + n.key,
      c =
        controls.get(id) ??
        (spec.scene === "op" ? semanticRegion(n, s, spec) : undefined),
      field = c?.field ?? n.key;
    const flow = design.flows.find(
      (f) => f.from.screen === s && f.from.node === n.key,
    );
    const target =
      c?.target ??
      (c?.action &&
      !["navigate", "create", "save", "confirmRemove"].includes(c.action)
        ? undefined
        : flow?.to.screen);
    const transactionKey = c?.transactionId ?? id;
    const used = Object.hasOwn(uses, transactionKey) ? uses[transactionKey] : 0;
    function act() {
      if (requestTimer.current !== undefined || closing) return;
      const action = c?.action;
      if (action === "back" || action === "close") {
        back();
        return;
      }
      if (action === "query") {
        search({ ...draft }, c?.target);
        return;
      }
      if (action === "reset") {
        setIssue(undefined);
        write({});
        apply({});
        clearQuery();
        return;
      }
      if (action === "save") {
        const invalid = spec.controls.find(
          (b) =>
            b.screen === s &&
            b.required &&
            !b.disabled &&
            (b.kind === "checkbox"
              ? !draft[b.field ?? b.node]
              : String(draft[b.field ?? b.node] ?? "").trim() === ""),
        );
        if (invalid) {
          reportField(invalid, t("请填写此字段"));
          return;
        }
        const dates = spec.controls
          .filter(
            (b) =>
              b.screen === s && (b.kind === "date" || b.kind === "datetime"),
          )
          .map((b) => ({ control: b, value: draft[b.field ?? b.node] }))
          .filter(({ value }) => !!value);
        if (dates.length > 1 && dates[0].value > dates[1].value) {
          reportField(dates[1].control, t("结束日期不能早于开始日期"));
          return;
        }
        setIssue(undefined);
        const table = spec.controls.find(
          (item) =>
            item.kind === "table" &&
            item.createTarget === s &&
            item.screen === base.key,
        );
        commit(
          ids.length === 1
            ? rows.map((row, k) => (k === ids[0] ? { ...row, ...draft } : row))
            : [newRow(table, rows, { ...tabs, ...draft }), ...rows],
          target,
        );
        return;
      }
      if (action === "confirmRemove") {
        if (ids.length)
          commit(
            rows.filter((_, k) => !ids.includes(k)),
            target,
          );
        else notify.warning(t("暂无数据"));
        return;
      }
      if (
        c &&
        ["claim", "purchase", "exchange", "draw"].includes(action ?? "")
      ) {
        const result = transaction(
          c,
          amount,
          used,
          Math.random(),
          spec.rewards,
        );
        if ("error" in result) {
          notify.warning(
            t(
              result.error === "funds"
                ? "余额不足"
                : result.error === "stock"
                  ? "库存不足"
                  : action === "claim"
                    ? "已领取"
                    : "已达次数上限",
            ),
          );
          return;
        }
        request("submit", () => {
          setUses((old) => ({ ...old, [transactionKey]: result.uses }));
          setAmount(result.balance);
          if (result.record) record((old) => [result.record!, ...old]);
          notify.success(
            result.record ?? t(action === "claim" ? "已领取" : "成功"),
          );
          if (target) go(target);
        });
        return;
      }
      if (action === "create" && target) {
        openPanel(target, []);
        return;
      }
      if (action === "remove") {
        if (target) {
          openPanel(target, [0]);
          return;
        }
        modal.confirm({
          title: c?.message ?? t("确认移除 {0} 项？", 1),
          onOk: () => {
            setRows(rows.slice(1));
            if (target) go(target);
          },
        });
        return;
      }
      if (action === "message")
        notify.info(
          c?.kind === "popconfirm"
            ? t("成功")
            : (c?.message ?? c?.label ?? t("成功")),
        );
      if (target) go(target);
    }
    const collected = c?.action === "claim" && used >= (c.limit ?? 1);
    const clickable =
      !collected &&
      !busy &&
      (!c || c.kind === "button" || c.kind === "tap") &&
      !c?.disabled &&
      Boolean(target || c?.action);
    const style: CSSProperties = {
      left: n.x,
      top: n.y,
      width: n.width,
      height: n.height,
      borderRadius: n.type === "ellipse" ? "50%" : n.radius,
      backgroundColor:
        n.type === "text" || n.type === "vector" ? undefined : n.fill,
      border:
        n.stroke && n.type !== "vector"
          ? String(n.strokeWidth ?? 1) + "px solid " + n.stroke
          : undefined,
      color: n.color,
      fontSize: n.fontSize,
      ...nodeStyle(n),
      ...(spec.images?.[id]
        ? {
            backgroundImage: "url(" + spec.images[id] + ")",
            backgroundSize: "100% 100%",
          }
        : {}),
    };
    if (
      spec.scene !== "op" &&
      style.border &&
      n.stroke &&
      n.type !== "vector"
    ) {
      // An inset stroke leaves the original Figma child coordinate system intact.
      style.border = undefined;
      style.boxShadow = [
        "inset 0 0 0 " + (n.strokeWidth ?? 1) + "px " + n.stroke,
        style.boxShadow,
      ]
        .filter(Boolean)
        .join(", ");
    }
    const value = draft[field] ?? "";
    const set = (v: string | number | boolean) => {
      if (
        issue &&
        (issue.id === id || c?.kind === "date" || c?.kind === "datetime")
      )
        setIssue(undefined);
      write({ ...draft, [field]: v });
    };
    const caption = n.children?.find((item) => item.type === "text")?.text;
    const label = collected
      ? t("已领取")
      : (c?.label ?? n.text ?? caption ?? n.name ?? n.key);
    const opButton =
      spec.scene === "op" &&
      c &&
      (c.kind === "button" ||
        (c.kind === "tap" &&
          caption &&
          [
            "close",
            "back",
            "save",
            "confirmRemove",
            "create",
            "query",
            "remove",
          ].includes(c.action ?? "")));
    const danger = c?.action === "confirmRemove" || c?.action === "remove";
    if (
      opButton ||
      (spec.scene === "op" && c && !["tap", "counter", "list"].includes(c.kind))
    ) {
      style.border = undefined;
      style.backgroundColor = undefined;
      style.backgroundImage = undefined;
      style.boxShadow = undefined;
    }
    let content: ReactNode =
      n.type === "text" ? (
        n.text
      ) : n.type === "vector" ? (
        <svg width="100%" height="100%">
          <path
            d={n.path}
            stroke={n.stroke ?? "none"}
            strokeWidth={n.strokeWidth}
            fill={n.fill ?? "none"}
          />
        </svg>
      ) : (
        n.children?.map((k) =>
          node(
            collected && k.type === "text" && k.text === caption
              ? { ...k, text: label }
              : k,
            s,
          ),
        )
      );
    switch (c?.kind) {
      case "textarea":
      case "autocomplete":
      case "multiple":
      case "time":
      case "datetime":
      case "range":
      case "slider":
      case "tag":
      case "badge":
      case "alert":
      case "progress":
      case "tooltip":
      case "popover":
      case "popconfirm":
      case "collapse":
      case "dropdown":
        content = (
          <AdditionalControl
            control={c}
            label={label}
            value={value}
            change={set}
            act={act}
          />
        );
        break;
      case "menu":
      case "tabs":
        content = (
          <Navigation key={id} control={c} action={(item) => nav(item, c)} />
        );
        break;
      case "filters":
        content = (
          <FilterBar
            key={id + JSON.stringify(tabs) + filterKey}
            c={c}
            search={search}
            clear={clearQuery}
            busy={!!busy}
          />
        );
        break;
      case "list": {
        const items =
          field === "wins"
            ? wins
            : filteredRows.map((row) =>
                c.field
                  ? String(row[c.field] ?? "")
                  : Object.values(row).join("  "),
              );
        content = (
          <div className="collection divide-y divide-slate-100 overflow-y-auto">
            {items.length ? (
              items.map((v, i) => <div key={i}>{v}</div>)
            ) : (
              <div>{t("暂无数据")}</div>
            )}
          </div>
        );
        break;
      }
      case "identity": {
        const row = rows.find((r) => String(r[field]) === String(value));
        content = (
          <div className="op-record">
            <RecordIdentity control={c} row={row ?? { [field]: value }} />
          </div>
        );
        break;
      }
      case "date":
        content =
          spec.scene === "op" ? (
            <DatePicker
              disabled={c.disabled}
              aria-label={label}
              value={value ? dayjs(String(value), "YYYY-MM-DD") : null}
              onChange={(_, v) => set(v ?? "")}
            />
          ) : (
            <Input
              type="date"
              disabled={c.disabled}
              value={String(value)}
              onChange={(e) => set(e.target.value)}
            />
          );
        break;
      case "checkbox":
        content = (
          <Checkbox
            disabled={c.disabled}
            checked={!!value}
            onChange={(e) => set(e.target.checked)}
          >
            {label}
          </Checkbox>
        );
        break;
      case "radio":
        content = (
          <Radio.Group
            disabled={c.disabled}
            aria-label={label}
            value={value}
            onChange={(e) => set(e.target.value)}
            options={c.options}
          />
        );
        break;
      case "button":
        content = (
          <Button type="primary" disabled={c.disabled || collected || !!busy}>
            {label}
          </Button>
        );
        break;
      case "input": {
        const hint = n.children?.find(
          (child) => child.type === "text" && !child.hidden,
        );
        if (spec.scene !== "op" && n.role === "input" && hint) {
          const padding = Math.max(0, n.width - hint.x - hint.width);
          content = (
            <>
              {n.children
                ?.filter(
                  (child) =>
                    child.type !== "text" &&
                    (child.role === "icon" || child.type === "vector"),
                )
                .map((child) => node(child, s))}
              <input
                className="mobile-input"
                aria-label={label}
                placeholder={label}
                value={String(value)}
                disabled={c.disabled}
                onChange={(e) => set(e.target.value)}
                style={
                  {
                    paddingLeft: hint.x,
                    paddingRight: padding,
                    fontSize: hint.fontSize,
                    fontFamily: nodeStyle(hint).fontFamily,
                    fontWeight: hint.fontWeight,
                    letterSpacing: hint.letterSpacing,
                    color: spec.system?.tokens.foreground ?? hint.color,
                    "--hint-color": hint.color,
                  } as CSSProperties
                }
              />
            </>
          );
          break;
        }
        content = (
          <Input
            aria-label={label}
            disabled={c.disabled}
            placeholder={label}
            value={String(value)}
            onChange={(e) => set(e.target.value)}
          />
        );
        break;
      }
      case "number":
        content = (
          <InputNumber
            disabled={c.disabled}
            aria-label={label}
            placeholder={label}
            min={c.min}
            value={value === "" ? null : Number(value)}
            onChange={(v) => set(v ?? "")}
          />
        );
        break;
      case "switch":
        content = (
          <Switch
            disabled={c.disabled}
            aria-label={label}
            checked={!!value}
            onChange={set}
          />
        );
        break;
      case "select":
        content = (
          <Select
            disabled={c.disabled}
            aria-label={label}
            placeholder={label}
            allowClear
            value={value === "" ? undefined : String(value)}
            options={c.options?.map((v) => ({ label: v, value: v }))}
            onChange={(v) => set(v ?? "")}
          />
        );
        break;
      case "upload":
        content =
          spec.scene === "op" ? (
            <Upload
              key={s + ":" + id}
              disabled={c.disabled}
              maxCount={1}
              beforeUpload={(file) => {
                set(file.name);
                return false;
              }}
              onRemove={() => set("")}
            >
              <Button disabled={c.disabled}>{label}</Button>
            </Upload>
          ) : (
            <label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    set(file.name);
                    const reader = new FileReader();
                    reader.onload = () =>
                      setImage((old) => ({
                        ...old,
                        [id]: String(reader.result),
                      }));
                    reader.readAsDataURL(file);
                  }
                }}
              />
              {images[id] && (
                <img
                  alt={label}
                  style={{ maxWidth: "100%", maxHeight: n.height - 24 }}
                  src={images[id]}
                />
              )}
            </label>
          );
        break;
      case "table":
        content = (
          <DataTable
            defaults={tabs}
            busy={busy}
            request={request}
            visibleRows={visibleRows.current}
            clearQuery={clearQuery}
            feedback={
              tableFeedback && (
                <Feedback
                  state={tableFeedback}
                  title={scenarioNames[tableFeedback]}
                  reset={
                    failed
                      ? retryQuery.current
                      : tableFeedback === "empty"
                        ? clearQuery
                        : () => search(query)
                  }
                />
              )
            }
            openPanel={openPanel}
            control={c}
            rows={rows}
            setRows={setRows}
            query={query}
          />
        );
        break;
      case "counter":
        if (field === "filteredRows") {
          const count = String(filteredRows.length);
          content = c.label?.includes("{count}")
            ? c.label.replace("{count}", count)
            : count;
          break;
        }
        content =
          field === "stock"
            ? String(Math.max(0, (c.stock ?? 0) - used))
            : field === "uses"
              ? String(used)
              : field === "wins"
                ? wins.join(" · ")
                : field === "reward"
                  ? wins[0]
                  : field === "selected"
                    ? String(ids.length)
                    : field === "rows"
                      ? String(rows.length)
                      : String(amount);
        break;
    }
    const ButtonIcon =
      c?.icon && spec.scene === "op" ? icon(c.icon) : undefined;
    if (opButton)
      content = (
        <Button
          icon={ButtonIcon ? <ButtonIcon /> : undefined}
          disabled={c.disabled || collected || !!busy}
          type={
            danger || c.action === "close" || c.action === "back"
              ? "default"
              : "primary"
          }
          danger={danger}
        >
          {label}
        </Button>
      );
    return (
      <div
        key={id}
        ref={
          opButton
            ? (el) => {
                if (!el) return;
                const child = el.firstElementChild as HTMLElement | null;
                const parent = el.offsetParent as HTMLElement | null;
                if (!child || !parent) return;
                el.style.width = n.width + "px";
                el.style.left = n.x + "px";
                const required = child.scrollWidth - child.clientWidth;
                if (required <= 0) return;
                let left = 0,
                  right = parent.clientWidth;
                for (const other of Array.from(
                  parent.children,
                ) as HTMLElement[]) {
                  if (
                    other === el ||
                    !other.dataset.node ||
                    other.offsetTop + other.offsetHeight <= n.y ||
                    other.offsetTop >= n.y + n.height
                  )
                    continue;
                  if (other.offsetLeft >= n.x + n.width)
                    right = Math.min(right, other.offsetLeft - 4);
                  if (other.offsetLeft + other.offsetWidth <= n.x)
                    left = Math.max(
                      left,
                      other.offsetLeft + other.offsetWidth + 4,
                    );
                }
                const w = Math.max(
                  n.width,
                  Math.min(n.width + required + 4, right - left),
                );
                el.style.left =
                  Math.max(
                    left,
                    Math.min(
                      right - w,
                      n.x + n.width > parent.clientWidth / 2
                        ? n.x + n.width - w
                        : n.x,
                    ),
                  ) + "px";
                el.style.width = w + "px";
                el.title = label;
              }
            : undefined
        }
        data-node={id}
        data-component={n.role}
        className={
          "part " +
          (n.type === "text" ? "text " : "") +
          (clickable ? "hot" : "")
        }
        style={style}
        role={
          clickable && !opButton && c?.kind !== "button" ? "button" : undefined
        }
        tabIndex={
          clickable && !opButton && c?.kind !== "button" ? 0 : undefined
        }
        aria-label={
          clickable && !opButton && c?.kind !== "button" ? label : undefined
        }
        onKeyDown={(e) => {
          if (
            clickable &&
            e.target === e.currentTarget &&
            ["Enter", " "].includes(e.key)
          ) {
            e.preventDefault();
            act();
          }
        }}
        onClick={
          clickable
            ? (e) => {
                e.stopPropagation();
                act();
              }
            : undefined
        }
      >
        {spec.scene === "op" &&
        c &&
        (c.required || c.kind === "date" || c.kind === "datetime") ? (
          <Form.Item
            className="op-validation"
            validateStatus={issue?.id === id ? "error" : undefined}
            help={issue?.id === id ? issue.text : undefined}
          >
            {content}
          </Form.Item>
        ) : (
          content
        )}
      </div>
    );
  }
  const confirmControl = spec.controls.find(
    (c) => c.screen === current.key && c.kind === "confirmation",
  );
  function page(p: typeof current) {
    const first = p.children[0];
    if (gallery && p === base) {
      return (
        <section
          className="feedback-board"
          style={{ width: p.width, minHeight: p.height }}
        >
          {feedbackStates.map((state, i) => (
            <article key={state}>
              <h3>{[t("正在查询"), t("查询无结果"), t("查询失败")][i]}</h3>
              <Feedback
                compact
                label={gallery.byState.get(state)?.label}
                iconName={gallery.byState.get(state)?.icon}
                state={state}
                title={scenarioNames[state]}
                reset={() => {
                  jump(gallery.target);
                  if (state === "error") search(query);
                  else if (state === "empty") clearQuery();
                }}
              />
            </article>
          ))}
        </section>
      );
    }
    // A single centered panel may be padded by a presentation frame in Figma.
    const panel =
      spec.scene === "op" &&
      p.kind === "overlay" &&
      p.children.length === 1 &&
      first.type === "frame" &&
      Math.abs(p.width - first.width - 2 * first.x) < 2 &&
      Math.abs(p.height - first.height - 2 * first.y) < 2 &&
      first.x >= 0 &&
      first.y >= 0
        ? first
        : undefined;
    return (
      <div
        className="sheet"
        style={{
          width: panel?.width ?? p.width,
          height: panel?.height ?? p.height,
          borderRadius: panel?.radius ?? p.radius,
          background:
            spec.scene === "op" && p.kind === "page"
              ? "var(--background)"
              : p.fill,
        }}
      >
        {p.children.map((n) =>
          node(n === panel ? { ...n, x: 0, y: 0 } : n, p.key),
        )}
      </div>
    );
  }
  const pageWidth =
    viewport === "desktop"
      ? 1440
      : viewport === "mobile"
        ? 390
        : viewport === "tablet"
          ? 768
          : base.width;
  const ratio =
    ((zoom === "auto" ? Math.min(1, (width - 16) / pageWidth) : Number(zoom)) *
      pageWidth) /
    base.width;
  const dataForm = () => {
    try {
      const { rows, rewards, balance } = JSON.parse(data);
      writeServer({ type: "patch", patch: { rows, rewards, balance } });
      dialog(false);
    } catch {
      notify.error(t("请求失败"));
    }
  };
  return (
    <>
      <header className="live-tools sticky top-0 z-50 flex flex-wrap items-center justify-center gap-2 px-4 py-3 text-xs shadow-md">
        <strong className="truncate font-semibold tracking-tight">
          {design.title}
        </strong>
        <Picker
          label={t("页面")}
          value={current.key}
          disabled={!!busy}
          onChange={jump}
          options={design.screens.map((p) => ({
            value: p.key,
            label: p.title,
          }))}
        />
        <Picker
          label={t("设备")}
          value={viewport}
          onChange={choose}
          options={[
            { value: "auto", label: t("跟随设计稿") },
            { value: "desktop", label: t("桌面") },
            { value: "mobile", label: t("手机") },
            { value: "tablet", label: t("平板") },
          ]}
        />
        <Picker
          label={t("缩放")}
          value={zoom}
          onChange={scale}
          options={[
            { value: "auto", label: t("适应宽度") },
            ...[0.5, 0.75, 1, 1.25].map((v) => ({
              value: String(v),
              label: v * 100 + "%",
            })),
          ]}
        />
        <Picker
          label={t("模拟场景")}
          value={scenario}
          disabled={!!busy}
          onChange={chooseScenario}
          options={[
            { value: "normal", label: t("正常") },
            ...Object.entries(scenarioNames).map(([value, label]) => ({
              value,
              label,
            })),
            ...(spec.scene === "op" ||
            spec.controls.some((item) =>
              ["claim", "purchase", "draw", "exchange"].includes(
                item.action ?? "",
              ),
            )
              ? [{ value: "nextError", label: t("下次请求失败") }]
              : []),
          ]}
        />
        <Button
          onClick={() => {
            if (socket) writeServer({ type: "reset" });
            else {
              reset++;
              display();
            }
          }}
        >
          {t("重置数据")}
        </Button>
        {socket && (
          <>
            <Button onClick={() => writeServer({ type: "refresh" })}>
              {t("刷新")}
            </Button>
            <Button
              onClick={() => {
                dataEdit(
                  JSON.stringify(
                    {
                      rows: spec.rows,
                      rewards: spec.rewards,
                      balance: spec.balance,
                    },
                    null,
                    2,
                  ),
                );
                dialog(true);
              }}
            >
              {t("模拟数据")}
            </Button>
            <Picker
              label={t("历史版本")}
              value={String(version)}
              disabled={!!busy}
              options={[...versions]
                .sort((a, b) => b - a)
                .map((v) => ({
                  value: String(v),
                  label: v === version ? t("当前 v{0}", v) : "v" + v,
                }))}
              onChange={(v) =>
                Number(v) !== version &&
                modal.confirm({
                  title: t("恢复") + " v" + v + "?",
                  okText: t("恢复"),
                  cancelText: t("取消"),
                  onOk: () =>
                    writeServer({ type: "restore", version: Number(v) }),
                })
              }
            />
          </>
        )}
      </header>
      <Modal
        title={section}
        open={!!section}
        footer={null}
        onCancel={() => currentSection("")}
      >
        {t("当前原型未包含该页面")}
      </Modal>
      <Modal
        open={show}
        title={t("模拟数据")}
        onCancel={() => dialog(false)}
        onOk={dataForm}
        okText={t("保存")}
        cancelText={t("取消")}
      >
        <Input.TextArea
          rows={14}
          value={data}
          onChange={(e) => dataEdit(e.target.value)}
        />
      </Modal>
      <div
        className="viewport relative overflow-hidden rounded-lg bg-white shadow-lg"
        style={{ width: base.width, zoom: ratio }}
      >
        <div>
          {direct && !inlineFeedback ? (
            <Feedback
              state={scenario}
              title={scenarioNames[scenario]}
              reset={() => chooseScenario("normal")}
            />
          ) : (
            <>
              <div aria-busy={!!busy} inert={!!busy} hidden={!!gallery}>
                {page(listPage)}
              </div>
              {gallery && page(base)}
              {overlay && confirmControl ? (
                <RemovalDialog
                  open={!closing}
                  afterClose={() => onClosed.current()}
                  busy={busy === "submit"}
                  control={confirmControl}
                  width={current.children[0].width}
                  records={ids.map((i) => rows[i]).filter(Boolean)}
                  cancel={() => back()}
                  confirm={() => {
                    if (ids.length)
                      commit(rows.filter((_, i) => !ids.includes(i)));
                  }}
                />
              ) : (
                overlay && (
                  <Modal
                    className="preview-dialog"
                    styles={{
                      container: { padding: 0, overflow: "hidden" },
                      body: {
                        maxHeight: "calc(100vh - 56px)",
                        overflow: "auto",
                      },
                    }}
                    open={!closing}
                    centered
                    destroyOnHidden
                    mask={{ closable: false }}
                    aria-label={current.title}
                    footer={null}
                    closable={false}
                    width="fit-content"
                    afterClose={() => onClosed.current()}
                    onCancel={() => back()}
                  >
                    <Spin
                      spinning={busy === "submit"}
                      description={t("正在提交")}
                    >
                      <div inert={!!busy}>{page(current)}</div>
                    </Spin>
                  </Modal>
                )
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

function display() {
  if (!latest) return;
  const spec = latest;
  if (spec.scene === "op" && !document.body.dataset.antd) {
    root.render(
      <div className="notice">
        <Spin />
      </div>,
    );
    void prepareOP(!!socket).then(() => {
      if (latest) display();
    });
    return;
  }
  setLocale(spec.locale);
  dayjs.locale(spec.locale.toLowerCase());
  const useDefault =
    spec.scene === "op" && spec.system?.fidelity !== "wireframe";
  const theme = useDefault ? undefined : spec.system?.tokens;
  applyTokens(spec.system?.tokens);
  document.title = spec.design.title;
  document.body.dataset.scene = spec.scene;
  for (const k of [
    "primary",
    "accent",
    "check",
    "background",
    "accentHover",
    "primaryHover",
    "primaryActive",
    "checkHover",
    "checkActive",
  ] as const)
    document.documentElement.style.setProperty("--" + k, theme?.[k] ?? "");
  const locales: Record<string, typeof enUS> = {
    "zh-CN": zhCN,
    "zh-TW": zhTW,
    fr: frFR,
    ja: jaJP,
    ru: ruRU,
  };
  root.render(
    <ConfigProvider
      theme={
        !theme
          ? undefined
          : {
              token: {
                colorPrimary: theme.primary,
                borderRadius: theme.controlRadius,
                colorError: theme.danger,
              },
            }
      }
      locale={locales[spec.locale] ?? enUS}
    >
      <AntApp key={reset} message={{ maxCount: 3, duration: 2.6 }}>
        <App spec={spec} />
      </AntApp>
    </ConfigProvider>,
  );
}
function stop() {
  latest = undefined;
  root.render(<div className="notice">{t("预览服务已停止")}</div>);
}
function receive(data: any) {
  if (data.type === "stop") {
    stop();
    return;
  }
  if (data.type === "delta") {
    if (!latest || version !== data.base) {
      writeServer({ type: "refresh" });
      return;
    }
    const screens = new Map(
      [...latest.design.screens, ...data.design.screens].map((s) => [s.key, s]),
    );
    const design = {
      ...data.design,
      screens: data.order.map((k: string) => screens.get(k)),
    };
    receive({
      ...data,
      type: "render",
      spec: { ...data.data, design, images: data.images ?? latest.images },
    });
    return;
  }
  if (data.type === "render") {
    latest = data.spec;
    versions = data.versions;
    version = data.version;
    device = data.device;
    display();
  }
  if (data.type === "conflict") dispatchEvent(new Event("conflict"));
  if (data.type === "reset") {
    reset++;
    display();
  }
}
if ((window as any).__external) {
  socket = new WebSocket("ws://" + location.host + location.pathname);
  socket.onmessage = (e) => receive(JSON.parse(e.data));
  socket.onclose = stop;
} else if ((window as any).__snapshot) {
  latest = (window as any).__snapshot;
  display();
}
