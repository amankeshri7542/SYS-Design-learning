"use client";

import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { NodeRt, Req, Sim } from "@/lib/sim/engine";
import {
  SIZES,
  TEXT,
  arcTable,
  badgeBox,
  bezier,
  combine,
  curve,
  edgesOf,
  fitFrame,
  fitSub,
  glyphOf,
  labelSpot,
  linkLabel,
  linkLabelRect,
  nodeKey,
  pathD,
  placeAll,
  railSpan,
  sceneOf,
  subCurve,
  uAt,
  type Edge,
  type Frame,
  type Mode,
  type Pt,
  type Rect,
  type Scene,
  type Side,
  type Size,
} from "@/lib/sim/layout";
import { describe, type BreakerState } from "@/lib/sim/describe";
import { flowOf } from "@/lib/sim/metrics";
import type { Glyph, NodeSpec, SceneSpec } from "@/lib/sim/types";
import type { Focus } from "@/lib/lessons/beats";
import { BEAT, DUR, HOLD, INTRO, TAU as SMOOTH, easeOut, easeOutQuint, smooth } from "@/lib/motion";
import { useLeaving } from "./hooks";
import { Callout, type CalloutSpot } from "./strip";
import { Body, slotSpots, type Spot } from "./glyph";
import type { Explain } from "./part-card";
import { Batch, FAINT, RINGS, TAU, Trails, drawFx, parkSpot, queueSpot, shape, squeeze as squeezeOf, styleOf, wedge, type FxDraw, type Look, type Palette } from "./stage-draw";

export type DrawFn = (dt: number) => void;

// A station's card, opened from its name: loaded the first time one opens.
const PartCard = lazy(() => import("./part-card"));

const unionOf = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  glyph: Glyph;
  spots: Spot[];
  side: Side;
  /** Free room to the left of the node (where its waiting line forms), in viewBox units. */
  room: number;
  /** The label's block, when a rail runs under it and it needs a plate (viewBox units). */
  plate?: Rect;
  /** The station, its label and its badges (viewBox units): what a callout keeps clear of. */
  rects: Rect[];
}

interface Layout {
  frame: Frame;
  boxes: Map<string, Box>;
}

/** Where a station is drawn, in the stage's own pixels: its centre, and its size on screen against its design size. */
type Pose = { x: number; y: number; ps: number };

/** Place `spec`'s nodes in a frame fitted for every step of the lesson, so switching steps never rescales. */
function layoutIn(spec: SceneSpec, frame: Frame): Layout {
  const { placed } = placeAll(sceneOf(spec), frame);
  const rects = [...placed.values()];
  const boxes = new Map<string, Box>();
  for (const n of spec.nodes) {
    const p = placed.get(nodeKey(n))!;
    const glyph = glyphOf(n);
    const size = SIZES[glyph];
    const s = frame.scale;
    // The waiting line runs left from the node, up to whatever sits to its left on the same row.
    const left = rects
      .filter((q) => q !== p && q.x < p.x && Math.abs(q.y - p.y) < (q.h + p.h) / 2)
      .flatMap((q) => q.rects)
      .filter((r) => r.y < p.y + p.h / 2 && r.y + r.h > p.y - p.h / 2)
      .map((r) => p.x - p.w / 2 - (r.x + r.w));
    boxes.set(n.id, {
      id: n.id,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      glyph,
      side: p.side,
      plate: p.plate ? p.label : undefined,
      rects: p.rects,
      room: Math.max(0, Math.min(p.x - p.w / 2, ...left.filter((d) => d > -p.w))),
      spots: slotSpots(glyph, size.w, size.h, n.slots ?? 0).map((q) => ({ x: p.x + q.x * s, y: p.y + q.y * s, r: q.r * s })),
    });
  }
  return { frame, boxes };
}

/** How many lanes (nodes across) and columns (steps along the flow) a scene has. */
function shapeOf(spec: SceneSpec) {
  const per = new Map<number, number>();
  for (const n of spec.nodes) per.set(n.at[0], (per.get(n.at[0]) ?? 0) + 1);
  return { lanes: Math.max(...per.values()), cols: per.size };
}

/** Rendered size of a node relative to its design size: what "big enough to read" is judged on. */
const nodeScale = (f: Frame) => f.k * f.scale;

/**
 * Biggest zoom on the stations of a wide, uncrowded scene. A single row may grow the most (it would otherwise fill
 * under a fifth of a desktop stage); the crowding check still stops it wherever a waiting line needs the room.
 */
const ZOOM_CEILING = (lanes: number) => (lanes <= 1 ? 2 : lanes <= 2 ? 1.45 : lanes <= 3 ? 1.2 : 1);

/**
 * Pick the layout for the box. Portrait boxes never squeeze a wide scene into the compact layout (only scenes of at
 * most two lanes and three columns may use it); landscape boxes never stack the scene vertically. The wide desktop
 * layout wins whenever its stations come out at 74% of design size or more; otherwise the biggest stations of the
 * other layouts win (a landscape box may still keep the wide one).
 */
function chooseFrame(scene: Scene, box: Size): Frame {
  const { lanes, cols } = shapeOf(scene.spec);
  const portrait = box.h >= box.w * 0.85;
  const modes: Mode[] = portrait ? (lanes <= 2 && cols <= 3 ? ["wide", "compact", "tall"] : ["wide", "tall"]) : ["wide", "compact"];
  // Layouts where every label found a clear side come first; then the biggest stations.
  const frames = modes.map((m) => fitFrame(scene, m, box));
  const better = (a: Frame, b: Frame) => (b.hits !== a.hits ? b.hits < a.hits : nodeScale(b) > nodeScale(a));
  const wide = frames[0];
  // Too small (or crowded) for the wide layout: the best of the rest, and on a portrait box never the wide one.
  if (nodeScale(wide) < 0.74 || wide.hits) return (portrait ? frames.slice(1) : frames).reduce((a, b) => (better(a, b) ? b : a));
  // A wide stage with spare height draws its stations larger, as long as nothing crowds and nothing has to shrink.
  let best = wide;
  for (let z = 1.05; z <= ZOOM_CEILING(lanes) + 1e-6; z += 0.05) {
    const f = fitFrame(scene, "wide", box, z);
    if (f.k < wide.k * 0.98 || f.hits || crowded(scene, f)) break;
    best = f;
  }
  return best;
}

/** True when stations, labels or the room a waiting line needs would collide at this frame's size. */
function crowded(scene: Scene, f: Frame) {
  const placed = [...placeAll(scene, f).placed.values()];
  // Room for the link and at least three columns of waiting requests between neighbours on a row.
  const lane = Math.max(56, 3 * (2 * dotRadius(f) + 2));
  const hits = (a: Rect, b: Rect, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i];
      const b = placed[j];
      const sameRow = Math.abs(a.y - b.y) < (a.h + b.h) / 2;
      if (sameRow && Math.abs(a.x - b.x) - (a.w + b.w) / 2 < lane) return true;
      if (a.rects.some((r) => b.rects.some((q) => hits(r, q, 4)))) return true;
    }
  }
  return false;
}

/** Request dots, in viewBox units: they grow with the stations, but never below 4.2 px on screen. */
const dotRadius = (f: Frame) => Math.max(6.4 * Math.max(0.9, f.scale), 4.2 / f.k);

/** Layouts to draw before the stage has measured itself (and on the server); CSS shows the one that suits the viewport. */
const NOMINAL: Record<"wide" | "compact", Size> = { wide: { w: 980, h: 700 }, compact: { w: 380, h: 360 } };


/** A link as its traffic uses it: the curve, the stretch of it requests travel, and that stretch's length, tabled. */
type Rail = { c: [Pt, Pt, Pt, Pt]; tA: number; tB: number; table: Float32Array };

/**
 * Where a request was last drawn. One on a rail also remembers its leg, and the hand-off it is in: how far from the
 * rail it was drawn when the leg began (`ox`, `oy`) and when that was, so the gap closes over a moment instead of in a
 * frame. `shade` is how far it stands back from the narration's focus, which glides too.
 */
type Seen = Pt & { leg?: string; ox?: number; oy?: number; at?: number; shade?: number };

/** A request's trail covers this much simulated time behind it: fast links draw long tails. */
const TRAIL_MS = 90;
const MAX_QUEUE_DRAWN = { wide: 24, compact: 18, tall: 12 };

/**
 * The stations of the last stage that left the screen (glyph and label), so the next lesson's intro builds only the
 * parts it adds. A module variable: it survives client navigation and is gone on reload, with no storage involved.
 */
let lastStage: Set<string> | null = null;
const sigOf = (n: NodeSpec) => `${glyphOf(n)}:${n.label}`;

