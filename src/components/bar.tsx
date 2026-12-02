"use client";

import Link from "next/link";
import { ViewTransition, useState } from "react";
import type { PageNav } from "@/lib/lessons/types";
import { AUTHOR } from "@/lib/site";
import { Brand } from "./brand";

// The left of a lesson's bar: its line and its name. Both players and the frame shown while a lesson's code arrives
// (`lesson-page.tsx`) draw it with these, so the three lay out alike and a page-to-page transition can pair them.
// Nothing here may import the players' modules: this is on a lesson page's own chunk.

/**
 * Every lesson's name carries this one transition name, and so does a station's card on the map: whichever two a
 * navigation joins become one thing that changes, while the page behind cross-fades.
 */
export const STOP = "stop";

/**
 * How the name changes, by the kind of navigation (globals.css, "page to page"): along the path it slides out and in
 * in the direction of travel; from a station's card it moves across to the bar.
 */
const TRAVEL = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "morph" } as const;

/** The kinds of navigation, for a link's `transitionTypes`: forward along the path, back, or opening a station from the map. */
export const FORWARD = ["nav-forward"];
export const BACK = ["nav-back"];
export const OPEN = ["nav-open"];

/** The mark, and who made it (shown where the bar has room to spare). */
export function BarLead() {
  return (
    <>
      <Brand compact />
      <a className="byline" href={AUTHOR.url} rel="noopener" aria-label={`Made by ${AUTHOR.name}: ${AUTHOR.site}`}>
        by {AUTHOR.site}
      </a>
    </>
  );
}

/** The line a lesson is on, with its stations (a journey has only its star). */
export function BarLine({ nav }: { nav: PageNav }) {
  const { meta, line, stations } = nav;
  if (meta.kind === "story")
    return (
      <nav className="bar-line" aria-label="Journeys">
        <Link href="/#journeys" className="roundel-sm" aria-label="Journeys" title="Journeys" transitionTypes={BACK}>
          ★
        </Link>
      </nav>
    );
  const here = stations.findIndex((s) => s.slug === meta.slug);
  return (
    <nav className="bar-line" aria-label={`${line.name} line`}>
      <Link href="/#route" className="roundel-sm" aria-label="Route map" title={`${line.name} line · route map`} transitionTypes={BACK}>
        {line.letter}
      </Link>
      <ol className="bar-stops">
        {stations.map((s, i) => (
          <li key={s.slug}>
            <Link href={`/learn/${s.slug}`} aria-current={i === here ? "page" : undefined} title={s.title} transitionTypes={i < here ? BACK : FORWARD}>
              {s.code}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * A lesson's code and name. Going to another lesson, the old name leaves and the new one arrives in the direction of
 * travel while the page behind cross-fades; arriving from the map, a station's card hands its name over. `heading` is
 * false in the loading frame, which must not be found as the page's heading.
 */
export function BarTitle({ nav, why, heading = true }: { nav: PageNav; why: string; heading?: boolean }) {
  const { meta } = nav;
  // Named only once the document has been taken over: a page opened directly shows its frame and then its lesson with
  // no transition between them.
  const [named] = useState(() => typeof document !== "undefined" && "hydrated" in document.documentElement.dataset);
  const Tag = heading ? "h1" : "p";
  const title = (
    <Tag className="bar-title" title={why}>
      <span className="bar-code">{meta.code}</span>
      <span className="bar-name">{meta.title}</span>
    </Tag>
  );
  return (
    <span className="bar-head">
      {named ? (
        <ViewTransition name={STOP} share={TRAVEL} default="none">
          {title}
        </ViewTransition>
      ) : (
        title
      )}
      {/* Who it is pitched at: one, two or three marks under the code, which take no room from the name (the panel
          says it in words, over the lesson's question). */}
      <span className="bar-level" data-level={meta.level} role="img" aria-label={`Level: ${meta.level}`} title={`Level: ${meta.level}`}>
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}
