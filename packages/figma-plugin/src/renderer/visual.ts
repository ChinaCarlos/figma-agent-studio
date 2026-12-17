import { styled, type Tokens } from "../../../shared/src/design-system";
import type { DesignNode, Design } from "../../../shared/src/index";

const KEY = "studio.key",
  LAST = "studio.visual";
export const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const fields = {
  position: ["x", "y"],
  size: [
    "width",
    "height",
    "minWidth",
    "maxWidth",
    "sizingX",
    "sizingY",
    "absolute",
  ],
  name: ["name"],
  text: ["text"],
  color: ["fillOpacity", "fill", "color", "gradient", "imageHash", "imageMode"],
  border: ["stroke", "strokeWidth"],
  opacity: ["opacity", "hidden"],
  radius: ["radius", "corners"],
  shadow: ["shadow"],
  path: ["path"],
  font: ["fontFamily", "fontWeight", "bold"],
  fontSize: ["fontSize"],
  lineHeight: ["lineHeight"],
  tracking: ["letterSpacing"],
  alignment: ["align", "verticalAlign"],
  fit: ["textFit"],
  layout: ["layout"],
} as const;
type Field = keyof typeof fields;
const groups = Object.keys(fields) as Field[];
function signature(n: SceneNode, field: Field) {
  switch (field) {
    case "position":
      return [n.x, n.y];
    case "size":
      return [
        n.width,
        n.height,
        "layoutSizingHorizontal" in n ? n.layoutSizingHorizontal : null,
        "layoutSizingVertical" in n ? n.layoutSizingVertical : null,
        "minWidth" in n ? n.minWidth : null,
        "maxWidth" in n ? n.maxWidth : null,
      ];
    case "color":
      return "fills" in n ? n.fills : null;
    case "border":
      return "strokes" in n ? [n.strokes, n.strokeWeight] : null;
    case "radius":
      return "topLeftRadius" in n
        ? [
            n.topLeftRadius,
            n.topRightRadius,
            n.bottomRightRadius,
            n.bottomLeftRadius,
          ]
        : "cornerRadius" in n
          ? n.cornerRadius
          : null;
    case "shadow":
      return "effects" in n ? n.effects : null;
    case "layout":
      return n.type === "FRAME"
        ? [
            n.layoutMode,
            n.itemSpacing,
            n.paddingTop,
            n.paddingRight,
            n.paddingBottom,
            n.paddingLeft,
            n.primaryAxisAlignItems,
            n.counterAxisAlignItems,
            n.layoutWrap,
          ]
        : null;
    case "path":
      return n.type === "VECTOR" ? n.vectorPaths : null;
    case "name":
      return n.name;
    case "opacity":
      return "opacity" in n
        ? n.visible === false
          ? [n.opacity, false]
          : n.opacity
        : null;
  }
  if (n.type !== "TEXT") return null;
  switch (field) {
    case "text":
      return n.characters;
    case "font":
      return n.fontName;
    case "fontSize":
      return n.fontSize;
    case "lineHeight":
      return n.lineHeight;
    case "tracking":
      return n.letterSpacing;
    case "alignment":
      return [n.textAlignHorizontal, n.textAlignVertical];
    case "fit":
      return n.textAutoResize;
  }
}
// Keep a small per-property fingerprint, never a second copy of text or bitmaps.
function fingerprint(node: SceneNode, field: Field) {
  const text = JSON.stringify(signature(node, field)) ?? "mixed";
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash;
}
export function remember(node: SceneNode, changed: Field[]) {
  const prior = JSON.parse(node.getPluginData(LAST) || "{}");
  for (const field of changed) prior[field] = fingerprint(node, field);
  node.setPluginData(LAST, JSON.stringify(prior));
}
export function planNodes(
  root: SectionNode | undefined,
  old: Design | null,
  design: Design,
  tokens?: Tokens,
) {
  const previousTokens: Tokens | undefined =
    JSON.parse(root?.getPluginData("studio.tokens") || "null") ?? undefined;
  const nodes = new Map<string, SceneNode>();
  for (const n of root?.findAll((n) => !!n.getPluginData(KEY)) ?? []) {
    const id = n.getPluginData(KEY);
    if (nodes.has(id)) throw Error("Ambiguous duplicated key " + id);
    nodes.set(id, n);
  }
  const updates = new Map<string, Field[]>(),
    conflicts: string[] = [];
  function checkChanges(
    key: string,
    live: SceneNode | undefined,
    existing: boolean,
    changed: Field[],
  ) {
    if (!changed.length) return;
    if (live && existing) {
      const last = JSON.parse(live.getPluginData(LAST) || "{}");
      for (const field of changed)
        if (
          last[field] !== undefined &&
          last[field] !== fingerprint(live, field)
        )
          conflicts.push(key + ": manual " + field);
    }
    if (live?.locked) conflicts.push(key + ": locked");
    updates.set(key, changed);
  }
  function inspect(
    screen: string,
    list: DesignNode[],
    before: DesignNode[],
    parent: string,
  ) {
    for (const item of before)
      if (!list.some((n) => n.key === item.key))
        conflicts.push(
          screen +
            "/" +
            item.key +
            ": omitted managed layer; send a complete tree",
        );
    for (const raw of list) {
      const key = screen + "/" + raw.key;
      const prior = before.find((n) => n.key === raw.key);
      const live = nodes.get(key);
      if (
        prior &&
        (!live ||
          live.parent?.getPluginData(KEY) !== parent ||
          raw.type !== prior.type)
      )
        conflicts.push(key + ": moved, deleted or changed type");
      if (!prior && live && root?.getPluginData("studio.pending") !== "1")
        conflicts.push(key + ": already exists");
      const next = styled(raw, tokens),
        prev = prior && styled(prior, previousTokens);
      const changed = groups.filter(
        (g) => !prev || fields[g].some((k) => !same(next[k], prev[k])),
      );
      if (raw.imageHash && !figma.getImageByHash(raw.imageHash))
        throw Error("Missing local Figma image " + key);
      checkChanges(key, live, !!prior, changed);
      inspect(screen, raw.children ?? [], prior?.children ?? [], key);
    }
  }
  for (const s of design.screens) {
    const prev = old?.screens.find((x) => x.key === s.key);
    const page = nodes.get(s.key);
    if (prev && (!page || page.parent?.id !== root?.id))
      conflicts.push(s.key + ": missing or moved screen");
    const radius = (screen: Design["screens"][number], t?: Tokens) =>
      screen.radius ??
      (screen.kind === "overlay" ? (t?.dialogRadius ?? 20) : 0);
    const changed: Field[] = [];
    if (!prev || s.title !== prev.title) changed.push("name");
    if (!prev || s.width !== prev.width || s.height !== prev.height)
      changed.push("size");
    if (!prev || s.fill !== prev.fill) changed.push("color");
    if (!prev || radius(s, tokens) !== radius(prev, previousTokens))
      changed.push("radius");
    if (
      !prev ||
      (s.x !== undefined && s.x !== prev.x) ||
      (s.y !== undefined && s.y !== prev.y)
    )
      changed.push("position");
    checkChanges(s.key, page, !!prev, changed);
    inspect(s.key, s.children, prev?.children ?? [], s.key);
  }
  return { updates, conflicts, previousTokens };
}
const weights: Record<string, number> = {
  thin: 100,
  extralight: 200,
  light: 300,
  regular: 400,
  normal: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
  heavy: 900,
};
export function resolveFace(all: Font[], spec: DesignNode, fallback: FontName) {
  const target = spec.fontWeight ?? (spec.bold ? 600 : 400);
  const weight = (f: Font) =>
    weights[f.fontName.style.toLowerCase().replace(/[ -]/g, "")] ?? 400;
  for (const family of [
    spec.fontFamily,
    ...(/[\u3400-\u9fff]/.test(spec.text ?? "")
      ? ["PingFang SC", "Noto Sans SC", "Microsoft YaHei"]
      : []),
    fallback.family,
  ]) {
    if (!family) continue;
    const best = all
      .filter(
        (f) =>
          f.fontName.family === family &&
          !/italic|oblique/i.test(f.fontName.style),
      )
      .sort(
        (a, b) => Math.abs(weight(a) - target) - Math.abs(weight(b) - target),
      )[0];
    if (best) return best.fontName;
  }
  return fallback;
}
export function gradient(
  g: NonNullable<DesignNode["gradient"]>,
  paint: (hex: string) => SolidPaint,
): GradientPaint {
  const theta = ((g.angle ?? 90) * Math.PI) / 180,
    c = Math.sin(theta),
    s = -Math.cos(theta);
  return {
    type: g.type === "linear" ? "GRADIENT_LINEAR" : "GRADIENT_RADIAL",
    gradientTransform: [
      [c, s, (1 - c - s) / 2],
      [-s, c, (1 + s - c) / 2],
    ],
    gradientStops:
      g.stops?.map((stop) => ({
        position: stop.position,
        color: { ...paint(stop.color).color, a: stop.opacity ?? 1 },
      })) ??
      [g.from, g.to].map((v, i) => ({
        position: i,
        color: { ...paint(v).color, a: 1 },
      })),
  };
}
export function layout(node: FrameNode, s: DesignNode) {
  if (!s.layout) {
    node.layoutMode = "NONE";
    return;
  }
  const l = s.layout;
  node.layoutMode = l.axis;
  node.primaryAxisSizingMode = "FIXED";
  node.counterAxisSizingMode = "FIXED";
  node.itemSpacing = l.gap ?? 0;
  node.primaryAxisAlignItems = l.justify ?? "MIN";
  node.counterAxisAlignItems = l.align ?? "MIN";
  if (l.axis === "HORIZONTAL") node.layoutWrap = l.wrap ? "WRAP" : "NO_WRAP";
  const [top, right, bottom, left] = l.padding ?? [0, 0, 0, 0];
  node.paddingTop = top;
  node.paddingRight = right;
  node.paddingBottom = bottom;
  node.paddingLeft = left;
}
