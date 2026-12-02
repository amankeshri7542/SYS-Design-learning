// Going back in time. The simulator is deterministic: the same scenes, opened the same way and given the same inputs at
// the same moments, run the same way every time. So a moment that has passed is not stored; it is run again.

import { Sim } from "./engine/core";
import type { SceneSpec } from "./types";

/** Something done to the running worlds from outside (the traffic let go, a fault fired), and when. */
export interface Input {
  /** Simulated ms, by the worlds' own clock. */
  t: number;
  run: (sims: Sim[]) => void;
}

/** How a page opens its worlds: with the clients held quiet until they are started, after a warm-up. */
export interface Opening {
  hold: boolean;
  warm: number;
}

/** Build the worlds as a page first does. */
export function open(specs: SceneSpec[], { hold, warm }: Opening): Sim[] {
  const sims = specs.map((s) => new Sim(s));
  if (hold) for (const s of sims) s.hold();
  if (warm) for (const s of sims) s.step(warm);
  return sims;
}

/**
 * The worlds as they stood at `t`: built afresh, with each input run again at its own moment. Inputs after `t` are left
 * out. The worlds step in lockstep, as they do on the page.
 */
export function rebuild(specs: SceneSpec[], opening: Opening, inputs: readonly Input[], t: number): Sim[] {
  const sims = open(specs, opening);
  const to = (at: number) => {
    const d = at - sims[0].t;
    if (d > 0) for (const s of sims) s.step(d);
  };
  for (const input of inputs) {
    if (input.t > t) break;
    to(input.t);
    input.run(sims);
  }
  to(t);
  return sims;
}
