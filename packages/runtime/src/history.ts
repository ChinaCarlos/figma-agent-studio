import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { Session, SessionGroup } from "../../shared/src/index.js";
import { historyCommandSchema } from "../../shared/src/history.js";

export class HistoryStore {
  readonly sessions: Session[];
  readonly deleting = new Set<string>();
  readonly groups: SessionGroup[];
  constructor(private file: string) {
    const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
    // Legacy session arrays migrate on the first successful save.
    if (
      !Array.isArray(data) &&
      (data.version !== 1 ||
        !Array.isArray(data.sessions) ||
        !Array.isArray(data.groups))
    )
      throw new Error("Unsupported conversation history format");
    this.sessions = Array.isArray(data) ? data : data.sessions;
    this.groups = Array.isArray(data) ? [] : data.groups;
  }
  private persist(sessions: Session[], groups: SessionGroup[]) {
    writeFileSync(
      this.file + ".tmp",
      JSON.stringify({ version: 1, sessions, groups }),
      { mode: 0o600 },
    );
    renameSync(this.file + ".tmp", this.file);
  }
  save() {
    this.persist(this.sessions, this.groups);
  }
  view() {
    return {
      sessions: this.sessions.filter((s) => !s.deletedAt),
      groups: this.groups,
      deletedSessions: this.sessions
        .filter((s) => s.deletedAt)
        .map(({ id, title, groupId, deletedAt, engine, engineName }) => ({
          id,
          title,
          groupId,
          deletedAt,
          ...(engine ? { engine } : {}),
          ...(engineName ? { engineName } : {}),
        })),
    };
  }
  async deletePermanently(
    input: unknown,
    activeSessionId: string | undefined,
    removeThread: (threadId: string, session: Session) => Promise<void>,
    removeWorkspace: (sessionId: string) => Promise<void>,
  ) {
    const command = historyCommandSchema.parse(input);
    if (command.action !== "deleteSessions")
      throw new Error("Invalid deletion command");
    const selected = command.ids.map((id) =>
      this.sessions.find((s) => s.id === id),
    );
    if (selected.some((s) => !s))
      throw new Error("部分对话状态已变化，请刷新列表后重试。");
    if (selected.some((s) => this.deleting.has(s!.id)))
      throw new Error("对话正在删除，请等待完成。");
    if (
      selected.some(
        (s) =>
          s!.id === activeSessionId ||
          s!.runs.some((r) => r.status === "running"),
      )
    )
      throw new Error(
        "选中的对话有任务正在执行，本次未删除任何对话。请先停止任务。",
      );
    // Persist intent before remote deletion so interrupted cleanup remains retryable.
    this.persist(
      this.sessions.map((s) =>
        command.ids.includes(s.id) ? { ...s, deletionPending: true } : s,
      ),
      this.groups,
    );
    for (const s of selected as Session[]) {
      s.deletionPending = true;
      this.deleting.add(s.id);
    }
    const failures: string[] = [];
    let count = 0;
    try {
      for (const session of selected as Session[]) {
        try {
          if (
            session.threadId &&
            !session.nativeDeletedAt &&
            !(session.engine === undefined || session.engine === "codex"
              ? session.codexDeletedAt
              : false)
          ) {
            await removeThread(session.threadId, session);
            session.nativeDeletedAt = new Date().toISOString();
            if (!session.engine || session.engine === "codex")
              session.codexDeletedAt = session.nativeDeletedAt;
            this.save();
          }
          await removeWorkspace(session.id);
          this.persist(
            this.sessions.filter((s) => s.id !== session.id),
            this.groups,
          );
          this.sessions.splice(this.sessions.indexOf(session), 1);
          count++;
        } catch (error) {
          failures.push(
            `${session.title}：${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    } finally {
      for (const id of command.ids) this.deleting.delete(id);
    }
    if (failures.length)
      throw new Error(
        `已永久删除 ${count} 个对话，${failures.length} 个未完成，可重新选择后重试。\n${failures.join("\n")}`,
      );
    return this.view();
  }
  apply(input: unknown, activeSessionId?: string) {
    const command = historyCommandSchema.parse(input);
    if (command.action === "deleteSessions")
      throw new Error("永久删除必须通过 Codex 同步清理流程执行。");
    if (
      "ids" in command &&
      command.ids.some(
        (id) =>
          this.deleting.has(id) ||
          this.sessions.find((s) => s.id === id)?.deletionPending,
      )
    )
      throw new Error("对话正在删除或等待完成删除，请先重试删除。");
    const sessions = this.sessions.map((s) => ({ ...s }));
    const groups = this.groups.map((g) => ({ ...g }));
    const group =
      "groupId" in command && command.groupId
        ? groups.find((g) => g.id === command.groupId)
        : undefined;
    if ("groupId" in command && command.groupId && !group)
      throw new Error("分组已不存在，请刷新列表后重试。");
    if (
      "name" in command &&
      groups.some(
        (g) =>
          g.name.toLocaleLowerCase() === command.name.toLocaleLowerCase() &&
          g.id !== group?.id,
      )
    )
      throw new Error("已有同名分组，请换一个名称。");
    if (command.action === "createGroup") {
      if (groups.length >= 50) throw new Error("最多支持 50 个分组。");
      groups.push({
        id: randomUUID(),
        name: command.name,
        createdAt: new Date().toISOString(),
      });
    } else if (command.action === "renameGroup") {
      group!.name = command.name;
    } else if (command.action === "dissolveGroup") {
      groups.splice(groups.indexOf(group!), 1);
      for (const s of sessions)
        if (s.groupId === command.groupId) delete s.groupId;
    } else {
      const selected = command.ids.map((id) =>
        sessions.find((s) => s.id === id),
      );
      if (
        selected.some(
          (s) =>
            !s ||
            (command.action === "restoreSessions"
              ? !s.deletedAt
              : !!s.deletedAt),
        )
      )
        throw new Error("部分对话状态已变化，请刷新列表后重试。");
      for (const s of selected as Session[]) {
        if (command.action === "moveSessions")
          s.groupId = command.groupId ?? undefined;
        if (command.action === "restoreSessions") {
          delete s.deletedAt;
          if (s.groupId && !groups.some((g) => g.id === s.groupId))
            delete s.groupId;
        }
      }
    }
    // Commit before changing live state, preserving objects referenced by active runs.
    this.persist(sessions, groups);
    for (let i = 0; i < sessions.length; i++) {
      this.sessions[i].groupId = sessions[i].groupId;
      this.sessions[i].deletedAt = sessions[i].deletedAt;
    }
    this.groups.splice(0, this.groups.length, ...groups);
    return this.view();
  }
}
