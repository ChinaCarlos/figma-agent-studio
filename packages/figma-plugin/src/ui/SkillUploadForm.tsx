import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, FileArchive, LoaderCircle, Upload, X } from "lucide-react";
import { MAX_SKILL_UPLOAD_BYTES } from "../../../shared/src/skills";
import { formatBytes } from "../../../shared/src/attachments";
import { t, serviceText } from "./i18n";

function SkillFormatHelp() {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 16, top: 16 });
  const show = () => {
    clearTimeout(leaveTimer.current);
    setOpen(true);
  };
  const hideSoon = () => {
    leaveTimer.current = setTimeout(() => setOpen(false), 120);
  };
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = trigger.current!.getBoundingClientRect();
      const rect = tip.current!.getBoundingClientRect();
      setPosition({
        left: Math.max(
          12,
          Math.min(
            anchor.right - rect.width,
            window.innerWidth - rect.width - 12,
          ),
        ),
        top: Math.max(
          12,
          Math.min(
            anchor.top - rect.height - 8,
            window.innerHeight - rect.height - 12,
          ),
        ),
      });
    };
    const dismiss = (event: Event) => {
      if (event.type === "keydown" && (event as KeyboardEvent).key !== "Escape")
        return;
      if (
        event.type === "pointerdown" &&
        (trigger.current?.contains(event.target as Node) ||
          tip.current?.contains(event.target as Node))
      )
        return;
      if (event.type === "keydown") {
        event.preventDefault();
        event.stopPropagation();
      }
      setOpen(false);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("keydown", dismiss, true);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      clearTimeout(leaveTimer.current);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("keydown", dismiss, true);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="skill-format-trigger"
        aria-label={t("技能格式说明")}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onMouseEnter={show}
        onMouseLeave={hideSoon}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
      >
        <CircleHelp size={14} />
        {t("格式说明")}
      </button>
      {open &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            className="skill-format-tip"
            style={position}
            onMouseEnter={show}
            onMouseLeave={hideSoon}
          >
            <strong>{t("标准技能包结构")}</strong>
            <pre>
              {
                "my-skill/\n├── SKILL.md\n├── references/  (optional)\n├── assets/      (optional)\n└── scripts/     (optional)"
              }
            </pre>
            <p>
              {t(
                "SKILL.md 必须包含 name、description 和英文指令正文；文件名区分大小写。",
              )}
            </p>
            <pre>
              {
                "---\nname: my-skill\ndescription: When to use this skill.\n---\n# My Skill\nFollow these steps to complete the task."
              }
            </pre>
            <p>
              {t(
                "单文件上传 SKILL.md；配套资源放在同一技能目录并打包为 ZIP，也可包含多个技能目录。引用请使用相对路径。",
              )}
            </p>
            <small>
              {t(
                "上传最多 10 MB；解压后最多 25 MB、1000 个文件和目录。导入不会执行脚本。",
              )}
            </small>
          </div>,
          document.body,
        )}
    </>
  );
}

export function SkillUploadForm({
  connected,
  api,
}: {
  connected: boolean;
  api: (path: string, body?: unknown) => Promise<any>;
}) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  function choose(next?: File) {
    setError("");
    setSuccess(false);
    setFile(undefined);
    if (!next) return;
    if (next.name !== "SKILL.md" && !/\.zip$/i.test(next.name)) {
      setError(t("请选择 SKILL.md 或 ZIP 技能包。"));
      return;
    }
    if (!next.size || next.size > MAX_SKILL_UPLOAD_BYTES) {
      setError(t("技能文件不能为空，上传大小最多 10 MB。"));
      return;
    }
    setFile(next);
  }
  async function upload() {
    if (!file || busy || !connected) return;
    setBusy(true);
    setError("");
    setSuccess(false);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(new Error(t("无法读取 {0}", file.name)));
        reader.readAsDataURL(file);
      });
      await api("/api/skills", { action: "upload", name: file.name, data });
      setFile(undefined);
      setSuccess(true);
    } catch (error) {
      setError(
        serviceText(error instanceof Error ? error.message : String(error)),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="skill-upload-form">
      <div className="skill-upload-heading">
        <span>{t("本地技能文件")}</span>
        <SkillFormatHelp />
      </div>
      <label
        className={`skill-file-picker ${!connected || busy ? "disabled" : ""}`}
      >
        <Upload size={20} aria-hidden="true" />
        <strong>{t("选择 SKILL.md 或 ZIP")}</strong>
        <span>{t("支持包含多个技能及配套资源的 ZIP")}</span>
        <input
          ref={input}
          type="file"
          accept=".md,.zip"
          aria-label={t("选择技能文件")}
          disabled={!connected || busy}
          onChange={(event) => {
            choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      {file && (
        <div className="skill-upload-file">
          <FileArchive size={17} aria-hidden="true" />
          <span>
            <strong>{file.name}</strong>
            <small>{formatBytes(file.size)}</small>
          </span>
          <button
            type="button"
            className="icon-button"
            disabled={busy}
            aria-label={t("取消选择技能文件")}
            onClick={() => choose()}
          >
            <X size={15} />
          </button>
        </div>
      )}
      <button
        type="button"
        className="primary-button"
        disabled={!connected || busy || !file}
        onClick={() => void upload()}
      >
        {busy ? (
          <LoaderCircle size={15} className="skill-spin" />
        ) : (
          <Upload size={15} />
        )}
        {busy ? t("正在导入…") : t("导入技能")}
      </button>
      {busy && (
        <p role="status" className="skills-help">
          {t("正在校验并保存技能文件…")}
        </p>
      )}
      {error && (
        <p role="alert" className="skill-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="skills-help">
          {t("导入成功，已启用；后续任务可按需调用。")}
        </p>
      )}
      <p className="skills-help">
        {t(
          "仅保存在这台电脑，不会上传到 GitHub。卸载会删除导入副本，原始文件不受影响。",
        )}
      </p>
    </div>
  );
}
