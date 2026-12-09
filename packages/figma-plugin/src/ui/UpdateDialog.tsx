import { useEffect, useState } from "react";
import { ArrowUpRight, Download, Copy, Check, X } from "lucide-react";
import { Modal } from "./Modal";
import { copyText } from "./clipboard";
import { t, useLocale } from "./i18n";
import {
  pluginDownload,
  releasePage,
  releaseUpdates,
  UPDATE_GUIDE,
  UPDATE_PACKAGE,
  type Release,
} from "../../../shared/src/updates";

export function UpdateDialog({
  release,
  current,
  open,
  busy,
  failed,
  onDismiss,
  onCloseOnce,
  onPresenceChange,
}: {
  release?: Release;
  current: Release["components"];
  open: boolean;
  busy: boolean;
  failed: boolean;
  onDismiss: (action: "later" | "ignore") => void;
  onCloseOnce: () => void;
  onPresenceChange: (present: boolean) => void;
}) {
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  useEffect(() => {
    setCopied(false);
    setCopyFailed(false);
  }, [open, release?.version]);
  if (!release) return null;
  const pending = releaseUpdates(release, current);
  const zip = pluginDownload(release);
  const command = `npm install -g ${UPDATE_PACKAGE}@${release.components.mcp}`;
  const labels = { plugin: t("插件"), runtime: "Runtime", mcp: t("配套 MCP") };
  return (
    <Modal
      open={open}
      busy={busy}
      onClose={() => onDismiss("later")}
      onPresenceChange={onPresenceChange}
      className="update-dialog"
      labelledBy="update-dialog-title"
      describedBy="update-dialog-description"
    >
      <div className="modal-heading">
        <div>
          <span className="update-channel">
            {t(release.channel === "beta" ? "Beta 测试版" : "正式版")}
          </span>
          <h2 id="update-dialog-title">
            {t(
              pending.length ? "发现新版本 {0}" : "版本详情 {0}",
              release.version,
            )}
          </h2>
        </div>
        <button
          type="button"
          className="icon-button"
          disabled={busy}
          aria-label={t("关闭更新提醒")}
          onClick={() => onDismiss("later")}
        >
          <X size={17} />
        </button>
      </div>
      <p id="update-dialog-description" className="settings-note">
        {t("下载后手动更新，重新打开插件生效。不会自动安装或中断当前任务。")}
      </p>
      <div className="update-dialog-body">
        <dl className="update-component-list">
          {(["plugin", "runtime", "mcp"] as const).map((key) => (
            <div key={key}>
              <dt>{labels[key]}</dt>
              <dd>
                {current[key] || "—"}
                {pending.includes(key) && (
                  <>
                    <span aria-hidden="true"> → </span>
                    {release.components[key]}
                  </>
                )}
              </dd>
              <small>{t(pending.includes(key) ? "可更新" : "无需更新")}</small>
            </div>
          ))}
        </dl>
        <h3>{t("本次更新")}</h3>
        <ul className="update-release-notes">
          {(release.notes[locale] ?? release.notes.en).map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
        <div className="update-download-actions">
          {zip ? (
            <a
              className="primary update-download"
              href={zip}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={14} />
              {t("下载插件 ZIP")}
            </a>
          ) : (
            <p className="settings-note">
              {t("此历史版本未提供独立插件 ZIP，请查看更新指引。")}
            </p>
          )}
          {zip && (
            <a
              href={releasePage(release.version)}
              target="_blank"
              rel="noreferrer"
            >
              {t("发布页面与校验文件")}
              <ArrowUpRight size={13} />
            </a>
          )}
        </div>
        <p className="settings-note">
          {t(
            "解压后替换原插件目录中的文件，保持目录路径不变，再关闭并重新打开插件。首次安装需导入 manifest.json。",
          )}
        </p>
        <details className="update-install-help">
          <summary>{t("更新 Runtime / MCP")}</summary>
          <p>{t("Runtime 按更新指引升级。插件 ZIP 不包含本地服务。")}</p>
          <p>
            {t(
              "外部 MCP 使用 npx 时，重启客户端并确认版本；固定版本配置需手动修改。全局安装可使用以下命令：",
            )}
          </p>
          <pre tabIndex={0} aria-label={t("MCP 更新命令")}>
            {command}
          </pre>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyText(command);
              setCopied(ok);
              setCopyFailed(!ok);
            }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {t(copied ? "已复制" : "复制更新命令")}
          </button>
          {copyFailed && (
            <p role="alert">{t("自动复制不可用，请选中下方内容手动复制。")}</p>
          )}
        </details>
        <a
          className="update-guide"
          href={UPDATE_GUIDE}
          target="_blank"
          rel="noreferrer"
        >
          {t("查看更新方式")}
          <ArrowUpRight size={13} />
        </a>
        {failed && (
          <p role="alert" className="update-save-error">
            {t("提醒偏好未保存，请重试；仅关闭本次后，下次打开可能再次提醒。")}
            <button type="button" onClick={onCloseOnce}>
              {t("仅关闭本次")}
            </button>
          </p>
        )}
      </div>
      {zip && (
        <p className="settings-note">
          {t(
            "下载需要在浏览器登录有仓库权限的 GitHub 账号。若显示 404，请先确认登录与访问权限。",
          )}
        </p>
      )}
      <footer className="update-dialog-footer">
        <button
          type="button"
          disabled={busy}
          onClick={() => onDismiss("ignore")}
        >
          {t("忽略此版本")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDismiss("later")}
        >
          {t("稍后提醒（24 小时）")}
        </button>
      </footer>
    </Modal>
  );
}
