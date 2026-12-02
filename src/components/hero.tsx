"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COURSE } from "@/lib/lessons";
import { HERO, TOUR, tourScene } from "@/lib/lessons/hero";
import type { Sim } from "@/lib/sim/engine";
import { FORWARD } from "./bar";
import { BeatStrip, type BeatView } from "./strip";
import { useMode } from "./hooks";
import { DOTS, Dot } from "./legend";
import type { Explain } from "./part-card";
import { Transport, useLiveSims } from "./live";
import { useSceneBeats } from "./scene-beats";
import { MetricList } from "./scene-run";
import { Stage } from "./stage";

const BEATS = HERO.beats ?? [];
const LOOP = HERO.build({}).script?.loopMs ?? 1;
// Its stations open their cards like a lesson's, pointing at the lessons that teach them.
const EXPLAIN: Explain = { lesson: "", learn: Object.fromEntries(COURSE.map((e) => [e.slug, { code: e.code, title: e.title }])) };
/** The dots a first look needs, in one row under the scene: the rest are named in the lessons that show them. */
const KEY = DOTS.filter((d) => ["req", "late", "ok", "failed", "turned"].includes(d.kind));

/**
 * The home page's live scene, told as the course's story (`TOUR`): one server, a crowd it cannot answer, a balancer
 * and two more servers, a cache and a database behind them, and a crash the balancer routes around. Each step is the
 * same running system with one thing added, so the stage only ever grows; it plays through once and rests on the whole
 * system, whose three beats then come round with its loop. A step's chip jumps to it, and each names its lesson.
 */
export function HeroScene() {
  // Phones get the system's front half: the cache and database don't fit at a readable size, so their step is left out.
  const compact = useMode() === "compact";
  const stops = useMemo(() => TOUR.filter((s) => !(compact && s.wide)), [compact]);
  const last = stops.length - 1;
  const [at, setAt] = useState(0);
  const i = Math.min(at, last);
  const stop = stops[i];
  const specs = useMemo(() => [tourScene(stop, compact)], [stop, compact]);
  // The frame is sized for the whole tour, so a step that adds parts never rescales the scene.
  const frame = useMemo(() => stops.map((s) => tourScene(s, compact)), [stops, compact]);

  // A step plays for its time while the scene is running and on screen, then the next begins. The last one stays.
  const tour = useRef({ i, last, ms: stop.ms, played: 0 });
  if (tour.current.i !== i) tour.current.played = 0;
  Object.assign(tour.current, { i, last, ms: stop.ms });
  const onFrame = useCallback((_: Sim[], realDt: number) => {
    const t = tour.current;
    if (t.i >= t.last) return;
    t.played += realDt;
    if (t.played >= t.ms) setAt(t.i + 1);
  }, []);

  const beats = useSceneBeats(BEATS, (sim) => Math.floor(sim.t / LOOP));
  const whole = i === last;
  const live = useLiveSims(specs, { warm: 500, onGrid: whole ? beats.onGrid : undefined, onFrame });
  const sim = live.sims[0];

  // Reduced motion: nothing plays, so the scene opens on the whole system, settled.
  const settled = useRef(false);
  useEffect(() => {
    if (!live.reduced || settled.current) return;
    if (at !== last) return setAt(last);
    settled.current = true;
    live.restart();
  }, [live, at, last]);

  const line: BeatView = { id: stop.id, text: stop.text, focus: null, n: i + 1, total: stops.length, waiting: false, part: false, follow: false };
  // On the whole system, the strip follows what is happening (the crash, the recovery); before that, the step's line.
  const beat = whole && beats.beat ? { ...beats.beat, n: i + 1, total: stops.length } : line;
  const lesson = COURSE.find((e) => e.slug === stop.learn);
  const metrics = HERO.metrics.filter((m) => m.id !== "hit" || sim.nodes.has("cache"));
  return (
    <figure className="hero-fig" ref={live.rootRef} aria-label={HERO.title} data-sim-time={Math.round(sim.t)}>
      <div className="sheet hero-stage">
        <BeatStrip sim={sim} lead={<span className="beat-tone tone-explore">{HERO.short}</span>} beat={beat} />
        <Stage sim={sim} spec={specs[0]} frameSpecs={frame} mode={live.mode} reduced={live.reduced} label={`${HERO.title}. ${stop.text}`} drawRef={live.drawRef} explain={EXPLAIN} />
      </div>
      <figcaption className="hero-bar">
        {/* The story so far, one chip a step: the same system, growing. */}
        <ol className="hero-tour" aria-label="The system, built up one idea at a time">
          {stops.map((s, k) => (
            <li key={s.id}>
              <button type="button" className={k < i ? "past" : undefined} aria-current={k === i ? "step" : undefined} onClick={() => setAt(k)}>
                <span aria-hidden="true">{k + 1}</span>
                {s.name}
              </button>
            </li>
          ))}
          {lesson && (
            <li className="hero-learn">
              <Link href={`/learn/${lesson.slug}`} transitionTypes={FORWARD}>
                Learn it: {lesson.code} {lesson.title}
              </Link>
            </li>
          )}
        </ol>
        <Transport live={live} />
        <MetricList metrics={metrics} sim={sim} />
        <p className="hero-key">
          {KEY.map((d) => (
            <span key={d.kind}>
              <Dot shape={d.shape} cls={d.cls} />
              {d.name}
            </span>
          ))}
          <span className="hero-tip">Tap a name to see what it is.</span>
        </p>
      </figcaption>
    </figure>
  );
}
