import { t } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { FileText, X, LoaderCircle } from "lucide-react";
import {
  MAX_ATTACHMENTS,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  formatBytes,
} from "../../../shared/src/attachments";
import type { AttachmentUpload } from "../../../shared/src/attachments";
import type { Attachment } from "../../../shared/src/index";
import { createChannelId } from "../../../shared/src/plugin-channel";
export type DraftAttachment = {
  id: string;
  name: string;
  size: number;
  mime: string;
  preview?: string;
  data?: string;
};
export function useAttachments(report: (error: unknown) => void) {
  const [items, setItems] = useState<DraftAttachment[]>([]);
  const current = useRef(items);
  function update(next: DraftAttachment[]) {
    current.current = next;
    setItems(next);
  }
  function remove(id: string) {
    const item = current.current.find((a) => a.id === id);
    if (item?.preview) URL.revokeObjectURL(item.preview);
    update(current.current.filter((a) => a.id !== id));
  }
  function clear() {
    for (const item of current.current)
      if (item.preview) URL.revokeObjectURL(item.preview);
    update([]);
  }
  function restore(uploads: AttachmentUpload[]) {
    clear();
    update(
      uploads.map((item) => ({
        ...item,
        id: createChannelId(),
        size: Math.floor((item.data.length * 3) / 4),
        preview: item.mime.startsWith("image/")
          ? `data:${item.mime};base64,${item.data}`
          : undefined,
      })),
    );
  }
  useEffect(
    () => () => {
      for (const item of current.current)
        if (item.preview) URL.revokeObjectURL(item.preview);
    },
    [],
  );
  async function add(files: File[]) {
    for (const file of files) {
      if (current.current.length >= MAX_ATTACHMENTS) {
        report(new Error(t("每条消息最多添加 8 个附件。")));
        break;
      }
      if (
        !file.size ||
        file.size > MAX_FILE_BYTES ||
        file.size + current.current.reduce((sum, a) => sum + a.size, 0) >
          MAX_TOTAL_BYTES
      ) {
        report(
          new Error(
            t("文件不能为空；单个文件最多 10 MB，每条消息合计最多 25 MB。"),
          ),
        );
        continue;
      }
      if (
        file.type.startsWith("image/") &&
        !["image/png", "image/jpeg", "image/webp"].includes(file.type)
      ) {
        report(new Error(t("图片请使用 PNG、JPEG 或 WebP 格式。")));
        continue;
      }
      const item: DraftAttachment = {
        id: createChannelId(),
        name: file.name,
        size: file.size,
        mime: file.type,
        preview: file.type.startsWith("image/")
          ? URL.createObjectURL(file)
          : undefined,
      };
      update([...current.current, item]);
      try {
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () =>
            reject(new Error(t("无法读取 {0}", file.name)));
          reader.readAsDataURL(file);
        });
        update(
          current.current.map((a) => (a.id === item.id ? { ...a, data } : a)),
        );
      } catch (error) {
        remove(item.id);
        report(error);
      }
    }
  }
  return {
    items,
    add,
    remove,
    clear,
    restore,
    reading: items.some((a) => a.data === undefined),
    uploads: (): AttachmentUpload[] =>
      current.current.map(({ name, mime, data }) => {
        if (data === undefined) throw new Error(t("附件仍在读取中。"));
        return { name, mime, data };
      }),
  };
}
export function DraftAttachments({
  items,
  remove,
  disabled,
}: {
  items: DraftAttachment[];
  remove: (id: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="attachment-list" aria-label={t("待发送附件")}>
      {items.map((item) => (
        <div className="attachment-chip" key={item.id}>
          {item.preview ? (
            <img src={item.preview} alt={item.name} />
          ) : (
            <FileText size={22} />
          )}
          <span>
            <strong>{item.name}</strong>
            <small>
              {formatBytes(item.size)}
              {item.data === undefined ? t(" \u00B7 读取中") : ""}
            </small>
          </span>
          {item.data === undefined && (
            <LoaderCircle className="spin" size={14} />
          )}
          <button
            type="button"
            className="icon-button"
            disabled={disabled}
            aria-label={t("移除附件：{0}", item.name)}
            onClick={() => remove(item.id)}
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
export function MessageAttachments({
  items,
  url,
}: {
  items: Attachment[];
  url: (item: Attachment) => string;
}) {
  return (
    <div className="message-attachments">
      {items.map((a) => (
        <a
          key={a.id}
          href={url(a)}
          target="_blank"
          rel="noreferrer"
          className={`message-attachment ${a.kind}`}
          aria-label={t("查看附件：{0}", a.name)}
        >
          {a.kind === "image" ? (
            <img src={url(a)} alt={a.name} loading="lazy" />
          ) : (
            <FileText size={24} />
          )}
          <span>
            {a.name}
            <small>{formatBytes(a.size)}</small>
          </span>
        </a>
      ))}
    </div>
  );
}
