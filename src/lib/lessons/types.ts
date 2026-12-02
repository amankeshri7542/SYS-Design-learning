import type { Sim } from "../sim/engine";
import { measure, type MetricSpec } from "../sim/metrics";
import type { SceneSpec } from "../sim/types";
import { sequenceOf, type Beat, type Check, type DotKind, type Part, type Prediction, type TraceSpec } from "./beats";

export type Values = Record<string, number>;

export interface RangeKnob {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format?: (v: number) => string;
}

export interface ChoiceKnob {
  id: string;
  label: string;
  options: { value: number; label: string }[];
  value: number;
}

export type Knob = RangeKnob | ChoiceKnob;

/** A fault the viewer can trigger, then undo. */
export interface Action {
  id: string;
  label: string;
  undo: string;
  run: (sim: Sim, on: boolean) => void;
  /** Read the fault's current state from the simulation (scripts can toggle it too). */
  isOn: (sim: Sim) => boolean;
}

export interface FigureDef {
  tone: "problem" | "fix" | "tradeoff" | "explore";
  /** Tab and column name, two words at most ("No cache", "With cache"). */
  short: string;
  title: string;
  caption: string;
  knobs?: Knob[];
  actions?: Action[];
  metrics: MetricSpec[];
  /**
   * The lesson's claim: the label of the metric it is about (defaults to the fix figure's first metric), and the
   * comparison read as one sentence with numbers (`{p95:problem}`), shown on the Recap. They are read as the beat
   * `at` fires (a moment the claim is about, such as a crash), or live when it has no such beat.
   */
  headline?: { metric: string; sentence: string; at?: string };
  build: (v: Values) => SceneSpec;
  /** Build lines: each part introduced in one line before the traffic starts (or, in a later step, as it arrives). */
  parts?: Part[];
  /** What to watch, in order: 3–6 beats. */
  beats?: Beat[];
  /** A guess the learner commits to before the break. */
  predict?: Prediction;
  /** The fault the learner causes: the beat `beat` waits until they press its button (or Next, which presses it). */
  break?: { action: string; beat: string };
  /** Beats after the step's last one, inviting the learner to turn a knob. */
  invite?: Beat[];
  /** One optional target, set after the step's last beat and judged by the engine (one step of a lesson at most). */
  tryIt?: TryIt;
  /** The dot kinds this step shows, when they differ from the lesson's. */
  key?: DotKind[];
  /** Whose request "Follow one request" follows. Defaults to the scene's first client. */
  trace?: TraceSpec;
}

/**
 * "Try it": something to reach with the step's knobs, once its beats are done. The engine judges it, the way it judges
 * a journey's target: every reading in `goal` must hold, with the knobs `within` their limit, for `TRY_HOLD` of
 * simulated time, once the knobs have been still for `TRY_SETTLE` (a reading lags the knob that moved it). It is not
 * met as the scene is first set, `solution` meets it and `miss` does not (the tests check all three).
 *
 * With `through`, the target is to come through a fault: the learner sets the knobs and presses the step's fault, and
 * the readings must hold at every moment from the press until `TRY_SETTLE` after the fault has ended.
 */
export interface TryIt {
  /** What to reach, after "Try it:": 14 words at most, naming the knob and the numbers. */
  text: string;
  /** The knob it is about (the strip points at it). */
  knob: string;
  /** Readings of this step's world that must all hold. */
  goal: { metric: MetricSpec; is: "<" | ">"; value: number }[];
  /** The knob settings it counts within ("10 items or fewer"). */
  within?: (v: Values) => boolean;
  /** The fault to come through, by action id (one of the step's): the strip points at its button too. */
  through?: string;
  /** Said once it holds, with numbers read at that moment (`{p95}`). Through a fault, it says what stayed true. */
  met: string;
  /** Knob settings that meet it, and settings a learner might try that do not. */
  solution: Values;
  miss: Values;
}

/** How long a target's readings must hold, in simulated ms (four seconds on screen at 1×). */
export const TRY_HOLD = 400;
/** How long the knobs must have been still before the readings count: longer than a reading's window. */
export const TRY_SETTLE = 800;
/** The least a fault must last to count as come through: a press undone at once proves nothing. */
export const TRY_FAULT = 200;
/** The id of the beat that sets a step's target. */
export const TRY = "try";

/** Whether a target's readings hold in a world right now, with the knobs as they are set. */
export function tryHolds(t: TryIt, sim: Sim, v: Values): boolean {
  if (t.within && !t.within(v)) return false;
  return t.goal.every((g) => {
    const x = measure(sim, g.metric);
    return x !== null && (g.is === "<" ? x < g.value : x > g.value);
  });
}

