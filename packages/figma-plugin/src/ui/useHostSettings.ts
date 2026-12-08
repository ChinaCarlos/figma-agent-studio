import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type {
  PreferencesPatch,
  SettingsSnapshot,
} from "../../../shared/src/settings";
import { SettingsClient } from "./settings-client";
import { t } from "./i18n";

export function useHostSettings(
  snapshot: SettingsSnapshot | undefined,
  connected: boolean,
  api: (path: string, body?: unknown) => Promise<any>,
  report: (error: unknown) => void,
) {
  const current = useRef({ api, report, connected });
  current.current = { api, report, connected };
  const [client] = useState(
    () =>
      new SettingsClient((patch) => {
        if (!current.current.connected)
          throw Error(t("请连接本地服务后再修改设置。"));
        return current.current.api("/api/settings", patch);
      }),
  );
  const view = useSyncExternalStore(client.subscribe, client.getSnapshot);
  useEffect(() => {
    if (snapshot) client.receive(snapshot);
  }, [client, snapshot]);
  function update(patch: PreferencesPatch) {
    if (!current.current.connected || !view.ready) {
      current.current.report(Error(t("请连接本地服务后再修改设置。")));
      return;
    }
    void client
      .update(patch)
      .catch((error) =>
        current.current.report(
          Error(
            t(
              "设置保存失败：{0}",
              error instanceof Error ? error.message : String(error),
            ),
          ),
        ),
      );
  }
  return { ...view, update };
}
