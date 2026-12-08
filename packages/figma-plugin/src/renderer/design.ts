import { routeFlows } from "../../../shared/src/flow-routing";
import {
  designSchema,
  mergeDesign,
  validateDesign,
  type Design,
  type DesignNode,
} from "../../../shared/src/index";

const OWNER = "studio.designId",
  KEY = "studio.key",
  SPEC = "studio.spec";
const cancelled = new Set<string>();
export function cancelRun(id: string) {
  cancelled.add(id);
}
function check(id?: string) {
  if (id && cancelled.has(id))
    throw new Error("Task cancelled; applied layers are retained.");
}
function paint(hex: string): SolidPaint {
  return {
    type: "SOLID",
    color: {
      r: parseInt(hex.slice(1, 3), 16) / 255,
      g: parseInt(hex.slice(3, 5), 16) / 255,
      b: parseInt(hex.slice(5, 7), 16) / 255,
    },
  };
}
function rootFor(designId: string) {
  return figma.currentPage.children.find(
    (n) => n.type === "SECTION" && n.getPluginData(OWNER) === designId,
  ) as SectionNode | undefined;
}
function readSpec(root: SectionNode | undefined): Design | null {
  const text = root?.getPluginData(SPEC);
  return text ? JSON.parse(text) : null;
}
export function readDesign(designId: string) {
  const root = rootFor(designId);
  return {
    design: readSpec(root),
    rootId: root?.id,
    incomplete: root?.getPluginData("studio.pending") === "1",
    nodes: root
      ? root
          .findAll((n) => Boolean(n.getPluginData(KEY)))
          .slice(0, 1400)
          .map((n) => ({
            key: n.getPluginData(KEY),
            id: n.id,
            name: n.name,
            type: n.type,
            x: n.x,
            y: n.y,
            width: n.width,
            height: n.height,
            locked: n.locked,
          }))
      : [],
  };
}
async function fonts() {
  const all = await figma.listAvailableFontsAsync();
  const regular =
    all.find(
      (f) => f.fontName.family === "Inter" && f.fontName.style === "Regular",
    ) ??
    all.find((f) => f.fontName.style === "Regular") ??
    all[0];
  if (!regular) throw new Error("No available fonts");
  const bold =
    all.find(
      (f) =>
        f.fontName.family === regular.fontName.family &&
        ["Semi Bold", "SemiBold", "Bold"].includes(f.fontName.style),
    ) ?? regular;
  await Promise.all([
    figma.loadFontAsync(regular.fontName),
    figma.loadFontAsync(bold.fontName),
  ]);
  return { regular: regular.fontName, bold: bold.fontName };
}
function kind(type: DesignNode["type"]) {
  return type === "text"
    ? "TEXT"
    : type === "frame"
      ? "FRAME"
      : type === "vector"
        ? "VECTOR"
        : type === "ellipse"
          ? "ELLIPSE"
          : "RECTANGLE";
}
async function renderNodes(
  parent: FrameNode,
  nodes: DesignNode[],
  prefix: string,
  font: Awaited<ReturnType<typeof fonts>>,
  runId?: string,
) {
  const wanted = new Set(nodes.map((n) => `${prefix}/${n.key}`));
  for (const child of [...parent.children])
    if (child.getPluginData(KEY) && !wanted.has(child.getPluginData(KEY)))
      child.remove();
  for (const [index, spec] of nodes.entries()) {
    check(runId);
    const nodeKey = `${prefix}/${spec.key}`;
    let node = parent.children.find((n) => n.getPluginData(KEY) === nodeKey);
    if (node && node.type !== kind(spec.type)) {
      node.remove();
      node = undefined;
    }
    if (!node) {
      node =
        spec.type === "text"
          ? figma.createText()
          : spec.type === "frame"
            ? figma.createFrame()
            : spec.type === "vector"
              ? figma.createVector()
              : spec.type === "ellipse"
                ? figma.createEllipse()
                : figma.createRectangle();
      parent.appendChild(node);
      node.setPluginData(KEY, nodeKey);
    }
    node.name = spec.name ?? spec.text?.slice(0, 30) ?? spec.key;
    if (node.type === "VECTOR") {
      node.vectorPaths = [{ windingRule: "NONZERO", data: spec.path! }];
      node.strokes = spec.stroke ? [paint(spec.stroke)] : [];
      node.strokeWeight = spec.strokeWidth ?? 2;
      node.strokeCap = "ROUND";
      node.strokeJoin = "ROUND";
    }
    node.x = spec.x;
    node.y = spec.y;
    node.resize(spec.width, spec.height);
    if (node.type === "TEXT") {
      node.fontName = spec.bold ? font.bold : font.regular;
      node.fontSize = spec.fontSize ?? 14;
      node.characters = spec.text ?? "";
      node.textAutoResize = "NONE";
      node.fills = [paint(spec.color ?? "#172B24")];
      node.lineHeight = { unit: "PERCENT", value: 145 };
    } else if ("fills" in node)
      node.fills = spec.fill ? [paint(spec.fill)] : [];
    if ("cornerRadius" in node) node.cornerRadius = spec.radius ?? 0;
    if (node.type === "FRAME") {
      node.clipsContent = false;
      await renderNodes(node, spec.children ?? [], prefix, font, runId);
    }
    if (index % 20 === 0)
      await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
function endpoint(root: SectionNode, screen: string, node?: string): SceneNode {
  const key = node ? `${screen}/${node}` : screen;
  const found = root.findOne((n) => n.getPluginData(KEY) === key);
  if (!found) throw new Error(`Flow endpoint not found: ${key}`);
  return found;
}
function bounds(node: SceneNode, root: SectionNode) {
  const b = node.absoluteBoundingBox;
  if (!b) throw new Error("Node has no geometry");
  return {
    x: b.x - root.absoluteTransform[0][2],
    y: b.y - root.absoluteTransform[1][2],
    w: b.width,
    h: b.height,
  };
}
async function annotations(
  root: SectionNode,
  design: Design,
  font: FontName,
  runId?: string,
) {
  const old = root.children.find(
    (n) => n.getPluginData("studio.annotations") === "1",
  );
  const screenBounds = Object.fromEntries(
    design.screens.map((screen) => [
      screen.key,
      bounds(endpoint(root, screen.key), root),
    ]),
  );
  const extraObstacles = root.children
    .filter(
      (n) =>
        n !== old &&
        !design.screens.some((s) => n.getPluginData(KEY) === s.key),
    )
    .map((n) => bounds(n, root));
  if (old) old.remove();
  const parts: SceneNode[] = [];
  const texts = design.flows.map((flow, index) => {
    // Resolve control keys to verify semantic endpoints, but route from screen edges.
    endpoint(root, flow.from.screen, flow.from.node);
    endpoint(root, flow.to.screen, flow.to.node);
    const from = design.screens.find((s) => s.key === flow.from.screen)!;
    const to = design.screens.find((s) => s.key === flow.to.screen)!;
    const text = figma.createText();
    root.appendChild(text);
    text.fontName = font;
    text.fontSize = 12;
    text.lineHeight = { unit: "PIXELS", value: 18 };
    text.characters = `F${String(index + 1).padStart(2, "0")} · ${flow.label}${flow.condition ? ` · ${flow.condition}` : ""}\n${from.title} → ${to.title}`;
    text.resize(184, 36);
    text.textAutoResize = "HEIGHT";
    text.fills = [paint("#475569")];
    text.name = `说明 · ${flow.label}`;
    return text;
  });
  const routed = routeFlows(
    screenBounds,
    design.flows.map((flow, i) => ({
      key: flow.key,
      from: flow.from.screen,
      to: flow.to.screen,
      presentation: flow.presentation,
      label: { w: 200, h: texts[i].height + 16 },
    })),
    extraObstacles,
  );
  for (const [index, route] of routed.entries()) {
    check(runId);
    const flow = design.flows[index];
    if (route.points.length) {
      const points = route.points;
      const minX = Math.min(...points.map((p) => p.x)) - 10;
      const minY = Math.min(...points.map((p) => p.y)) - 10;
      const path = points
        .map((p, i) => `${i ? "L" : "M"} ${p.x - minX} ${p.y - minY}`)
        .join(" ");
      const end = points[points.length - 1],
        before = points[points.length - 2];
      const length = Math.hypot(end.x - before.x, end.y - before.y);
      const dx = (end.x - before.x) / length,
        dy = (end.y - before.y) / length;
      const x = end.x - minX,
        y = end.y - minY;
      const head = `M ${x - dx * 9 - dy * 5} ${y - dy * 9 + dx * 5} L ${x} ${y} L ${x - dx * 9 + dy * 5} ${y - dy * 9 - dx * 5}`;
      const line = figma.createVector();
      root.appendChild(line);
      line.name = `流程 · ${flow.label}`;
      line.vectorPaths = [{ windingRule: "NONZERO", data: `${path} ${head}` }];
      line.x = minX;
      line.y = minY;
      line.strokes = [paint("#64748B")];
      line.strokeWeight = 1.5;
      line.fills = [];
      line.setPluginData("studio.flow", flow.key);
      parts.push(line);
    }
    for (const [i, box] of route.labels.entries()) {
      const text = i ? texts[index].clone() : texts[index];
      const label = figma.createFrame();
      root.appendChild(label);
      label.name = `${route.presentation === "reference" ? "配对引用" : "流程说明"} · F${String(index + 1).padStart(2, "0")} · ${i ? "到达" : "出发"}`;
      label.resize(box.w, box.h);
      label.x = box.x;
      label.y = box.y;
      label.fills = [paint("#FFFFFF")];
      label.strokes = [paint("#CBD5E1")];
      label.strokeWeight = 1;
      label.cornerRadius = 6;
      label.appendChild(text);
      text.x = 8;
      text.y = 8;
      label.setPluginData("studio.flow", flow.key);
      label.setPluginData(
        "studio.transition",
        JSON.stringify({
          from: flow.from,
          to: flow.to,
          presentation: route.presentation,
        }),
      );
      parts.push(label);
    }
  }
  const summary = {
    count: design.flows.length,
    arrows: routed.filter((r) => r.presentation === "arrow").length,
    references: routed.filter((r) => r.presentation === "reference").length,
    warnings: routed
      .filter((r) => r.reason)
      .map((r) => ({ key: r.key, message: r.reason })),
  };
  if (parts.length) {
    const group = figma.group(parts, root);
    group.name = "流程标注 · 解锁后可编辑";
    group.setPluginData("studio.annotations", "1");
    group.locked = true;
    return { ...summary, id: group.id, locked: group.locked };
  }
  return { ...summary, locked: false };
}

export async function applyDesign(
  designId: string,
  input: unknown,
  runId?: string,
) {
  const patch = designSchema.parse(input);
  let root = rootFor(designId);
  const design = mergeDesign(readSpec(root), patch);
  const font = await fonts();
  check(runId);
  if (!root) {
    root = figma.createSection();
    root.name = design.title;
    root.setPluginData(OWNER, designId);
    root.x = figma.viewport.center.x;
    root.y = figma.viewport.center.y;
  }
  root.name = design.title;
  root.setPluginData("studio.pending", "1");
  const results: {
    id: string;
    key: string;
    title: string;
    changed: boolean;
  }[] = [];
  for (const [index, screen] of design.screens.entries()) {
    check(runId);
    let frame = root.children.find(
      (n) => n.type === "FRAME" && n.getPluginData(KEY) === screen.key,
    ) as FrameNode | undefined;
    const fresh = !frame;
    if (!frame) {
      frame = figma.createFrame();
      root.appendChild(frame);
      frame.setPluginData(KEY, screen.key);
    }
    const fingerprint = JSON.stringify(screen);
    const changed =
      fresh ||
      frame.getPluginData(SPEC) !== fingerprint ||
      frame.getPluginData("studio.pending") === "1";
    if (changed) {
      frame.setPluginData("studio.pending", "1");
      frame.name = screen.title;
      frame.resize(screen.width, screen.height);
      frame.fills = [paint(screen.fill)];
      frame.clipsContent = true;
      frame.cornerRadius = screen.kind === "overlay" ? 20 : 0;
      if (fresh || screen.x !== undefined)
        frame.x = screen.x ?? (index % 3) * 670 + 80;
      if (fresh || screen.y !== undefined)
        frame.y = screen.y ?? Math.floor(index / 3) * 1100 + 100;
      await renderNodes(frame, screen.children, screen.key, font, runId);
      frame.setPluginData(SPEC, fingerprint);
      frame.setPluginData("studio.pending", "0");
    }
    results.push({
      id: frame.id,
      key: screen.key,
      title: screen.title,
      changed,
    });
    figma.ui.postMessage({
      type: "studio.progress",
      runId,
      message: `已生成 ${screen.title}`,
      current: index + 1,
      total: design.screens.length,
    });
  }
  const flow = await annotations(root, design, font.regular, runId);
  root.setPluginData(SPEC, JSON.stringify(design));
  root.setPluginData("studio.pending", "0");
  const maxX = Math.max(...root.children.map((n) => n.x + n.width)),
    maxY = Math.max(...root.children.map((n) => n.y + n.height));
  root.resizeWithoutConstraints(
    Math.max(400, maxX + 80),
    Math.max(300, maxY + 80),
  );
  figma.currentPage.selection = [root];
  figma.viewport.scrollAndZoomIntoView([root]);
  return {
    rootId: root.id,
    screens: results,
    annotations: flow,
    verified: {
      parentage: results.every(
        (r) => figma.currentPage.findOne((n) => n.id === r.id)?.parent === root,
      ),
      annotationLocked: flow.locked,
    },
  };
}
export async function refreshAnnotations(designId: string, runId?: string) {
  const root = rootFor(designId),
    design = readSpec(root);
  if (!root || !design) throw new Error("No generated design in this page");
  const font = await fonts();
  return {
    rootId: root.id,
    annotations: await annotations(root, design, font.regular, runId),
  };
}