/**
 * A target's judge: call it at each grid point once the target is set, with the world and the knobs as they are (and,
 * for a target that runs through a fault, whether the fault is on). True once the readings have held for `TRY_HOLD`
 * with the knobs still for `TRY_SETTLE` before that; or, through a fault, at the end of a fault the readings held
 * through ("missed" at the end of one they did not: the learner tried, and is told so).
 */
export function tryJudge(t: TryIt): (sim: Sim, v: Values, on?: boolean) => boolean | "missed" {
  if (t.through) return throughJudge(t);
  let key: string | null = null;
  let moved = 0;
  let since: number | null = null;
  return (sim, v) => {
    const k = JSON.stringify(v);
    if (k !== key) {
      key = k;
      moved = sim.t;
    }
    if (sim.t - moved < TRY_SETTLE || !tryHolds(t, sim, v)) {
      since = null;
      return false;
    }
    since ??= sim.t;
    return sim.t - since >= TRY_HOLD;
  };
}

/**
 * The judge of a target that runs through a fault. It waits for the fault to be pressed while it watches (one already
 * on when the target is set does not count), then needs every reading to hold from that moment until `TRY_SETTLE`
 * after the fault has ended, with the knobs within their limit and untouched throughout.
 */
function throughJudge(t: TryIt): (sim: Sim, v: Values, on?: boolean) => boolean | "missed" {
  let key: string | null = null;
  let phase: "new" | "idle" | "spoiled" | "on" | "tail" = "new";
  let ok = true;
  let began = 0;
  let ended = 0;
  return (sim, v, on = false) => {
    const k = JSON.stringify(v);
    const moved = k !== key;
    key = k;
    if (phase === "new") phase = on ? "spoiled" : "idle";
    if (phase === "spoiled") {
      if (!on) phase = "idle";
      return false;
    }
    if (phase === "idle") {
      if (!on) return false;
      phase = "on";
      ok = true;
      began = sim.t;
    } else if (moved) {
      // A knob moved while the fault ran: this run of it proves nothing.
      phase = on ? "spoiled" : "idle";
      return false;
    }
    ok &&= tryHolds(t, sim, v);
    if (phase === "on" && !on) {
      phase = "tail";
      ended = sim.t;
    } else if (phase === "tail" && on) phase = "on";
    if (phase !== "tail" || sim.t - ended < TRY_SETTLE) return false;
    phase = "idle";
    if (ended - began < TRY_FAULT) return false;
    return ok || "missed";
  };
}

export type LineId = "networking" | "foundations" | "caching" | "data" | "async" | "resilience" | "operating" | "stories";

export interface Line {
  id: LineId;
  letter: string;
  name: string;
  blurb: string;
}

export type Level = "beginner" | "intermediate" | "advanced";

/**
 * A catalog entry (`catalog.ts`): what the home page, the route map and a page's metadata need, and none of its scenes.
 * Planned entries are the course still to be built: they hold their final code and their place on the path, but no
 * page exists for them yet.
 */
export interface LessonMeta {
  /** The stable key: URLs and the visited list use it. */
  slug: string;
  /** The display code. Frozen once assigned: `tests/catalog.snapshot.json` shows any change in review. */
  code: string;
  line: LineId;
  title: string;
  level: Level;
  /** Minutes it takes, end to end: 3–12 for a lesson, 15–25 for a story. */
  minutes: number;
  /** Slugs best seen first. A live entry lists only live ones. The map dims a station until they are visited. */
  requires?: string[];
  kind: "lesson" | "story";
  status: "live" | "planned";
  /** Old slugs that redirect here (`next.config.ts`). */
  aliases?: string[];
}

/**
 * What a lesson or story page needs of the catalog, sent by its server page so the page doesn't carry the catalog: its
 * entry, its line and that line's stations (the bar), and the stops before and after it on the path.
 */
export interface PageNav {
  meta: LessonMeta;
  line: Line;
  stations: LessonMeta[];
  prev?: LessonMeta;
  next?: LessonMeta;
  /** The lessons its station cards point to, by slug (`partLessons` in `all.ts`). */
  learn?: Record<string, { code: string; title: string }>;
  /** The journeys that ride this lesson: its Recap points at them. */
  rides?: LessonMeta[];
  /**
   * What the lesson follows, with that lesson's rule in its own words: the last lesson it is best seen after
   * (`required`), or failing that the stop before it on the path.
   */
  before?: { slug: string; code: string; title: string; rule: string; required: boolean };
  /** The next stop's question (a lesson's hook, a journey's why): how the Recap introduces it. */
  after?: string;
  /** A journey's lessons (its `requires`), in ride order: where its hints point a rider who is stuck. */
  rode?: LessonMeta[];
  /** Where the stop sits in the story: its chapter (`CHAPTERS`), and its place among that chapter's stops. */
  chapter?: { n: number; of: number; name: string; at: number; stops: number };
}

