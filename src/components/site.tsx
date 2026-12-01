import Link from "next/link";
import { AUTHOR } from "@/lib/site";
import { Brand } from "./brand";

// The site's header and footer, for the pages that scroll (home, glossary, progress, My System's gallery, 404). Apart
// from the mark (`brand.tsx`), which every lesson page carries in its bar.

/** Plain links on the 404 page: see `Brand`. */
type Plain = { plain?: boolean };

export function SiteHeader({ plain = false }: Plain) {
  const A = plain ? "a" : Link;
  return (
    <header className="site-head">
      <Brand plain={plain} />
      <a className="byline" href={AUTHOR.url} rel="noopener" aria-label={`Made by ${AUTHOR.name}: ${AUTHOR.site}`}>
        by {AUTHOR.site}
      </a>
      <nav className="site-nav" aria-label="Site">
        <A href="/#route">Map</A>
        <A href="/#journeys">Journeys</A>
        <A href="/my-system">My system</A>
        <A href="/glossary" className="nav-wide">
          Glossary
        </A>
        <A href="/progress">Progress</A>
      </nav>
      <ThemeSwitch />
    </header>
  );
}

/**
 * Night or day. A plain button: the script in the root layout answers its click and remembers the choice, so the
 * pages that show it carry no code for it. Which icon shows is the stylesheet's doing (`:root[data-theme]`).
 */
function ThemeSwitch() {
  return (
    <button type="button" className="theme-switch" data-theme-switch aria-label="Switch between the night and day editions" title="Night or day">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="stroke moon">
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
      </svg>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="stroke sun">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
      </svg>
    </button>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-foot">
      <p>
        Simulations are deterministic models with real queueing behaviour, slowed down so you can follow each request. Every term is in the{" "}
        <a href="/glossary">glossary</a>.
      </p>
      <a className="foot-made" href={AUTHOR.url} rel="noopener">
        <small>Designed and built by</small>
        <strong>{AUTHOR.name}</strong>
        <span>{AUTHOR.site}</span>
      </a>
      <div className="foot-links">
        <a href="/#route">Map</a>
        <a href="/#journeys">Journeys</a>
        <a href="/my-system">My system</a>
        <a href="/glossary">Glossary</a>
        <a href="/progress">Progress</a>
        <span>Runs in your browser. No account, nothing sent anywhere.</span>
      </div>
    </footer>
  );
}
