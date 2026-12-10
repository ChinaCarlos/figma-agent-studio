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
  const state = useRef({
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
    if (!connected || !key) return;
    let cancelled = false;
    void queue.current
      .then(async () => {
        const saved = await api(`/api/composer?${key}`);
        if (cancelled) return;
        const { revision, ...value } = saved;
        state.current = {
          key,
          revision,
          queued: JSON.stringify(value),
          loading: false,
          error: undefined,
        };
        restoreRef.current(value);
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
        if (owner.error) throw owner.error;
        const saved = await api(`/api/composer?${owner.key}`, {
          revision: owner.revision,
          draft: value,
        });
        owner.revision = saved.revision;
      })
      .catch((error) => {
        owner.error = error;
        report(error);
      });
  }
  const signature = JSON.stringify(draft);
  useEffect(() => {
    if (readyKey === key) save(current.current);
  }, [signature, readyKey, key]);
  return {
    ready: Boolean(connected && key && readyKey === key),
    async flush(value = current.current) {
      if (!connected || !key || readyKey !== key || state.current.loading)
        throw Error("正在恢复草稿，请稍后再试。");
      save(value);
      await queue.current;
      if (state.current.error) throw state.current.error;
    },
  };
}
