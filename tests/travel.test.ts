import assert from "node:assert/strict";
import { test } from "node:test";
import { arcTable, bezier, curve, uAt, type Pt } from "../src/lib/sim/layout";

// Travel is linear (CLAUDE.md): a request's progress is a share of its trip's time, so on screen it must cover the same
// share of its rail's length. A cubic's own parameter does not: on a straight link it runs 1.5× fast at the ends.

const speedsAlong = (c: [Pt, Pt, Pt, Pt], tA: number, tB: number, at: (prog: number) => number) => {
  const steps = 200;
  const pts = Array.from({ length: steps + 1 }, (_, i) => bezier(c, at(i / steps)));
  const hops = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const mean = hops.reduce((a, b) => a + b, 0) / hops.length;
  return { slowest: Math.min(...hops) / mean, fastest: Math.max(...hops) / mean };
};

const LINKS: [string, Pt, Pt, "wide" | "tall"][] = [
  ["a straight link", { x: 100, y: 200 }, { x: 500, y: 200 }, "wide"],
  ["an S-curve to another lane", { x: 100, y: 120 }, { x: 420, y: 320 }, "wide"],
  ["a steep link between near columns", { x: 200, y: 80 }, { x: 260, y: 400 }, "wide"],
  ["a link down a phone's stage", { x: 180, y: 60 }, { x: 240, y: 380 }, "tall"],
  ["two stations in one column", { x: 300, y: 100 }, { x: 310, y: 300 }, "wide"],
];

for (const [name, a, b, mode] of LINKS) {
  test(`${name}: a request crosses at an even speed`, () => {
    const c = curve(a, b, mode);
    const [tA, tB] = [0.08, 0.93];
    const table = arcTable(c, tA, tB);
    const even = speedsAlong(c, tA, tB, (p) => uAt(table, tA, tB, p));
    assert.ok(even.slowest > 0.9 && even.fastest < 1.1, `speed stays within a tenth of its mean (${even.slowest.toFixed(2)}–${even.fastest.toFixed(2)})`);
    // It starts and ends exactly where it did: the table only re-times the stretch between.
    assert.equal(uAt(table, tA, tB, 0), tA);
    assert.equal(uAt(table, tA, tB, 1), tB);
  });
}

test("the curve's own parameter is not even, which is why the table exists", () => {
  const c = curve({ x: 100, y: 200 }, { x: 500, y: 200 }, "wide");
  const raw = speedsAlong(c, 0, 1, (p) => p);
  assert.ok(raw.fastest > 1.4 && raw.slowest < 0.8, `${raw.slowest.toFixed(2)}–${raw.fastest.toFixed(2)}`);
});

test("progress never runs backwards, and a stretch with no length is harmless", () => {
  const c = curve({ x: 100, y: 120 }, { x: 420, y: 320 }, "wide");
  const table = arcTable(c, 0, 1);
  let last = -1;
  for (let i = 0; i <= 500; i++) {
    const u = uAt(table, 0, 1, i / 500);
    assert.ok(u >= last, "monotonic");
    last = u;
  }
  const spot = { x: 50, y: 50 };
  const none = arcTable([spot, spot, spot, spot], 0, 1);
  assert.ok(Number.isFinite(uAt(none, 0, 1, 0.5)));
});
