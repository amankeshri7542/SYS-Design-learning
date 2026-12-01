import { expect, test } from "./fixtures";
import { COURSE, chapterOf, chapters, getLesson, neighbours, prerequisitesOf } from "../../src/lib/lessons";
import { SCENE_DEFS } from "../../src/lib/lessons/all";
import { TOUR } from "../../src/lib/lessons/hero";

// One story: the home scene builds the system step by step, the path reads as chapters, every lesson says where it
// sits and what it follows, and its Recap asks the next one's question.

const wide = (page: { viewportSize(): { width: number; height: number } | null }) => (page.viewportSize()?.width ?? 1440) > 900;

test("the home scene is a tour: it starts with one server, and a chip jumps to the whole system", async ({ page }) => {
  test.skip(!wide(page), "phones follow the tour on the strip's pips");
  await page.goto("/");
  const hero = page.locator(".hero-fig");
  const chips = hero.locator(".hero-tour button");
  await expect(chips).toHaveText(TOUR.map((s, i) => `${i + 1}${s.name}`));
  // It opens on the first step: users and one server.
  await expect(chips.first()).toHaveAttribute("aria-current", "step");
  await expect(hero.locator("[data-node]")).toHaveCount(2);
  await expect(hero.locator(".hero-learn a")).toHaveAttribute("href", `/learn/${TOUR[0].learn}`);
  // The last chip is the whole system, and names the lesson that teaches its last idea.
  await chips.last().click();
  await expect(chips.last()).toHaveAttribute("aria-current", "step");
  await expect(hero.locator("[data-node]")).toHaveCount(7);
  await expect(hero.locator(".hero-learn a")).toHaveAttribute("href", `/learn/${TOUR[TOUR.length - 1].learn}`);
  // Back to the start: the stage only ever holds the step's parts.
  await chips.first().click();
  await expect(hero.locator("[data-node]")).toHaveCount(2);
});

test("the home scene plays the tour by itself", async ({ page }) => {
  await page.goto("/");
  await page.locator(".hero-fig").scrollIntoViewIfNeeded();
  // The second step begins a few seconds in, without a press: the strip's pips move on.
  await expect(page.locator(".hero-fig .beat-pips i.on")).toHaveCount(1);
  await expect(page.locator(".hero-fig .beat-pips i.past")).toHaveCount(1, { timeout: 12_000 });
});

test("the path reads as chapters, each opening its first stop not yet seen", async ({ page }) => {
  await page.goto("/");
  const all = chapters();
  const rows = page.locator(".chapters > li");
  await expect(rows).toHaveCount(all.length);
  await expect(rows.locator(".chapter-name")).toHaveText(all.map((c) => c.name));
  await expect(rows.first().locator("a")).toHaveAttribute("href", `/learn/${all[0].stops[0].slug}`);
  // With the first chapter seen and one stop of the second, the second is where the learner is.
  const seen = [...all[0].stops, all[1].stops[0]].map((s) => s.slug);
  await page.evaluate((list) => localStorage.setItem("system-lab:visited:v1", JSON.stringify(list)), seen);
  await page.reload();
  await expect(rows.first()).toHaveClass(/done/);
  await expect(rows.nth(1)).toHaveClass(/here/);
  await expect(rows.nth(1).locator("a")).toHaveAttribute("href", `/learn/${all[1].stops[1].slug}`);
  await expect(rows.first().locator(".chapter-pips i.on")).toHaveCount(all[0].stops.length);
});

test("a lesson says where it sits and what it builds on, once the screen has room", async ({ page }) => {
  const slug = "cache-stampede";
  const from = prerequisitesOf(slug).filter((e) => e.kind === "lesson").pop()!;
  const ch = chapterOf(slug)!;
  await page.goto(`/learn/${slug}`);
  const before = page.locator(".before");
  const vp = page.viewportSize()!;
  // A short laptop screen gives the line up, so the step still fits without scrolling.
  if (vp.width > 900 && vp.height < 800) return void (await expect(before).toBeHidden());
  await expect(before).toContainText(`Chapter ${ch.n} · stop ${ch.at} of ${ch.stops}`);
  await expect(before).toContainText(ch.name);
  // Not seen yet: advice. Seen: memory, in that lesson's own rule.
  await expect(before).toContainText("Best after");
  await expect(before.getByRole("link")).toHaveAttribute("href", `/learn/${from.slug}`);
  await expect(before).toContainText(SCENE_DEFS[from.slug].takeaways.rule);
  await page.evaluate((s) => localStorage.setItem("system-lab:visited:v1", JSON.stringify([s])), from.slug);
  // Opened again through `goto`, which waits for the page to be taken over: the server's page already reads "Builds
  // on", so after a bare reload the tab click below could land before anything listens for it.
  await page.goto(`/learn/${slug}`);
  await expect(page.locator(".before")).toContainText("Builds on");
  // Only the first step carries it.
  await page.getByRole("tab").nth(1).click();
  await expect(page.locator(".before")).toHaveCount(0);
});

test("the Recap says how the checks went and asks the next stop's question", async ({ page }) => {
  const slug = "caching";
  const next = neighbours(slug).next!;
  await page.goto(`/learn/${slug}`);
  await page.getByRole("tab").last().click();
  await expect(page.locator(".recap-tally")).toHaveCount(0);
  await page.locator(".card.check .opt").first().click();
  await expect(page.locator(".recap-tally")).toContainText(/[01] of 1 check right\./);
  const up = page.locator(".up-next").last();
  await expect(up.getByRole("link")).toHaveAttribute("href", `/learn/${next.slug}`);
  await expect(up).toContainText(SCENE_DEFS[next.slug].hook);
});

test("a chapter's last stop says the chapter is done, and a journey lists the lessons it rides", async ({ page }) => {
  const last = chapters()[1].stops.at(-1)!;
  await page.goto(`/learn/${last.slug}`);
  await page.getByRole("tab").last().click();
  await expect(page.locator(".chapter-end")).toContainText("End of chapter 2");
  await expect(page.locator(".chapter-end").getByRole("link")).toHaveAttribute("href", "/my-system");
  const story = COURSE.find((e) => e.kind === "story")!;
  await page.goto(`/learn/${story.slug}`);
  await page.locator(".story-hint summary").click();
  await expect(page.locator(".story-rode a")).toHaveText(prerequisitesOf(story.slug).map((e) => `${e.code} ${e.title}`));
  expect(getLesson(story.slug)?.requires?.length).toBeGreaterThan(0);
});
