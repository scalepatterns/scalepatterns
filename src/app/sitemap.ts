import type { MetadataRoute } from "next";
import { STREAMS, TOPICS, TRACKS } from "@/lib/catalog";
import { LEARNING_PATHS } from "@/lib/paths";

export const dynamic = "force-static";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://scalepatterns.in").replace(
  /\/+$/,
  ""
);

export default function sitemap(): MetadataRoute.Sitemap {
  const urls = [
    "/",
    "/about/",
    "/patterns/",
    "/progress/",
    ...STREAMS.map((s) => `/streams/${s.id}/`),
    ...LEARNING_PATHS.map((p) => `/paths/${p.slug}/`),
    ...TRACKS.map((t) => `/tracks/${t.slug}/`),
    ...TOPICS.map((t) => `/topics/${t.slug}/`),
  ];

  return urls.map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: "weekly",
    priority: path === "/" ? 1.0 : path.startsWith("/topics/") ? 0.8 : 0.7,
  }));
}