/** The scene intro while it runs: each new part's place in the build order, and the parts the last stage had. */
interface Intro {
  at: number;
  rank: Map<string, number>;
  known: Set<string>;
  /** When the last part has landed (requests appear from then) and when the whole intro is over. */
  landed: number;
  until: number;
}

/** Live scene: SVG stations underneath, a canvas of moving requests on top. It fills its box. */
export function Stage({
  sim,
  spec,
  mode,
  reduced,
  label,
  drawRef,
  frameSpecs,
  focus,
  callout,
  follow,
  remember = true,
  explain,
}: {
  sim: Sim;
  spec: SceneSpec;
  mode: Mode | null;
  reduced: boolean;
  label: string;
  drawRef: RefObject<DrawFn | null>;
  /** Size the frame for all of these (every step of a lesson), so switching steps never rescales. */
  frameSpecs?: SceneSpec[];
  /** What the narration is about: those stations, rails and dots stay bright; everything else on the stage dims. */
  focus?: Focus | null;
  /** The current beat's words, shown beside what it points at when the stage has room (wide layouts only). */
  callout?: { id: string; text: string; waiting: boolean } | null;
  /** The request being followed: it gets a halo, and every other request steps back. */
  follow?: number | null;
  /** Leave its stations for the next lesson's intro to skip. Off for previews, which no lesson follows. */
  remember?: boolean;
  /** Each station's name opens a card about it (lessons and stories; not previews). */
  explain?: Explain;
}) {
  const scene = useMemo(() => (frameSpecs ? combine(frameSpecs) : sceneOf(spec)), [frameSpecs, spec]);
  const edges = useMemo(() => edgesOf(spec), [spec]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Size | null>(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width: w, height: h } = e.contentRect;
      if (w > 0 && h > 0) setBox((b) => (b && Math.abs(b.w - w) < 1 && Math.abs(b.h - h) < 1 ? b : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The frame depends only on the box and the lesson's combined scene, so it holds still while the scene runs.
  const frame = useMemo(() => (box ? chooseFrame(scene, box) : null), [scene, box]);
  const layout = useMemo(() => (frame ? layoutIn(spec, frame) : null), [spec, frame]);
  const guesses = useMemo(
    () =>
      layout
        ? null
        : (["wide", "compact"] as const).filter((m) => !mode || m === mode).map((m) => layoutIn(spec, fitFrame(scene, m, NOMINAL[m]))),
    [layout, spec, scene, mode],
  );

  // The intro: once, when the stage first has a layout. Parts build in along the flow; parts the last stage showed
  // are already there. Never under reduced motion, and never again on a resize or a step switch.
  const [intro, setIntro] = useState<{ started: boolean; run: Intro | null }>({ started: false, run: null });
  if (layout && !intro.started) {
    // Worked out in the render that first has a measured layout, so the scene never shows for a frame before its intro.
    const known = lastStage ?? new Set<string>();
    const fresh = spec.nodes.filter((n) => !known.has(sigOf(n)));
    let run: Intro | null = null;
    if (!reduced && fresh.length) {
      const along = [...new Set(fresh.map((n) => n.at[0]))].sort((a, b) => a - b);
      const at = performance.now();
      const last = INTRO.step * (along.length - 1);
      run = { at, known, rank: new Map(fresh.map((n) => [n.id, along.indexOf(n.at[0])])), landed: at + last + INTRO.node, until: at + last + DUR.fast + INTRO.stroke };
    }
    setIntro({ started: true, run });
  }
  const mountedAt = useRef(0);
  const specRef = useRef(spec);
  specRef.current = spec;
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
  const run = intro.run;
  useEffect(() => {
    if (!run) return;
    const t = setTimeout(() => setIntro({ started: true, run: null }), run.until - performance.now() + 50);
    return () => clearTimeout(t);
  }, [run]);
  useEffect(() => {
    mountedAt.current = performance.now();
    return () => {
      // A real unmount, not a development double-mount: remember what this stage showed.
      if (rememberRef.current && performance.now() - mountedAt.current > 300) lastStage = new Set(specRef.current.nodes.map(sigOf));
    };
  }, []);

  // The stations in focus (a rail's two ends count), keyed by content so a new focus object each render costs nothing.
  const focusKey = JSON.stringify(focus ?? null);
  const focusSet = useMemo(() => {
    const f = JSON.parse(focusKey) as Focus | null;
    const ids = [...(f?.nodes ?? []), ...(f?.link ?? [])];
    return ids.length ? new Set(ids) : null;
  }, [focusKey]);
  const dotFocus = focus?.dots ?? null;
  const live = useRef({ sim, reduced, layout, box, intro: run, focus: focusSet, dots: dotFocus, follow: follow ?? null });
  live.current = { sim, reduced, layout, box, intro: run, focus: focusSet, dots: dotFocus, follow: follow ?? null };
  const st = useRef({
    vis: new Map<number, Seen>(),
    /** The simulated moment last drawn: a frame much later (a skip to the next beat) hands nothing off. */
    drawn: 0,
    fx: [] as FxDraw[],
    lastFx: -1,
    sim: null as Sim | null,
    palette: null as Palette | null,
    paletteAt: 0,
    edition: "",
    paths: new Map<string, Rail>(),
    pathsFor: null as Layout | null,
    throttle: new Map<string, number>(),
    switchAt: 0,
    pops: new Map<number, number>(),
    dots: new Batch(),
    trails: new Trails(),
    /** Where the followed request has been on screen, for its path. */
    path: { id: 0, pts: [] as Pt[] },
  });

  // One clock for a change of layout (CLAUDE.md, Motion). When a step, a knob or a story's design moves the stations,
  // each glides from where it was last drawn to its new place, and its rails and everything on the canvas go with it:
  // `pose` gives the layout as it stands this frame, and writes the stations' and rails' places into the page itself.
  // React renders the final layout once. A CSS transition would be a second clock (rails would come loose from their
  // stations), and rendering every frame would cost the frame budget.
  const glide = useRef<{ at: number; from: Map<string, Pose> } | null>(null);
  const posed = useRef<{ layout: Layout | null; box: Size | null; at: Map<string, Pose> }>({ layout: null, box: null, at: new Map() });
  const pose = useRef((real: number): Layout | null => {
    const { layout: L, box, reduced } = live.current;
    const wrap = wrapRef.current;
    if (!L || !box || !wrap) return L;
    const { frame, boxes } = L;
    const k = Math.min(box.w / frame.W, box.h / frame.H);
    const ox = (box.w - frame.W * k) / 2;
    const oy = (box.h - frame.H * k) / 2;
    const rest = (b: Box): Pose => ({ x: b.x * k + ox, y: b.y * k + oy, ps: k * frame.scale });
    // Write a layout's places into the page: each station's transform, and each rail's path between its two.
    const write = (boxes: Map<string, Box>, at: Map<string, Pose> | null) => {
      for (const el of wrap.querySelectorAll<SVGGElement>(".stage-svg [data-node]")) {
        const b = boxes.get(el.dataset.node!);
        if (!b) continue;
        const s = at?.get(b.id) ? at.get(b.id)!.ps / k : frame.scale;
        el.style.transform = `translate(${b.x}px, ${b.y}px) scale(${s})`;
        el.style.setProperty("--ns", String(s));
      }
      for (const el of wrap.querySelectorAll<SVGGElement>(".stage-svg [data-link]")) {
        const [from, to] = el.dataset.link!.split("~");
        const a = boxes.get(from);
        const b = boxes.get(to);
        if (!a || !b) continue;
        const [t0, t1] = railSpan(a, b, frame.mode, frame.k);
        const d = pathD(subCurve(curve(a, b, frame.mode), t0, t1));
        for (const path of el.querySelectorAll("path.rail, path.rail-core, path.link-flow, path.link")) path.setAttribute("d", d);
      }
    };
    const was = posed.current;
    if (was.layout !== L || was.box !== box) {
      // A new layout glides in from the last one, unless it is the first, the box changed (a resize), the layout turned
      // (wide to tall), or motion is reduced: those are cuts.
      const from = was.layout && was.box === box && was.layout.frame.mode === frame.mode && !reduced ? was.at : null;
      const moves = !!from && [...boxes.values()].some((b) => {
        const p = from.get(b.id);
        const to = rest(b);
        return !!p && (Math.abs(p.x - to.x) > 0.5 || Math.abs(p.y - to.y) > 0.5 || Math.abs(p.ps - to.ps) > 0.005);
      });
      const cutShort = !!glide.current && !moves;
      glide.current = moves ? { at: real, from: new Map(from) } : null;
      was.layout = L;
      was.box = box;
      if (cutShort) {
        write(boxes, null);
        wrap.removeAttribute("data-moving");
      }
    }
    const g = glide.current;
    const u = g ? (real - g.at) / DUR.switch : 1;
    if (!g || u >= 1) {
      if (g) {
        // Landed: the page holds exactly what React rendered again.
        glide.current = null;
        write(boxes, null);
        wrap.removeAttribute("data-moving");
      }
      was.at = new Map([...boxes.values()].map((b) => [b.id, rest(b)]));
      return L;
    }
    const e = easeOutQuint(Math.max(0, u));
    const moved = new Map<string, Box>();
    const at = new Map<string, Pose>();
    for (const b of boxes.values()) {
      const to = rest(b);
      const from = g.from.get(b.id) ?? to;
      const p = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, ps: from.ps + (to.ps - from.ps) * e };
      at.set(b.id, p);
      const x = (p.x - ox) / k;
      const y = (p.y - oy) / k;
      const dx = x - b.x;
      const dy = y - b.y;
      moved.set(b.id, dx || dy ? { ...b, x, y, spots: b.spots.map((q) => ({ x: q.x + dx, y: q.y + dy, r: q.r })) } : b);
    }
    was.at = at;
    write(moved, at);
    wrap.setAttribute("data-moving", "");
    return { frame, boxes: moved };
  });
  // The glide starts in the commit that brings the new layout, so the page never shows it at rest for a frame first.
  useLayoutEffect(() => {
    pose.current(performance.now());
  }, [layout, box]);

  useEffect(() => {
    drawRef.current = (dt: number) => {
      const { sim, reduced, box, intro, focus, dots: dotFocus, follow } = live.current;
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      const real = performance.now();
      // The layout as it stands this frame: mid-glide after a change, at rest otherwise.
      const L = pose.current(real);
      if (!L || !box || !canvas || !wrap) return;
      const mode = L.frame.mode;
      const s = st.current;
      if (s.sim !== sim) {
        // Another step's world: its requests fade in once the stations have started to move (the switch's first beat).
        if (s.sim) s.switchAt = real;
        s.sim = sim;
        s.vis.clear();
        s.fx = [];
        // What happened before this world was on screen is not replayed as a burst of rings.
        s.lastFx = sim.fx.length ? sim.fx[sim.fx.length - 1].t : -1;
        s.pops.clear();
      }
      // While stations glide, a request waiting or working at one moves with it (its smoothing would trail behind).
      const before = s.pathsFor;
      const drift = before && before !== L && before.frame === L.frame && glide.current ? before.boxes : null;
      if (s.pathsFor !== L) {
        s.paths.clear();
        s.pathsFor = L;
      }
      // Colours are read again once a second, and at once when the edition changes (night or day).
      const edition = document.documentElement.dataset.theme ?? "";
      if (!s.palette || s.edition !== edition || real - s.paletteAt > 1000) {
        s.edition = edition;
        const cs = getComputedStyle(wrap);
        const v = (n: string) => cs.getPropertyValue(n).trim();
        s.palette = {
          req: v("--dot-req"),
          ok: v("--dot-ok"),
          slow: v("--dot-slow"),
          err: v("--dot-err"),
          stale: v("--dot-stale"),
          turned: v("--dot-turned"),
          ink: v("--ink"),
          muted: v("--muted"),
          font: v("--font-diagram-mono") || "monospace",
        };
        s.paletteAt = real;
      }
      const P = s.palette;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      // The measured box, not a layout read: the canvas fills the stage exactly.
      const cw = box.w;
      const ch = box.h;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Letterbox exactly like the SVG underneath (preserveAspectRatio="xMidYMid meet").
      const k = Math.min(cw / L.frame.W, ch / L.frame.H);
      const ox = (cw - L.frame.W * k) / 2;
      const oy = (ch - L.frame.H * k) / 2;
      ctx.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oy * dpr);
      // Requests wait for the intro's stations to land, and fade in after a step switch's first beat.
      const since = (t: number) => easeOut(Math.min(1, Math.max(0, (real - t) / DUR.base)));
      const fade = reduced ? 1 : since(s.switchAt + BEAT) * (intro ? since(intro.landed) : 1);

      const now = sim.now;
      const slo = sim.spec.sloMs;
      const R = dotRadius(L.frame);
      // Spacing of a waiting line: dots never overlap at rest, however large they are drawn.
      const pitch = 2 * R + 2;
      const place = (r: Req, target: Pt) => {
        let prev: Pt | undefined = s.vis.get(r.id);
        const stood = prev && drift?.get(r.at);
        const stands = stood && L.boxes.get(r.at);
        if (prev && stood && stands) prev = { x: prev.x + stands.x - stood.x, y: prev.y + stands.y - stood.y };
        const p =
          prev && !reduced
            ? { x: smooth(prev.x, target.x, dt, SMOOTH.queue), y: smooth(prev.y, target.y, dt, SMOOTH.queue) }
            : target;
        next.set(r.id, p);
        return p;
      };
      const next = new Map<number, Seen>();
      // A skip ahead (or a restart) is a cut, not a moment to glide through.
      const cut = now < s.drawn || now - s.drawn > 150;
      s.drawn = now;

      const path = (from: string, to: string) => {
        const key = `${from}>${to}`;
        let e = s.paths.get(key);
        if (!e) {
          const a = L.boxes.get(from);
          const b = L.boxes.get(to);
          if (!a || !b) return null;
          const c = curve(a, b, mode);
          const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) * 1.05);
          // Traffic runs on the rail's own stretch (on phones it starts and ends beneath a label below a node), and
          // otherwise starts just outside the station.
          const [s0, s1] = railSpan(a, b, mode, k);
          const tA = s0 > 0 ? s0 : Math.min(0.4, (Math.min(a.w, a.h) / 2 + 3) / len);
          const tB = s1 < 1 ? s1 : Math.max(0.6, 1 - (Math.min(b.w, b.h) / 2 + 3) / len);
          e = { c, tA, tB, table: arcTable(c, tA, tB) };
          s.paths.set(key, e);
        }
        return e;
      };
      // Where a travelling request is at simulated time `t`: along its link, on its own lane of the rail.
      const along = (r: Req, e: Rail, t: number, lane: number) => {
        const span = r.t1 - r.t0;
        return pointAt(e, span > 0 ? Math.min(1, Math.max(0, (t - r.t0) / span)) : 1, lane);
      };
      // Progress is a share of the trip's time, and so of the rail's length: a request crosses at an even speed.
      const pointAt = (e: Rail, prog: number, lane: number) => {
        const u = uAt(e.table, e.tA, e.tB, prog);
        const a = bezier(e.c, u);
        const b = bezier(e.c, Math.min(1, u + 0.01));
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { p: { x: a.x - ((b.y - a.y) / d) * lane, y: a.y + ((b.x - a.x) / d) * lane }, prog };
      };

      // Requests that are waiting, working or parked at a node; and each waiting line's pressure.
      const positions = new Map<number, { p: Pt; work?: number; size?: number }>();
      const overflow: { x: number; y: number; n: number; inside: boolean }[] = [];
      const heldRings: { p: Pt; late: boolean; r: number }[] = [];
      const caps = new Map<string, number>();
      for (const n of sim.list) {
        const b = L.boxes.get(n.spec.id);
        if (!b || !n.on) continue;
        const inside = n.spec.kind === "queue";
        const squeeze = squeezeOf(n.queue.length);
        // A queue node holds its line inside the body; elsewhere the line stops where the room to the left runs out.
        const cap = inside
          ? 2 * Math.floor((b.w / L.frame.scale - 24) / 11)
          : mode === "tall"
            ? MAX_QUEUE_DRAWN.tall
            : Math.min(MAX_QUEUE_DRAWN[mode], 3 * Math.max(1, Math.floor((b.room - 6) / (pitch * squeeze))));
        caps.set(n.spec.id, cap);
        const cell = inside ? Math.min(R, 4.6 * L.frame.scale) : undefined;
        n.queue.forEach((r, i) => {
          if (i < cap) positions.set(r.id, { p: queueSpot(n, b, i, mode, pitch), size: cell });
          else if (i === cap) {
            const last = queueSpot(n, b, cap - 1, mode, pitch);
            overflow.push({ ...last, n: n.queue.length - cap, inside });
          }
        });
        if (!inside && n.queue.length && n.spec.slots) {
          const full = n.spec.queueMax ?? n.spec.slots * 6;
          const tail = queueSpot(n, b, Math.min(cap, n.queue.length) - 1, mode, pitch);
          wedge(ctx, b, tail, mode, pitch, (n.queue.length / full) * fade, P.slow);
        }
        n.work.forEach((r, i) => {
          const spot = b.spots[i];
          const pct = r.doneAt > r.started ? Math.min(1, (now - r.started) / (r.doneAt - r.started)) : 1;
          positions.set(r.id, { p: spot ?? { x: b.x, y: b.y }, work: pct, size: spot?.r });
        });
        n.held.forEach((r, j) => {
          const spot = b.spots[n.work.length + j];
          if (spot) heldRings.push({ p: spot, late: now - r.first > slo, r: spot.r });
        });
        let pi = 0;
        for (const r of n.parked) {
          if (r.phase !== "parked") continue;
          positions.set(r.id, { p: parkSpot(b, pi++, mode, pitch) });
        }
        for (const list of n.waiters.values()) {
          for (const r of list) {
            if (r.phase !== "parked") continue;
            positions.set(r.id, { p: parkSpot(b, pi++, mode, pitch) });
          }
        }
        // Waiting at the sender to go out (for a connection, or for room in the window): rows above it.
        for (const r of n.sendq.slice(0, 24)) positions.set(r.id, { p: parkSpot(b, pi++, mode, pitch) });
      }

      ctx.lineWidth = 1.6;
      ctx.globalAlpha = fade;
      for (const h of heldRings) {
        ctx.strokeStyle = h.late ? P.slow : P.req;
        ctx.beginPath();
        ctx.arc(h.p.x, h.p.y, h.r - 0.6, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Focus: requests the narration isn't about step back. A followed request outranks any focus.
      const kind = (r: Req, look: Look) => {
        switch (dotFocus) {
          case "waiting":
            return r.phase === "wait" && (!focus || focus.has(r.at));
          case "late":
            return look.color === P.slow;
          case "gaveup":
            return look.shape === "ring" && look.color === P.err;
          case "stale":
            return look.shape === "donut";
          case "turned":
            return look.shape === "square" && look.color === P.turned;
          case "failed":
            return look.shape === "diamond";
          default:
            return true;
        }
      };
      const dim = (r: Req, look: Look) => {
        if (follow) return r.id === follow ? 1 : 0.3;
        if (dotFocus) return kind(r, look) ? 1 : 0.3;
        return focus && !focus.has(r.at) && !focus.has(r.to) && !focus.has(r.from) ? 0.4 : 1;
      };
      let halo: { p: Pt; size: number } | null = null;
      const atClient = (id: string) => sim.nodes.get(id)?.spec.kind === "client";
      const fromCache = (id: string) => sim.nodes.get(id)?.spec.kind === "cache";
      const popped = new Set<number>();
      const wipes: { look: { color: string; shape: Parameters<typeof shape>[1] }; alpha: number; p: Pt; size: number; work: number }[] = [];
      const streams: { color: string; alpha: number; pts: Pt[]; size: number }[] = [];
      for (const r of sim.reqs) {
        if (r.phase === "gone") continue;
        const look = styleOf(r, now, slo, P);
        if (!look) continue;
        let p: Pt;
        let work: number | undefined;
        let base = look.small ? R * 0.5 : R;
        let size = base;
        if (r.phase === "travel") {
          const e = path(r.from, r.to);
          if (!e) continue;
          const lane = look.small ? 0 : 4 * Math.max(1, L.frame.scale);
          let at = along(r, e, now, lane);
          size = base * (r.cost > 1 ? 1.35 : 1);
          if (r.xfer > 0 && r.t1 - r.t0 > r.xfer) {
            // A payload on a thin link: its head crosses at the link's latency and its tail follows one transfer time
            // behind, so a big answer on a thin pipe is a bar along the rail, not a dot.
            const head = r.t1 - r.t0 - r.xfer;
            const hp = Math.min(1, Math.max(0, (now - r.t0) / head));
            const tp = Math.min(1, Math.max(0, (now - r.t0 - r.xfer) / head));
            at = { p: pointAt(e, hp, lane).p, prog: hp };
            // Centred on the rail and a little thinner than a dot, so it never covers the rail's caption.
            if (hp - tp > 0.01) streams.push({ color: look.color, alpha: look.alpha * fade * dim(r, look), pts: [0, 0.25, 0.5, 0.75, 1].map((f) => pointAt(e, tp + (hp - tp) * f, 0).p), size });
          }
          p = at.p;
          // Hand-off: a request starting a new leg (out of a work slot, or straight through a station that takes no time)
          // was last drawn somewhere else. It is still on its rail in every sum; only the drawing closes the gap, over a
          // moment of real time, so it never jumps and never runs late.
          const leg = `${r.from}>${r.to}`;
          const seen = s.vis.get(r.id);
          let hand: { ox: number; oy: number; at: number } | null = null;
          if (seen && !reduced && !cut && !r.xfer) {
            if (seen.leg !== leg) {
              const from = L.boxes.get(r.from);
              const far = Math.hypot(seen.x - p.x, seen.y - p.y);
              if (far > 1 / k && far < 2 * Math.max(from?.w ?? 40, from?.h ?? 40)) hand = { ox: seen.x - p.x, oy: seen.y - p.y, at: real };
            } else if (seen.at !== undefined && real - seen.at < DUR.fast) hand = { ox: seen.ox!, oy: seen.oy!, at: seen.at };
          }
          const left = hand ? 1 - easeOut((real - hand.at) / DUR.fast) : 0;
          const dx = hand ? hand.ox * left : 0;
          const dy = hand ? hand.oy * left : 0;
          if (hand) p = { x: p.x + dx, y: p.y + dy };
          next.set(r.id, hand ? { x: p.x, y: p.y, leg, ...hand } : { x: p.x, y: p.y, leg });
          if (!reduced) {
            // Requests grow out of the client and shrink back into it, so they don't pop in and out.
            if (r.dir === 1 && atClient(r.from) && at.prog < 0.18) size *= 0.45 + (0.55 * at.prog) / 0.18;
            if (r.dir === -1 && atClient(r.to) && at.prog > 0.82) size *= 1 - (0.6 * (at.prog - 0.82)) / 0.18;
            // A cache hit leaves with a short pop: answered on the spot.
            if (r.hit && r.dir === -1 && fromCache(r.from)) {
              const start = s.pops.get(r.id) ?? real;
              s.pops.set(r.id, start);
              popped.add(r.id);
              const u = (real - start) / DUR.fast;
              if (u < 1) size *= 1 + 0.35 * Math.sin(Math.PI * u);
            }
            // Its trail: where it was a moment of simulated time ago (a stretched payload is its own trail).
            if (r.op !== "probe" && !r.xfer && now - TRAIL_MS < r.t1) {
              const from = Math.max(r.t0, now - TRAIL_MS);
              // Its trail stays on it through a hand-off.
              const pts = [0, 1 / 3, 2 / 3, 1].map((f) => {
                const q = along(r, e, from + (now - from) * f, lane).p;
                return hand ? { x: q.x + dx, y: q.y + dy } : q;
              });
              if (Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y) > size) s.trails.add(look.color, pts);
            }
          }
        } else {
          const pos = positions.get(r.id);
          if (!pos) continue;
          p = place(r, pos.p);
          work = pos.work;
          if (pos.size && !look.small) base = pos.size;
          size = base * (r.cost > 1 ? 1.35 : 1);
        }
        // Stepping back from the focus (or forward into it) takes the moment the stations and rails take.
        const want = dim(r, look);
        const was = s.vis.get(r.id)?.shade;
        const shade = reduced || was === undefined || Math.abs(was - want) < 0.01 ? want : smooth(was, want, dt, SMOOTH.focus);
        const kept = next.get(r.id);
        if (kept) kept.shade = shade;
        const alpha = look.alpha * fade * shade;
        if (r.id === follow) halo = { p, size };
        if (work !== undefined && !reduced) wipes.push({ look, alpha, p, size, work });
        else s.dots.add(look, alpha, p.x, p.y, size);
      }
      for (const id of s.pops.keys()) if (!popped.has(id)) s.pops.delete(id);
      // The followed request's way so far: a fine ink line behind it.
      if (follow !== s.path.id) s.path = { id: follow ?? 0, pts: [] };
      if (halo) {
        const h: { p: Pt } = halo;
        const end = s.path.pts[s.path.pts.length - 1];
        if (!end || Math.hypot(end.x - h.p.x, end.y - h.p.y) > 3 / k) s.path.pts.push(h.p);
      }
      if (s.path.pts.length > 1) {
        ctx.save();
        ctx.strokeStyle = P.ink;
        ctx.globalAlpha = 0.45 * fade;
        ctx.lineWidth = 1.5 / k;
        ctx.setLineDash([3 / k, 4 / k]);
        ctx.beginPath();
        s.path.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.stroke();
        ctx.restore();
      }
      s.trails.draw(ctx, 2.2 / k, fade);
      ctx.lineCap = "round";
      for (const st of streams) {
        ctx.strokeStyle = st.color;
        ctx.globalAlpha = st.alpha * 0.85;
        ctx.lineWidth = st.size * 1.1;
        ctx.beginPath();
        st.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.stroke();
      }
      ctx.lineCap = "butt";
      ctx.globalAlpha = 1;
      s.dots.draw(ctx);
      // Requests in service: a ghost of the dot with a clock-wipe of the work still to do.
      for (const w of wipes) {
        ctx.fillStyle = w.look.color;
        ctx.globalAlpha = w.alpha * 0.3;
        shape(ctx, w.look.shape, w.p.x, w.p.y, w.size);
        ctx.globalAlpha = w.alpha;
        ctx.beginPath();
        ctx.moveTo(w.p.x, w.p.y);
        ctx.arc(w.p.x, w.p.y, w.size, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - w.work));
        ctx.closePath();
        ctx.fill();
      }
      // A halo in ink around the followed request: never a dot colour, since it is not a state of the request.
      if (halo) {
        const h: { p: Pt; size: number } = halo;
        ctx.globalAlpha = fade;
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 2 / k;
        ctx.beginPath();
        ctx.arc(h.p.x, h.p.y, h.size + 4 / k, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      s.vis = next;

      if (overflow.length) {
        ctx.fillStyle = P.muted;
        ctx.font = `600 ${TEXT.sub / k}px ${P.font}`;
        ctx.textAlign = "center";
        for (const o of overflow) {
          if (o.inside) ctx.fillText(`+${o.n}`, o.x - 4, o.y - 12);
          else if (mode !== "tall") ctx.fillText(`+${o.n}`, o.x - pitch - 8, o.y + 4);
          else ctx.fillText(`+${o.n}`, o.x + pitch + 10, o.y + 4);
        }
      }

      // Effects. Rings for a station changing state (and a faint one for a cache's hit or miss, or a lookup the existence
      // check answered); drops fall from a full line's tail; a message lost on its link leaves a cross where it vanished;
      // a miss's copy slides into the cache's bar, and an eviction drops out of the cache.
      for (const f of sim.fx) {
        if (f.t <= s.lastFx) continue;
        const b = L.boxes.get(f.node);
        const n = sim.nodes.get(f.node);
        if (!b || !n) continue;
        const drawn = RINGS.has(f.kind) || FAINT.has(f.kind) || f.kind === "drop" || f.kind === "lost" || f.kind === "fill" || f.kind === "evict" || f.kind === "late";
        if (!drawn) continue;
        // Rings at most one per node and kind every 250 ms (hits and misses share one budget); the rest a little faster.
        const key = `${f.node}:${FAINT.has(f.kind) ? "outcome" : f.kind}`;
        if (real - (s.throttle.get(key) ?? 0) < (RINGS.has(f.kind) || FAINT.has(f.kind) ? 250 : f.kind === "drop" || f.kind === "lost" ? 70 : 90)) continue;
        s.throttle.set(key, real);
        // A drop's toss comes from its own moment, not from chance: the same run looks the same every time.
        const toss = (salt: number) => {
          const h = Math.sin(f.t * 12.9898 + (f.slot ?? 0) * 78.233 + salt) * 43758.5453;
          return h - Math.floor(h);
        };
        const fx: FxDraw = { kind: f.kind, x: b.x, y: b.y, r: Math.max(b.w, b.h) / 2, born: real, vx: (toss(1) - 0.5) * 70, vy: -70 - toss(2) * 40 };
        if (f.kind === "drop" && f.slot !== undefined) {
          const cap = caps.get(f.node) ?? 1;
          Object.assign(fx, queueSpot(n, b, Math.max(0, Math.min(f.slot, cap - 1)), mode, pitch));
        } else if (f.kind === "lost" && f.link) {
          const e = path(f.link.from, f.link.to);
          if (!e) continue;
          // On the lane its request was travelling, where the dot was last seen.
          Object.assign(fx, pointAt(e, f.link.frac, 4 * Math.max(1, L.frame.scale)).p);
        } else if (f.kind === "fill" || f.kind === "evict") {
          const sc = L.frame.scale;
          const cap = n.spec.capacity ?? 1;
          const barX = (u: number) => b.x - b.w / 2 + 12 * sc + (b.w - 24 * sc) * u;
          const barY = b.y + b.h / 2 - 9.5 * sc;
          if (f.kind === "fill") Object.assign(fx, { x: b.x + b.w / 2 - 6 * sc, y: b.y, tx: barX(Math.min(1, n.cache.size / cap)), ty: barY });
          else Object.assign(fx, { x: barX(0.12), y: b.y + b.h / 2 });
        } else if (f.kind === "late") {
          // An event too late for its window: a count that drops out of the bottom of the processor, never counted.
          Object.assign(fx, { y: b.y + b.h / 2 });
        }
        s.fx.push(fx);
      }
      if (sim.fx.length) s.lastFx = sim.fx[sim.fx.length - 1].t;
      if (s.fx.length > 90) s.fx = s.fx.slice(-60);
      s.fx = s.fx.filter((f) => drawFx(ctx, f, real, P, reduced, R));
    };
    return () => {
      drawRef.current = null;
    };
  }, [drawRef]);

  // Where the callout may go, in CSS px: beside what the beat points at, clear of every station and label. Wide
  // layouts only; phones and crowded stages carry the words in the strip.
  const spot = useMemo<CalloutSpot | null>(() => {
    if (!layout || !box || layout.frame.mode !== "wide") return null;
    const f = JSON.parse(focusKey) as Focus | null;
    const { frame, boxes } = layout;
    const k = Math.min(box.w / frame.W, box.h / frame.H);
    const ox = (box.w - frame.W * k) / 2;
    const oy = (box.h - frame.H * k) / 2;
    const px = (r: Rect): Rect => ({ x: r.x * k + ox, y: r.y * k + oy, w: r.w * k, h: r.h * k });
    // Rail captions are labels too: a callout never covers one, and one pointing at a rail keeps clear of its caption.
    const captions = new Map<string, Rect>();
    for (const e of edges) {
      const text = linkLabel(spec, e.a, e.b);
      const p = boxes.get(e.a);
      const q = boxes.get(e.b);
      if (text && p && q) captions.set(`${e.a}~${e.b}`, linkLabelRect(text, p, q, frame.mode, k));
    }
    let anchor: Rect | null = null;
    let block: Rect | null = null;
    const b = f?.nodes?.[0] ? boxes.get(f.nodes[0]) : undefined;
    if (b) {
      const body = { x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h };
      anchor = body;
      block = unionOf(b.rects);
      if (f?.dots === "waiting" && b.room > 0) {
        // The line in front of the station: point at where it forms.
        const len = Math.min(b.room, b.w * 1.4);
        anchor = { x: b.x - b.w / 2 - len, y: b.y - b.h * 0.3, w: len, h: b.h * 0.6 };
        block = unionOf([anchor, ...b.rects]);
      }
    } else if (f?.link) {
      const [p, q] = f.link.map((id) => boxes.get(id));
      if (p && q) {
        // The middle of the rail; when its caption sits there, the top of the caption, so the leader doesn't cross it.
        const caption = captions.get(`${f.link[0]}~${f.link[1]}`) ?? captions.get(`${f.link[1]}~${f.link[0]}`);
        const mid = bezier(curve(p, q, frame.mode), 0.5);
        const y = caption ? Math.min(mid.y, caption.y) : mid.y;
        anchor = { x: mid.x - 4, y: y - 4, w: 8, h: 8 };
        block = caption ? unionOf([anchor, caption]) : anchor;
      }
    }
    if (!anchor || !block) return null;
    const rails = edges.flatMap((e) => {
      const p = boxes.get(e.a);
      const q = boxes.get(e.b);
      if (!p || !q) return [];
      const c = curve(p, q, frame.mode);
      return [Array.from({ length: 21 }, (_, i) => bezier(c, i / 20)).map((pt) => ({ x: pt.x * k + ox, y: pt.y * k + oy }))];
    });
    const obstacles = [...[...boxes.values()].flatMap((x) => x.rects), ...captions.values()].map(px);
    return { anchor: px(anchor), block: px(block), obstacles, rails, box };
  }, [layout, box, focusKey, edges, spec]);

  // Each station's name (with its body) is a button over the stage, at least 40 px square, that opens its card: on a
  // hover with a mouse, while the pointer stays; pinned by a click or a tap. The card follows its station when the
  // stage moves (a resize, a step switch), and closes when the station leaves the scene.
  const hits = useMemo(() => {
    if (!explain || !layout || !box) return [];
    const { frame, boxes } = layout;
    const k = Math.min(box.w / frame.W, box.h / frame.H);
    const out = spec.nodes.flatMap((n) => {
      const b = boxes.get(n.id);
      if (!b) return [];
      const r = unionOf(b.rects);
      const w = Math.max(40, r.w * k);
      const h = Math.max(40, r.h * k);
      return [{ n, x: r.x * k + (box.w - frame.W * k) / 2 - (w - r.w * k) / 2, y: r.y * k + (box.h - frame.H * k) / 2 - (h - r.h * k) / 2, w, h }];
    });
    // Reading order: along the flow, then across it (the arrow keys move between them in this order).
    return out.sort((a, b) => (Math.abs(a.x - b.x) > 24 ? a.x - b.x : a.y - b.y));
  }, [explain, layout, box, spec]);
  const [part, setPart] = useState<{ id: string; pinned: boolean } | null>(null);
  const hover = useRef(0);
  const hitEls = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (part && !spec.nodes.some((n) => n.id === part.id)) setPart(null);
  }, [spec, part]);
  useEffect(() => () => clearTimeout(hover.current), []);
  // The card stays a moment after it is closed, to leave; while it does it still belongs to its station.
  const cards = useLeaving(part && explain ? part : null, part ? "card" : null, reduced ? 0 : DUR.exit);
  const partId = cards[0]?.value.id;
  const anchor = useCallback(() => (partId ? hitEls.current.get(partId) : undefined), [partId]);
  const closePart = useCallback(() => setPart(null), []);
  const holdPart = useCallback(() => clearTimeout(hover.current), []);
  const leave = useCallback(() => {
    clearTimeout(hover.current);
    hover.current = window.setTimeout(() => setPart((p) => (p?.pinned ? p : null)), HOLD.cardGrace);
  }, []);
  // One Tab stop for the stations: arrow keys, Home and End move between them.
  const [roving, setRoving] = useState<string | null>(null);
  const tabStop = hits.some((h) => h.n.id === roving) ? roving : hits[0]?.n.id;
  const onHitKey = (e: React.KeyboardEvent, i: number) => {
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: hits.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const id = hits[(to + hits.length) % hits.length].n.id;
    setRoving(id);
    hitEls.current.get(id)?.focus();
    // A card already open follows the focus to the next station.
    setPart((p) => (p ? { id, pinned: p.pinned } : p));
  };
  const hitAt = hits.find((h) => h.n.id === partId);
  // A beat's words leave as the next beat's arrive.
  const callouts = useLeaving(callout && spot && !run ? { text: callout.text, waiting: callout.waiting, spot } : null, callout?.id, reduced ? 0 : DUR.exit);

  return (
    <div
      className="stage"
      ref={wrapRef}
      data-mode={layout?.frame.mode ?? "auto"}
      data-hits={layout?.frame.hits}
      data-intro={run ? "" : undefined}
      data-focus={focusSet ? "" : undefined}
    >
      {/* The measured layout replaces the first guess outright: stations never glide from a guessed place. */}
      {(layout ? [layout] : (guesses ?? [])).map((l) => (
        <StageSvg
          key={`${layout ? "" : "guess-"}${l.frame.mode}`}
          sim={sim}
          spec={spec}
          layout={l}
          edges={edges}
          label={label}
          reduced={reduced}
          intro={run}
          focus={focusSet}
          sockets={!!focus?.sockets}
          cue={!!explain}
        />
      ))}
      <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" />
      {callouts.map((c) => (
        <Callout key={c.key} id={c.key} text={c.value.text} spot={c.value.spot} waiting={c.value.waiting} leaving={c.leaving} />
      ))}
      {hits.map(({ n, x, y, w, h }, i) => (
        <button
          key={n.id}
          ref={(el) => {
            if (el) hitEls.current.set(n.id, el);
            else hitEls.current.delete(n.id);
          }}
          type="button"
          className="part-hit"
          style={{ left: x, top: y, width: w, height: h }}
          tabIndex={n.id === tabStop ? 0 : -1}
          aria-label={`What is ${n.label}?`}
          aria-haspopup="dialog"
          aria-expanded={part?.id === n.id}
          onKeyDown={(e) => onHitKey(e, i)}
          onFocus={() => setRoving(n.id)}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse" || part?.pinned) return;
            clearTimeout(hover.current);
            hover.current = window.setTimeout(() => setPart({ id: n.id, pinned: false }), HOLD.card);
          }}
          onPointerLeave={(e) => e.pointerType === "mouse" && leave()}
          onClick={() => {
            clearTimeout(hover.current);
            setPart((p) => (p?.pinned && p.id === n.id ? null : { id: n.id, pinned: true }));
          }}
        />
      ))}
      {cards.map((c) => (
        <Suspense key={c.key} fallback={null}>
          <PartCard
            id={c.value.id}
            pinned={c.value.pinned}
            leaving={c.leaving}
            anchor={anchor}
            spot={hitAt ? `${Math.round(hitAt.x)},${Math.round(hitAt.y)},${Math.round(hitAt.w)}` : ""}
            sim={sim}
            spec={spec}
            explain={explain!}
            onClose={closePart}
            onHold={holdPart}
            onLeave={leave}
          />
        </Suspense>
      ))}
    </div>
  );
}

