import { useEffect, useRef, useState } from "react";
import type { UpdateState } from "../../../shared/src/updates";

export function useUpdates(
  connected: boolean,
  state: UpdateState | undefined,
  api: (path: string, body?: unknown) => Promise<unknown>,
) {
  const checked = useRef(false);
  const inFlight = useRef(false);
  const request = useRef(api);
  request.current = api;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function check() {
    if (!connected || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await request.current("/api/updates/check", {});
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (connected && !checked.current) {
      checked.current = true;
      void check();
    }
  }, [connected]);
  return { state, busy: busy || state?.status === "checking", failed, check };
}
