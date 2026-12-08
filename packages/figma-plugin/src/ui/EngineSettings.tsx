import { useEffect, useState } from "react";
import { RefreshCw, Terminal } from "lucide-react";
import {
  ENGINE_NAMES,
  cliEngineIdSchema,
  type CliEngineId,
  type EngineId,
  type EngineStatus,
  type EngineSettings,
} from "../../../shared/src/engines";
import { ApiAssistants } from "./ApiAssistants";
import type { ApiAssistant } from "../../../shared/src/api-assistants";
import { Select } from "./Select";
import { t, serviceText } from "./i18n";

const commands: Record<CliEngineId, string> = {
  codex: "codex login",
  "claude-code": "claude auth login",
  cursor: "cursor-agent login",
};
const docs: Record<CliEngineId, string> = {
  codex: "https://developers.openai.com/codex/cli",
  "claude-code": "https://code.claude.com/docs/en/setup",
  cursor: "https://cursor.com/docs/cli/installation",
};
export function EngineSettingsPanel({
  statuses,
  profiles,
  settings,
  defaultEngine,
  busy,
  connected,
  onDefault,
  api,
  onUpdate,
}: {
  statuses: EngineStatus[];
  profiles: ApiAssistant[];
  settings: EngineSettings;
  defaultEngine: EngineId;
  busy: boolean;
  connected: boolean;
  onDefault: (id: EngineId) => void;
  api: (path: string, body?: any) => Promise<any>;
  onUpdate: (data: any) => void;
}) {
  const [paths, setPaths] = useState(settings.binaries);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setPaths(settings.binaries), [settings]);
  async function update(save: boolean) {
    setWorking(true);
    setError("");
    try {
      onUpdate(
        await api(
          save ? "/api/engines" : "/api/diagnostics",
          save ? { binaries: paths } : {},
        ),
      );
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <div className="settings-intro">
        <span className="settings-symbol">
          <Terminal size={21} />
        </span>
        <div>
          <h3>{t("AI 助手")}</h3>
          <p>{t("使用本地 CLI，或添加你自己的 API 助手。")}</p>
        </div>
      </div>
      <label className="settings-preference-row">
        <span>{t("新对话默认助手")}</span>
        <Select
          label={t("新对话默认助手")}
          value={defaultEngine}
          disabled={busy}
          onChange={(id) => onDefault(id as EngineId)}
          options={[
            ...cliEngineIdSchema.options.map((id) => ({
              value: id,
              label: ENGINE_NAMES[id],
            })),
            ...profiles.map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
      </label>
      <ApiAssistants
        profiles={profiles}
        busy={busy}
        connected={connected}
        api={api}
        onUpdate={onUpdate}
      />
      <div className="engine-list">
        {cliEngineIdSchema.options.map((id) => {
          const status = statuses.find((s) => s.id === id);
          const ready =
            connected &&
            status?.status === "available" &&
            status.auth !== "required" &&
            !status.message;
          const label = !connected
            ? t("等待服务检测")
            : status?.status === "missing"
              ? t("未安装")
              : status?.auth === "required"
                ? t("需要登录")
                : status?.message
                  ? t("模型检查失败")
                  : status?.status === "error"
                    ? t("启动检查失败")
                    : ready
                      ? t("可启动")
                      : t("检测中");
          return (
            <div className="engine-card" key={id}>
              <div className="engine-card-heading">
                <strong>{ENGINE_NAMES[id]}</strong>
                <span className={ready ? "engine-ok" : "engine-error"}>
                  {label}
                </span>
              </div>
              {status?.version && <small>{status.version}</small>}
              {status?.message && (
                <p className="settings-error">{serviceText(status.message)}</p>
              )}
              <div className="engine-help">
                <a href={docs[id]} target="_blank" rel="noreferrer">
                  {t("安装说明")}
                </a>
                <code>{commands[id]}</code>
              </div>
            </div>
          );
        })}
      </div>
      <p className="settings-note">
        {t(
          "可启动仅表示 CLI 可执行；模型和工具是否可用，以实际调用为准。登录请在本机终端完成。",
        )}
      </p>
      <details className="engine-paths">
        <summary>{t("高级：CLI 可执行文件路径")}</summary>
        <p className="settings-note">
          {t("留空自动查找；填写可执行文件路径，不附加命令参数。")}
        </p>
        {cliEngineIdSchema.options.map((id) => (
          <label key={id}>
            {ENGINE_NAMES[id]}
            <input
              aria-label={t("{0} 可执行文件路径", ENGINE_NAMES[id])}
              value={paths[id] ?? ""}
              placeholder={statusPath(statuses, id)}
              disabled={busy || working}
              onChange={(e) => setPaths({ ...paths, [id]: e.target.value })}
            />
          </label>
        ))}
        <button
          className="primary-button"
          disabled={!connected || busy || working}
          onClick={() => void update(true)}
        >
          {t("保存并检测")}
        </button>
      </details>
      <div className="settings-foot">
        <button
          disabled={!connected || working || busy}
          onClick={() => void update(false)}
        >
          <RefreshCw size={14} className={working ? "spin" : undefined} />
          {t("重新检测")}
        </button>
      </div>
      {error && (
        <p className="settings-error" role="alert">
          {serviceText(error)}
        </p>
      )}
    </>
  );
}
function statusPath(statuses: EngineStatus[], id: CliEngineId) {
  return (
    statuses.find((s) => s.id === id)?.binary ??
    (id === "claude-code"
      ? "claude"
      : id === "cursor"
        ? "cursor-agent"
        : "codex")
  );
}
