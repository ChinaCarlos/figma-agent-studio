import { engineName } from "../../../shared/src/engines";
import { t } from "./i18n";
import { useEffect, useRef, useState } from "react";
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
import { Modal } from "./Modal";
import "./history.css";
import { Select } from "./Select";
type Dialog =
  | {
      kind: "create";
    }
  | {
      kind: "rename";
      groupId: string;
      name: string;
    }
  | {
      kind: "dissolve";
      groupId: string;
      name: string;
    }
  | {
      kind: "move";
      ids: string[];
    }
  | {
      kind: "delete";
      ids: string[];
    };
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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null),
    [name, setName] = useState(""),
    [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const allRef = useRef<HTMLInputElement>(null);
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
  function closeDialog() {
    setDialogOpen(false);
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
    setDialogOpen(true);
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
      setDialogOpen(false);
      setChecked([]);
      if (command.action === "deleteSessions") {
        setManaging(false);
        setTrash(false);
      }
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : t("操作失败，请重试。"));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!dialog || !dialogOpen || busy) return;
    if (dialog.kind === "create")
      await execute(
        { action: "createGroup", name: name.trim() },
        t("分组已创建"),
      );
    else if (dialog.kind === "rename")
      await execute(
        { action: "renameGroup", groupId: dialog.groupId, name: name.trim() },
        t("分组名称已更新"),
      );
    else if (dialog.kind === "dissolve")
      await execute(
        { action: "dissolveGroup", groupId: dialog.groupId },
        t("分组已删除，对话已移至未分组"),
      );
    else if (dialog.kind === "delete")
      await execute(
        { action: "deleteSessions", ids: dialog.ids, confirmed: true },
        "",
      );
    else if (
      await execute(
        {
          action: "moveSessions",
          ids: dialog.ids,
          groupId: destination || null,
        },
        t("已移动 {0} 个对话", dialog.ids.length),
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
            aria-label={t("选择对话：{0}", s.title)}
            checked={selectedIds.includes(s.id)}
            disabled={busy || running || !connected}
            onChange={() => toggle(s.id)}
          />
          <span className="history-row-title">{s.title}</span>
          {running && <span className="history-running">{t("运行中")}</span>}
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
          <small className="history-engine">
            {engineName(s.engine ?? "codex", state.apiAssistants, s.engineName)}
          </small>
          {running && (
            <LoaderCircle size={12} className="spin" aria-label={t("运行中")} />
          )}
        </button>
      );
    });
  }
  const title = !dialog
    ? ""
    : dialog.kind === "create"
      ? t("新建分组")
      : dialog.kind === "rename"
        ? t("重命名分组")
        : dialog.kind === "dissolve"
          ? t("删除分组")
          : dialog.kind === "move"
            ? t("移动 {0} 个对话", dialog.ids.length)
            : t("永久删除 {0} 个对话？", dialog.ids.length);
  return (
    <>
      <div className="history-heading">
        <span>{trash ? t("旧版回收站") : t("最近的对话")}</span>
        <div>
          {trash ? (
            <button
              className="history-icon"
              aria-label={t("返回最近对话")}
              onClick={() => switchTrash(false)}
            >
              <ArrowLeft size={15} />
            </button>
          ) : (
            <>
              <button
                className="history-icon"
                aria-label={t("新建分组")}
                title={t("新建分组")}
                disabled={!connected || busy}
                onClick={() => open({ kind: "create" })}
              >
                <FolderPlus size={16} />
              </button>
              <button
                className={`history-icon ${managing ? "active" : ""}`}
                aria-label={managing ? t("完成批量管理") : t("批量管理对话")}
                title={managing ? t("完成") : t("批量管理")}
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
              aria-label={t("全选可操作的对话")}
              checked={allSelected}
              disabled={!connected || busy || !eligible.length}
              onChange={() =>
                setChecked(
                  allSelected ? [] : eligible.slice(0, 500).map((s) => s.id),
                )
              }
            />
            <span>{t("全选")}</span>
            <small>
              {t("已选 ")}
              {selectedIds.length}
            </small>
          </label>
          {!trash &&
            state.sessions.some((s) =>
              s.runs.some((r) => r.status === "running"),
            ) && <p>{t("运行中的对话暂不可选择")}</p>}
        </div>
      )}
      {notice && (
        <div className="history-notice" role="status">
          {notice}
        </div>
      )}
      {error && !dialogOpen && (
        <div className="history-error" role="alert">
          {error}
        </div>
      )}
      <div
        className="history"
        aria-label={trash ? t("最近删除的对话") : t("分组与对话")}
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
                  aria-label={t("分组：{0}", g.name)}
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
                      aria-label={t("重命名分组：{0}", g.name)}
                      disabled={!connected || busy}
                      onClick={() =>
                        open({ kind: "rename", groupId: g.id, name: g.name })
                      }
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      className="history-icon"
                      aria-label={t("删除分组：{0}", g.name)}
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
                        {t("暂无对话，可通过批量管理移入")}
                      </p>
                    ))}
                </section>
              );
            })}
            {groups.length > 0 && (
              <div className="history-ungrouped">
                {t("未分组")}{" "}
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
              ? t("没有已删除的对话")
              : t("从新建对话开始，按项目整理你的设计想法。")}
          </p>
        )}
      </div>
      {managing && (
        <div className="history-batch-footer" aria-label={t("所选对话操作")}>
          <div className="history-actions">
            {trash ? (
              <>
                <button
                  disabled={!connected || busy || !selectedIds.length}
                  onClick={() =>
                    void execute(
                      { action: "restoreSessions", ids: selectedIds },
                      t("已恢复 {0} 个对话", selectedIds.length),
                    )
                  }
                >
                  <RotateCcw size={13} />
                  {t("恢复所选")}
                </button>
                <button
                  className="danger-button"
                  disabled={!connected || busy || !selectedIds.length}
                  onClick={() => open({ kind: "delete", ids: selectedIds })}
                >
                  <Trash2 size={13} />
                  {t("永久删除")}
                </button>
              </>
            ) : (
              <>
                <button
                  disabled={!connected || busy || !selectedIds.length}
                  onClick={() => open({ kind: "move", ids: selectedIds })}
                >
                  <Folder size={13} />
                  {t("移动到")}
                </button>
                <button
                  className="danger-button"
                  disabled={!connected || busy || !selectedIds.length}
                  onClick={() => open({ kind: "delete", ids: selectedIds })}
                >
                  <Trash2 size={13} />
                  {t("删除所选")}
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {!trash && deleted.length > 0 && (
        <button
          className="history-trash-link"
          onClick={() => switchTrash(true)}
        >
          <Trash2 size={13} />
          {t("旧版回收站")}
          <span>{deleted.length}</span>
        </button>
      )}
      <Modal
        open={dialogOpen}
        onClose={closeDialog}
        onPresenceChange={onModalChange}
        busy={busy}
        className="history-modal"
        labelledBy="history-dialog-title"
        describedBy="history-dialog-description"
      >
        {dialog && (
          <>
            <div className="modal-heading">
              <h2 id="history-dialog-title">{title}</h2>
              <button
                className="icon-button"
                aria-label={t("关闭对话管理弹窗")}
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
                    {t("按项目或主题整理对话，最多 40 个字符。")}
                  </p>
                  <label className="history-field">
                    {t("分组名称")}
                    <input
                      aria-label={t("分组名称")}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={40}
                      placeholder={t("例如：双十一活动")}
                      disabled={busy}
                      required
                    />
                  </label>
                </>
              ) : dialog.kind === "move" ? (
                <>
                  <p id="history-dialog-description">
                    {t("所选对话将一起移到目标分组。")}
                  </p>
                  <label className="history-field">
                    {t("目标分组")}
                    <Select
                      label={t("目标分组")}
                      value={destination || "__ungrouped__"}
                      onChange={(value) =>
                        setDestination(value === "__ungrouped__" ? "" : value)
                      }
                      disabled={busy}
                      options={[
                        {
                          value: "__ungrouped__",
                          label: t("未分组"),
                        },
                        ...groups.map((g) => ({
                          value: g.id,
                          label: g.name,
                        })),
                      ]}
                    />
                  </label>
                </>
              ) : dialog.kind === "dissolve" ? (
                <p id="history-dialog-description">
                  {t("删除“")}
                  {dialog.name}
                  {t("”分组后，其中的对话会移回“未分组”，对话内容保留。")}
                </p>
              ) : (
                <>
                  <p id="history-dialog-description">
                    {t(
                      "将删除所选对话、对应 CLI 的本地会话记录、上传附件和任务文件。此操作无法撤销，不会删除已生成的 Figma 图层或服务商云端数据。",
                    )}
                  </p>
                  <ul className="history-delete-list">
                    {dialog.ids.map((id) => (
                      <li key={id}>
                        {rows.find((s) => s.id === id)?.title ??
                          t("对话已变更")}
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
                  {t("取消")}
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
                      {t("处理中…")}
                    </>
                  ) : dialog.kind === "delete" ? (
                    t("永久删除")
                  ) : dialog.kind === "dissolve" ? (
                    t("删除分组")
                  ) : dialog.kind === "move" ? (
                    t("确认移动")
                  ) : (
                    t("保存分组")
                  )}
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>
    </>
  );
}
