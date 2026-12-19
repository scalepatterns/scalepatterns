import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOPICS } from "../src/lib/catalog";
import { loadAllTopics, parseTopicFile } from "../src/lib/content";
import { TopicFrontmatterSchema, TopicSourceSchema } from "../src/lib/schema";
import { isAuthoritativeSourceUrl } from "../src/lib/sources";

test("all 414 topic markdown files load, match catalog, and have balanced quizzes", () => {
  const loaded = loadAllTopics();
  assert.equal(loaded.length, 414);

  const bySlug = new Map(loaded.map((t) => [t.frontmatter.slug, t]));
  for (const cat of TOPICS) {
    const topic = bySlug.get(cat.slug);
    assert.ok(topic, `Missing parsed topic for ${cat.slug}`);
    assert.equal(topic.frontmatter.number, cat.number);
    assert.equal(topic.frontmatter.title, cat.title);
    assert.equal(topic.frontmatter.track, cat.track);

    if (!cat.simulator) {
      assert.ok(topic.workedExample, `${cat.slug} lacks required Worked Example`);
    }

    const answers = [
      ...topic.frontmatter.quiz.beginner,
      ...topic.frontmatter.quiz.intermediate,
    ].map((q) => q.answer);
    assert.ok(new Set(answers).size >= 2, `${cat.slug} has all quiz answers in one position`);
  }
});

test("schema rejects duplicate quiz options and out-of-bounds answer indices", () => {
  const base = {
    slug: "retries",
    number: 12,
    title: "Retries",
    track: "resilience",
    summary: "Retries help recover from transient failures.",
    prerequisites: [],
    related: ["timeouts", "circuit-breakers"],
    quiz: {
      beginner: [
        {
          question: "Question 1?",
          options: ["Opt A", "Opt A", "Opt C"],
          answer: 0,
          explanation: "Explanation for question 1.",
        },
        {
          question: "Question 2?",
          options: ["A", "B", "C"],
          answer: 1,
          explanation: "Explanation for question 2.",
        },
        {
          question: "Question 3?",
          options: ["A", "B", "C"],
          answer: 2,
          explanation: "Explanation for question 3.",
        },
      ],
      intermediate: [
        {
          question: "Question 4?",
          options: ["A", "B", "C"],
          answer: 0,
          explanation: "Explanation for question 4.",
        },
        {
          question: "Question 5?",
          options: ["A", "B", "C"],
          answer: 1,
          explanation: "Explanation for question 5.",
        },
        {
          question: "Question 6?",
          options: ["A", "B", "C"],
          answer: 2,
          explanation: "Explanation for question 6.",
        },
      ],
    },
    scenario: {
      prompt: "A production service is experiencing elevated 503 errors.",
      hints: ["Check retry budgets."],
      answer: "Use exponential backoff with jitter and cap total retries.",
    },
  };

  assert.equal(TopicFrontmatterSchema.safeParse(base).success, false);

  base.quiz.beginner[0].options = ["Opt A", "Opt B", "Opt C"];
  base.quiz.beginner[0].answer = 3; // out of bounds for 3 options
  assert.equal(TopicFrontmatterSchema.safeParse(base).success, false);
});

test("parseTopicFile rejects unexpected ## headings", () => {
  const tmpFile = path.join(os.tmpdir(), `sdt-bad-heading-${Date.now()}.md`);
  fs.writeFileSync(
    tmpFile,
    `---
slug: retries
number: 12
title: Retries
track: resilience
summary: "Retries help recover from transient failures."
prerequisites: []
related:
  - timeouts
  - circuit-breakers
quiz:
  beginner:
    - question: "Q1 here?"
      options: ["A", "B", "C"]
      answer: 0
      explanation: "Explanation one."
    - question: "Q2 here?"
      options: ["A", "B", "C"]
      answer: 1
      explanation: "Explanation two."
    - question: "Q3 here?"
      options: ["A", "B", "C"]
      answer: 2
      explanation: "Explanation three."
  intermediate:
    - question: "Q4 here?"
      options: ["A", "B", "C"]
      answer: 0
      explanation: "Explanation four."
    - question: "Q5 here?"
      options: ["A", "B", "C"]
      answer: 1
      explanation: "Explanation five."
    - question: "Q6 here?"
      options: ["A", "B", "C"]
      answer: 2
      explanation: "Explanation six."
scenario:
  prompt: |
    A production service is experiencing elevated 503 errors.
  hints:
    - "Check retry budgets."
  answer: |
    Use exponential backoff with jitter and cap total retries.
---

## Beginner
Beginner text.

## Intermediate
Intermediate text.

## Forbidden Section
Should fail.
`
  );

  try {
    assert.throws(() => parseTopicFile(tmpFile), /Unexpected ## headings/);
  } finally {
    fs.unlinkSync(tmpFile);
  }
});

test("TopicSourceSchema and authoritative domain allowlist reject insecure or unlisted sources", () => {
  assert.equal(
    TopicSourceSchema.safeParse({
      title: "RFC 9110: HTTP Semantics",
      org: "IETF",
      url: "https://www.rfc-editor.org/info/rfc9110",
      type: "standard",
      verifiedAt: "2026-12-02",
    }).success,
    true
  );

  // Reject non-HTTPS URLs
  assert.equal(
    TopicSourceSchema.safeParse({
      title: "HTTP URL",
      org: "IETF",
      url: "http://www.rfc-editor.org/info/rfc9110",
    }).success,
    false
  );

  // Reject invalid verifiedAt format
  assert.equal(
    TopicSourceSchema.safeParse({
      title: "RFC 9110",
      org: "IETF",
      url: "https://www.rfc-editor.org/info/rfc9110",
      verifiedAt: "Dec 2 2026",
    }).success,
    false
  );

  assert.equal(isAuthoritativeSourceUrl("https://cheatsheetseries.owasp.org/cheatsheets/SSRF.html"), true);
  assert.equal(isAuthoritativeSourceUrl("https://www.rfc-editor.org/info/rfc9110"), true);
  assert.equal(isAuthoritativeSourceUrl("https://random-seo-blog.example.com/retries"), false);
  assert.equal(isAuthoritativeSourceUrl("http://sre.google/sre-book/"), false);
});
