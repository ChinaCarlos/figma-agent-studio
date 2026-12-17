import { fitButtons } from "../../../shared/src/fit";
import { readAppearance } from "../../../shared/src/readback";
import {
  styled,
  patchSchema,
  patchDesign,
  tokenSchema,
  type Tokens,
} from "../../../shared/src/design-system";
import {
  planNodes,
  remember,
  resolveFace,
  same,
  gradient,
  layout,
} from "./visual";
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
async function withFontTimeout<T>(pending: Promise<T>, description: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(Error("Font timeout: " + description)),
          8000,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
async function fonts() {
  const all = await withFontTimeout(
    figma.listAvailableFontsAsync(),
    "font catalog",
  );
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
    withFontTimeout(figma.loadFontAsync(regular.fontName), "default face"),
    withFontTimeout(figma.loadFontAsync(bold.fontName), "bold face"),
  ]);
  return {
    regular: regular.fontName,
    bold: bold.fontName,
    all,
    warnings: new Set<string>(),
    count: 0,
    faces: new Map<string, FontName>(),
    loaded: new Map<string, FontName>(),
  };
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
  plan: ReturnType<typeof planNodes>,
  tokens?: Tokens,
  runId?: string,
) {
  for (const raw of nodes) {
    check(runId);
    const spec = styled(raw, tokens);
    const key = prefix + "/" + raw.key,
      fields = plan.updates.get(key) ?? [];
    const has = (k: (typeof fields)[number]) => fields.includes(k);
    let node = parent.children.find((c) => c.getPluginData(KEY) === key);
    const fresh = !node;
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
      node.setPluginData(KEY, key);
    }
    if (node.type !== kind(spec.type))
      throw Error("Layer type changed: " + key);
    if (has("name"))
      node.name = spec.name ?? spec.text?.slice(0, 30) ?? spec.key;
    if (node.type === "VECTOR" && has("path")) {
      node.vectorPaths = [{ windingRule: "NONZERO", data: spec.path! }];
      node.strokeCap = "ROUND";
      node.strokeJoin = "ROUND";
    }
    if (has("layout") && node.type === "FRAME") layout(node, spec);
    if (fresh && node.type === "FRAME") node.clipsContent = false;
    if (has("size")) {
      if (parent.layoutMode !== "NONE")
        node.layoutPositioning = spec.absolute ? "ABSOLUTE" : "AUTO";
      node.resize(spec.width, spec.height);
      if (spec.minWidth !== undefined || !fresh)
        node.minWidth = spec.minWidth ?? null;
      if (spec.maxWidth !== undefined || !fresh)
        node.maxWidth = spec.maxWidth ?? null;
    }
    if (has("position") && (parent.layoutMode === "NONE" || spec.absolute)) {
      node.x = spec.x;
      node.y = spec.y;
    }
    if (node.type === "TEXT") {
      // Figma requires the current face for typography-only edits too.
      if (
        fields.some((k) =>
          [
            "font",
            "text",
            "fontSize",
            "lineHeight",
            "tracking",
            "fit",
            "alignment",
          ].includes(k),
        )
      ) {
        const cacheKey = JSON.stringify([
          spec.fontFamily,
          spec.fontWeight,
          spec.bold,
          /[\u3400-\u9fff]/.test(spec.text ?? ""),
        ]);
        let face = has("font")
          ? (font.faces.get(cacheKey) ??
            resolveFace(font.all, spec, font.regular))
          : node.fontName;
        if (face === figma.mixed)
          throw Error("Mixed font change requires text range editing: " + key);
        if (has("font")) font.faces.set(cacheKey, face);
        const faceId = JSON.stringify(face);
        const ready = font.loaded.get(faceId);
        if (ready) face = ready;
        else {
          try {
            await withFontTimeout(figma.loadFontAsync(face), face.family);
          } catch (error) {
            if (!has("font")) throw error;
            face =
              (spec.fontWeight ?? (spec.bold ? 600 : 400)) >= 550
                ? font.bold
                : font.regular;
          }
          font.loaded.set(faceId, face);
        }
        if (spec.fontFamily && face.family !== spec.fontFamily)
          font.warnings.add(spec.fontFamily + " → " + face.family);
        check(runId);
        if (has("font")) node.fontName = face;
        if (has("text")) node.characters = spec.text ?? "";
      }
      if (has("fontSize")) node.fontSize = spec.fontSize ?? 14;
      if (has("fit")) node.textAutoResize = spec.textFit ?? "NONE";
      if (has("lineHeight"))
        node.lineHeight = spec.lineHeight
          ? { unit: "PIXELS", value: spec.lineHeight }
          : { unit: "PERCENT", value: 145 };
      if (has("tracking"))
        node.letterSpacing = { unit: "PIXELS", value: spec.letterSpacing ?? 0 };
      if (has("alignment")) {
        node.textAlignHorizontal = spec.align ?? "LEFT";
        node.textAlignVertical = spec.verticalAlign ?? "TOP";
      }
    }
    if (has("color") && "fills" in node)
      node.fills = spec.imageHash
        ? [
            {
              type: "IMAGE",
              imageHash: spec.imageHash,
              scaleMode: spec.imageMode ?? "FILL",
            },
          ]
        : spec.gradient
          ? [gradient(spec.gradient, paint)]
          : node.type === "TEXT"
            ? [paint(spec.color ?? "#172B24")]
            : spec.fill
              ? [paint(spec.fill)]
              : [];
    if (has("border") && "strokes" in node) {
      node.strokes = spec.stroke ? [paint(spec.stroke)] : [];
      node.strokeWeight = spec.strokeWidth ?? (node.type === "VECTOR" ? 2 : 1);
    }
    if (has("opacity")) {
      node.opacity = spec.opacity ?? 1;
      if (spec.hidden !== undefined || fresh) node.visible = !spec.hidden;
    }
    if (
      has("color") &&
      spec.fillOpacity !== undefined &&
      "fills" in node &&
      node.fills !== figma.mixed
    )
      node.fills = node.fills.map((p) => ({ ...p, opacity: spec.fillOpacity }));
    if (has("shadow")) {
      const sh = spec.shadow;
      node.effects = sh
        ? [
            {
              type: sh.inset ? "INNER_SHADOW" : "DROP_SHADOW",
              visible: true,
              blendMode: "NORMAL",
              color: { ...paint(sh.color).color, a: sh.opacity },
              offset: { x: sh.x, y: sh.y },
              radius: sh.blur,
              spread: sh.spread ?? 0,
            },
          ]
        : [];
    }
    if (has("radius") && "cornerRadius" in node) {
      if (spec.corners && "topLeftRadius" in node)
        [
          node.topLeftRadius,
          node.topRightRadius,
          node.bottomRightRadius,
          node.bottomLeftRadius,
        ] = spec.corners;
      else node.cornerRadius = spec.radius ?? 0;
    }
    if (node.type === "FRAME")
      await renderNodes(
        node,
        spec.children ?? [],
        prefix,
        font,
        plan,
        tokens,
        runId,
      );
    if (has("size")) {
      if (spec.sizingX) node.layoutSizingHorizontal = spec.sizingX;
      if (spec.sizingY) node.layoutSizingVertical = spec.sizingY;
    }
    if (fields.length && ++font.count % 25 === 0)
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
  rawTokens?: unknown,
  dry: boolean | "preflight" = false,
  expectedBase?: string,
) {
  const patch = designSchema.parse(input);
  let root = rootFor(designId);
  const oldTokens =
    JSON.parse(root?.getPluginData("studio.tokens") || "null") ?? undefined;
  const value = rawTokens ?? oldTokens;
  const tokens = value ? tokenSchema.parse(value) : undefined;
  const currentBase = () =>
    JSON.stringify([
      root?.id,
      root?.getPluginData(SPEC),
      root?.getPluginData("studio.tokens"),
    ]);
  const original = currentBase();
  if (expectedBase !== undefined && original !== expectedBase)
    throw Error("Stale canvas draft. Read and validate again.");
  const old = readSpec(root);
  const design = mergeDesign(old, patch);
  const font = await fonts();
  const changed = new Set<string>();
  const scan = (list: DesignNode[], page: string, prev?: DesignNode[]) => {
    for (const n of list) {
      const prior = prev?.find((v) => v.key === n.key);
      if (n.type === "text") {
        const before = prior && styled(prior, oldTokens);
        const after = styled(n, tokens);
        if (
          !before ||
          (
            [
              "width",
              "text",
              "fontSize",
              "fontFamily",
              "fontWeight",
              "bold",
              "letterSpacing",
              "textFit",
            ] as const
          ).some((key) => before[key] !== after[key])
        )
          changed.add(page + "/" + n.key);
      }
      if (n.children) scan(n.children, page, prior?.children);
    }
  };
  for (const s of design.screens)
    scan(
      s.children,
      s.key,
      old?.screens.find((o) => o.key === s.key)?.children,
    );
  const overflow = await fitButtons(
    design,
    tokens,
    async (label) => {
      check(runId);
      const face = resolveFace(font.all, label, font.regular);
      await withFontTimeout(figma.loadFontAsync(face), face.family);
      const probe = figma.createText();
      try {
        probe.fontName = face;
        probe.fontSize = label.fontSize ?? 14;
        probe.textAutoResize = "WIDTH_AND_HEIGHT";
        probe.letterSpacing = {
          unit: "PIXELS",
          value: label.letterSpacing ?? 0,
        };
        probe.characters = label.text ?? "";
        return probe.width;
      } finally {
        probe.remove();
      }
    },
    changed,
  );
  validateDesign(design);
  const plan = planNodes(root, old, design, tokens);
  const changes = Array.from(plan.updates, ([key, fields]) => ({
    key,
    fields,
  }));
  if (currentBase() !== original || rootFor(designId)?.id !== root?.id)
    throw Error("Design changed during preflight. Read and validate again.");
  if (dry) {
    const substitutions = new Set<string>();
    function checkFonts(list: DesignNode[]) {
      for (const item of list) {
        if (item.type === "text") {
          const request = styled(item, tokens);
          const face = resolveFace(font.all, request, font.regular);
          if (request.fontFamily && face.family !== request.fontFamily)
            substitutions.add(request.fontFamily + " → " + face.family);
        }
        if (item.children) checkFonts(item.children);
      }
    }
    for (const screen of design.screens) checkFonts(screen.children);
    return {
      changes,
      conflicts: plan.conflicts,
      overflow,
      substitutions: [...substitutions],
      ...(dry === "preflight" ? { base: original } : {}),
    };
  }
  if (plan.conflicts.length)
    throw Error("Design conflicts: " + plan.conflicts.slice(0, 10).join(", "));
  const geometry = changes.some((x) =>
    x.fields.some((k) => ["position", "size", "layout"].includes(k)),
  );
  check(runId);
  if (!root) {
    root = figma.createSection();
    root.name = design.title;
    root.setPluginData(OWNER, designId);
    root.x = figma.currentPage.children.reduce(
      (x, node) =>
        node !== root && node.type === "SECTION" && node.getPluginData(OWNER)
          ? Math.max(x, node.x + node.width + 160)
          : x,
      figma.viewport.center.x,
    );
    root.y = figma.viewport.center.y;
  }
  if (old?.title !== design.title) root.name = design.title;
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
    const prior = old?.screens.find((v) => v.key === screen.key);
    const changed =
      fresh ||
      changes.some(
        (c) => c.key === screen.key || c.key.startsWith(screen.key + "/"),
      ) ||
      (screen.kind === "overlay" &&
        tokens?.dialogRadius !== plan.previousTokens?.dialogRadius) ||
      frame.getPluginData(SPEC) !== fingerprint ||
      frame.getPluginData("studio.pending") === "1";
    if (changed) {
      frame.setPluginData("studio.pending", "1");
      if (prior?.title !== screen.title) frame.name = screen.title;
      if (prior?.width !== screen.width || prior?.height !== screen.height)
        frame.resize(screen.width, screen.height);
      if (prior?.fill !== screen.fill) frame.fills = [paint(screen.fill)];
      if (fresh) frame.clipsContent = true;
      if (
        fresh ||
        screen.radius !== prior?.radius ||
        screen.kind !== prior?.kind ||
        (screen.kind === "overlay" &&
          tokens?.dialogRadius !== plan.previousTokens?.dialogRadius)
      )
        frame.cornerRadius =
          screen.radius ??
          (screen.kind === "overlay" ? (tokens?.dialogRadius ?? 20) : 0);
      if (fresh || (screen.x !== undefined && screen.x !== prior?.x))
        frame.x = screen.x ?? (index % 3) * (screen.width + 100) + 80;
      if (fresh || (screen.y !== undefined && screen.y !== prior?.y))
        frame.y = screen.y ?? Math.floor(index / 3) * 1100 + 100;
      await renderNodes(
        frame,
        screen.children,
        screen.key,
        font,
        plan,
        tokens,
        runId,
      );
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
  check(runId);
  const flow =
    !old ||
    geometry ||
    !same(old.flows, design.flows) ||
    !same(
      old.screens.map(({ children, ...s }) => s),
      design.screens.map(({ children, ...s }) => s),
    )
      ? await annotations(root, design, font.regular, runId)
      : {
          count: design.flows.length,
          arrows: 0,
          references: 0,
          warnings: [],
          locked: !!root.children.find(
            (n) => n.getPluginData("studio.annotations") === "1",
          )?.locked,
          unchanged: true,
        };
  for (const node of root.findAll((n) => !!n.getPluginData(KEY))) {
    const changed = plan.updates.get(node.getPluginData(KEY));
    if (changed) remember(node, changed);
  }
  if (tokens) root.setPluginData("studio.tokens", JSON.stringify(tokens));
  root.setPluginData(SPEC, JSON.stringify(design));
  root.setPluginData("studio.pending", "0");
  const maxX = Math.max(...root.children.map((n) => n.x + n.width)),
    maxY = Math.max(...root.children.map((n) => n.y + n.height));
  if (
    !old ||
    geometry ||
    changes.some((c) => !c.key.includes("/") && c.fields.includes("position"))
  )
    root.resizeWithoutConstraints(
      Math.max(400, maxX + 80),
      Math.max(300, maxY + 80),
    );
  if (!old) {
    figma.currentPage.selection = [root];
    figma.viewport.scrollAndZoomIntoView([root]);
  }
  return {
    rootId: root.id,
    changedLayers: changes.length,
    overflow,
    fontFallbacks: [...font.warnings],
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
export async function applyPatch(id: string, params: any, runId?: string) {
  const source = readSpec(rootFor(id));
  if (!source) throw Error("No managed design");
  const patch = patchSchema.parse(params.input);
  const { design } = patchDesign(source, patch.edits);
  return applyDesign(
    id,
    design,
    runId,
    params.system.tokens,
    params.dry === true,
  );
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

// Read live properties. The stored spec alone misses styling and manual edits.
export function previewSnapshot(
  designId: string,
  root = rootFor(designId),
  frames?: FrameNode[],
) {
  const design = readSpec(root);
  if (!root || !design || root.getPluginData("studio.pending") === "1")
    throw Error("No complete Studio design on this page");
  if (frames) {
    const keys = new Set(frames.map((node) => node.getPluginData(KEY)));
    design.screens = design.screens.filter((s) => keys.has(s.key));
    design.flows = design.flows.filter(
      (f) => keys.has(f.from.screen) && keys.has(f.to.screen),
    );
    if (design.screens.length !== frames.length)
      throw Error("Missing screen or duplicate screen keys in selection");
  }
  const ids: Record<string, string> = {};
  const explicitStyles: Record<string, Record<string, string | number>> = {};
  const tokens =
    JSON.parse(root.getPluginData("studio.tokens") || "null") ?? undefined;
  const hex = (paints: readonly Paint[] | typeof figma.mixed) => {
    if (paints === figma.mixed) return;
    const paint = paints.find(
      (p) => p.visible !== false && p.type === "SOLID",
    ) as SolidPaint | undefined;
    return paint
      ? "#" +
          [paint.color.r, paint.color.g, paint.color.b]
            .map((x) =>
              Math.round(x * 255)
                .toString(16)
                .padStart(2, "0"),
            )
            .join("")
      : undefined;
  };
  const liveNodes = frames
    ? frames.flatMap((frame) => [
        frame,
        ...frame.findAll((n) => !!n.getPluginData(KEY)),
      ])
    : root.findAll((n) => !!n.getPluginData(KEY));
  const all = new Map(liveNodes.map((n) => [n.getPluginData(KEY), n]));
  function visit(nodes: DesignNode[], screen: string) {
    for (const n of nodes) {
      const key = screen + "/" + n.key;
      if (n.role) {
        const declared: Record<string, string | number> = {};
        for (const k of [
          "fontSize",
          "lineHeight",
          "fontFamily",
          "radius",
          "fill",
          "color",
          "stroke",
        ] as const)
          if (n[k] !== undefined) declared[k] = n[k];
        if (n.gradient || n.imageHash)
          declared.fill = n.gradient?.type ?? "image";
        if (Object.keys(declared).length) explicitStyles[key] = declared;
      }
      Object.assign(n, styled(n, tokens));
      const live = all.get(key);
      if (!live) throw Error("Missing managed layer " + key);
      ids[screen + "/" + n.key] = live.id;
      Object.assign(n, {
        x: live.x,
        y: live.y,
        width: live.width,
        height: live.height,
      });
      readAppearance(n, live);
      if (live.type === "VECTOR" && live.vectorPaths.length === 1)
        n.path = live.vectorPaths[0].data;
      if (live.type === "FRAME") {
        if (live.layoutMode === "NONE") delete n.layout;
        else if (
          live.layoutMode === "HORIZONTAL" ||
          live.layoutMode === "VERTICAL"
        )
          n.layout = {
            axis: live.layoutMode,
            gap: Math.min(500, Math.max(0, live.itemSpacing)),
            padding: [
              live.paddingTop,
              live.paddingRight,
              live.paddingBottom,
              live.paddingLeft,
            ].map((x) => Math.min(500, Math.max(0, x))),
            wrap: live.layoutWrap === "WRAP",
            justify:
              live.primaryAxisAlignItems === "SPACE_EVENLY" ||
              live.primaryAxisAlignItems === "SPACE_AROUND"
                ? "SPACE_BETWEEN"
                : live.primaryAxisAlignItems,
            align:
              live.counterAxisAlignItems === "BASELINE"
                ? "MIN"
                : live.counterAxisAlignItems,
          };
      }
      if (live.type === "TEXT") {
        n.text = live.characters;
        if (live.fontName !== figma.mixed) n.fontFamily = live.fontName.family;
        if (typeof live.fontWeight === "number") n.fontWeight = live.fontWeight;
        if (
          live.lineHeight !== figma.mixed &&
          live.lineHeight.unit === "PIXELS"
        )
          n.lineHeight = live.lineHeight.value;
        if (
          live.letterSpacing !== figma.mixed &&
          live.letterSpacing.unit === "PIXELS"
        )
          n.letterSpacing = live.letterSpacing.value;
        n.align = live.textAlignHorizontal;
        n.verticalAlign = live.textAlignVertical;
        if (typeof live.fontSize === "number") n.fontSize = live.fontSize;
        if (typeof live.fontWeight === "number")
          n.bold = live.fontWeight >= 550;
      }

      if (n.children) visit(n.children, screen);
    }
  }
  for (const s of design.screens) {
    const page = all.get(s.key);
    if (!page || page.type !== "FRAME") throw Error("Missing screen " + s.key);
    if (typeof page.cornerRadius === "number") s.radius = page.cornerRadius;
    s.width = page.width;
    s.height = page.height;
    s.fill = hex(page.fills) ?? s.fill;
    visit(s.children, s.key);
  }
  return { design, ids, explicitStyles };
}

// Resolve by the exact pinned node, not the current selection or the first
// section with the same owner (duplicated sections can share plugin data).
export async function selectedStudioSources(ids: string[]) {
  // Group siblings so links between pinned frames survive. A pinned parent
  // already covers all its managed frames, independent of selection order.
  const result: Record<string, ReturnType<typeof previewSnapshot> | null> = {};
  const groups = new Map<string, { root: SectionNode; frames: FrameNode[] }>();
  for (const id of ids) {
    const node = await figma.getNodeByIdAsync(id);
    if (!node) throw Error("Preview source missing: " + id);
    const root =
      node.type === "SECTION"
        ? node
        : node.type === "FRAME" && node.parent?.type === "SECTION"
          ? node.parent
          : null;
    if (!root || !root.getPluginData(OWNER) || !root.getPluginData(SPEC))
      continue;
    if (root.getPluginData("studio.pending") === "1")
      throw Error("Studio design is incomplete: " + id);
    if (node.type === "FRAME" && !node.getPluginData(KEY)) continue;
    const group = groups.get(root.id) ?? { root, frames: [] as FrameNode[] };
    if (node.type === "FRAME") group.frames.push(node);
    groups.set(root.id, group);
    result[id] = null; // Covered by the combined snapshot below.
  }
  for (const { root, frames } of groups.values()) {
    const whole = ids.includes(root.id);
    const key = whole ? root.id : frames[0].id;
    result[key] = previewSnapshot(
      root.getPluginData(OWNER),
      root,
      whole ? undefined : frames,
    );
  }
  return result;
}
