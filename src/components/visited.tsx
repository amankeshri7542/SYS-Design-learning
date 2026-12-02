"use client";

import { useEffect, useState } from "react";
import { markVisited, readLast, readVisited } from "@/lib/progress";
import { record, recordingFor } from "@/lib/record";

/** Records a visit to this page, and starts its learning record: what happens here is noted against it. */
export function MarkVisited({ slug }: { slug: string }) {
  useEffect(() => {
    markVisited(slug);
    if (recordingFor(slug)) record("open");
  }, [slug]);
  return null;
}

/**
 * The lessons this browser has opened, in the order it first opened them, and the one it opened last (`last`: where
 * "Continue" carries on from). Empty on the server and in the first render, so the page hydrates cleanly; `ready`
 * turns true once storage has been read.
 */
export function useVisited() {
  const [state, setState] = useState<{ visited: Set<string>; last: string | null; ready: boolean }>(() => ({ visited: new Set(), last: null, ready: false }));
  useEffect(() => {
    const visited = readVisited();
    const last = readLast();
    // A browser that has no last lesson noted yet (it visited before this was kept) falls back to its newest first visit.
    setState({ visited, last: last && visited.has(last) ? last : ([...visited].pop() ?? null), ready: true });
  }, []);
  return state;
}
