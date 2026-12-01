import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonPage } from "@/components/lesson-page";
import { termOf, type Term } from "@/lib/glossary";
import { COURSE, STORIES, chapterOf, getLesson, lessonsOn, lineOf, neighbours, prerequisitesOf } from "@/lib/lessons";
import type { PageNav } from "@/lib/lessons/types";
import { SCENE_DEFS, STORY_DEFS, engineNeeds, partLessons } from "@/lib/lessons/all";
import { termsIn } from "@/lib/lessons/beats";
import { whyOf } from "@/lib/lessons/words";
import { SHARE_IMAGE, SITE_NAME } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

/** Every live lesson and story. Planned ones have no page until they are built. */
export function generateStaticParams() {
  return COURSE.map((l) => ({ slug: l.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lesson = getLesson((await params).slug);
  if (!lesson) return {};
  const title = `${lesson.code} ${lesson.title}`;
  const description = whyOf(lesson.slug);
  const url = `/learn/${lesson.slug}`;
  // A shared lesson link names the lesson; the picture is the site's (the root's opengraph-image).
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", siteName: SITE_NAME, title: `${title} · ${SITE_NAME}`, description, url, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title: `${title} · ${SITE_NAME}`, description, images: [SHARE_IMAGE] },
  };
}

/** The glossary terms a lesson's text marks, anywhere in it: the page sends only these, not the whole glossary. */
function termsOf(slug: string): Term[] {
  const keys = new Set(termsIn(JSON.stringify(SCENE_DEFS[slug] ?? STORY_DEFS[slug] ?? {})));
  return [...keys].map((k) => termOf(k)).filter((t): t is Term => !!t);
}

/** A lesson or a story: the page picks its player by the catalog entry's kind, and loads only that one's code. */
export default async function Page({ params }: Props) {
  const { slug } = await params;
  const meta = getLesson(slug);
  if (!meta) notFound();
  const { prev, next } = neighbours(slug);
  // One story: a lesson says what it follows (in that lesson's own rule) and its Recap asks the next one's question.
  const needs = prerequisitesOf(slug).filter((e) => e.kind === "lesson");
  const from = needs[needs.length - 1] ?? (prev?.kind === "lesson" ? prev : undefined);
  const rule = from && SCENE_DEFS[from.slug]?.takeaways.rule;
  const nav: PageNav = {
    meta,
    line: lineOf(meta.line),
    stations: lessonsOn(meta.line),
    prev,
    next,
    learn: partLessons(slug),
    rides: STORIES.filter((s) => s.requires?.includes(slug)),
    before: from && rule ? { slug: from.slug, code: from.code, title: from.title, rule, required: needs.includes(from) } : undefined,
    after: next ? (SCENE_DEFS[next.slug]?.hook ?? whyOf(next.slug)) : undefined,
    rode: meta.kind === "story" ? prerequisitesOf(slug) : undefined,
    chapter: chapterOf(slug),
  };
  return <LessonPage nav={nav} why={whyOf(slug)} terms={termsOf(slug)} needs={engineNeeds(slug)} />;
}
