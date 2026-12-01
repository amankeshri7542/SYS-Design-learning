// The picture a shared link shows (src/app/opengraph-image.png, 1200×630 at 2×): the home page's promise beside its
// live scene, laid out as a card. Taken from the running site, so it always shows the real thing.
//
//   npm run dev -- --port 3100          (or a production server)
//   node scripts/share-image.mjs
//
// PORT picks another server.

import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = `http://127.0.0.1:${process.env.PORT ?? 3100}`;
const OUT = fileURLToPath(new URL("../src/app/opengraph-image.png", import.meta.url));

// The home page, rearranged: no navigation, the promise larger, the scene filling the right half.
const CARD = `
  nextjs-portal, .skip, .site-nav, .theme-switch, .masthead-start, .masthead-by, .tape, .hero-bar, .hero-tip,
  .route, .journeys, .read, .site-foot { display: none !important; }
  html, body { overflow: hidden; }
  .site-head { position: static; padding: 34px 56px 0; border: 0; background: none; }
  .site-head .brand { font-size: 20px; }
  .site-head .brand-mark { width: 38px; height: 38px; }
  .site-head .byline { display: inline-flex; min-height: 36px; margin-left: auto; padding: 0 16px; font-size: 15px; }
  .masthead { grid-template-columns: 500px minmax(0, 1fr); grid-template-areas: "copy hero"; grid-template-rows: auto;
    align-items: center; gap: 48px; width: auto; height: 520px; min-height: 0; margin: 0 56px; padding-block: 0; }
  .masthead-copy { align-self: center; }
  .masthead .eyebrow { font-size: 15px; }
  .masthead h1 { margin-top: 18px; font-size: 50px; text-shadow: 4px 4px 0 var(--accent); }
  .masthead .lede { max-width: none; margin-top: 24px; font-size: 21px; line-height: 1.4; }
  .hero-fig { box-shadow: 8px 8px 0 var(--ink); }
  .hero-stage { height: 380px; }
`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
await page.goto(`${base}/`);
await page.addStyleTag({ content: CARD });
await page.locator(".hero-fig canvas").waitFor();
// The picture shows the whole system: the last step of the scene's tour.
await page.locator(".hero-tour button").last().click();
await page.evaluate(() => document.fonts.ready);
// Let the scene fill with traffic.
await page.waitForTimeout(Number(process.env.WAIT ?? 9000));
await page.screenshot({ path: OUT, clip: { x: 0, y: 0, width: 1200, height: 630 } });
await browser.close();
console.log(`wrote ${OUT}`);
