import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { STREAMS, TOPICS, TRACKS } from "../src/lib/catalog";
import { LEARNING_PATHS } from "../src/lib/paths";

const OUT_DIR = path.join(process.cwd(), "out");

test("static export out/ contains all expected routes and assets", () => {
  assert.ok(fs.existsSync(OUT_DIR), "out/ directory must exist (run npm run build)");

  const requiredFiles = [
    "index.html",
    "about/index.html",
    "patterns/index.html",
    "404.html",
    "icon.svg",
    "robots.txt",
    "sitemap.xml",
    "search-index.json",
    "progress/index.html",
    ...STREAMS.map((s) => `streams/${s.id}/index.html`),
    ...TRACKS.map((t) => `tracks/${t.slug}/index.html`),
    ...LEARNING_PATHS.map((p) => `paths/${p.slug}/index.html`),
    ...TOPICS.map((t) => `topics/${t.slug}/index.html`),
  ];

  for (const rel of requiredFiles) {
    const full = path.join(OUT_DIR, rel);
    assert.ok(fs.existsSync(full), `Missing static export file: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty static export file: ${rel}`);
  }
});

test("out/search-index.json contains all 414 topics", () => {
  const raw = fs.readFileSync(path.join(OUT_DIR, "search-index.json"), "utf8");
  const items = JSON.parse(raw) as Array<{ slug: string; title: string; number: number }>;
  assert.equal(items.length, 414);
  assert.equal(items[0].slug, "rate-limiting");
  assert.equal(items[413].slug, "case-cloudflare-kv-cache-isolation");
});

test("out/index.html has ScalePatterns branding and CSP hash matches inline theme script", () => {
  const html = fs.readFileSync(path.join(OUT_DIR, "index.html"), "utf8");
  assert.ok(html.includes("ScalePatterns"));
  assert.ok(html.includes("Design for Scale."));
  assert.ok(html.includes("Engineer for Reliability."));

  const headers = fs.readFileSync(path.join(process.cwd(), "public/_headers"), "utf8");
  const scriptMatch = html.match(
    /<script>(\(function\(\)\{try\{var t=localStorage\.getItem\('sdt-theme'\)[\s\S]*?\}\)\(\);)<\/script>/
  );
  assert.ok(scriptMatch, "Inline theme script not found in out/index.html");

  const hash =
    "sha256-" + crypto.createHash("sha256").update(scriptMatch[1]).digest("base64");
  assert.ok(
    headers.includes(hash),
    `public/_headers CSP hash (${hash}) does not match inline theme script`
  );
  assert.ok(html.includes("About ScalePatterns"));
  assert.ok(!html.includes("Meet the Creator"));
  assert.ok(html.includes("Start Learning"));
  assert.ok(html.includes("Explore Topics"));
  assert.ok(html.includes("independent educational platform"));
  assert.ok(html.includes('"@type":"WebSite"'));
});

test("out/about/index.html renders brand-based sections and Organization JSON-LD without personal profile metadata", () => {
  const aboutHtml = fs.readFileSync(path.join(OUT_DIR, "about/index.html"), "utf8");
  assert.ok(aboutHtml.includes("About ScalePatterns"));
  assert.ok(aboutHtml.includes("Our Mission"));
  assert.ok(aboutHtml.includes("Engineering Philosophy"));
  assert.ok(aboutHtml.includes("Editorial Principles"));
  assert.ok(aboutHtml.includes("Content Accuracy"));
  assert.ok(aboutHtml.includes("Independence and Disclaimer"));
  assert.ok(aboutHtml.includes('"@type":"Organization"'));
  assert.ok(aboutHtml.includes("https://scalepatterns.in/#organization"));
  assert.ok(!aboutHtml.includes('"@type":"Person"'));
  assert.ok(!aboutHtml.includes("#creator"));
  assert.ok(!aboutHtml.includes("5,000+"));
  assert.ok(!aboutHtml.includes("2,000+"));

  const sitemap = fs.readFileSync(path.join(OUT_DIR, "sitemap.xml"), "utf8");
  assert.ok(sitemap.includes("https://scalepatterns.in/about/"));
});

test("audited topic pages render primary sources and citation JSON-LD", () => {
  const retriesHtml = fs.readFileSync(path.join(OUT_DIR, "topics/retries/index.html"), "utf8");
  assert.ok(retriesHtml.includes("Primary Sources"));
  assert.ok(retriesHtml.includes("https://www.rfc-editor.org/info/rfc9110"));
  assert.ok(retriesHtml.includes("AWS Builders"));
  assert.ok(retriesHtml.includes('"citation"'));
});
