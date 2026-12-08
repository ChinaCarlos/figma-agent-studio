import test from "node:test";
import assert from "node:assert/strict";
import {
  routeFlows,
  boxesOverlap,
  pathsConflict,
  segmentHitsBox,
  type Box,
  type FlowGeometry,
} from "../packages/shared/src/flow-routing.js";

const screens: Record<string, Box> = {
  home: { x: 80, y: 100, w: 390, h: 844 },
  success: { x: 750, y: 100, w: 390, h: 844 },
  failure: { x: 1420, y: 100, w: 390, h: 844 },
  rules: { x: 80, y: 1200, w: 390, h: 430 },
  exhausted: { x: 750, y: 1200, w: 390, h: 650 },
  network: { x: 1420, y: 1200, w: 390, h: 500 },
};
const edge = (
  key: string,
  from: string,
  to: string,
  presentation?: "reference",
): FlowGeometry => ({ key, from, to, label: { w: 200, h: 70 }, presentation });
function checkLayout(
  boxes: Record<string, Box>,
  flows: FlowGeometry[],
  extras: Box[] = [],
) {
  const routes = routeFlows(boxes, flows, extras);
  assert.equal(routes.length, flows.length);
  assert.equal(new Set(routes.map((r) => r.key)).size, flows.length);
  const obstacles = Object.values(boxes).concat(extras);
  const labels = routes.flatMap((r) => r.labels);
  for (const route of routes) {
    assert.equal(
      route.labels.length,
      route.presentation === "reference" ? 2 : 1,
    );
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1],
        b = route.points[i];
      assert.ok(a.x === b.x || a.y === b.y, "orthogonal segment");
      for (const obstacle of obstacles)
        assert.ok(
          !segmentHitsBox(a, b, obstacle),
          `${route.key} enters a screen/note`,
        );
      for (const label of labels)
        assert.ok(!segmentHitsBox(a, b, label), `${route.key} crosses a label`);
    }
    if (route.points.length) {
      const touches = (p: { x: number; y: number }, b: Box) =>
        ((p.x === b.x || p.x === b.x + b.w) &&
          p.y >= b.y &&
          p.y <= b.y + b.h) ||
        ((p.y === b.y || p.y === b.y + b.h) && p.x >= b.x && p.x <= b.x + b.w);
      const flow = flows.find((f) => f.key === route.key)!;
      assert.ok(
        touches(route.points[0], boxes[flow.from]),
        "source on screen edge",
      );
      assert.ok(
        touches(route.points.at(-1)!, boxes[flow.to]),
        "destination on screen edge",
      );
    }
  }
  for (let i = 0; i < labels.length; i++) {
    for (const obstacle of obstacles)
      assert.ok(
        !boxesOverlap(labels[i], obstacle),
        "label clear of screen/note",
      );
    for (const other of labels.slice(i + 1))
      assert.ok(!boxesOverlap(labels[i], other), "labels do not overlap");
  }
  for (let i = 0; i < routes.length; i++)
    for (const other of routes.slice(i + 1))
      assert.ok(
        !pathsConflict(routes[i].points, other.points),
        "routes do not cross/share lanes",
      );
  return routes;
}
test("six-screen campaign keeps branches and paired returns outside page contents", () => {
  const flows = [
    ...["success", "failure", "rules", "exhausted", "network"].map((to) =>
      edge(`open-${to}`, "home", to),
    ),
    ...["success", "failure", "rules", "exhausted", "network"].map((from) =>
      edge(`return-${from}`, from, "home", "reference"),
    ),
    edge("retry", "network", "network"),
  ];
  const routes = checkLayout(screens, flows);
  assert.ok(
    routes.some((r) => r.presentation === "arrow"),
    "use arrows when space exists",
  );
  for (const r of routes.filter((r) => r.key.startsWith("return-")))
    assert.equal(r.presentation, "reference");
  assert.match(routes.at(-1)!.reason!, /Self-loop/);
  assert.deepEqual(
    routeFlows(screens, flows),
    routes,
    "stable refresh at unchanged bounds",
  );
});
test("routing follows live moved frames and avoids an unrelated middle screen and notes", () => {
  const flows = [edge("long", "home", "failure")];
  const before = checkLayout(screens, flows);
  const moved = { ...screens, failure: { ...screens.failure, y: 2200 } };
  const after = checkLayout(moved, flows, [{ x: 500, y: 900, w: 200, h: 200 }]);
  assert.notDeepEqual(after, before);
});
test("packed and overlapping screens fall back to explicit references without dropping edges", () => {
  const packed = {
    a: { x: 0, y: 0, w: 390, h: 844 },
    b: { x: 0, y: 0, w: 390, h: 844 },
  };
  const routes = checkLayout(
    packed,
    Array.from({ length: 12 }, (_, i) => edge(`branch-${i}`, "a", "b")),
  );
  assert.ok(routes.every((r) => r.presentation === "reference" && r.reason));
});