/** An entry's words (`words.ts`): kept apart from its metadata, so a page carries only its own. */
export interface LessonWords {
  /** Why it matters, in one line (under 220 characters). */
  why: string;
  /** What people search for: the concept's other names, and the products in its "Seen in". */
  tags: string[];
}

/** A lesson's scenes and narration: the default export of `scenes/<slug>.ts`. */
export interface LessonScene {
  /** A question the learner has felt, ≤16 words, using no term the lesson teaches. */
  hook: string;
  /** The dot kinds the lesson shows: its local key. */
  dots: DotKind[];
  figures: FigureDef[];
  /** One or two questions on the Recap. */
  checks: Check[];
  /** `rule`: the lesson in ≤8 memorable words. `interview`: one line to say in an interview (advanced lessons). */
  takeaways: { use: string; catch: string; seen: string; rule: string; interview?: string };
  /** Past the lesson, for a reader who wants it: three short notes on the Recap, each ≤40 words. */
  deeper?: Deeper;
}

/**
 * "Go deeper": what a lesson's scene cannot show. Facts about real systems, so each is an order of magnitude or a named
 * default, never a precise claim the reader can't check.
 */
export interface Deeper {
  /** Real numbers, as orders of magnitude. */
  numbers: string;
  /** How production systems usually set it up. */
  production: string;
  /** What this model leaves out. */
  leaves: string;
}

/** A lesson whole: its catalog entry, its why and its scenes. */
export type Lesson = LessonMeta & LessonScene & { why: string };

export const withScene = (meta: LessonMeta, scene: LessonScene, why: string): Lesson => forLevel({ ...meta, ...scene, why });

/** A statistic's name in brackets after its plain words: "(the p95)", "(the median)". */
const NAMED = / \((?:the p\d+|the median)\)/;

/**
 * A lesson as its level reads it: a beginner lesson says what a number means and leaves the statistic's name out
 * ("95% of requests are answered faster than this"); later lessons keep the name.
 */
export function forLevel(lesson: Lesson): Lesson {
  if (lesson.level !== "beginner") return lesson;
  const plain = (m: MetricSpec): MetricSpec => (m.hint && NAMED.test(m.hint) ? { ...m, hint: m.hint.replace(NAMED, "") } : m);
  return { ...lesson, figures: lesson.figures.map((f) => ({ ...f, metrics: f.metrics.map(plain) })) };
}

export function isChoice(k: Knob): k is ChoiceKnob {
  return "options" in k;
}

/** The metric a lesson's claim is about: the second figure's `headline`, or that figure's first metric. */
export function headlineOf(figures: FigureDef[]): string {
  const f = figures[1] ?? figures[0];
  return f.headline?.metric ?? f.metrics[0].label;
}

/**
 * Whether the lesson holds its traffic while the first step's parts are introduced. A scene with a warm-up opens
 * mid-flow on purpose (warm caches, say), so it doesn't.
 */
export function holdsTraffic(figures: FigureDef[]): boolean {
  const f = figures[0];
  return !!f?.parts?.length && !f.build(defaultsOf(f)).warmMs;
}

/**
 * A step's narration in order: its build lines, its beats, then its invitations. The quick pace leaves the build lines
 * out (each part's card still says what it is). A step with a target ends on the beat that sets it.
 */
export function beatsOf(f: FigureDef, quick = false): Beat[] {
  const target: Beat[] = f.tryIt ? [{ id: TRY, when: { wait: 0 }, text: `Try it: ${f.tryIt.text}`, focus: { knob: f.tryIt.knob, action: f.tryIt.through } }] : [];
  return sequenceOf(quick ? [] : f.parts, [...(f.beats ?? []), ...(f.invite ?? []), ...target]);
}

export function defaultsOf(f: FigureDef): Values {
  return Object.fromEntries((f.knobs ?? []).map((k) => [k.id, k.value]));
}

/** Build every step's scene. Each step sees the other steps' knob values too (e.g. the same celebrity traffic). */
export function buildSteps(figures: FigureDef[], values: Values[]) {
  const shared = Object.assign({}, ...values) as Values;
  return figures.map((f, i) => f.build({ ...shared, ...values[i] }));
}
