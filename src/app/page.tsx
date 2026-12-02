import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site";
import { ChapterList } from "@/components/chapters";
import { HeroScene } from "@/components/hero";
import { Start } from "@/components/home-start";
import { Journeys } from "@/components/journeys";
import { PaceChoice } from "@/components/pace";
import { ReadScene } from "@/components/read-scene";
import { RouteMap } from "@/components/route-map";
import { fastLane, LESSONS, liveLines, STORIES } from "@/lib/lessons";
import { AUTHOR } from "@/lib/site";

export default function Home() {
  const lane = fastLane();
  const lines = liveLines();
  return (
    <>
      <SiteHeader />
      <div className="glow" aria-hidden="true" />
      <section className="masthead wrap-wide">
        <div className="masthead-copy">
          <p className="eyebrow">
            System design, animated <span className="eyebrow-wide">· {LESSONS.length} lessons · free</span>
            <a className="eyebrow-by" href={AUTHOR.url} rel="noopener">
              · by {AUTHOR.site}
            </a>
          </p>
          <h1>
            Watch systems work.{" "}
            <span>
              Then watch them <b>break.</b>
            </span>
          </h1>
          <p className="lede">Live simulations of real systems. Watch a request travel, break a part, then switch on the fix.</p>
        </div>
        <HeroScene />
        <div className="masthead-start">
          <Start />
        </div>
      </section>

      {/* A strip of tape with the lines' names on it: decoration, so it is hidden from readers (the map says it). */}
      <div className="tape" aria-hidden="true">
        <p>
          {[...lines, ...lines, ...lines].map((l, i) => (
            <span key={i}>{l.name}</span>
          ))}
        </p>
      </div>

      <section id="route" className="wrap-wide route" aria-labelledby="route-h">
        <div className="section-head">
          <h2 id="route-h" className="section-h">
            <small>01 · The whole course on one map</small>
            The <em>route</em>
          </h2>
          <p className="section-sub">
            Each line is a topic, running left to right from beginner to advanced. Start anywhere: a faded station is best after the ones before it.
          </p>
        </div>
        <RouteMap />
        <div className="path-chapters">
          <h3>The path, chapter by chapter</h3>
          <p>The map shows the lessons by topic. This is the order to take them in: each chapter starts where the last one&rsquo;s answer ran out.</p>
          <ChapterList />
        </div>
        <div className="fast-lane">
          <h3>Short on time? The interview fast lane</h3>
          {/* For a reader who knows the parts: the same lessons, told without the introductions. */}
          <div className="fast-pace">
            <p>Know the parts already? Take every lesson at the quick pace: no introductions, and the scene stops only for your prediction and the break.</p>
            <PaceChoice />
          </div>
          <ol>
            {lane.map((e) => (
              <li key={e.slug} className={`line-${e.line}`}>
                <Link href={`/learn/${e.slug}`} transitionTypes={["nav-forward"]}>
                  <span className="stop-code">{e.code}</span> {e.title}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="journeys" className="wrap-wide journeys" aria-labelledby="journeys-h">
        <div className="section-head">
          <h2 id="journeys-h" className="section-h">
            <small>02 · {STORIES.length} real systems</small>
            Journeys
          </h2>
          <p className="section-sub">Real systems, built up stage by stage under growing traffic and failures. Each one rides several lines.</p>
        </div>
        <Journeys />
      </section>

      <section id="read" className="wrap-wide read" aria-labelledby="read-h">
        <div className="section-head">
          <h2 id="read-h" className="section-h">
            <small>03 · Seven marks</small>
            How to read a <em>scene</em>
          </h2>
          <p className="section-sub">Every scene draws a request the same seven ways. Shape and colour both carry the state, so a scene reads without colour too.</p>
        </div>
        <ReadScene />
      </section>
      <SiteFooter />
    </>
  );
}
