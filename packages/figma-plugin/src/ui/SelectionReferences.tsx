import { Crosshair, Layers, X } from "lucide-react";
import type { SelectionReference } from "../../../shared/src/selection-context";
import { t } from "./i18n";
import "./selection-references.css";

export function SelectionReferences({
  items,
  remove,
  focus,
  disabled = false,
}: {
  items: SelectionReference[];
  remove?: (id: string) => void;
  focus: (reference: SelectionReference) => void;
  disabled?: boolean;
}) {
  if (!items.length) return null;
  return (
    <div className="selection-references" aria-label={t("引用的 Figma 选区")}>
      {items.map((reference) => (
        <div className="selection-reference" key={reference.id}>
          <details>
            <summary>
              <Layers size={13} />
              <span>
                {reference.nodes.length === 1
                  ? reference.nodes[0].name
                  : t("选区 · {0} 个节点", reference.nodes.length)}
              </span>
            </summary>
            <div className="selection-reference-detail">
              <small>
                {reference.fileName} / {reference.pageName}
              </small>
              {reference.preview && (
                <img src={reference.preview} alt={t("选区捕获预览")} />
              )}
              {reference.previewContext && (
                <small>
                  {t("预览包含周边内容；修改范围仍以引用节点为准。")}
                </small>
              )}
              <ul>
                {reference.nodes.map((node) => (
                  <li key={node.id} title={node.path}>
                    {node.name}
                    <small>
                      {node.type} · {Math.round(node.width)} ×{" "}
                      {Math.round(node.height)}
                    </small>
                  </li>
                ))}
              </ul>
              <small>
                {t("发送前会检查节点；切换画布选区不会替换此引用。")}
              </small>
            </div>
          </details>
          <button
            type="button"
            className="icon-button"
            title={t("定位选区")}
            aria-label={t("定位选区：{0}", reference.nodes[0].name)}
            onClick={() => focus(reference)}
          >
            <Crosshair size={13} />
          </button>
          {remove && (
            <button
              type="button"
              className="icon-button"
              disabled={disabled}
              aria-label={t("移除选区：{0}", reference.nodes[0].name)}
              onClick={() => remove(reference.id)}
            >
              <X size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
