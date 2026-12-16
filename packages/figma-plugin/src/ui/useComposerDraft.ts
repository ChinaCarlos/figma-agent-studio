import { useEffect, useRef, useState } from "react";
import type { AttachmentUpload } from "../../../shared/src/attachments";
import type { SelectionReference } from "../../../shared/src/selection-context";

export type ComposerDraft = {
  sessionId: string | null;
  prompt: string;
  references: SelectionReference[];
  attachments: AttachmentUpload[];
};
export function useComposerDraft(
  context: { fileKey: string; pageId: string } | undefined,
  connected: boolean,
  draft: ComposerDraft,
  restore: (draft: ComposerDraft) => void,
  api: (path: string, data?: unknown) => Promise<any>,
  report: (error: unknown) => void,
) {
  const key = context
    ? new URLSearchParams({
        fileKey: context.fileKey,
        pageId: context.pageId,
      }).toString()
    : "";
  const [readyKey, setReadyKey] = useState("");
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const current = useRef(draft);
  current.current = draft;
  const [conflict, setConflict] = useState(false);
  const state = useRef({
    persisted: "",
    remote: undefined as (ComposerDraft & { revision: number }) | undefined,
    key: "",
    revision: 0,
    queued: "",
    loading: true,
    error: undefined as unknown,
  });
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    state.current.loading = true;
    setReadyKey("");
    setConflict(false);
    if (!connected || !key) return;
    let cancelled = false;
    void queue.current
      .then(async () => {
        const saved = await api(`/api/composer?${key}`);
        if (cancelled) return;
        const { revision, ...value } = saved;
        const previous = state.current;
        // A short disconnect must not discard the unsent side of a conflict.
        const serialized = JSON.stringify(value);
        const pending =
          previous.key === key &&
          Boolean(previous.remote || previous.error) &&
          JSON.stringify(current.current) !== serialized;
        const choose =
          pending &&
          previous.persisted !== serialized &&
          Boolean(
            value.prompt || value.references.length || value.attachments.length,
          );
        state.current = {
          key,
          revision,
          queued: serialized,
          persisted: serialized,
          remote: choose ? saved : undefined,
          loading: false,
          error: undefined,
        };
        setConflict(choose);
        if (!pending) restoreRef.current(value);
        setReadyKey(key);
      })
      .catch(report);
    return () => {
      cancelled = true;
    };
  }, [key, connected]);
  function save(value: ComposerDraft) {
    const owner = state.current;
    if (!key || readyKey !== key || owner.key !== key || owner.loading) return;
    const serialized = JSON.stringify(value);
    if (serialized === owner.queued) return;
    owner.queued = serialized;
    queue.current = queue.current
      .then(async () => {
        if (owner.remote) return;
        const write = () =>
          api("/api/composer?" + owner.key, {
            revision: owner.revision,
            draft: value,
          });
        owner.error = undefined;
        try {
          const saved = await write();
          owner.revision = saved.revision;
        } catch (error) {
          if (!(error instanceof Error) || error.message !== "DRAFT_CONFLICT")
            throw error;
          const latest = await api("/api/composer?" + owner.key);
          const { revision, ...remote } = latest;
          const server = JSON.stringify(remote);
          owner.revision = revision;
          if (server !== serialized) {
            // Never overwrite another window's unsent text, files or selections automatically.
            const empty =
              !remote.prompt &&
              !remote.attachments.length &&
              !remote.references.length;
            if (server === owner.persisted || empty) {
              const retry = await write();
              owner.revision = retry.revision;
            } else {
              owner.remote = latest;
              if (owner === state.current) setConflict(true);
              return;
            }
          }
        }
        owner.persisted = serialized;
      })
      .catch((error) => {
        owner.error = error;
        if (owner.queued === serialized) owner.queued = "";
        report(error);
      });
  }
  async function resolveConflict(keepLocal: boolean) {
    await queue.current;
    const owner = state.current;
    if (owner.key !== key || !owner.remote || owner.loading) return;
    const { revision, ...remote } = owner.remote;
    owner.revision = revision;
    owner.remote = undefined;
    owner.error = undefined;
    owner.persisted = owner.queued = JSON.stringify(remote);
    setConflict(false);
    if (keepLocal) save(current.current);
    else restoreRef.current(remote);
  }
  const signature = JSON.stringify(draft);
  useEffect(() => {
    if (readyKey === key) save(current.current);
  }, [signature, readyKey, key]);
  return {
    conflict,
    resolveConflict,
    ready: Boolean(connected && key && readyKey === key),
    async flush(value = current.current) {
      if (!connected || !key || readyKey !== key || state.current.loading)
        throw Error("正在恢复草稿，请稍后再试。");
      save(value);
      await queue.current;
      if (state.current.remote) throw Error("请先选择要保留的草稿。");
      if (state.current.key !== key || state.current.loading)
        throw Error("正在恢复草稿，请稍后再试。");
      if (state.current.error) throw state.current.error;
    },
  };
}
