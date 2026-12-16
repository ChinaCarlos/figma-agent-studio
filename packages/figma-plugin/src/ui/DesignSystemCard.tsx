import React, { useState } from "react";
import { Palette, ChevronDown, Copy, Check } from "lucide-react";
import type { Contract } from "../../../shared/src/design-system";
import { copyText } from "./clipboard";
import { t } from "./i18n";

const names: Record<string, string> = {
  user: "用户指定",
  reference: "设计稿",
  project: "项目规范",
  skill: "Skill",
  inferred: "AI 推断",
  screenshot: "参考截图",
  default: "基础值",
};
const colors = [
  "primary",
  "background",
  "surface",
  "foreground",
  "success",
  "danger",
] as const;
export function DesignSystemCard({ contract: c }: { contract: Contract }) {
  const [copied, setCopied] = useState<boolean>();
  const tokens = c.tokens;
  const direction: Record<string, string> = {
    "Neutral wireframe": "纯原型",
    "Compact workspace": "紧凑工作区",
    "Mobile editorial": "移动端内容页",
    Campaign: "活动页",
    "Responsive web": "响应式网页",
  };
  return (
    <details className="loaded-skills project-tokens">
      <summary>
        <Palette size={13} aria-hidden />
        <span>
          {t("项目设计规范")} · {c.platform.toUpperCase()} · v{c.revision}
        </span>
        <span className="project-swatches">
          {colors.slice(0, 4).map((k) => (
            <i key={k} style={{ background: tokens[k] }} title={tokens[k]} />
          ))}
        </span>
        <ChevronDown size={12} className="loaded-skills-chevron" aria-hidden />
      </summary>
      <section>
        <strong>
          {direction[c.direction] ? t(direction[c.direction]) : c.direction}
        </strong>
        <div>
          {tokens.fontFamily} · {tokens.fontSize}/{tokens.lineHeight}px ·{" "}
          {t("圆角")} {tokens.controlRadius}px
        </div>
        {c.changed.length > 0 && (
          <div>
            {t("本次变更")} · {c.changed.join(", ")}
          </div>
        )}
        {c.conflicts.length > 0 && (
          <div>
            {t("规范差异")} · {c.conflicts.join(", ")}
          </div>
        )}
        <details>
          <summary>
            {t("参数与来源")} ({Object.keys(tokens).length})
          </summary>
          <dl>
            {Object.entries(tokens).map(([key, value]) => {
              const meta = c.origins[key as keyof typeof tokens];
              return (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>
                    {String(value).startsWith("#") && (
                      <i style={{ background: String(value) }} />
                    )}
                    {value}
                  </dd>
                  <dd>
                    {meta && t(names[meta.source])} {meta?.label}{" "}
                    {meta?.sourceVersion?.slice(0, 8)}
                  </dd>
                </div>
              );
            })}
          </dl>
        </details>
        <button
          type="button"
          onClick={async () =>
            setCopied(await copyText(JSON.stringify(c, null, 2)))
          }
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {t(
            copied === undefined
              ? "复制规范 JSON"
              : copied
                ? "已复制"
                : "复制失败，请重试",
          )}
        </button>
      </section>
    </details>
  );
}
