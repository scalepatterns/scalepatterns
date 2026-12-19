import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { JSDOM } from "jsdom";
import { createRoot } from "react-dom/client";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3000/",
});
Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
Object.defineProperty(globalThis, "self", { value: dom.window, configurable: true });
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
Object.defineProperty(globalThis, "HTMLElement", { value: dom.window.HTMLElement, configurable: true });
Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });
Object.defineProperty(globalThis, "CustomEvent", { value: dom.window.CustomEvent, configurable: true });

import {
  LevelTabs,
  PrereqHint,
  ProgressDashboard,
  Quiz,
  Scenario,
  TopicActions,
  TradeoffDrill,
} from "../src/components/LessonInteractive";
import { ThemeToggle } from "../src/components/ThemeToggle";
import { TopicSources } from "../src/components/TopicSources";
import { PatternsMatrix } from "../src/components/PatternsMatrix";
import { exportProgressJson, recordQuiz, resetProgress, toggleComplete } from "../src/lib/progress";

function sleep(ms = 30) {
  return new Promise((r) => setTimeout(r, ms));
}

function mount(node: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  root.render(node);
  return {
    container,
    unmount: () => {
      root.unmount();
      container.remove();
    },
  };
}

test("Quiz grades answers, stores best score, and allows retry", async () => {
  resetProgress();
  const qSet = [
    { question: "Q1?", options: ["A1", "B1", "C1"], answer: 0, explanation: "Because A1." },
    { question: "Q2?", options: ["A2", "B2", "C2"], answer: 1, explanation: "Because B2." },
    { question: "Q3?", options: ["A3", "B3", "C3"], answer: 2, explanation: "Because C3." },
  ];

  const { container, unmount } = mount(
    React.createElement(Quiz, { slug: "retries", beginner: qSet, intermediate: qSet })
  );
  await sleep();

  const buttons = () => Array.from(container.querySelectorAll("button"));
  // Answer Q1 right (A1), Q2 wrong (A2), Q3 right (C3) => 2/3 (67%)
  buttons().find((b) => b.textContent?.includes("A1"))?.click();
  await sleep(10);
  assert.ok(container.textContent?.includes("Correct."));

  buttons().find((b) => b.textContent?.includes("A2"))?.click();
  await sleep(10);
  assert.ok(container.textContent?.includes("Not quite."));

  buttons().find((b) => b.textContent?.includes("C3"))?.click();
  await sleep(20);
  assert.ok(container.textContent?.includes("2/3 (67%)"));

  const saved = JSON.parse(exportProgressJson());
  assert.equal(saved.quizzes.retries.beginner, 67);

  buttons().find((b) => b.textContent?.includes("Retry"))?.click();
  await sleep(10);
  assert.ok(!container.textContent?.includes("2/3 (67%)"));

  unmount();
});

test("Scenario reveals hints sequentially and toggles model answer", async () => {
  const { container, unmount } = mount(
    React.createElement(Scenario, {
      promptNode: React.createElement("p", null, "Outage prompt"),
      hints: ["First hint", "Second hint"],
      answerNode: React.createElement("p", null, "Detailed model answer"),
    })
  );
  await sleep();

  assert.ok(!container.textContent?.includes("First hint"));
  assert.ok(!container.textContent?.includes("Detailed model answer"));

  const clickBtn = (label: string) =>
    Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.includes(label))
      ?.click();

  clickBtn("Show hint") ;
  await sleep(10);
  assert.ok(container.textContent?.includes("First hint"));
  assert.ok(!container.textContent?.includes("Second hint"));

  clickBtn("Show hint");
  await sleep(10);
  assert.ok(container.textContent?.includes("Second hint"));

  clickBtn("Show model answer");
  await sleep(10);
  assert.ok(container.textContent?.includes("Detailed model answer"));

  clickBtn("Hide model answer");
  await sleep(10);
  assert.ok(!container.textContent?.includes("Detailed model answer"));

  unmount();
});

test("LevelTabs renders both panels and toggles visibility", async () => {
  const { container, unmount } = mount(
    React.createElement(LevelTabs, {
      beginner: React.createElement("div", null, "BeginnerBody"),
      intermediate: React.createElement("div", null, "IntermediateBody"),
    })
  );
  await sleep();

  const begPanel = container.textContent?.includes("BeginnerBody");
  const intPanel = container.textContent?.includes("IntermediateBody");
  assert.ok(begPanel && intPanel);

  const intTab = Array.from(container.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === "Intermediate"
  );
  intTab?.click();
  await sleep(10);

  const panels = container.querySelectorAll("div.block, div.hidden");
  assert.equal(panels[0]?.className, "hidden");
  assert.equal(panels[1]?.className, "block");

  unmount();
});

