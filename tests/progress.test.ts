import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3000/",
});
Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
Object.defineProperty(globalThis, "Blob", { value: dom.window.Blob, configurable: true });

import {
  exportProgressJson,
  importProgressJson,
  markVisited,
  recordQuiz,
  resetProgress,
  toggleBookmark,
  toggleComplete,
} from "../src/lib/progress";

test("progress store tracks visits, completions, bookmarks, and best quiz scores", () => {
  resetProgress();

  markVisited("retries");
  markVisited("caching");
  markVisited("retries"); // deduplicates and moves to front

  toggleComplete("retries");
  toggleBookmark("caching");
  recordQuiz("retries", "beginner", 67);
  recordQuiz("retries", "beginner", 33); // should keep best score (67)
  recordQuiz("retries", "intermediate", 100);

  const exported = JSON.parse(exportProgressJson());
  assert.equal(exported.version, 1);
  assert.deepEqual(exported.completed, ["retries"]);
  assert.deepEqual(exported.bookmarked, ["caching"]);
  assert.equal(exported.visited[0].slug, "retries");
  assert.equal(exported.visited[1].slug, "caching");
  assert.equal(exported.quizzes.retries.beginner, 67);
  assert.equal(exported.quizzes.retries.intermediate, 100);

  // Toggle off
  toggleComplete("retries");
  toggleBookmark("caching");
  const afterToggle = JSON.parse(exportProgressJson());
  assert.deepEqual(afterToggle.completed, []);
  assert.deepEqual(afterToggle.bookmarked, []);
});

test("importProgressJson rejects malformed, oversized, and out-of-range payloads", () => {
  resetProgress();

  assert.equal(importProgressJson("{not json").ok, false);
  assert.equal(importProgressJson("x".repeat(260 * 1024)).ok, false);
  assert.equal(
    importProgressJson(
      JSON.stringify({ version: 2, completed: [], bookmarked: [], visited: [], quizzes: {} })
    ).ok,
    false
  );
  assert.equal(
    importProgressJson(
      JSON.stringify({
        version: 1,
        completed: ["../etc/passwd"],
        bookmarked: [],
        visited: [],
        quizzes: {},
      })
    ).ok,
    false
  );
  assert.equal(
    importProgressJson(
      JSON.stringify({
        version: 1,
        completed: [],
        bookmarked: [],
        visited: [],
        quizzes: { retries: { beginner: 150 } },
      })
    ).ok,
    false
  );
});

test("importProgressJson strips unknown catalog slugs and prototype pollution keys", () => {
  resetProgress();

  const raw =
    '{"version":1,"completed":["retries","not-a-real-topic"],"bookmarked":["caching","fake-bookmark"],"visited":[{"slug":"dns","at":1000},{"slug":"unknown-slug","at":2000}],"quizzes":{"retries":{"beginner":100},"__proto__":{"beginner":50},"unknown-quiz":{"beginner":33}}}';

  const res = importProgressJson(raw);
  assert.equal(res.ok, true);

  const exported = JSON.parse(exportProgressJson());
  assert.deepEqual(exported.completed, ["retries"]);
  assert.deepEqual(exported.bookmarked, ["caching"]);
  assert.deepEqual(exported.visited, [{ slug: "dns", at: 1000 }]);
  assert.deepEqual(Object.keys(exported.quizzes), ["retries"]);
});
