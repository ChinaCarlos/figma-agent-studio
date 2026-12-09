import { useEffect, useRef, useState } from "react";
import { PRODUCT_VERSION } from "../../../shared/src/product";
import {
  releaseUpdates,
  shouldNotify,
  type Release,
  type UpdateState,
} from "../../../shared/src/updates";

export function useUpdateNotice(
  state: UpdateState | undefined,
  enabled: boolean,
  api: (path: string, body?: unknown) => Promise<unknown>,
  automatic = true,
) {
  const [release, setRelease] = useState<Release>();
  const [requested, setRequested] = useState<Release>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const seen = useRef(new Set<string>());
  const saving = useRef(false);
  const request = useRef(api);
  request.current = api;
  useEffect(() => {
    if (!enabled || open) return;
    const candidate = requested ?? state?.cache?.history[0];
    if (!candidate) return;
    if (
      !requested &&
      (!automatic ||
        state?.status !== "ready" ||
        seen.current.has(candidate.version) ||
        !shouldNotify(candidate, state.notice) ||
        !releaseUpdates(candidate, {
          plugin: PRODUCT_VERSION,
          ...state.current,
        }).length)
    )
      return;
    seen.current.add(candidate.version);
    setRelease(candidate);
    setRequested(undefined);
    setOpen(true);
    setFailed(false);
    setBusy(true);
    saving.current = true;
    // Persist at display time as well, so reopening the plugin does not nag.
    void request
      .current("/api/updates/notice", {
        version: candidate.version,
        action: "shown",
      })
      .catch(() => setFailed(true))
      .finally(() => {
        saving.current = false;
        setBusy(false);
      });
  }, [enabled, open, requested, state, automatic]);
  async function dismiss(action: "later" | "ignore") {
    if (!release || saving.current) return;
    saving.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await request.current("/api/updates/notice", {
        version: release.version,
        action,
      });
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return {
    release,
    open,
    busy,
    failed,
    show: setRequested,
    dismiss,
    closeOnce: () => setOpen(false),
  };
}
