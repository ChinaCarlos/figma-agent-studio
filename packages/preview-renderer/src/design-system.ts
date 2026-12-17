import type { CSSProperties } from "react";
import type { DesignNode } from "../../shared/src/index";
import type { Tokens } from "../../shared/src/design-system";
export function nodeStyle(n: DesignNode): CSSProperties {
  const shadow = n.shadow,
    g = n.gradient;
  const alpha = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, "0");
  const ramp =
    g?.stops
      ?.map(
        (s) =>
          s.color +
          alpha((s.opacity ?? 1) * (n.fillOpacity ?? 1)) +
          " " +
          s.position * 100 +
          "%",
      )
      .join(", ") ??
    (g
      ? g.from +
        (n.fillOpacity !== undefined ? alpha(n.fillOpacity) : "") +
        ", " +
        g.to +
        (n.fillOpacity !== undefined ? alpha(n.fillOpacity) : "")
      : "");
  return {
    ...(n.fillOpacity !== undefined && n.fill
      ? { backgroundColor: n.fill + alpha(n.fillOpacity) }
      : {}),
    ...(n.fillOpacity !== undefined && n.color
      ? { color: n.color + alpha(n.fillOpacity) }
      : {}),
    opacity: n.opacity,
    fontFamily: n.fontFamily
      ? '"' + n.fontFamily + '", system-ui, sans-serif'
      : undefined,
    fontWeight: n.fontWeight ?? (n.bold ? 600 : 400),
    lineHeight: n.lineHeight ? n.lineHeight + "px" : undefined,
    letterSpacing: n.letterSpacing,
    textAlign:
      n.align === "JUSTIFIED"
        ? "justify"
        : (n.align?.toLowerCase() as CSSProperties["textAlign"]),
    ...(n.type === "text" && n.verticalAlign && n.verticalAlign !== "TOP"
      ? ({
          display: "flex",
          flexDirection: "column",
          justifyContent: n.verticalAlign === "CENTER" ? "center" : "flex-end",
        } as const)
      : {}),
    ...(n.textFit === "TRUNCATE"
      ? ({
          overflow: "hidden",
          whiteSpace: "nowrap",
          textOverflow: "ellipsis",
        } as const)
      : {}),
    ...(n.corners
      ? { borderRadius: n.corners.map((r) => r + "px").join(" ") }
      : {}),
    ...(shadow
      ? {
          boxShadow:
            (shadow.inset ? "inset " : "") +
            [shadow.x, shadow.y, shadow.blur, shadow.spread ?? 0]
              .map((v) => v + "px")
              .join(" ") +
            " " +
            shadow.color +
            Math.round(shadow.opacity * 255)
              .toString(16)
              .padStart(2, "0"),
        }
      : {}),
    ...(g
      ? {
          backgroundImage:
            g.type === "linear"
              ? "linear-gradient(" + (g.angle ?? 90) + "deg, " + ramp + ")"
              : "radial-gradient(ellipse closest-side, " + ramp + ")",
        }
      : {}),
  };
}
export function applyTokens(t?: Tokens) {
  const style = document.documentElement.style;
  document.body.toggleAttribute("data-design-system", !!t);
  if (!t) return;
  for (const [key, value] of Object.entries(t)) {
    const unit =
      typeof value !== "number" || /Weight|Opacity|columns/.test(key)
        ? ""
        : key === "motionMs"
          ? "ms"
          : "px";
    style.setProperty(
      "--ds-" + key,
      key === "fontFamily"
        ? '"' + value + '", system-ui, sans-serif'
        : String(value) + unit,
    );
  }
}
