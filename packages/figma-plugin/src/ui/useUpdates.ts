import { useEffect, useRef, useState } from "react";
import type { UpdateState } from "../../../shared/src/updates";

export function useUpdates(
  connected: boolean,
  state: UpdateState | undefined,
  api: (path: string, body?: unknown) => Promise<unknown>,
) {
  const autoChecked = useRef(false);
  const inFlight = useRef(false);
  const request = useRef(api);
  request.current = api;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState(false);
  async function check() {
    if (!connected || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailed(false);
    try {
      return (await request.current("/api/updates/check", {})) as UpdateState;
    } catch {
      setFailed(true);
    } finally {
      setChecked(true);
      inFlight.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (connected && !autoChecked.current) {
      autoChecked.current = true;
      void check();
    }
  }, [connected]);
  return {
    state,
    busy: busy || state?.status === "checking",
    failed,
    checked,
    check,
  };
}
