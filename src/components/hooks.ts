"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Mode } from "@/lib/sim/layout";

function media(query: string) {
  return {
    subscribe(cb: () => void) {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    get: () => window.matchMedia(query).matches,
  };
}

const narrow = media("(max-width: 640px)");
const reducedMotion = media("(prefers-reduced-motion: reduce)");
/** The touch layouts of globals.css (phones, and anything with a coarse pointer): every control there is 40px or more. */
const touch = media("(pointer: coarse), (max-width: 760px), (orientation: landscape) and (max-height: 520px)");

/** Where a lesson's dock is full without the pace: touch layouts, and windows under 1180px. */
const slim = media("(pointer: coarse), (max-width: 1179px), (orientation: landscape) and (max-height: 520px)");

/** A first guess before the stage measures its box: "compact" on phones, "wide" elsewhere, null on the server. */
export function useMode(): Mode | null {
  return useSyncExternalStore(
    narrow.subscribe,
    () => (narrow.get() ? "compact" : "wide"),
    () => null,
  );
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(reducedMotion.subscribe, reducedMotion.get, () => false);
}

/** True on touch layouts, where small inline targets give way to 40px ones. */
export function useTouch(): boolean {
  return useSyncExternalStore(touch.subscribe, touch.get, () => false);
}

/** True where the dock has no room for the pace, which is then chosen in the panel. */
export function useSlimDock(): boolean {
  return useSyncExternalStore(slim.subscribe, slim.get, () => false);
}

/** True while the element is (nearly) on screen. */
export function useVisible<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "120px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible] as const;
}

/**
 * What is on screen, and what has just been taken off it. A thing replaced or removed stays for `ms`, marked as
 * leaving, so it can go the way it came: render every entry, keyed by its `key`, and give the leaving ones
 * `data-leaving` (globals.css fades them and stops their presses). An `ms` of 0 (reduced motion) lets nothing linger.
 */
export function useLeaving<T>(value: T | null | undefined, key: string | null | undefined, ms: number): { key: string; value: T; leaving: boolean }[] {
  const state = useRef<{ cur: { key: string; value: T } | null; out: { key: string; value: T } | null }>({ cur: null, out: null });
  const [, redraw] = useState(0);
  const s = state.current;
  const k = value != null && key != null ? key : null;
  if (k !== (s.cur?.key ?? null)) {
    if (s.cur && ms > 0) s.out = s.cur;
    s.cur = k !== null ? { key: k, value: value as T } : null;
    if (s.out && s.out.key === k) s.out = null;
  } else if (s.cur) s.cur.value = value as T;
  if (ms <= 0) s.out = null;
  const outKey = s.out?.key ?? null;
  useEffect(() => {
    if (outKey === null) return;
    const gone = state.current.out;
    const t = setTimeout(() => {
      if (state.current.out !== gone) return;
      state.current.out = null;
      redraw((n) => n + 1);
    }, ms);
    return () => clearTimeout(t);
  }, [outKey, ms]);
  return [...(s.out ? [{ ...s.out, leaving: true }] : []), ...(s.cur ? [{ ...s.cur, leaving: false }] : [])];
}
