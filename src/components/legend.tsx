"use client";

import type { DotKind } from "@/lib/lessons/beats";
import { Dot } from "./dot";

export const DOTS: { kind: DotKind; shape: string; cls: string; name: string; text: string }[] = [
  { kind: "req", shape: "circle", cls: "req", name: "Request", text: "On its way, or waiting its turn." },
  { kind: "late", shape: "circle", cls: "slow", name: "Running late", text: "Past the latency target and still going." },
  { kind: "ok", shape: "circle", cls: "ok", name: "Answered", text: "Heading back to the user with a good result." },
  { kind: "stale", shape: "donut", cls: "stale", name: "Stale answer", text: "Answered, but with out-of-date data." },
  { kind: "turned", shape: "square", cls: "turned", name: "Turned away", text: "Refused fast on purpose: rate-limited or a fallback." },
  { kind: "failed", shape: "diamond", cls: "err", name: "Failed", text: "An error. Dropped requests fall off the stage." },
  { kind: "gaveup", shape: "ring", cls: "err", name: "Gave up", text: "The user timed out. The work may still be running." },
  { kind: "copy", shape: "hollow", cls: "copy", name: "Copy", text: "A write on its way to a replica, which is behind until it lands." },
  { kind: "job", shape: "square", cls: "req", name: "Job", text: "Work left on a queue or sent to a subscriber, waiting for a worker." },
  { kind: "probe", shape: "ring-sm", cls: "copy", name: "Health check", text: "A small ping from a balancer, asking a server if it is up." },
  { kind: "lost", shape: "cross", cls: "err", name: "Lost", text: "A message that vanished on its way. Whoever waits for it gives up in time." },
  { kind: "ack", shape: "circle-sm", cls: "ok", name: "Ack", text: "A small note back, “got it”, with no answer inside." },
  { kind: "push", shape: "circle-sm", cls: "req", name: "Push", text: "News sent down an open connection, without being asked for." },
  { kind: "hand", shape: "ring-sm", cls: "copy", name: "Handshake", text: "A small round trip that opens a connection, or checks one is still alive." },
];

export { Dot };

/**
 * The Key's rows (`key.tsx` opens it): a lesson's own dots first, then, folded away, the rest of the course's. Loaded
 * the first time the Key opens.
 */
export function KeyRows({ dots }: { dots?: DotKind[] }) {
  const here = dots?.length ? DOTS.filter((d) => dots.includes(d.kind)) : DOTS.filter((d) => !["job", "probe", "lost", "ack", "push", "hand"].includes(d.kind));
  const rest = dots?.length ? DOTS.filter((d) => !dots.includes(d.kind)) : [];
  return (
    <>
      {rest.length > 0 && <p className="key-sub">In this lesson</p>}
      <ul>
        {here.map((d) => (
          <li key={d.name}>
            <Dot shape={d.shape} cls={d.cls} />
            <span>
              <strong>{d.name}.</strong> {d.text}
            </span>
          </li>
        ))}
        <li>
          <svg viewBox="-8 -8 16 16" className="dot" aria-hidden="true">
            <circle r="5.5" className="socket-demo" />
          </svg>
          <span>
            <strong>Sockets</strong> inside a server are its workers; a hollow ring is a worker stuck waiting.
          </span>
        </li>
      </ul>
      {rest.length > 0 && (
        <details className="key-rest">
          <summary>Elsewhere in the course</summary>
          <ul>
            {rest.map((d) => (
              <li key={d.name}>
                <Dot shape={d.shape} cls={d.cls} />
                <span>
                  <strong>{d.name}.</strong> {d.text}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
