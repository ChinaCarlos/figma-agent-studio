// Pure geometry shared by the Figma renderer and collision regression tests.
export type Point = { x: number; y: number };
export type Box = Point & { w: number; h: number };
export type FlowGeometry = {
  key: string;
  from: string;
  to: string;
  label: { w: number; h: number };
  presentation?: "arrow" | "reference";
};
export type RoutedFlow = {
  key: string;
  points: Point[];
  labels: Box[];
  presentation: "arrow" | "reference";
  reason?: string;
};
const EPS = 0.01;
const gap = 24;
const inflate = (b: Box, n: number): Box => ({
  x: b.x - n,
  y: b.y - n,
  w: b.w + n * 2,
  h: b.h + n * 2,
});
export function boxesOverlap(a: Box, b: Box) {
  return (
    a.x < b.x + b.w - EPS &&
    a.x + a.w > b.x + EPS &&
    a.y < b.y + b.h - EPS &&
    a.y + a.h > b.y + EPS
  );
}
export function segmentHitsBox(a: Point, b: Point, r: Box) {
  if (Math.abs(a.y - b.y) < EPS)
    return (
      a.y > r.y + EPS &&
      a.y < r.y + r.h - EPS &&
      Math.max(a.x, b.x) > r.x + EPS &&
      Math.min(a.x, b.x) < r.x + r.w - EPS
    );
  return (
    a.x > r.x + EPS &&
    a.x < r.x + r.w - EPS &&
    Math.max(a.y, b.y) > r.y + EPS &&
    Math.min(a.y, b.y) < r.y + r.h - EPS
  );
}
function segments(points: Point[]) {
  return points.slice(1).map((p, i) => [points[i], p] as const);
}
function same(a: Point, b: Point) {
  return Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS;
}
function conflict(a: Point, b: Point, c: Point, d: Point) {
  const ah = Math.abs(a.y - b.y) < EPS,
    ch = Math.abs(c.y - d.y) < EPS;
  if (ah === ch) {
    // Keep parallel lanes apart, including near-coincident lines.
    return ah
      ? Math.abs(a.y - c.y) < 16 &&
          Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <
            Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - EPS
      : Math.abs(a.x - c.x) < 16 &&
          Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) <
            Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - EPS;
  }
  const h1 = ah ? a : c,
    h2 = ah ? b : d,
    v1 = ah ? c : a,
    v2 = ah ? d : b;
  return (
    v1.x >= Math.min(h1.x, h2.x) - EPS &&
    v1.x <= Math.max(h1.x, h2.x) + EPS &&
    h1.y >= Math.min(v1.y, v2.y) - EPS &&
    h1.y <= Math.max(v1.y, v2.y) + EPS
  );
}
export function pathsConflict(a: Point[], b: Point[]) {
  return segments(a).some(([p, q]) =>
    segments(b).some(([r, s]) => conflict(p, q, r, s)),
  );
}
function simplify(input: Point[]) {
  const points: Point[] = [];
  for (const p of input) {
    if (points.length && same(points.at(-1)!, p)) continue;
    while (points.length > 1) {
      const a = points.at(-2)!,
        b = points.at(-1)!;
      if (
        (a.x === b.x && b.x === p.x && (b.y - a.y) * (p.y - b.y) >= 0) ||
        (a.y === b.y && b.y === p.y && (b.x - a.x) * (p.x - b.x) >= 0)
      )
        points.pop();
      else break;
    }
    points.push(p);
  }
  return points;
}
function ports(b: Box, ratio: number) {
  const x = b.x + b.w * ratio,
    y = b.y + b.h * ratio;
  return [
    [
      { x: b.x + b.w, y },
      { x: b.x + b.w + gap, y },
    ],
    [
      { x: b.x, y },
      { x: b.x - gap, y },
    ],
    [
      { x, y: b.y + b.h },
      { x, y: b.y + b.h + gap },
    ],
    [
      { x, y: b.y },
      { x, y: b.y - gap },
    ],
  ] as const;
}
export function routeFlows(
  screens: Record<string, Box>,
  flows: FlowGeometry[],
  extraObstacles: Box[] = [],
): RoutedFlow[] {
  const obstacles = [...Object.values(screens), ...extraObstacles];
  const labels: Box[] = [];
  const paths: Point[][] = [];
  const result: RoutedFlow[] = [];
  const right = Math.max(0, ...obstacles.map((b) => b.x + b.w));
  const occupiedPorts = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const flow of flows)
    for (const id of [flow.from, flow.to])
      counts.set(id, (counts.get(id) ?? 0) + 1);
  function ratio(id: string) {
    const i = (occupiedPorts.get(id) ?? 0) + 1;
    occupiedPorts.set(id, i);
    return 0.15 + (0.7 * i) / ((counts.get(id) ?? 1) + 1);
  }
  function labelFree(box: Box, ownPath: Point[] = []) {
    return (
      !obstacles.some((b) => boxesOverlap(box, inflate(b, 8))) &&
      !labels.some((b) => boxesOverlap(box, inflate(b, 8))) &&
      ![...paths, ownPath].some((p) =>
        segments(p).some(([a, b]) => segmentHitsBox(a, b, inflate(box, 4))),
      )
    );
  }
  function reference(b: Box, size: FlowGeometry["label"]) {
    const candidates: Box[] = [];
    for (let i = 0; i < 12; i++) {
      const y = b.y + i * (size.h + 16);
      candidates.push(
        { x: b.x + b.w + 16, y, ...size },
        { x: b.x - size.w - 16, y, ...size },
      );
    }
    // Dense or manually packed layouts use an explicit external reference column.
    for (let i = 0; i < flows.length * 2 + 1; i++)
      candidates.push({ x: right + 48, y: 24 + i * (size.h + 16), ...size });
    let box = candidates.find((c) => c.x >= 0 && c.y >= 0 && labelFree(c));
    if (!box) {
      const bottom = Math.max(
        0,
        ...obstacles.concat(labels).map((b) => b.y + b.h),
        ...paths.flat().map((p) => p.y),
      );
      box = { x: right + 48, y: bottom + 24, ...size };
    }
    labels.push(box);
    return box;
  }
  function placeLabel(points: Point[], size: FlowGeometry["label"]) {
    const candidates: Box[] = [];
    for (const [a, b] of segments(points)) {
      if (a.y === b.y && Math.abs(a.x - b.x) >= size.w + 16) {
        const x = (a.x + b.x - size.w) / 2;
        candidates.push(
          { x, y: a.y - size.h - 8, ...size },
          { x, y: a.y + 8, ...size },
        );
      } else if (a.x === b.x && Math.abs(a.y - b.y) >= size.h + 16) {
        const y = (a.y + b.y - size.h) / 2;
        candidates.push(
          { x: a.x + 8, y, ...size },
          { x: a.x - size.w - 8, y, ...size },
        );
      }
    }
    return candidates.find((c) => c.x >= 0 && c.y >= 0 && labelFree(c, points));
  }
  for (const flow of flows) {
    const source = screens[flow.from],
      target = screens[flow.to];
    if (!source || !target) throw new Error(`Missing flow screen: ${flow.key}`);
    const sr = ratio(flow.from),
      tr = ratio(flow.to);
    let found: { points: Point[]; label: Box } | undefined;
    if (
      flow.presentation !== "reference" &&
      flow.from !== flow.to &&
      !boxesOverlap(source, target)
    ) {
      const blocks = obstacles.concat(labels);
      const xs = [
        ...new Set(blocks.flatMap((b) => [b.x - gap, b.x + b.w + gap])),
      ];
      const ys = [
        ...new Set(blocks.flatMap((b) => [b.y - gap, b.y + b.h + gap])),
      ];
      // Extra outside lanes keep parallel paths from sharing the same corridor.
      const offset = gap + result.length * 24;
      xs.push(right + offset);
      ys.push(Math.max(...obstacles.map((b) => b.y + b.h)) + offset);
      const candidates: { points: Point[]; cost: number }[] = [];
      for (const [start, s] of ports(source, sr))
        for (const [end, t] of ports(target, tr)) {
          const mids = [
            [s, { x: t.x, y: s.y }, t],
            [s, { x: s.x, y: t.y }, t],
            ...xs.map((x) => [s, { x, y: s.y }, { x, y: t.y }, t]),
            ...ys.map((y) => [s, { x: s.x, y }, { x: t.x, y }, t]),
          ];
          for (const mid of mids) {
            const points = simplify([start, ...mid, end]);
            if (points.some((p) => p.x < 4 || p.y < 4)) continue;
            if (
              segments(points).some(([a, b]) =>
                blocks.some((box) => segmentHitsBox(a, b, box)),
              )
            )
              continue;
            // Interior route legs stay clear of screens; endpoint stubs are exempt.
            if (
              segments(mid).some(([a, b]) =>
                obstacles.some((box) =>
                  segmentHitsBox(a, b, inflate(box, gap - 1)),
                ),
              )
            )
              continue;
            if (paths.some((p) => pathsConflict(p, points))) continue;
            const cost =
              segments(points).reduce(
                (n, [a, b]) => n + Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
                0,
              ) +
              points.length * 30;
            candidates.push({ points, cost });
          }
        }
      candidates.sort((a, b) => a.cost - b.cost);
      for (const candidate of candidates) {
        const label = placeLabel(candidate.points, flow.label);
        if (label) {
          found = { points: candidate.points, label };
          break;
        }
      }
    }
    if (found) {
      labels.push(found.label);
      paths.push(found.points);
      result.push({
        key: flow.key,
        presentation: "arrow",
        points: found.points,
        labels: [found.label],
      });
    } else {
      const reason =
        flow.presentation === "reference"
          ? undefined
          : flow.from === flow.to
            ? "Self-loop shown with paired references."
            : boxesOverlap(source, target)
              ? "Screen bounds overlap; shown with paired references."
              : "No clear route and label space; shown with paired references.";
      result.push({
        key: flow.key,
        presentation: "reference",
        points: [],
        labels: [reference(source, flow.label), reference(target, flow.label)],
        reason,
      });
    }
  }
  return result;
}
