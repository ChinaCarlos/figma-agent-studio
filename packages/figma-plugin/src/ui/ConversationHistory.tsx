import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  LoaderCircle,
  MessageSquare,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { StudioState } from "../../../shared/src/index";
import type { HistoryCommand } from "../../../shared/src/history";
import { useFocusTrap } from "./useFocusTrap";
import "./history.css";

type Dialog =
  | { kind: "create" }
  | { kind: "rename"; groupId: string; name: string }
  | { kind: "dissolve"; groupId: string; name: string }
  | { kind: "move"; ids: string[] }
  | { kind: "delete"; ids: string[] };
type Props = {
  state: StudioState;
  selected: string | null;
  connected: boolean;
  onSelect: (id: string) => void;
  onCommand: (command: HistoryCommand) => Promise<void>;
  onModalChange: (open: boolean) => void;
};
export function ConversationHistory({
  state,
  selected,
  connected,
  onSelect,
  onCommand,
  onModalChange,
}: Props) {
  const [managing, setManaging] = useState(false),
    [trash, setTrash] = useState(false);
  const [checked, setChecked] = useState<string[]>([]),
    [collapsed, setCollapsed] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog | null>(null),
    [name, setName] = useState(""),
    [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const dialogRef = useRef<HTMLElement>(null),
    allRef = useRef<HTMLInputElement>(null);
  const groups = state.groups ?? [],
    deleted = state.deletedSessions ?? [];
  const rows = trash ? deleted : state.sessions;
  const runningIds = new Set(
    state.sessions
      .filter((s) => s.runs.some((r) => r.status === "running"))
      .map((s) => s.id),
  );
  const eligible = rows.filter((s) => !runningIds.has(s.id));
  const selectedIds = checked.filter((id) => eligible.some((s) => s.id === id));
  const selectionKey = eligible.map((s) => s.id).join("|");
  const allSelected =
    eligible.length > 0 && selectedIds.length === eligible.length;
  useEffect(
    () =>
      setChecked((previous) =>
        previous.filter((id) => eligible.some((s) => s.id === id)),
      ),
    [selectionKey],
  );
  useEffect(() => {
    if (allRef.current)
      allRef.current.indeterminate = selectedIds.length > 0 && !allSelected;
  }, [selectedIds.length, allSelected]);
  useEffect(() => {
    onModalChange(Boolean(dialog));
    return () => onModalChange(false);
  }, [Boolean(dialog), onModalChange]);
  useFocusTrap(Boolean(dialog), dialogRef, () => {
    if (!busy) closeDialog();
  });
  function closeDialog() {
    setDialog(null);
    setError("");
  }
  function toggle(id: string) {
    setChecked((previous) =>
      previous.includes(id)
        ? previous.filter((x) => x !== id)
        : [...previous, id],
    );
  }
  function open(next: Dialog) {
    setError("");
    setNotice("");
    setName("name" in next ? next.name : "");
    setDestination("");
    setDialog(next);
  }
  function switchTrash(value: boolean) {
    setTrash(value);
    setManaging(value);
    setChecked([]);
    setError("");
    setNotice("");
  }
  async function execute(command: HistoryCommand, message: string) {
    setBusy(true);
    setError("");
    try {
      await onCommand(command);
      setNotice(message);
      setDialog(null);
      setChecked([]);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请重试。");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!dialog) return;
    if (dialog.kind === "create")
      await execute({ action: "createGroup", name: name.trim() }, "分组已创建");
    else if (dialog.kind === "rename")
      await execute(
        { action: "renameGroup", groupId: dialog.groupId, name: name.trim() },
        "分组名称已更新",
      );
    else if (dialog.kind === "dissolve")
      await execute(
        { action: "dissolveGroup", groupId: dialog.groupId },
        "分组已删除，对话已移至未分组",
      );
    else if (dialog.kind === "delete")
      await execute(
        { action: "deleteSessions", ids: dialog.ids },
        `已删除 ${dialog.ids.length} 个对话，可在最近删除中恢复`,
      );
    else if (
      await execute(
        {
          action: "moveSessions",
          ids: dialog.ids,
          groupId: destination || null,
        },
        `已移动 ${dialog.ids.length} 个对话`,
      )
    )
      setCollapsed((previous) => previous.filter((id) => id !== destination));
  }
  function renderRows(items: typeof rows) {
    return items.map((s) => {
      const running = runningIds.has(s.id);
      return managing ? (
        <label
          key={s.id}
          className={`history-row ${selectedIds.includes(s.id) ? "checked" : ""} ${running ? "is-running" : ""}`}
          title={s.title}
        >
          <input
            type="checkbox"
            aria-label={`选择对话：${s.title}`}
            checked={selectedIds.includes(s.id)}
            disabled={busy || running || !connected}
            onChange={() => toggle(s.id)}
          />
          <span className="history-row-title">{s.title}</span>
          {running && <span className="history-running">运行中</span>}
        </label>
      ) : (
        <button
          key={s.id}
          className={`history-item ${selected === s.id ? "selected" : ""}`}
          title={s.title}
          aria-current={selected === s.id ? "page" : undefined}
          onClick={() => onSelect(s.id)}
        >
          <MessageSquare size={14} />
          <span>{s.title}</span>
          {running && (
            <LoaderCircle size={12} className="spin" aria-label="运行中" />
          )}
        </button>
      );
    });
  }
  const title = !dialog
    ? ""
    : dialog.kind === "create"
      ? "新建分组"
      : dialog.kind === "rename"
        ? "重命名分组"
        : dialog.kind === "dissolve"
          ? "删除分组"
          : dialog.kind === "move"
            ? `移动 ${dialog.ids.length} 个对话`
            : `删除 ${dialog.ids.length} 个对话`;
  return (
    <>
      <div className="history-heading">
        <span>{trash ? "最近删除" : "最近的对话"}</span>
        <div>
          {trash ? (
            <button
              className="history-icon"
              aria-label="返回最近对话"
              onClick={() => switchTrash(false)}
            >
              <ArrowLeft size={15} />
            </button>
          ) : (
            <>
              <button
                className="history-icon"
                aria-label="新建分组"
                title="新建分组"
                disabled={!connected || busy}
                onClick={() => open({ kind: "create" })}
              >
                <FolderPlus size={16} />
              </button>
              <button
                className={`history-icon ${managing ? "active" : ""}`}
                aria-label={managing ? "完成批量管理" : "批量管理对话"}
                title={managing ? "完成" : "批量管理"}
                aria-pressed={managing}
                disabled={!connected || busy}
                onClick={() => {
                  setManaging(!managing);
                  setChecked([]);
                  setError("");
                  setNotice("");
                }}
              >
                {managing ? <Check size={16} /> : <CheckSquare size={16} />}
              </button>
            </>
          )}
        </div>
      </div>
      {managing && (
        <div className="history-batch">
          <label className="history-select-all">
            <input
              ref={allRef}
              type="checkbox"
              aria-label="全选可操作的对话"
              checked={allSelected}
              disabled={!connected || busy || !eligible.length}
              onChange={() =>
                setChecked(
                  allSelected ? [] : eligible.slice(0, 500).map((s) => s.id),
                )
              }
            />
            <span>全选</span>
            <small>已选 {selectedIds.length}</small>
          </label>
          <div className="history-actions">
            {trash ? (
              <button
                disabled={!connected || busy || !selectedIds.length}
                onClick={() =>
                  void execute(
                    { action: "restoreSessions", ids: selectedIds },
                    `已恢复 ${selectedIds.length} 个对话`,
                  )
                }
              >
                <RotateCcw size={13} />
                恢复所选
              </button>
            ) : (
              <>
                <button
                  disabled={!connected || busy || !selectedIds.length}
                  onClick={() => open({ kind: "move", ids: selectedIds })}
                >
                  <Folder size={13} />
                  移动到
                </button>
                <button
                  className="danger-text"
                  disabled={!connected || busy || !selectedIds.length}
                  onClick={() => open({ kind: "delete", ids: selectedIds })}
                >
                  <Trash2 size={13} />
                  删除
                </button>
              </>
            )}
          </div>
          {!trash &&
            state.sessions.some((s) =>
              s.runs.some((r) => r.status === "running"),
            ) && <p>运行中的对话暂不可选择</p>}
        </div>
      )}
      {notice && (
        <div className="history-notice" role="status">
          {notice}
        </div>
      )}
      {error && !dialog && (
        <div className="history-error" role="alert">
          {error}
        </div>
      )}
      <div
        className="history"
        aria-label={trash ? "最近删除的对话" : "分组与对话"}
      >
        {trash ? (
          renderRows(deleted)
        ) : (
          <>
            {groups.map((g) => {
              const items = state.sessions.filter((s) => s.groupId === g.id),
                closed = collapsed.includes(g.id);
              return (
                <section
                  className="history-group"
                  key={g.id}
                  aria-label={`分组：${g.name}`}
                >
                  <div className="history-group-heading">
                    <button
                      className="history-group-toggle"
                      aria-expanded={!closed}
                      onClick={() =>
                        setCollapsed((previous) =>
                          closed
                            ? previous.filter((id) => id !== g.id)
                            : [...previous, g.id],
                        )
                      }
                      title={g.name}
                    >
                      {closed ? (
                        <ChevronRight size={13} />
                      ) : (
                        <ChevronDown size={13} />
                      )}
                      <Folder size={14} />
                      <span>{g.name}</span>
                      <small>{items.length}</small>
                    </button>
                    <button
                      className="history-icon"
                      aria-label={`重命名分组：${g.name}`}
                      disabled={!connected || busy}
                      onClick={() =>
                        open({ kind: "rename", groupId: g.id, name: g.name })
                      }
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      className="history-icon"
                      aria-label={`删除分组：${g.name}`}
                      disabled={!connected || busy}
                      onClick={() =>
                        open({ kind: "dissolve", groupId: g.id, name: g.name })
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  {!closed &&
                    (items.length ? (
                      renderRows(items)
                    ) : (
                      <p className="history-group-empty">
                        暂无对话，可通过批量管理移入
                      </p>
                    ))}
                </section>
              );
            })}
            {groups.length > 0 && (
              <div className="history-ungrouped">
                未分组{" "}
                <span>
                  {
                    state.sessions.filter(
                      (s) => !groups.some((g) => g.id === s.groupId),
                    ).length
                  }
                </span>
              </div>
            )}
            {renderRows(
              state.sessions.filter(
                (s) => !groups.some((g) => g.id === s.groupId),
              ),
            )}
          </>
        )}
        {rows.length === 0 && (!groups.length || trash) && (
          <p className="history-empty">
            {trash
              ? "没有已删除的对话"
              : "从新建对话开始，按项目整理你的设计想法。"}
          </p>
        )}
      </div>
      {!trash && (
        <button
          className="history-trash-link"
          onClick={() => switchTrash(true)}
        >
          <Trash2 size={13} />
          最近删除<span>{deleted.length}</span>
        </button>
      )}
      {dialog &&
        createPortal(
          <div
            className="modal-backdrop history-modal-backdrop"
            onClick={() => {
              if (!busy) closeDialog();
            }}
          >
            <section
              ref={dialogRef}
              className="history-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="history-dialog-title"
              aria-describedby="history-dialog-description"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-heading">
                <h2 id="history-dialog-title">{title}</h2>
                <button
                  className="icon-button"
                  aria-label="关闭对话管理弹窗"
                  disabled={busy}
                  onClick={closeDialog}
                >
                  <X size={18} />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy && connected) void confirm();
                }}
              >
                {dialog.kind === "create" || dialog.kind === "rename" ? (
                  <>
                    <p id="history-dialog-description">
                      按项目或主题整理对话，最多 40 个字符。
                    </p>
                    <label className="history-field">
                      分组名称
                      <input
                        aria-label="分组名称"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={40}
                        placeholder="例如：双十一活动"
                        disabled={busy}
                        required
                      />
                    </label>
                  </>
                ) : dialog.kind === "move" ? (
                  <>
                    <p id="history-dialog-description">
                      所选对话将一起移到目标分组。
                    </p>
                    <label className="history-field">
                      目标分组
                      <select
                        value={destination}
                        onChange={(e) => setDestination(e.target.value)}
                        disabled={busy}
                      >
                        <option value="">未分组</option>
                        {groups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : dialog.kind === "dissolve" ? (
                  <p id="history-dialog-description">
                    删除“{dialog.name}
                    ”分组后，其中的对话会移回“未分组”，对话内容保留。
                  </p>
                ) : (
                  <>
                    <p id="history-dialog-description">
                      所选对话将移入“最近删除”，之后可以恢复。此操作不会删除
                      Figma 中的设计图层。
                    </p>
                    <ul className="history-delete-list">
                      {dialog.ids.map((id) => (
                        <li key={id}>
                          {state.sessions.find((s) => s.id === id)?.title ??
                            "对话已变更"}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {error && (
                  <p className="history-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="history-modal-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={closeDialog}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className={`primary-button ${dialog.kind === "delete" || dialog.kind === "dissolve" ? "danger-button" : ""}`}
                    disabled={
                      !connected ||
                      busy ||
                      ((dialog.kind === "create" || dialog.kind === "rename") &&
                        !name.trim())
                    }
                  >
                    {busy ? (
                      <>
                        <LoaderCircle size={14} className="spin" />
                        处理中…
                      </>
                    ) : dialog.kind === "delete" ? (
                      "确认删除"
                    ) : dialog.kind === "dissolve" ? (
                      "删除分组"
                    ) : dialog.kind === "move" ? (
                      "确认移动"
                    ) : (
                      "保存分组"
                    )}
                  </button>
                </div>
              </form>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
