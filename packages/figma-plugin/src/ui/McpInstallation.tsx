import { useEffect, useRef, useState } from "react";
import { Copy, Check, Terminal, X } from "lucide-react";
import {
  ENGINE_NAMES,
  cliEngineIdSchema,
  type EngineId,
  type CliEngineId,
  isCustomEngine,
} from "../../../shared/src/engines";
import {
  installSnippet,
  installationPrompt,
  MCP_NPM_PACKAGE,
  type McpInstallation as Installation,
} from "../../../shared/src/mcp-installation";
import { Select } from "./Select";
import { t } from "./i18n";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText =
    "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0";
  document.body.appendChild(field);
  const focused = document.activeElement as HTMLElement | null;
  try {
    field.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    focused?.focus();
  }
}
export function McpInstallation({
  info,
  defaultEngine,
}: {
  info?: Installation;
  defaultEngine: EngineId;
}) {
  const [client, setClient] = useState<CliEngineId>(
    isCustomEngine(defaultEngine) ? "codex" : defaultEngine,
  );
  const [copied, setCopied] = useState<"config" | "prompt">();
  const [manual, setManual] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const manualField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (manual) {
      manualField.current?.focus();
      manualField.current?.select();
    }
  }, [manual]);
  async function copy(kind: "config" | "prompt") {
    if (!info) return;
    const text =
      kind === "config"
        ? installSnippet(info, client)
        : installationPrompt(info, client);
    if (await copyText(text)) {
      setManual("");
      setCopied(kind);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(undefined), 2200);
    } else {
      setCopied(undefined);
      setManual(text);
    }
  }
  return (
    <section className="mcp-installation" aria-label={t("安装 MCP Server")}>
      <div className="mcp-install-heading">
        <Terminal size={16} />
        <h3>{t("安装 MCP Server")}</h3>
      </div>
      <p>
        {t(
          "插件内的 AI 助手已自动接入。以下说明用于在外部客户端使用这套 Figma MCP。",
        )}
      </p>
      <ol className="mcp-install-steps">
        <li>
          {t(
            "需要 Node.js 22+（含 npm / npx）；首次启动会从 npm 下载 MCP 包。",
          )}
        </li>
        <li>{t("启动本地服务，并在 Figma 中打开本插件。")}</li>
        <li>{t("选择客户端，复制命令或配置，按下方说明安装。")}</li>
        <li>{t("重新打开客户端，在 MCP 工具列表检查 figma_studio。")}</li>
      </ol>
      <label className="settings-preference-row">
        <span>{t("安装到")}</span>
        <Select
          label={t("MCP 客户端")}
          value={client}
          onChange={(value) => {
            setClient(value as CliEngineId);
            setCopied(undefined);
            setManual("");
          }}
          options={cliEngineIdSchema.options.map((id) => ({
            value: id,
            label: ENGINE_NAMES[id],
          }))}
        />
      </label>
      {info ? (
        <>
          <p className="settings-note">
            {client === "cursor"
              ? t("将 JSON 合并到 ~/.cursor/mcp.json，保留已有服务器配置。")
              : t(
                  "在本机终端执行以下安装命令；已有同名服务器时，只更新该条配置。",
                )}
          </p>
          <pre
            className="mcp-install-code"
            tabIndex={0}
            aria-label={t(
              client === "cursor" ? "MCP 配置 JSON" : "MCP 安装命令",
            )}
          >
            {installSnippet(info, client)}
          </pre>
          <div className="mcp-install-actions">
            <button type="button" onClick={() => void copy("config")}>
              {copied === "config" ? <Check size={13} /> : <Copy size={13} />}
              {t(
                copied === "config"
                  ? "已复制"
                  : client === "cursor"
                    ? "复制配置"
                    : "复制安装命令",
              )}
            </button>
            <button type="button" onClick={() => void copy("prompt")}>
              {copied === "prompt" ? <Check size={13} /> : <Copy size={13} />}
              {t(copied === "prompt" ? "已复制" : "复制安装提示词")}
            </button>
          </div>
          <p className="settings-note">
            {t(
              "安装提示词可交给 AI 助手配置 {0}。端口与当前本地服务一致，无需 API Key。",
              MCP_NPM_PACKAGE,
            )}
          </p>
        </>
      ) : (
        <p className="settings-note">
          {t("连接本地服务后显示当前设备的安装命令。")}
        </p>
      )}
      <span className="sr-only" role="status">
        {copied ? t("已复制") : ""}
      </span>
      {manual && (
        <div className="mcp-manual-copy">
          <p role="alert">{t("自动复制不可用，请选中下方内容手动复制。")}</p>
          <textarea
            ref={manualField}
            readOnly
            value={manual}
            aria-label={t("待复制内容")}
          />
          <button
            type="button"
            aria-label={t("关闭复制内容")}
            onClick={() => setManual("")}
          >
            <X size={13} />
          </button>
        </div>
      )}
    </section>
  );
}
