import fs from "node:fs";
import { TOPICS } from "../src/lib/catalog";
import { getTopicFilePath, parseTopicFile } from "../src/lib/content";
import { isAuthoritativeSourceUrl } from "../src/lib/sources";

interface UrlRef {
  url: string;
  slugs: string[];
}

interface CheckResult {
  url: string;
  ok: boolean;
  status: number | string;
  authoritative: boolean;
  slugs: string[];
}

async function checkUrl(ref: UrlRef): Promise<CheckResult> {
  const authoritative = isAuthoritativeSourceUrl(ref.url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    let res = await fetch(ref.url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "ScalePatterns-SourceVerifier/1.0 (+https://scalepatterns.in)",
      },
    });

    // Many doc hosts reject HEAD with 403/405/501; fall back to GET
    if (res.status === 403 || res.status === 405 || res.status === 501) {
      res = await fetch(ref.url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "user-agent": "ScalePatterns-SourceVerifier/1.0 (+https://scalepatterns.in)",
        },
      });
    }

    return {
      url: ref.url,
      ok: res.status >= 200 && res.status < 400,
      status: res.status,
      authoritative,
      slugs: ref.slugs,
    };
  } catch (err) {
    return {
      url: ref.url,
      ok: false,
      status: err instanceof Error ? err.message : String(err),
      authoritative,
      slugs: ref.slugs,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = items[idx++];
      results.push(await fn(current));
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

async function main() {
  const urlMap = new Map<string, Set<string>>();

  for (const topic of TOPICS) {
    const filePath = getTopicFilePath(topic.slug);
    if (!filePath || !fs.existsSync(filePath)) continue;
    const parsed = parseTopicFile(filePath);
    for (const src of parsed.frontmatter.sources ?? []) {
      const set = urlMap.get(src.url) ?? new Set<string>();
      set.add(topic.slug);
      urlMap.set(src.url, set);
    }
  }

  const refs: UrlRef[] = [...urlMap.entries()].map(([url, slugs]) => ({
    url,
    slugs: [...slugs],
  }));

  if (refs.length === 0) {
    console.log("No frontmatter source URLs found yet.");
    return;
  }

  console.log(`Checking ${refs.length} unique primary source URL(s)...`);
  const results = await runPool(refs, 5, checkUrl);

  const failures = results.filter((r) => !r.ok || !r.authoritative);
  for (const r of results) {
    const flag = r.ok && r.authoritative ? "PASS" : "FAIL";
    console.log(
      `[${flag}] ${r.status} | auth=${r.authoritative} | ${r.url} (used in: ${r.slugs.join(", ")})`
    );
  }

  if (failures.length > 0) {
    console.error(`\nLink check failed: ${failures.length} URL(s) unreachable or unlisted.`);
    process.exit(1);
  }

  console.log(`\nAll ${results.length} primary source URL(s) verified.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