/** A cubic curve's length, from 16 straight pieces (close enough to time a stroke drawing itself). */
function lengthOf(c: [Pt, Pt, Pt, Pt]) {
  let len = 0;
  let p = c[0];
  for (let i = 1; i <= 16; i++) {
    const q = bezier(c, i / 16);
    len += Math.hypot(q.x - p.x, q.y - p.y);
    p = q;
  }
  return len;
}

/** Parts a step switch (or a knob) took away: they fade out where they were, then unmount. */
interface Leaving {
  nodes: NodeSpec[];
  edges: Edge[];
  layout: Layout;
}

function StageSvg({
  sim,
  spec,
  layout,
  edges,
  label,
  reduced,
  intro,
  focus,
  sockets,
  cue,
}: {
  sim: Sim;
  spec: SceneSpec;
  layout: Layout;
  edges: Edge[];
  label: string;
  reduced: boolean;
  intro: Intro | null;
  focus: Set<string> | null;
  /** Outline the focused stations' sockets (their workers). */
  sockets: boolean;
  /** Underline each station's name with dots: it opens a card. */
  cue: boolean;
}) {
  const { frame, boxes } = layout;
  const k = frame.k;
  const lbViews = [...sim.nodes.values()].filter((n) => n.spec.health || n.spec.rollback);
  // Armed events on their way: the station they will happen to counts down to them, in the system's own time.
  const due = new Map<string, number>();
  for (const p of sim.pending) if (p.node && !due.has(p.node)) due.set(p.node, Math.max(0, p.at - sim.t));
  const leaders = new Set(spec.nodes.flatMap((n) => (n.leader ? [n.leader] : [])));
  // Nodes that appear after the scene has settled (a step adds a cache, a queue…) enter in the switch's second beat
  // with a one-time accent ring.
  const born = useRef(performance.now());
  const seen = useRef(new Map<string, number>());
  const now = performance.now();
  const fresh = (id: string) => {
    let until = seen.current.get(id);
    if (until === undefined) {
      until = now - born.current > 500 ? now + DUR.switch + 120 : 0;
      seen.current.set(id, until);
    }
    return !reduced && now < until;
  };

  // Parts leaving, worked out while rendering so they never vanish for a frame before they fade.
  const [track, setTrack] = useState<{ spec: SceneSpec; layout: Layout; leaving: Leaving | null }>({ spec, layout, leaving: null });
  if (track.spec !== spec || track.layout !== layout) {
    let leaving = track.leaving;
    if (track.spec !== spec && !reduced) {
      const ids = new Set(spec.nodes.map((n) => n.id));
      const nodes = track.spec.nodes.filter((n) => !ids.has(n.id));
      const keep = new Set(edges.flatMap((e) => [`${e.a}~${e.b}`, `${e.b}~${e.a}`]));
      if (nodes.length) leaving = { nodes, edges: edgesOf(track.spec).filter((e) => !keep.has(`${e.a}~${e.b}`)), layout: track.layout };
    }
    setTrack({ spec, layout, leaving });
  }
  const leaving = track.leaving;
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setTrack((x) => (x.leaving === leaving ? { ...x, leaving: null } : x)), DUR.exit + 60);
    return () => clearTimeout(t);
  }, [leaving]);

  // How much traffic each link carries, against the busiest link on the stage.
  const flows = edges.map((e) => flowOf(sim, e.a, e.b));
  const busiest = Math.max(1, ...flows.map((f) => f.rate));
  // Replicas with a copy still on its way to them are behind.
  const behind = new Set<string>();
  for (const r of sim.reqs) if (r.op === "repl" && r.phase === "travel") behind.add(r.to);
  const rank = (id: string) => intro?.rank.get(id) ?? 0;
  const known = (n: NodeSpec | undefined) => !intro || !n || !intro.rank.has(n.id);

  return (
    <svg
      className={`stage-svg stage-${frame.mode}`}
      viewBox={`0 0 ${frame.W} ${frame.H}`}
      role="img"
      aria-label={label}
      style={{ "--k": k } as CSSProperties}
    >
      <g className="links">
        {leaving?.edges.map((e) => {
          const a = leaving.layout.boxes.get(e.a);
          const b = leaving.layout.boxes.get(e.b);
          if (!a || !b) return null;
          const [t0, t1] = railSpan(a, b, frame.mode, k);
          return (
            <g key={`gone:${e.a}~${e.b}`} className={`link-g ${e.style} leaving`} aria-hidden="true">
              <path className={e.style === "flow" ? "rail" : "link sync"} d={pathD(subCurve(curve(a, b, frame.mode), t0, t1))} />
            </g>
          );
        })}
        {edges.map((e, i) => {
          const a = boxes.get(e.a);
          const b = boxes.get(e.b);
          const A = sim.nodes.get(e.a);
          const B = sim.nodes.get(e.b);
          if (!a || !b || !A?.on || !B?.on) return null;
          const c = curve(a, b, frame.mode);
          const cut = sim.partitioned && !!A.spec.region && !!B.spec.region && A.spec.region !== B.spec.region;
          // An open breaker cuts the link to what it calls: requests fail fast instead of crossing it.
          const cuts = (X: NodeRt, Y: NodeRt) =>
            !!X.spec.breaker && X.breaker.state === "open" && [...sim.flat(X.spec.to), ...sim.flat(X.spec.calls?.read), ...sim.flat(X.spec.calls?.write)].includes(Y.spec.id);
          const broken = !cut && (cuts(A, B) || cuts(B, A));
          const mid = bezier(c, 0.5);
          const ahead = bezier(c, 0.52);
          const [t0, t1] = railSpan(a, b, frame.mode, k);
          const drawn = subCurve(c, t0, t1);
          const f = flows[i];
          const glow = f.rate > 0.05 ? Math.round((0.06 + 0.22 * Math.min(1, f.rate / busiest)) * 50) / 50 : 0;
          const first = a.x + a.y < b.x + b.y ? e.a : e.b;
          return (
            <LinkView
              key={`${e.a}~${e.b}`}
              id={`${e.a}~${e.b}`}
              d={pathD(drawn)}
              len={Math.ceil(lengthOf(drawn) * k)}
              sync={e.style === "sync"}
              cut={cut}
              broken={broken}
              mid={mid}
              angle={(Math.atan2(ahead.y - mid.y, ahead.x - mid.x) * 180) / Math.PI}
              text={linkLabel(spec, e.a, e.b)}
              upright={Math.abs(b.x - a.x) < Math.abs(b.y - a.y)}
              k={k}
              glow={glow}
              failing={f.errors > 0.3}
              i={rank(first)}
              known={known(A.spec) && known(B.spec)}
              focused={!focus || focus.has(e.a) || focus.has(e.b)}
            />
          );
        })}
      </g>
      <g className="nodes">
        {leaving?.nodes.map((n) => {
          const b = leaving.layout.boxes.get(n.id);
          return b ? <GhostNode key={`gone:${n.id}`} n={n} b={b} k={k} s={frame.scale} /> : null;
        })}
        {spec.nodes.map((n) => {
          const b = boxes.get(n.id)!;
          const rt = sim.nodes.get(n.id);
          if (!rt) return null;
          const view = describe(sim, rt, lbViews);
          const detail = fitSub(view.sub, frame.mode);
          // In the compact phone layout, secondary labels appear only when they carry news.
          const sub = frame.mode !== "compact" || view.cls || rt.queue.length || n.kind === "cache" || n.kind === "queue" ? detail : "";
          const m = meterOf(rt);
          return (
            <NodeView
              key={n.id}
              n={n}
              b={b}
              k={k}
              s={frame.scale}
              cls={view.cls}
              sub={sub}
              badge={view.badge?.text}
              tone={view.badge?.tone}
              pill={view.pill}
              role={n.version ?? (n.leader ? "FOLLOWER" : leaders.has(n.id) ? "LEADER" : roleOf(sim, n.id))}
              meter={m?.kind}
              level={m?.level}
              meterTone={m?.tone}
              slots={rt.spec.slots ?? 0}
              behind={behind.has(n.id)}
              fresh={fresh(n.id)}
              i={rank(n.id)}
              known={known(n)}
              focused={!focus || focus.has(n.id)}
              pointed={sockets && !!focus?.has(n.id)}
              cue={cue}
              countdown={due.has(n.id) ? `${(due.get(n.id)! / 1000).toFixed(1)} s` : undefined}
            />
          );
        })}
      </g>
    </svg>
  );
}

