/** One dot of the fixed vocabulary (CLAUDE.md), as the Key draws it and as a word in the text wears it. */
export function Dot({ shape, cls }: { shape: string; cls: string }) {
  return (
    <svg viewBox="-8 -8 16 16" className={`dot dot-${cls}`} aria-hidden="true">
      {shape === "circle" && <circle r="5.5" />}
      {shape === "circle-sm" && <circle r="3.2" />}
      {shape === "donut" && <path d="M0-5.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 1 1 0-11zM0-2.3a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 1 0 0-4.6z" fillRule="evenodd" />}
      {shape === "square" && <rect x="-5" y="-5" width="10" height="10" rx="1.5" />}
      {shape === "diamond" && <path d="M0-7L7 0L0 7L-7 0Z" />}
      {shape === "ring" && <circle r="4.8" className="ring" />}
      {shape === "ring-sm" && <circle r="3" className="ring" />}
      {shape === "hollow" && <rect x="-3.6" y="-3.6" width="7.2" height="7.2" rx="1" className="hollow" />}
      {shape === "cross" && <path d="M-4.2-4.2L4.2 4.2M4.2-4.2L-4.2 4.2" className="cross" />}
    </svg>
  );
}
