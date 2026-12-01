"use client";

import Link from "next/link";
import { chapters } from "@/lib/lessons";
import { FORWARD } from "./bar";
import { useVisited } from "./visited";

const CHAPTERS = chapters();

/**
 * The recommended path as a story in chapters: each with its promise, a pip per stop (filled once visited, in its
 * line's colour), and a link to the first stop of it not yet seen. The map above shows the same lessons by topic; this
 * is the order to take them in.
 */
export function ChapterList() {
  const { visited, ready } = useVisited();
  const current = ready ? CHAPTERS.find((c) => c.stops.some((s) => !visited.has(s.slug))) : undefined;
  return (
    <ol className="chapters">
      {CHAPTERS.map((c) => {
        const seen = c.stops.filter((s) => visited.has(s.slug)).length;
        const to = c.stops.find((s) => !visited.has(s.slug)) ?? c.stops[0];
        const here = c === current && seen > 0;
        return (
          <li key={c.n} className={seen === c.stops.length ? "done" : here ? "here" : undefined}>
            <Link
              href={`/learn/${to.slug}`}
              transitionTypes={FORWARD}
              aria-label={`Chapter ${c.n}: ${c.name}. ${c.promise} ${seen} of ${c.stops.length} stops seen. Opens ${to.code} ${to.title}.`}
            >
              <span className="chapter-n" aria-hidden="true">
                {String(c.n).padStart(2, "0")}
              </span>
              <span className="chapter-name">{c.name}</span>
              <span className="chapter-promise">{c.promise}</span>
              <span className="chapter-pips" aria-hidden="true">
                {c.stops.map((s) => (
                  <i key={s.slug} className={`line-${s.line}${visited.has(s.slug) ? " on" : ""}`} title={`${s.code} ${s.title}`} />
                ))}
                <em>
                  {here ? `next: ${to.code} ${to.title}` : `${c.stops.length} stops`}
                </em>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