/** One link: its rail (with a glow as strong as the traffic it carries), and any mark or label on it. */
const LinkView = memo(function LinkView({
  id,
  d,
  len,
  sync,
  cut,
  broken,
  mid,
  angle,
  text,
  upright,
  k,
  glow,
  failing,
  i,
  known,
  focused,
}: {
  /** Its two stations, as `a~b`: how a glide finds the rail to move (`pose` in `Stage`). */
  id: string;
  d: string;
  /** Length on screen in px (rails keep a constant width, so their dashes are measured on screen). */
  len: number;
  sync: boolean;
  cut: boolean;
  broken: boolean;
  mid: Pt;
  angle: number;
  text?: string;
  upright: boolean;
  k: number;
  glow: number;
  failing: boolean;
  i: number;
  known: boolean;
  focused: boolean;
}) {
  return (
    <g
      className={`link-g ${sync ? "sync" : "flow"}${cut ? " cut" : ""}${known ? " known" : ""}${focused ? "" : " dim"}`}
      data-link={id}
      style={{ "--i": i, "--len": len } as CSSProperties}
    >
      {sync ? (
        <path className="link sync" d={d} />
      ) : (
        <>
          <path className="rail" d={d} />
          <path className="rail-core" d={d} />
          <path className={`link-flow${failing ? " failing" : ""}`} d={d} style={{ opacity: cut || broken ? 0 : glow }} />
        </>
      )}
      {cut && (
        <g className="cut-mark" transform={`translate(${mid.x} ${mid.y}) scale(${1 / Math.max(0.6, k)})`}>
          <g className="mark">
            <circle r="11" />
            <path d="M-4.5-4.5l9 9M4.5-4.5l-9 9" />
          </g>
        </g>
      )}
      {broken && (
        // A circuit breaker open: a break in the rail, the gap flanked by two bars.
        <g className="break-mark" transform={`translate(${mid.x} ${mid.y}) rotate(${angle}) scale(${1 / Math.max(0.6, k)})`}>
          <g className="mark">
            <rect x="-6" y="-9" width="12" height="18" />
            <path d="M-6-9v18M6-9v18" />
          </g>
        </g>
      )}
      {text && !cut && (
        <text className="link-label" x={upright ? mid.x + 12 / k : mid.x} y={upright ? mid.y + 4 / k : mid.y - 10 / k} textAnchor={upright ? "start" : "middle"}>
          {text}
        </text>
      )}
    </g>
  );
});

