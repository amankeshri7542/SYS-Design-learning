import { M, balancer, cache, database, lane, outage, range, scene, server, users } from "./kit";
import type { SceneSpec } from "@/lib/sim/types";
import type { FigureDef } from "./types";

/**
 * The home page thesis: a small but complete system, with a server that fails now and then. Phones get its front half
 * (`compact: 1`): the same users, balancer, servers and crash, short enough to read as a ticker.
 */
export const HERO: FigureDef = {
  tone: "explore",
  short: "Live",
  title: "A small web system under load",
  caption: "Users send requests through a load balancer to three servers, which read through a cache to a database. Now and then a server crashes.",
  // Three beats that come round with the loop.
  beats: [
    { id: "flow", when: { at: 300 }, text: "Requests flow from Users through the balancer to three servers.", focus: { nodes: ["lb"] } },
    { id: "crash", when: { note: "Server 2 crashed" }, text: "Server 2 crashed. Watch the balancer stop sending it work.", focus: { nodes: ["s2", "lb"] } },
    { id: "back", when: { note: "Server 2 is back" }, text: "Server 2 is back, and gets its share of requests again.", focus: { nodes: ["s2"] } },
  ],
  metrics: [M.p95(), M.hit(["cache"]), M.errors()],
  build: (v) => system({ compact: !!v.compact, rate: 34, many: true, stores: true, crash: true, dbSlots: 4 }),
};

/**
 * The hero's system, whole or part-built. `many`: a balancer and three servers, not one server alone. `stores`: the
 * cache and the database behind them (never on phones, which get the front half). `crash`: the outage that comes
 * round. The lone server is Server 2, in the middle, so the others arrive around it.
 */
function system({ compact, rate, many, stores, crash, dbSlots }: { compact: boolean; rate: number; many: boolean; stores: boolean; crash: boolean; dbSlots: number }): SceneSpec {
  const at = (full: number, short: number) => (compact ? short : full);
  const behind = stores && !compact;
  return scene(
    [
      users("u", [at(4, 8), 50], { rate, keys: 60, skew: 1.1 }, many ? "lb" : "s2"),
      ...(many ? [balancer("lb", [at(26, 46), 50], ["s1", "s2", "s3"], { health: { everyMs: 140, failAfter: 2, passAfter: 2, timeoutMs: 150 } })] : []),
      ...range(3)
        .filter((i) => many || i === 1)
        .map((i) =>
          server(`s${i + 1}`, [at(52, 88), lane(3, i)], { slots: 4, serviceMs: 70, label: many ? `Server ${i + 1}` : "Server", to: behind ? ["cache"] : undefined }),
        ),
      ...(behind ? [cache("cache", [76, 50], "db", { capacity: 18, ttlMs: 5000 }), database("db", [96, 50], { slots: dbSlots, serviceMs: 110, queueMax: 40 })] : []),
    ],
    { script: crash ? outage("s2", "Server 2", 1600, 3000, 4400) : undefined, wideH: 460 },
  );
}

/** One step of the home page's tour: its name, its one line, what it points at, and the lesson that teaches it. */
export interface TourStop {
  id: string;
  /** On its chip: three words at most. */
  name: string;
  /** What is happening, in 16 words or fewer. */
  text: string;
  focus: string[];
  /** The lesson to open from here. */
  learn: string;
  /** How long it plays before the next one begins, in real ms at 1× (the last one stays). */
  ms: number;
  /** Shown only where the whole system fits (not on phones). */
  wide?: boolean;
  parts: { rate: number; many: boolean; stores: boolean; crash: boolean };
}

/**
 * The tour's crowd is 76 requests a second, more than twice the hero's own traffic, and it keeps arriving once the
 * system is whole. So the tour's database has eight workers to the hero's four: a cache that has just arrived is
 * empty, and for a moment every read goes through to the database.
 */
const CROWD = 76;
const tourParts = (rate: number, many = false, stores = false, crash = false) => ({ rate, many, stores, crash });

/**
 * The home scene as the course's story: the hero's system, built up one idea at a time, each step the answer to the
 * trouble in the one before. It plays through once and rests on the whole system. The crowd that arrives in the second
 * step keeps arriving, so the last step is the hero with more traffic, not a different scene.
 */
export const TOUR: TourStop[] = [
  { id: "one", name: "One server", text: "A few people ask, and one server answers each of them.", focus: ["s2"], learn: "request-and-response", ms: 4200, parts: tourParts(14) },
  { id: "crowd", name: "A crowd", text: "Now far more arrive than one server can answer. A line forms.", focus: ["s2"], learn: "latency-and-throughput", ms: 6200, parts: tourParts(CROWD) },
  { id: "share", name: "Share the work", text: "A balancer shares the work between three servers, and the line drains.", focus: ["lb"], learn: "load-balancing", ms: 5200, parts: tourParts(CROWD, true) },
  { id: "keep", name: "Keep answers", text: "A cache keeps answers, so most reads never reach the database.", focus: ["cache"], learn: "caching", ms: 5200, wide: true, parts: tourParts(CROWD, true, true) },
  { id: "crash", name: "A crash", text: "Now and then a server crashes. Health checks send the work around it.", focus: ["s2", "lb"], learn: "health-checks", ms: 0, parts: tourParts(CROWD, true, true, true) },
];

/** The scene at one step of the tour. */
export const tourScene = (stop: TourStop, compact: boolean): SceneSpec => system({ compact, ...stop.parts, dbSlots: 8 });

