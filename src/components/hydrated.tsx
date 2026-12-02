"use client";

import { useEffect } from "react";
import { GROUND, THEME_KEY } from "@/lib/site";

/** Marks the document once React has taken over the page: the browser tests wait for it before they click. */
export function Hydrated() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.hydrated = "";
    // In development, Strict Mode's remount resets <html> to the attributes React manages, dropping the edition the
    // script set: put it back.
    try {
      if (localStorage.getItem(THEME_KEY) === "day") root.dataset.theme = "day";
    } catch {}
  }, []);
  return null;
}

/**
 * Runs before the first paint: the night edition is the default, and a visitor who chose the day edition gets it back
 * without a flash. It also answers the header's switch (`[data-theme-switch]`), so no page carries code for it; where
 * the browser can, the two editions cross-fade (a view transition of the whole page).
 */
const themeScript = () => `(function(){var d=document,r=d.documentElement,K=${JSON.stringify(THEME_KEY)},G=${JSON.stringify(GROUND)},t="night";
function set(){if(t==="day")r.dataset.theme="day";else delete r.dataset.theme;var m=d.querySelector('meta[name="theme-color"]');if(m)m.content=G[t]}
try{if(localStorage.getItem(K)==="day")t="day"}catch(e){}
if(t==="day"){r.dataset.theme="day";d.addEventListener("DOMContentLoaded",set)}
d.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-theme-switch]");if(!b)return;t=t==="day"?"night":"day";d.startViewTransition&&!matchMedia("(prefers-reduced-motion: reduce)").matches?d.startViewTransition(set):set();try{localStorage.setItem(K,t)}catch(e){}});
})()`;

/**
 * The script above, in the document's head. It runs as the page is parsed; on the client React must not see a script
 * to run (it would warn, and never run it), so there it is plain text, and empty: the page already has the script's
 * words, and the browser's copy of this code need not carry them a second time.
 */
export function ThemeScript() {
  const server = typeof window === "undefined";
  return <script type={server ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: server ? themeScript() : "" }} />;
}