const PILL = {
  closed: { at: 0, word: "CLOSED", tone: "good" },
  half: { at: 1, word: "TESTING", tone: "warn" },
  open: { at: 2, word: "OPEN", tone: "bad" },
} as const;

/** A station: body, meter, label and sub-label, and the badges on its shoulders. Re-renders only when these change. */
const NodeView = memo(function NodeView({
  n,
  b,
  k,
  s,
  cls,
  sub,
  badge,
  tone,
  pill,
  role,
  meter,
  level,
  meterTone,
  slots,
  behind,
  fresh,
  i,
  known,
  focused,
  pointed,
  cue,
  countdown,
}: {
  n: NodeSpec;
  b: Box;
  k: number;
  s: number;
  cls: string;
  sub: string;
  badge?: string;
  tone?: string;
  pill?: BreakerState;
  role?: string;
  meter?: "cache" | "load";
  level?: number;
  meterTone?: string;
  slots: number;
  behind: boolean;
  fresh: boolean;
  i: number;
  known: boolean;
  focused: boolean;
  /** The narration points at this station's sockets. */
  pointed: boolean;
  /** Underline the name with dots: it opens the station's card. */
  cue: boolean;
  /** Time until an armed event happens here ("0.6 s"). */
  countdown?: string;
}) {
  const size = SIZES[b.glyph];
  // CSS px to the node's own units: stage text keeps its size however the scene is scaled.
  const u = 1 / (k * s);
  const block = TEXT.label * TEXT.line + (sub ? TEXT.sub * TEXT.line : 0);
  // The layout's spot, in viewBox units, brought into the node's own (scaled) units.
  const spot = labelSpot(b.side, size.w * s, size.h * s, block / k, k);
  const top = spot.top / s;
  const x = spot.x / s;
  // The name's width, measured (fonts may land late), for its dotted underline.
  const name = useRef<SVGTextElement>(null);
  const [nw, setNw] = useState(0);
  useLayoutEffect(() => {
    const t = name.current;
    if (!cue || !t) return;
    const measure = () => setNw(t.getComputedTextLength());
    measure();
    document.fonts?.ready.then(measure);
  }, [cue, n.label, k, s]);
  return (
    // Outer group glides between positions; inner group plays the entrances and state changes.
    <g className={`node-pos${focused ? "" : " dim"}`} data-node={n.id} style={{ transform: `translate(${b.x}px, ${b.y}px) scale(${s})`, "--ns": s } as CSSProperties}>
      <g className={`node g-${b.glyph} ${cls}${fresh ? " entering" : ""}${known ? " known" : ""}${pointed ? " spot-sockets" : ""}`} style={{ "--i": i } as CSSProperties}>
        {fresh && <rect className="fresh-ring" x={-size.w / 2 - 8} y={-size.h / 2 - 8} width={size.w + 16} height={size.h + 16} rx="16" />}
        <g className="frame">
          <Body glyph={b.glyph} w={size.w} h={size.h} slots={slots} />
          {meter && <Meter kind={meter} level={level ?? 0} tone={meterTone} w={size.w} h={size.h} db={n.kind === "db"} />}
        </g>
        {n.replicaOf && <path className={`behind-mark${behind ? " on" : ""}`} d={`M${-size.w * 0.26} ${size.h / 2 + 8}H${size.w * 0.26}`} />}
        {b.plate && (
          // A sign over the track: the rail it could not avoid passes under the label.
          <rect className="label-plate" x={(b.plate.x - b.x) / s - 3 * u} y={(b.plate.y - b.y) / s - 2 * u} width={b.plate.w / s + 6 * u} height={b.plate.h / s + 4 * u} rx={4 * u} />
        )}
        <text ref={name} className="node-label" x={x} y={top + TEXT.label * u} textAnchor={spot.anchor}>
          {n.label}
        </text>
        {cue && nw > 0 && (
          <path
            className="node-cue"
            d={`M${spot.anchor === "start" ? x : spot.anchor === "end" ? x - nw : x - nw / 2} ${top + (TEXT.label + 3) * u}h${nw}`}
          />
        )}
        {sub && (
          <text className="node-sub" x={x} y={top + (TEXT.label * TEXT.line + TEXT.sub) * u} textAnchor={spot.anchor}>
            {sub}
          </text>
        )}
        {pill ? (
          <BreakerPill state={pill} x={size.w / 2} y={-size.h / 2} k={k} s={s} />
        ) : (
          badge && <Badge text={badge} tone={tone ?? "bad"} x={size.w / 2} y={-size.h / 2} k={k} s={s} dir={1} />
        )}
        {role ? (
          <Badge text={role} tone="role" x={-size.w / 2} y={-size.h / 2} k={k} s={s} dir={-1} />
        ) : (
          countdown && <Badge text={countdown} tone="clock" x={-size.w / 2} y={-size.h / 2} k={k} s={s} dir={-1} />
        )}
      </g>
    </g>
  );
});

