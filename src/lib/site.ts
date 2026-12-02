// Where the site lives and who made it: the root layout's metadata, the sitemap and the credit lines read these.

/** The public address. Set NEXT_PUBLIC_SITE_URL to serve it from another one. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://sysdesign.amankeshri.com").replace(/\/$/, "");

export const SITE_NAME = "System Lab";

export const SITE_DESCRIPTION =
  "An animated field guide to system design. Watch requests flow, caches hit and miss, queues fill and servers fail, with live metrics for every idea.";

export const AUTHOR = { name: "Aman Keshri", site: "amankeshri.com", url: "https://amankeshri.com" } as const;

/** The key the chosen edition is kept under, and the two grounds the browser's own chrome takes. */
export const THEME_KEY = "syslab.v1.theme";
export const GROUND = { night: "#0a0a0f", day: "#f4f3ef" } as const;

/**
 * The picture a shared link shows (`src/app/opengraph-image.png`, which the root layout's pages get by themselves).
 * A page that sets its own `openGraph` names it again: its own object replaces the root's, picture and all.
 */
export const SHARE_IMAGE = { url: "/opengraph-image.png", width: 2400, height: 1260, alt: "System Lab: a live simulation of a system beside the promise, watch systems work, then watch them break." } as const;
