import { readAppearance } from "../../../shared/src/readback.js";
import { createHash } from "node:crypto";
import {
  validateDesign,
  type Design,
  type DesignNode,
  type Target,
} from "../../../shared/src/index.js";
import type {
  PreviewSnapshot,
  PreviewSource,
} from "../../../shared/src/preview.js";

type RawNode = {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  characters?: string;
  visible?: boolean;
  opacity?: number;
  children?: RawNode[];
  style?: Record<string, unknown>;
};
type Read = (
  tool: string,
  ids: string[],
  params: Record<string, unknown>,
) => Promise<any>;
const frames = new Set(["FRAME", "INSTANCE", "COMPONENT", "COMPONENT_SET"]);
const stable = (id: string) =>
  "n_" + createHash("sha256").update(id).digest("hex").slice(0, 16);
const color = (paints: unknown) => {
  if (!Array.isArray(paints)) return;
  const solid = paints.find(
    (p) => p.visible !== false && p.opacity !== 0 && p.type === "SOLID",
  );
  if (solid?.color)
    return (
      "#" +
      ["r", "g", "b"]
        .map((k) =>
          Math.round(255 * solid.color[k])
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
};
const title = (node: RawNode) => (node.name.trim() || node.type).slice(0, 120);
const visible = (n: RawNode) => n.visible !== false && n.opacity !== 0;
function pages(node: RawNode): RawNode[] {
  if (!visible(node)) throw Error("Preview source hidden: " + node.id);
  if (frames.has(node.type)) return [node];
  if (node.type !== "SECTION")
    throw Error("Select a Section or Frame for preview: " + node.id);
  const children = (node.children ?? []).filter(visible);
  const screens = children
    .filter((n) => frames.has(n.type) || n.type === "SECTION")
    .flatMap(pages);
  if (!screens.length && children.length) return [node];
  if (!screens.length) throw Error("No visible frames in selected Section");
  return screens;
}
function native(node: RawNode, assets: Map<string, string>): PreviewSnapshot {
  const ids: Record<string, string> = {};
  const key = stable(node.id);
  let count = 0;
  function convert(n: RawNode, depth: number, dx = 0, dy = 0): DesignNode {
    if (n.type === "TRUNCATED" || depth > 10 || ++count > 1200)
      throw Error("Preview selection is too large. Select fewer frames.");
    const id = stable(n.id),
      s = n.style ?? {},
      text = n.type === "TEXT";
    const children = (n.children ?? []).filter(visible);
    const item: DesignNode = {
      key: id,
      name: n.name.slice(0, 160),
      type: text
        ? "text"
        : children.length
          ? "frame"
          : n.type === "ELLIPSE"
            ? "ellipse"
            : "rectangle",
      x: n.x - dx,
      y: n.y - dy,
      width: Math.max(1, n.width),
      height: Math.max(1, n.height),
    };
    ids[key + "/" + id] = n.id;
    const fill = color(s.fills);
    if (text) {
      item.text = n.characters ?? "";
      const font = s.fontName as { family?: string } | undefined;
      if (
        typeof font?.family === "string" &&
        /^[\p{L}\p{N}\p{M} ._-]{1,80}$/u.test(font.family)
      )
        item.fontFamily = font.family;
      const w = s.fontWeight;
      if (typeof w === "number" && w >= 100 && w <= 900)
        item.fontWeight = Math.round(w);
      const line = s.lineHeight as { unit: string; value: number } | undefined;
      if (line?.unit === "PIXELS" && line.value > 0 && line.value <= 512)
        item.lineHeight = line.value;
      const tracking = s.letterSpacing as
        { unit: string; value: number } | undefined;
      if (
        tracking?.unit === "PIXELS" &&
        tracking.value >= -20 &&
        tracking.value <= 100
      )
        item.letterSpacing = tracking.value;
      if (
        s.textAlignHorizontal === "CENTER" ||
        s.textAlignHorizontal === "RIGHT" ||
        s.textAlignHorizontal === "LEFT"
      )
        item.align = s.textAlignHorizontal;
      if (s.textAlignVertical === "CENTER" || s.textAlignVertical === "BOTTOM")
        item.verticalAlign = s.textAlignVertical;
      item.color = fill;
      if (typeof s.fontSize === "number")
        item.fontSize = Math.min(160, Math.max(8, s.fontSize));
      if (typeof s.fontWeight === "number") item.bold = s.fontWeight >= 550;
    } else {
      item.fill = fill;
      if (typeof s.cornerRadius === "number")
        item.radius = Math.min(200, s.cornerRadius);
      if (
        !children.length &&
        (["VECTOR", "LINE", "STAR", "POLYGON", "BOOLEAN_OPERATION"].includes(
          n.type,
        ) ||
          (Array.isArray(s.fills) &&
            s.fills.some((p) => p.visible !== false && p.type !== "SOLID")))
      )
        assets.set(key + "/" + id, n.id);
    }
    const stroke = color(s.strokes);
    if (stroke) {
      item.stroke = stroke;
      item.strokeWidth = Math.min(
        20,
        Math.max(0.5, Number(s.strokeWeight) || 1),
      );
    }
    readAppearance(item, { ...s, opacity: n.opacity });
    // Group coordinates in Figma are relative to the group's containing frame.
    if (children.length)
      item.children = children.map((v) =>
        convert(
          v,
          depth + 1,
          n.type === "GROUP" ? n.x : 0,
          n.type === "GROUP" ? n.y : 0,
        ),
      );
    return item;
  }
  const children = (node.children ?? [])
    .filter(visible)
    .map((n) => convert(n, 1));
  if (!children.length)
    throw Error("No visible layers in selected Frame: " + node.id);
  const screen = {
    key,
    title: title(node),
    width: node.width,
    height: node.height,
    fill: color(node.style?.fills),
    kind:
      /弹窗|对话框|浮层|modal|dialog|overlay/i.test(node.name) ||
      (children.length === 1 && /_panel$/i.test(children[0].name ?? ""))
        ? "overlay"
        : "page",
    children,
  };
  return {
    design: validateDesign({ title: title(node), screens: [screen] }, 420000),
    ids,
  };
}

export async function selectionSnapshot(
  target: Target,
  pins: string[],
  read: Read,
  previous?: PreviewSource,
): Promise<PreviewSnapshot> {
  if (!pins.length || pins.length > 128)
    throw Error("Select a Section or Frame for preview");
  if (
    previous &&
    (previous.fileKey !== target.fileKey || previous.pageId !== target.pageId)
  )
    throw Error(
      "Preview source page changed. Return to the original file and page.",
    );
  const managed: Record<string, PreviewSnapshot | null> =
    target.previewSelectionVersion === 1
      ? await read("studio.preview-source", pins, {})
      : {};
  const rest = pins.filter((id) => !Object.hasOwn(managed, id));
  const raw: RawNode[] = rest.length
    ? (await read("get_node", rest, { depth: 12, includeStyles: true })).nodes
    : [];
  const parts: { id: string; snapshot: PreviewSnapshot }[] = [];
  const assets = new Map<string, string>();
  const seen = new Set<string>();
  for (const id of pins) {
    if (Object.hasOwn(managed, id)) {
      const snapshot = managed[id];
      if (!snapshot) continue; // Included in a sibling or parent snapshot.
      const fingerprint = Object.values(snapshot.ids ?? {})[0];
      if (fingerprint && seen.has(fingerprint)) continue;
      for (const value of Object.values(snapshot.ids ?? {})) seen.add(value);
      parts.push({ id, snapshot });
      continue;
    }
    const root = raw.find((n) => n.id === id);
    if (!root) throw Error("Preview source missing: " + id);
    for (const page of pages(root)) {
      if (seen.has(page.id)) continue;
      seen.add(page.id);
      parts.push({ id: page.id, snapshot: native(page, assets) });
    }
  }
  const screens: Design["screens"] = [],
    flows: Design["flows"] = [],
    ids: Record<string, string> = {};
  const used = new Set<string>();
  for (const { id, snapshot } of parts) {
    const rename = new Map<string, string>();
    for (const s of snapshot.design.screens) {
      const key = used.has(s.key) ? stable(id + "/" + s.key) : s.key;
      used.add(key);
      rename.set(s.key, key);
      screens.push({ ...s, key });
    }
    for (const f of snapshot.design.flows)
      flows.push({
        ...f,
        key: stable(id + "/" + f.key),
        from: { ...f.from, screen: rename.get(f.from.screen)! },
        to: { ...f.to, screen: rename.get(f.to.screen)! },
      });
    for (const [k, value] of Object.entries(snapshot.ids ?? {})) {
      const [screen, node] = k.split("/");
      ids[rename.get(screen) + "/" + node] = value;
    }
  }
  if (!screens.length) throw Error("No visible frames in selected Section");
  if (screens.length > 1)
    for (const s of screens)
      if (
        s.children.length === 1 &&
        /_panel$/i.test(s.children[0].key) &&
        s.width < screens[0].width
      )
        s.kind = "overlay";
  if (screens.every((s) => s.kind === "overlay")) screens[0].kind = "page";
  const label =
    parts.length === 1
      ? parts[0].snapshot.design.title
      : raw.length === 1 && rest.length === pins.length
        ? title(raw[0])
        : screens[0].title + " +" + (screens.length - 1);
  const design = validateDesign(
    { title: label.slice(0, 120), screens, flows },
    420000,
  );
  for (const screen of design.screens) {
    function visit(n: DesignNode) {
      if (n.imageHash) {
        const key = screen.key + "/" + n.key;
        if (ids[key]) assets.set(key, ids[key]);
      }
      n.children?.forEach(visit);
    }
    screen.children.forEach(visit);
  }
  const images = await captureImages(assets, read);
  return {
    design,
    ids,
    images,
    source: {
      kind: rest.length
        ? rest.length === pins.length
          ? "native"
          : "mixed"
        : "studio",
      title: design.title,
      nodeIds: pins,
      fileKey: target.fileKey,
      pageId: target.pageId,
    },
  };
}
export async function captureImages(
  assets: Map<string, string>,
  read: Parameters<typeof selectionSnapshot>[2],
) {
  const images: Record<string, string> = {};
  let total = 0;
  // Only capture small visual assets. Keep all interactive regions as live elements.
  const entries = [...assets];
  if (entries.length > 100)
    throw Error("Preview selection is too large. Select fewer frames.");
  for (let i = 0; i < entries.length; i += 8) {
    const batch = entries.slice(i, i + 8);
    const { images: result } = await read(
      "get_screenshot",
      batch.map(([, id]) => id),
      { format: "PNG", scale: 1, clip: true },
    );
    for (const [key, id] of batch) {
      const bytes = result.find(
        (r: { nodeId: string }) => r.nodeId === id,
      )?.data;
      if (!bytes) throw Error("Preview asset missing: " + id);
      total += bytes.length;
      if (total > 4000000)
        throw Error("Preview assets exceed 4 MB. Select fewer frames.");
      images[key] =
        "data:image/png;base64," + Buffer.from(bytes).toString("base64");
    }
  }
  return images;
}
