// Sweep a lesson step's knobs after a learner's walk, and print each metric at each setting: its middle value and its
// range over four seconds of simulated time. For choosing a "Try it" target (`FigureDef.tryIt`): one the scene as first
// set (marked *) misses and another setting clearly meets.
//
//   npm run sweep -- <slug> [step] [metric label…]     step: 0-based ("-" or nothing: the last step with knobs)
//   npm run sweep -- <slug> - --fault[=<action id>]    each setting through the step's fault, pressed as a learner would:
//                                                      the worst each metric got from the press until it had recovered
import { lessonOf } from "../src/lib/lessons/all";
import { stepGrid } from "../src/lib/lessons/beats";
import { buildSteps, defaultsOf, isChoice, type Values } from "../src/lib/lessons/types";
import { throughFault, walk } from "../src/lib/lessons/walk";
import { formatMetric, measure } from "../src/lib/sim/metrics";

const args = process.argv.slice(2);
const faultArg = args.find((a) => a.startsWith("--fault"));
const [slug, stepArg, ...only] = args.filter((a) => !a.startsWith("--"));
const lesson = lessonOf(slug)!;
const figs = lesson.figures;
let i = stepArg && stepArg !== "-" ? Number(stepArg) : figs.map((f) => !!f.knobs?.length).lastIndexOf(true);
const f = figs[i];
console.log(`${lesson.code} ${slug} (${lesson.level}) step ${i} “${f.short}” ${f.tone} | knobs: ${(f.knobs ?? []).map((k) => `${k.id}=${k.value}${isChoice(k) ? ` [${k.options.map((o) => o.label).join("|")}]` : ` (${k.min}..${k.max} step ${k.step})`}`).join(", ")}`);
if (f.invite) console.log("  invite:", f.invite.map((b) => b.text).join(" / "));
const grid = (f.knobs ?? []).map((k) => {
  if (isChoice(k)) return k.options.map((o) => o.value);
  const n = Math.round((k.max - k.min) / k.step);
  const picks = new Set([0, Math.round(n / 4), Math.round(n / 2), Math.round((3 * n) / 4), n, Math.round((k.value - k.min) / k.step)]);
  return [...picks].sort((a, b) => a - b).map((x) => Math.round((k.min + x * k.step) * 1000) / 1000);
});
const combos: Values[] = [];
const rec = (j: number, v: Values) => {
  if (j === grid.length) return void combos.push({ ...v });
  for (const x of grid[j]) rec(j + 1, { ...v, [f.knobs![j].id]: x });
};
rec(0, {});
const metrics = figs.flatMap((g) => g.metrics).filter((m, j, a) => a.findIndex((x) => x.label === m.label) === j).filter((m) => !only.length || only.includes(m.label));
const fault = faultArg ? (faultArg.split("=")[1] ?? f.break?.action ?? f.actions?.[0]?.id) : undefined;
if (faultArg) console.log(fault ? `  through the fault “${fault}”` : "  this step has no fault");
for (const v of combos) {
  const { sims } = walk(lesson);
  const all = figs.map((g, j) => ({ ...defaultsOf(g), ...(j === i ? v : {}) }));
  const isDefault = Object.entries(v).every(([k, x]) => defaultsOf(f)[k] === x);
  if (!isDefault) buildSteps(figs, all).forEach((spec, j) => sims[j].reconfigure(spec));
  const seen: number[][] = metrics.map(() => []);
  const note = (ss: typeof sims) => metrics.forEach((m, j) => { const x = measure(ss[i], m); if (x !== null) seen[j].push(x); });
  let n = 0;
  let lasted = 0;
  if (fault) {
    let on0: number | null = null;
    throughFault(lesson, sims, fault, (ss, on, pressed) => {
      if (pressed) note(ss);
      if (pressed && on) lasted = ss[0].t - (on0 ??= ss[0].t);
    });
  } else
    stepGrid(sims, 4000, (ss) => {
      if (++n % 10 === 0 && n > 100) note(ss);
      return false;
    });
  const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))];
  const cell = (m: (typeof metrics)[number], xs: number[]) => (xs.length ? `${m.label}: ${fault ? "" : `${formatMetric(m, q(xs, 0.5))} `}[${formatMetric(m, Math.min(...xs))}–${formatMetric(m, Math.max(...xs))}]` : `${m.label}: —`);
  console.log(`  ${isDefault ? "*" : " "} ${JSON.stringify(v)}${fault ? ` on ${Math.round(lasted)} ms` : ""}  ${metrics.map((m, j) => cell(m, seen[j])).join(" | ")}`);
}
