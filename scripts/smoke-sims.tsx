import React from "react";
import { JSDOM } from "jsdom";
import { createRoot } from "react-dom/client";
import { TOPICS, type SimulatorId } from "../src/lib/catalog";

const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
  url: "http://localhost:3000/",
});

Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
Object.defineProperty(globalThis, "self", { value: dom.window, configurable: true });
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
Object.defineProperty(globalThis, "HTMLElement", { value: dom.window.HTMLElement, configurable: true });
Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });
Object.defineProperty(globalThis, "CustomEvent", { value: dom.window.CustomEvent, configurable: true });

if (!("ResizeObserver" in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (!("IntersectionObserver" in globalThis)) {
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

import RetryTimelineSim from "../src/components/sims/RetryTimelineSim";
import RequestFlowSim from "../src/components/sims/RequestFlowSim";
import RateLimiterSim from "../src/components/sims/RateLimiterSim";
import CacheSim from "../src/components/sims/CacheSim";
import QueueSim from "../src/components/sims/QueueSim";
import SagaSim from "../src/components/sims/SagaSim";
import ConcurrencySim from "../src/components/sims/ConcurrencySim";
import LatencySim from "../src/components/sims/LatencySim";
import DeploymentSim from "../src/components/sims/DeploymentSim";
import ReplicationSim from "../src/components/sims/ReplicationSim";
import TokenBudgetSim from "../src/components/sims/TokenBudgetSim";
import RagPipelineSim from "../src/components/sims/RagPipelineSim";
import EvalGateSim from "../src/components/sims/EvalGateSim";

const SIM_COMPONENTS: Record<SimulatorId, React.ComponentType<{ slug: string }>> = {
  "retry-timeline": RetryTimelineSim,
  "request-flow": RequestFlowSim,
  "rate-limiter": RateLimiterSim,
  cache: CacheSim,
  queue: QueueSim,
  saga: SagaSim,
  concurrency: ConcurrencySim,
  latency: LatencySim,
  deployment: DeploymentSim,
  replication: ReplicationSim,
  "token-budget": TokenBudgetSim,
  "rag-pipeline": RagPipelineSim,
  "eval-gate": EvalGateSim,
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function exerciseContainer(container: HTMLElement) {
  const buttons = Array.from(container.querySelectorAll("button"));
  for (const btn of buttons.slice(0, 8)) {
    btn.click();
    await sleep(10);
  }

  const selects = Array.from(container.querySelectorAll("select"));
  for (const sel of selects) {
    if (sel.options.length > 1) {
      sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
      sel.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      await sleep(10);
    }
  }

  const inputs = Array.from(container.querySelectorAll("input"));
  for (const inp of inputs) {
    if (inp.type === "checkbox") {
      inp.click();
      await sleep(10);
    } else if (inp.type === "range") {
      const min = Number(inp.min || 0);
      const max = Number(inp.max || 10);
      inp.value = String(Math.round((min + max) / 2));
      inp.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      await sleep(10);
    }
  }
}

async function main() {
  const simTopics = TOPICS.filter((t): t is typeof t & { simulator: SimulatorId } =>
    Boolean(t.simulator)
  );

  const consoleErrors: string[] = [];
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    const msg = args.map(String).join(" ");
    consoleErrors.push(msg);
    origConsoleError(...args);
  };

  let passed = 0;

  for (const topic of simTopics) {
    const Comp = SIM_COMPONENTS[topic.simulator];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      root.render(React.createElement(Comp, { slug: topic.slug }));
      await sleep(120);
      await exerciseContainer(container);
      await sleep(50);
      passed++;
    } finally {
      root.unmount();
      container.remove();
    }
  }

  console.error = origConsoleError;

  if (consoleErrors.length > 0) {
    console.error(`\nSimulator smoke test failed with ${consoleErrors.length} console.error(s).`);
    process.exit(1);
  }

  console.log(`Simulator smoke test passed: ${passed}/${simTopics.length} presets valid.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
