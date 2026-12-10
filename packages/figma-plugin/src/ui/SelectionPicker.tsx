import { useEffect, useId, useRef, useState } from "react";
import { Layers, LoaderCircle, MousePointer2, X } from "lucide-react";
import { MAX_SELECTION_NODES } from "../../../shared/src/selection-context";
import { t } from "./i18n";
import "./selection-references.css";

type SelectionNode = { id: string; name: string; type: string };

export function SelectionPicker({
  nodes,
  connected,
  ready,
  busy,
  add,
}: {
  nodes: SelectionNode[];
  connected: boolean;
  ready: boolean;
  busy: boolean;
  add: (ids: string[]) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const panelId = useId();
  const selectionKey = nodes
    .map((node) => node.id)
    .sort()
    .join(",");
  const pending = busy || adding;
  const enabled = connected && ready && !pending && nodes.length > 0;
  const hint = !connected
    ? t("在 Figma 中打开插件后，画布会自动连接。")
    : !nodes.length
      ? t("请先在 Figma 中选择图层。")
      : pending
        ? t("正在添加选区…")
        : !ready
          ? t("正在准备对话，请稍后再试。")
          : nodes.length > 1
            ? t("选择要添加的图层（{0} 个已选中）", nodes.length)
            : t("添加选中图层：{0}", nodes[0].name);

  useEffect(() => {
    setOpen(false);
    setChecked([]);
  }, [selectionKey, connected, ready]);
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  async function capture(ids: string[]) {
    if (!enabled || !ids.length || ids.length > MAX_SELECTION_NODES) return;
    setAdding(true);
    try {
      if (await add(ids)) setOpen(false);
    } finally {
      setAdding(false);
    }
  }
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div
      className="selection-picker"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={`icon-button reference-add ${enabled ? "has-selection" : ""}`}
        aria-label={t("添加当前 Figma 选区")}
        aria-disabled={!enabled}
        aria-describedby={tooltipId}
        aria-haspopup={nodes.length > 1 ? "dialog" : undefined}
        aria-expanded={nodes.length > 1 ? open : undefined}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (!enabled) return;
          if (nodes.length === 1) void capture([nodes[0].id]);
          else if (open) close();
          else {
            setChecked(
              nodes.length <= MAX_SELECTION_NODES
                ? nodes.map((node) => node.id)
                : [],
            );
            setOpen(true);
          }
        }}
      >
        {pending ? (
          <LoaderCircle className="spin" size={16} />
        ) : (
          <MousePointer2 size={16} />
        )}
      </button>
      {!open && (
        <span id={tooltipId} className="selection-picker-hint" role="tooltip">
          {hint}
        </span>
      )}
      {open && (
        <div
          id={panelId}
          className="selection-picker-panel"
          role="dialog"
          aria-label={t("选择要添加的图层")}
          ref={panel}
          tabIndex={-1}
        >
          <div className="selection-picker-heading">
            <strong>{t("选择要添加的图层")}</strong>
            <button
              type="button"
              className="icon-button"
              aria-label={t("关闭图层列表")}
              onClick={close}
            >
              <X size={14} />
            </button>
          </div>
          <div className="selection-picker-actions">
            <span>{t("已勾选 {0} / {1}", checked.length, nodes.length)}</span>
            <button
              type="button"
              disabled={pending || nodes.length > MAX_SELECTION_NODES}
              onClick={() => setChecked(nodes.map((node) => node.id))}
            >
              {t("全选")}
            </button>
            <button
              type="button"
              disabled={pending || !checked.length}
              onClick={() => setChecked([])}
            >
              {t("清空勾选")}
            </button>
          </div>
          {nodes.length > MAX_SELECTION_NODES && (
            <p className="selection-picker-limit">
              {t("每次最多添加 32 个图层，请勾选需要的节点。")}
            </p>
          )}
          <div className="selection-picker-list">
            {nodes.map((node) => (
              <label key={node.id} className="selection-picker-row">
                <input
                  type="checkbox"
                  checked={checked.includes(node.id)}
                  aria-label={t("选择图层：{0}（{1}）", node.name, node.id)}
                  disabled={
                    pending ||
                    (!checked.includes(node.id) &&
                      checked.length >= MAX_SELECTION_NODES)
                  }
                  onChange={(event) =>
                    setChecked((previous) =>
                      event.target.checked
                        ? [...previous, node.id]
                        : previous.filter((id) => id !== node.id),
                    )
                  }
                />
                <Layers size={14} aria-hidden="true" />
                <span>
                  <strong title={node.name}>{node.name}</strong>
                  <small>
                    {node.type} · {node.id}
                  </small>
                </span>
              </label>
            ))}
          </div>
          <div className="selection-picker-footer">
            <button
              type="button"
              className="selection-picker-cancel"
              onClick={close}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              className="selection-picker-confirm"
              disabled={!enabled || !checked.length}
              onClick={() =>
                void capture(
                  nodes
                    .filter((node) => checked.includes(node.id))
                    .map((node) => node.id),
                )
              }
            >
              {pending && <LoaderCircle className="spin" size={13} />}
              {t("添加到对话（{0}）", checked.length)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