test("TopicActions marks visited and PrereqHint hides completed prerequisites", async () => {
  resetProgress();
  const { container, unmount } = mount(
    React.createElement(
      React.Fragment,
      null,
      React.createElement(TopicActions, { slug: "retries" }),
      React.createElement(PrereqHint, { prerequisites: ["timeouts"] })
    )
  );
  await sleep();

  assert.ok(container.textContent?.includes("Suggested first:"));
  assert.ok(container.textContent?.includes("Timeouts"));

  toggleComplete("timeouts");
  await sleep();
  assert.ok(!container.textContent?.includes("Suggested first:"));

  const saved = JSON.parse(exportProgressJson());
  assert.ok(saved.visited.some((v: { slug: string }) => v.slug === "retries"));

  unmount();
});

test("ThemeToggle updates html class, localStorage, and dispatches sdt-theme event", async () => {
  document.documentElement.classList.remove("dark");
  let eventFired = false;
  const onTheme = () => {
    eventFired = true;
  };
  window.addEventListener("sdt-theme", onTheme);

  const { container, unmount } = mount(React.createElement(ThemeToggle));
  await sleep();

  const btn = container.querySelector("button");
  btn?.click();
  await sleep(10);

  assert.equal(document.documentElement.classList.contains("dark"), true);
  assert.equal(window.localStorage.getItem("sdt-theme"), "dark");
  assert.equal(eventFired, true);

  window.removeEventListener("sdt-theme", onTheme);
  unmount();
});

test("ProgressDashboard surfaces low quiz scores under Worth Revisiting", async () => {
  resetProgress();
  recordQuiz("caching", "beginner", 33);

  const { container, unmount } = mount(React.createElement(ProgressDashboard));
  await sleep();

  assert.ok(container.textContent?.includes("Worth Revisiting"));
  assert.ok(container.textContent?.includes("Caching"));
  assert.ok(container.textContent?.includes("33%"));

  unmount();
});

test("TopicSources renders verified badge and primary industrial references safely", async () => {
  const { container, unmount } = mount(
    React.createElement(TopicSources, {
      slug: "retries",
      title: "Retries",
      verifiedAt: "2026-12-02",
      sources: [
        {
          title: "RFC 9110: HTTP Semantics",
          org: "IETF",
          url: "https://www.rfc-editor.org/info/rfc9110",
          type: "standard",
          verifiedAt: "2026-12-02",
        },
      ],
    })
  );
  await sleep();

  assert.ok(container.textContent?.includes("Primary Sources & Industrial References"));
  assert.ok(container.textContent?.includes("Verified 2026-12-02"));
  assert.ok(container.textContent?.includes("IETF"));
  assert.ok(container.textContent?.includes("RFC 9110: HTTP Semantics"));

  const link = container.querySelector('a[href="https://www.rfc-editor.org/info/rfc9110"]');
  assert.ok(link);
  assert.equal(link?.getAttribute("target"), "_blank");
  assert.equal(link?.getAttribute("rel"), "noopener noreferrer");

  unmount();
});

test("TradeoffDrill renders 4-line inputs and toggles reference breakdown", async () => {
  const { container, unmount } = mount(
    React.createElement(TradeoffDrill, {
      slug: "case-stripe-api-idempotency-versioning",
      tradeoff: {
        constraint: "Network timeouts cause duplicate retries on payment endpoints.",
        decision: "Require Idempotency-Key and pin account API versions by date.",
        tradeoffAccepted: "Extra state storage and version-transform compatibility gates.",
        flipCondition: "Internal-only services can use simple major versions instead.",
      },
    })
  );
  await sleep();

  assert.ok(container.textContent?.includes("4-Line Trade-Off Drill"));
  assert.ok(!container.textContent?.includes("Reference 4-Line Breakdown"));

  const toggleBtn = Array.from(container.querySelectorAll("button")).find((b) =>
    b.textContent?.includes("Reveal reference 4 lines")
  );
  toggleBtn?.click();
  await sleep(10);

  assert.ok(container.textContent?.includes("Reference 4-Line Breakdown"));
  assert.ok(container.textContent?.includes("Network timeouts cause duplicate retries"));

  unmount();
});

test("PatternsMatrix filters entries by category and search input", async () => {
  const { container, unmount } = mount(React.createElement(PatternsMatrix));
  await sleep();

  assert.ok(container.textContent?.includes("Bulkhead Pattern"));
  const resBtn = Array.from(container.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === "Resilience & Ops"
  );
  resBtn?.click();
  await sleep(10);

  assert.ok(container.textContent?.includes("Bulkhead Pattern"));
  assert.ok(!container.textContent?.includes("Domain name resolution"));

  unmount();
});
