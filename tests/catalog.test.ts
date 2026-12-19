import test from "node:test";
import assert from "node:assert/strict";
import {
  STREAMS,
  TOPICS,
  TOPIC_BY_SLUG,
  TRACKS,
  TRACK_BY_SLUG,
  getTopicsByStream,
  getTopicsByTrack,
  getTracksByStream,
  type SimulatorId,
} from "../src/lib/catalog";
import { LEARNING_PATHS, getPathBySlug } from "../src/lib/paths";
import { PATTERN_MATRIX_ENTRIES } from "../src/lib/patterns-matrix";

const VALID_SIMS = new Set<SimulatorId>([
  "retry-timeline",
  "request-flow",
  "rate-limiter",
  "cache",
  "queue",
  "saga",
  "concurrency",
  "latency",
  "deployment",
  "replication",
  "token-budget",
  "rag-pipeline",
  "eval-gate",
]);

test("catalog has 4 streams and 31 tracks numbered 1..31 with unique slugs", () => {
  assert.equal(STREAMS.length, 4);
  assert.equal(getTracksByStream("system-design").length, 14);
  assert.equal(getTracksByStream("ai-engineering").length, 10);
  assert.equal(getTracksByStream("security-engineering").length, 1);
  assert.equal(getTracksByStream("fde").length, 6);
  assert.equal(TRACKS.length, 31);

  const slugs = new Set<string>();
  TRACKS.forEach((t, idx) => {
    assert.equal(t.number, idx + 1);
    assert.ok(t.title.length > 0);
    assert.ok(t.description.length > 0);
    assert.ok(!slugs.has(t.slug), `Duplicate track slug: ${t.slug}`);
    slugs.add(t.slug);
    assert.equal(TRACK_BY_SLUG.get(t.slug), t);
    for (const shared of t.sharedTopics ?? []) {
      assert.ok(TOPIC_BY_SLUG.has(shared), `Unknown shared topic "${shared}" in ${t.slug}`);
    }
  });
});

test("catalog has 414 topics numbered 1..414 with valid tracks and simulators", () => {
  assert.equal(getTopicsByStream("system-design").length, 143);
  assert.equal(getTopicsByStream("ai-engineering").length, 219);
  assert.equal(getTopicsByStream("security-engineering").length, 31);
  assert.equal(getTopicsByStream("fde").length, 21);
  assert.equal(TOPICS.length, 414);

  const slugs = new Set<string>();
  let simCount = 0;

  TOPICS.forEach((topic, idx) => {
    assert.equal(topic.number, idx + 1, `Expected topic #${idx + 1}, got #${topic.number}`);
    assert.ok(!slugs.has(topic.slug), `Duplicate topic slug: ${topic.slug}`);
    slugs.add(topic.slug);
    assert.ok(TRACK_BY_SLUG.has(topic.track), `Unknown track "${topic.track}" on ${topic.slug}`);
    assert.equal(TOPIC_BY_SLUG.get(topic.slug), topic);
    if (topic.simulator) {
      assert.ok(VALID_SIMS.has(topic.simulator), `Invalid simulator "${topic.simulator}"`);
      simCount++;
    }
  });

  assert.equal(simCount, 109);
});

test("every track has at least 3 topics and getTopicsByTrack returns sorted order", () => {
  for (const track of TRACKS) {
    const withShared = getTopicsByTrack(track.slug, true);
    assert.ok(withShared.length >= 3, `Track ${track.slug} has only ${withShared.length} topics`);
    const list = getTopicsByTrack(track.slug);
    for (let i = 1; i < list.length; i++) {
      assert.ok(list[i].number > list[i - 1].number);
    }
  }
});

test("learning paths cover valid catalog slugs without duplicates", () => {
  assert.equal(LEARNING_PATHS.length, 8);
  for (const pathDef of LEARNING_PATHS) {
    assert.equal(getPathBySlug(pathDef.slug), pathDef);
    assert.ok(pathDef.level === "Beginner" || pathDef.level === "Intermediate");
    assert.ok(pathDef.topics.length >= 10);
    const unique = new Set(pathDef.topics);
    assert.equal(unique.size, pathDef.topics.length, `Duplicate topic in path ${pathDef.slug}`);
    for (const slug of pathDef.topics) {
      assert.ok(TOPIC_BY_SLUG.has(slug), `Unknown slug "${slug}" in path ${pathDef.slug}`);
    }
  }
});

test("pattern matrix entries reference valid catalog slugs", () => {
  assert.ok(PATTERN_MATRIX_ENTRIES.length >= 40);
  for (const entry of PATTERN_MATRIX_ENTRIES) {
    assert.ok(
      TOPIC_BY_SLUG.has(entry.topicSlug),
      `Unknown topicSlug "${entry.topicSlug}" in pattern matrix entry #${entry.id}`
    );
  }
});
