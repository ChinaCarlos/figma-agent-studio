import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { Session, SessionGroup } from "../../shared/src/index.js";
import { historyCommandSchema } from "../../shared/src/history.js";

export class HistoryStore {
  readonly sessions: Session[];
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
        .map(({ id, title, groupId, deletedAt }) => ({
          id,
          title,
          groupId,
          deletedAt,
        })),
    };
  }
  apply(input: unknown, activeSessionId?: string) {
    const command = historyCommandSchema.parse(input);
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
      if (
        command.action === "deleteSessions" &&
        selected.some(
          (s) =>
            s!.id === activeSessionId ||
            s!.runs.some((r) => r.status === "running"),
        )
      )
        throw new Error(
          "选中的对话有任务正在执行，本次未删除任何对话。请先停止任务。",
        );
      for (const s of selected as Session[]) {
        if (command.action === "moveSessions")
          s.groupId = command.groupId ?? undefined;
        if (command.action === "deleteSessions")
          s.deletedAt = new Date().toISOString();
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
