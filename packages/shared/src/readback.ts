import type { DesignNode } from "./index.js";

type RGB = { r: number; g: number; b: number; a?: number };
type Paint = {
  type: string;
  visible?: boolean;
  opacity?: number;
  color?: RGB;
  imageHash?: string;
  scaleMode?: string;
  gradientStops?: { position: number; color: RGB }[];
  gradientTransform?: number[][];
};
type Effect = {
  visible?: boolean;
  type: string;
  offset?: { x: number; y: number };
  radius: number;
  spread?: number;
  color?: RGB;
};
const clamp = (v: number, max: number, min = 0) =>
  Math.min(max, Math.max(min, v));
export const rgbHex = (v: RGB) =>
  "#" +
  [v.r, v.g, v.b]
    .map((x) =>
      Math.round(clamp(x, 1) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
type Appearance = {
  visible?: boolean;
  opacity?: number;
  fills?: unknown;
  strokes?: unknown;
  strokeWeight?: unknown;
  effects?: unknown;
  cornerRadius?: unknown;
  topLeftRadius?: number;
  topRightRadius?: number;
  bottomRightRadius?: number;
  bottomLeftRadius?: number;
};
export function readAppearance(n: DesignNode, s: Appearance) {
  if (typeof s.visible === "boolean") {
    if (!s.visible) n.hidden = true;
    else delete n.hidden;
  }
  if (typeof s.opacity === "number") {
    if (s.opacity === 1) delete n.opacity;
    else n.opacity = s.opacity;
  }
  if (Array.isArray(s.fills)) {
    const p = (s.fills as Paint[]).find(
      (p) => p.visible !== false && p.opacity !== 0,
    );
    delete n.fill;
    delete n.color;
    delete n.gradient;
    delete n.imageHash;
    delete n.imageMode;
    delete n.fillOpacity;
    if (p?.opacity !== undefined && p.opacity < 1) n.fillOpacity = p.opacity;
    if (p?.type === "SOLID" && p.color)
      n[n.type === "text" ? "color" : "fill"] = rgbHex(p.color);
    if (
      p?.type === "IMAGE" &&
      p.imageHash &&
      /^[\da-f]{40}$/i.test(p.imageHash)
    ) {
      n.imageHash = p.imageHash;
      n.imageMode = p.scaleMode === "FIT" ? "FIT" : "FILL";
    }
    if (
      p?.gradientStops?.length &&
      ["GRADIENT_LINEAR", "GRADIENT_RADIAL"].includes(p.type)
    ) {
      const stops = p.gradientStops.map(({ color, position }) => ({
        color: rgbHex(color),
        opacity: color.a ?? 1,
        position,
      }));
      const [a, b] = p.gradientTransform?.[0] ?? [1, 0];
      const angle =
        (Math.round((Math.atan2(a, -b) * 180000) / Math.PI) / 1000 + 360) % 360;
      n.gradient = {
        type: p.type === "GRADIENT_LINEAR" ? "linear" : "radial",
        from: stops[0].color,
        to: stops[stops.length - 1].color,
        angle,
        ...(stops.length !== 2 ||
        stops[0].position !== 0 ||
        stops[1].position !== 1 ||
        stops.some((v) => v.opacity < 1)
          ? { stops }
          : {}),
      };
    }
  }
  if (Array.isArray(s.strokes)) {
    delete n.stroke;
    delete n.strokeWidth;
    const p = (s.strokes as Paint[]).find(
      (p) => p.visible !== false && p.type === "SOLID" && p.opacity !== 0,
    );
    if (p?.color) {
      n.stroke = rgbHex(p.color);
      if (typeof s.strokeWeight === "number")
        n.strokeWidth = clamp(s.strokeWeight, 20, 0.5);
    }
  }
  if (Array.isArray(s.effects)) {
    delete n.shadow;
    const sh = (s.effects as Effect[]).find(
      (e) =>
        e.visible !== false &&
        (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW"),
    );
    if (sh?.color && sh.offset)
      n.shadow = {
        x: clamp(sh.offset.x, 500, -500),
        y: clamp(sh.offset.y, 500, -500),
        color: rgbHex(sh.color),
        opacity: sh.color.a ?? 1,
        blur: clamp(sh.radius, 500),
        spread: clamp(sh.spread ?? 0, 500, -500),
        ...(sh.type === "INNER_SHADOW" ? { inset: true } : {}),
      };
  }
  if (typeof s.cornerRadius === "number") {
    delete n.corners;
    n.radius = clamp(s.cornerRadius, 200);
  } else if (typeof s.topLeftRadius === "number") {
    delete n.radius;
    n.corners = [
      s.topLeftRadius,
      s.topRightRadius,
      s.bottomRightRadius,
      s.bottomLeftRadius,
    ].map((x) => clamp(x ?? 0, 200));
  }
}
