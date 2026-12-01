import type { MetadataRoute } from "next";
import { COURSE } from "@/lib/lessons";
import { SITE_URL } from "@/lib/site";

/** Every page a search engine should know: the home page, each live lesson and story, and the three side pages. */
export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number): MetadataRoute.Sitemap[number] => ({ url: `${SITE_URL}${path}`, changeFrequency: "monthly", priority });
  return [page("/", 1), ...COURSE.map((e) => page(`/learn/${e.slug}`, 0.8)), page("/my-system", 0.6), page("/glossary", 0.5)];
}