/** A station on its way out: its body and name only, fading where it stood. */
function GhostNode({ n, b, k, s }: { n: NodeSpec; b: Box; k: number; s: number }) {
  const size = SIZES[b.glyph];
  const u = 1 / (k * s);
  const spot = labelSpot(b.side, size.w * s, size.h * s, (TEXT.label * TEXT.line) / k, k);
  return (
    <g className="node-pos" style={{ transform: `translate(${b.x}px, ${b.y}px) scale(${s})`, "--ns": s } as CSSProperties} aria-hidden="true">
      <g className={`node g-${b.glyph} leaving`}>
        <Body glyph={b.glyph} w={size.w} h={size.h} slots={n.slots ?? 0} />
        <text className="node-label" x={spot.x / s} y={spot.top / s + TEXT.label * u} textAnchor={spot.anchor}>
          {n.label}
        </text>
      </g>
    </g>
  );
}

/**
 * A circuit breaker's state as a fixed-width pill: the word for the state, and a marker that slides along the pill's
 * foot between its three places (closed, testing, open), so the state machine reads as movement, not a swapped word.
 */
function BreakerPill({ state, x, y, k, s }: { state: BreakerState; x: number; y: number; k: number; s: number }) {
  const p = PILL[state];
  const b = badgeBox(PILL.half.word.length, k, s);
  const u = 1 / (k * s);
  const w = b.w / s;
  const h = b.h / s;
  const seg = (w - 8 * u) / 3;
  return (
    <g className={`badge pill badge-${p.tone}`} data-state={state} transform={`translate(${x - b.inset / s} ${y + b.dy / s})`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} />
      <text textAnchor="middle" y={2.5 * u}>
        {p.word}
      </text>
      <rect className="pill-track" x={-w / 2 + 4 * u} y={h / 2 - 4 * u} width={w - 8 * u} height={1.5 * u} rx={0.75 * u} />
      <rect className="pill-marker" x={-w / 2 + 4 * u} y={h / 2 - 4.25 * u} width={seg} height={2 * u} rx={u} style={{ transform: `translateX(${p.at * seg}px)` }} />
    </g>
  );
}

