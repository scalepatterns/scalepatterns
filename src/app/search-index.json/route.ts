import { STREAM_BY_ID, TOPICS, TRACK_BY_SLUG } from "@/lib/catalog";

export const dynamic = "force-static";

export function GET() {
  const index = TOPICS.map((t) => {
    const track = TRACK_BY_SLUG.get(t.track);
    const stream = track ? STREAM_BY_ID.get(track.stream) : undefined;
    return {
      number: t.number,
      slug: t.slug,
      title: t.title,
      summary: t.summary,
      streamBadge: stream?.shortTitle ?? "SRE",
      trackTitle: track?.title.split("&")[0].trim() ?? t.track,
    };
  });

  return Response.json(index);
}
