import { defineConfig, devices } from "@playwright/test";

/** The frame-budget tests: CPU-throttled timing that other tests running alongside would distort. */
const FRAMES = /frame budget/;

/**
 * Frame budgets are about what a learner gets, so they are measured on a production build (port 3300). A development
 * build re-renders React several times slower: with the CPU slowed 4× it drops frames on every commit, whatever the
 * stage does, while the production build holds 60 a second. Built and served only when those projects will run.
 */
const PROD = "http://127.0.0.1:3300";
const picked = process.argv.filter((a, i, all) => a.startsWith("--project") || all[i - 1] === "--project").join(" ");
const frames = !picked || /frames-/.test(picked);

export default defineConfig({
  testDir: "./tests/browser",
  outputDir: "./test-results/artifacts",
  timeout: 45_000,
  // Three workers share one dev server that compiles pages as they're asked for: give assertions room under load.
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", grepInvert: FRAMES, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "desktop-short", grepInvert: FRAMES, use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 720 } } },
    { name: "mobile", grepInvert: FRAMES, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "phone-landscape", grepInvert: FRAMES, use: { ...devices["Pixel 7 landscape"], viewport: { width: 844, height: 390 } } },
    // Frame budgets are measured on a quiet machine: after every other test, one page at a time.
    {
      name: "frames-desktop",
      grep: FRAMES,
      dependencies: ["desktop", "desktop-short", "mobile", "phone-landscape"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, baseURL: PROD },
    },
    { name: "frames-mobile", grep: FRAMES, dependencies: ["frames-desktop"], use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, baseURL: PROD } },
  ],
  webServer: [
    {
      command: "npm run dev -- --port 3100",
      url: "http://127.0.0.1:3100",
      reuseExistingServer: true,
      timeout: 90_000,
    },
    ...(frames ? [{ command: "npm run build && npx next start -p 3300", url: PROD, reuseExistingServer: true, timeout: 240_000 }] : []),
  ],
});