/** A small uppercase tag on a node's shoulder: state on the right (DOWN, CUT OFF), role on the left (LEADER). */
function Badge({ text, tone, x, y, k, s, dir }: { text: string; tone: string; x: number; y: number; k: number; s: number; dir: 1 | -1 }) {
  const b = badgeBox(text.length, k, s);
  const u = 1 / (k * s);
  return (
    <g className={`badge badge-${tone}`} transform={`translate(${x - (dir * b.inset) / s} ${y + b.dy / s})`}>
      <rect x={-b.w / s / 2} y={-b.h / s / 2} width={b.w / s} height={b.h / s} rx={b.h / s / 2} />
      <text textAnchor="middle" y={4 * u}>
        {text}
      </text>
    </g>
  );
}

/** After a promotion: the database now taking the writes is PRIMARY, and an old primary back up is a REPLICA. */
function roleOf(sim: Sim, id: string) {
  const n = sim.nodes.get(id);
  if (n?.spec.cluster) return n.raft.role === "leader" && n.up ? "LEADER" : undefined;
  if (!sim.repoint.has(id)) return undefined;
  return sim.repoint.get(id) === undefined ? "PRIMARY" : "REPLICA";
}

/** A cache's fill or a station's load, in 2% steps (the bar's own transition smooths between them). */
function meterOf(n: NodeRt): { kind: "cache" | "load"; level: number; tone?: string } | null {
  const step = (v: number) => Math.round(Math.min(1, v) * 50) / 50;
  if (n.spec.kind === "cache") {
    const cap = n.spec.capacity ?? 0;
    return { kind: "cache", level: step(cap ? n.cache.size / cap : 0) };
  }
  if ((n.spec.kind === "server" || n.spec.kind === "db") && n.spec.slots) {
    const load = Math.min(1, n.load);
    return { kind: "load", level: step(load), tone: load > 0.9 ? "bad" : load > 0.7 ? "warn" : "good" };
  }
  return null;
}

function Meter({ kind, level, tone, w, h, db }: { kind: "cache" | "load"; level: number; tone?: string; w: number; h: number; db: boolean }) {
  if (kind === "cache") {
    return (
      <g className="meter" transform={`translate(${-w / 2 + 12} ${h / 2 - 12})`}>
        <rect className="track" width={w - 24} height="5" rx="2.5" />
        <rect className="fill fill-cache" width={w - 24} height="5" rx="2.5" style={{ transform: `scaleX(${level})` }} />
      </g>
    );
  }
  return (
    <g className="meter" transform={`translate(${-w / 2 + 12} ${db ? h / 2 - 15 : h / 2 - 9})`}>
      <rect className="track" width={w - 24} height="3" rx="1.5" />
      <rect className={`fill fill-${tone}`} width={w - 24} height="3" rx="1.5" style={{ transform: `scaleX(${level})` }} />
    </g>
  );
}

