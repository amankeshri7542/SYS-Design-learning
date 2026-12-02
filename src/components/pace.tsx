"use client";

import { useSyncExternalStore } from "react";

/**
 * How a lesson is told. Guided is for a first meeting: every part is introduced before the traffic runs, and the scene
 * waits at each beat that asks for it. Quick is for a reader who knows the parts: no introductions, and nothing holds
 * the scene but the prediction and the break. The choice is kept in this browser, for every lesson.
 */
export type Pace = "guided" | "quick";

const KEY = "syslab.v1.pace";
const PACES: { id: Pace; name: string; says: string }[] = [
  { id: "guided", name: "Guided", says: "Guided: each part is introduced, and the scene waits for you at every beat." },
  { id: "quick", name: "Quick", says: "Quick: no introductions and no stops, except your prediction and the break." },
];

/** Read once a visit: the player draws many times a second, and storage is slow to ask. */
let pace: Pace | undefined;
const listeners = new Set<() => void>();
const read = (): Pace => {
  if (!pace) {
    try {
      pace = window.localStorage.getItem(KEY) === "quick" ? "quick" : "guided";
    } catch {
      pace = "guided";
    }
  }
  return pace;
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

function choose(p: Pace) {
  pace = p;
  try {
    window.localStorage.setItem(KEY, p);
  } catch {
    // Storage unavailable: the choice lasts for this visit.
  }
  listeners.forEach((l) => l());
}

/** The pace chosen in this browser (guided until the page has been taken over), and how to change it. */
export function usePace(): [Pace, (p: Pace) => void] {
  return [useSyncExternalStore(subscribe, read, () => "guided"), choose];
}

/** The two paces, as one control. `name` keeps two of them on a page (the bar's, a phone's) apart. */
export function PaceSwitch({ pace, name = "pace", onChange }: { pace: Pace; name?: string; onChange: (p: Pace) => void }) {
  return (
    <div className="pace seg" role="radiogroup" aria-label="Pace">
      {PACES.map((p) => (
        <label key={p.id} title={p.says}>
          <input type="radio" name={name} checked={pace === p.id} onChange={() => onChange(p.id)} />
          <span>{p.name}</span>
        </label>
      ))}
    </div>
  );
}

/** The choice by itself, for a page that only offers it (the home page's fast lane). */
export function PaceChoice() {
  const [pace, setPace] = usePace();
  return <PaceSwitch pace={pace} name="pace-home" onChange={setPace} />;
}
