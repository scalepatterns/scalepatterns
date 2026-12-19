# ScalePatterns (`scalepatterns.in`)

**Design for Scale. Engineer for Reliability.**

An interactive, static-first web application for learning **System Design & SRE**, **AI Engineering**, **Security Engineering**, and **Forward Deployed Engineering** — featuring **371 topics** across **28 tracks** and **4 streams**, beginner and intermediate lessons, Mermaid architecture diagrams, quizzes, production scenarios, and **13 interactive simulators**.

## Streams

- **System Design & SRE (12 Tracks · 111 Topics · 10 Simulators):** Traffic & application infrastructure, resilience, messaging, databases & distributed systems, runtime & caching, releases, observability, security, data DR, performance & networking, APIs/IaC, and incident operations.
- **AI Engineering (9 Tracks · 208+ Topics · 3 AI Simulators + Shared SRE Foundations):** Python & dev foundations, LLMs & fine-tuning, RAG & retrieval, AI system design & inference, AI agents & memory, AI backend & APIs, evals & LLM observability, AI security & guardrails, and AI deployment & MLOps.

## Getting Started

Requires **Node.js 20.9+** and npm.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Build & Static Export

The app compiles to a pure static site in `out/` with no runtime Node server, database, or secrets required:

```bash
npm run typecheck
npm run build
npm start
```

To host under a sub-path (for example `/scalepatterns`):

```bash
NEXT_BASE_PATH=/scalepatterns npm run build
```

## Quality Gates & Testing

- `npm run lint:content` — Validates all 319 Markdown files (Zod frontmatter schema, catalog alignment, shared topic links, word counts, safe links, MDX compilation, and Mermaid parsing).
- `npm test` — Runs the QA test suite (`catalog`, `content`, `progress` security/sanitization, React UI components, and static export verification).
- `npm run test:sims` — Mounts and exercises all 13 simulators across all 98 presets under `jsdom`.
- `npm run check:diagrams` — Optional CDP check against `out/` across 1280/1024/390 px viewports when Chromium is running with `--remote-debugging-port=9222`.

## Project Layout

```text
content/                 # 319 topic Markdown files grouped by stream and track (see content/README.md)
deploy/                  # Production nginx.conf with CSP hash and immutable static cache headers
public/                  # _headers for Cloudflare Pages / Netlify
scripts/
  lint-content.ts        # Pre-build content & Mermaid validator
  smoke-sims.tsx         # Simulator preset smoke tests
  check-diagrams.mjs     # Optional Chromium CDP diagram layout check
src/
  app/                   # Next.js App Router pages (home, streams, tracks, paths, topics, progress, sitemap, robots)
  components/            # UI components, Mermaid renderer, Markdown, and 13 simulators
  lib/                   # Catalog (catalog.ts + ai-catalog.ts), Zod schemas, content loader, progress store
tests/                   # QA test suite (node:test + jsdom)
```

## Simulators & Topic Mapping

| Simulator | Stream | Topics |
| --- | --- | --- |
| `RetryTimelineSim` | SRE + AI | `timeouts`, `retries`, `exponential-backoff`, `circuit-breakers`, `webhooks`, `model-fallbacks` |
| `RequestFlowSim` | SRE + AI | `load-balancing`, `service-discovery`, `autoscaling`, `horizontal-scaling`, `vertical-scaling`, `health-checks`, `liveness-readiness-probes`, `failover`, `chaos-engineering`, `load-shedding` |
| `RateLimiterSim` | SRE + AI | `rate-limiting`, `api-gateways`, `ddos-protection`, `provider-rate-limits` |
| `CacheSim` | SRE + AI | `caching`, `reverse-proxies`, `cdn`, `edge-caching`, `cache-invalidation`, `semantic-caching` |
| `QueueSim` | SRE + AI | `message-queues`, `pub-sub`, `event-driven-architecture`, `dead-letter-queues`, `connection-pooling`, `backpressure`, `throughput`, `async-job-pipelines`, `continuous-batching`, `background-jobs` |
| `SagaSim` | SRE | `saga-pattern`, `distributed-transactions`, `idempotency` |
| `ConcurrencySim` | SRE | `race-conditions`, `thread-safety`, `optimistic-locking`, `pessimistic-locking`, `deadlocks`, `distributed-locks` |
| `LatencySim` | SRE | `metrics`, `slos`, `slis`, `error-budgets`, `cold-starts`, `latency`, `p99-latency`, `tail-latency` |
| `DeploymentSim` | SRE | `feature-flags`, `blue-green-deployment`, `canary-releases`, `rolling-deployments`, `rollbacks` |
| `ReplicationSim` | SRE | `read-replicas`, `sharding`, `replication`, `leader-election`, `cap-theorem`, `eventual-consistency`, `network-partitions`, `multi-region-deployment` |
| `TokenBudgetSim` | AI | `tokenization`, `context-windows`, `prompt-caching`, `cache-friendly-prompt-order`, `token-pricing`, `token-estimation`, `kv-cache`, `time-to-first-token`, `token-budgets`, `context-window-management`, `prefix-caching`, `context-compaction`, `cost-per-request` |
| `RagPipelineSim` | AI | `chunking-strategies`, `metadata-filtering`, `bm25-keyword-search`, `hybrid-search`, `reranking`, `recall-at-k`, `parent-child-chunking`, `mrr-and-ndcg`, `context-precision` |
| `EvalGateSim` | AI | `golden-datasets`, `llm-as-a-judge`, `regression-evals-in-ci`, `faithfulness`, `judge-calibration`, `repeat-runs-flaky-results`, `prompt-drift-checks`, `data-drift`, `model-drift`, `eval-gates-in-ci` |

## Security Headers for Static Hosting

Ready-to-use configs are included in [public/_headers](public/_headers) and [deploy/nginx.conf](deploy/nginx.conf), setting:
- `Content-Security-Policy` with the `sha256-...` hash for the inline theme script in `src/app/layout.tsx`
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`

## Authoring Content

See [content/README.md](content/README.md) for the frontmatter schema, section requirements, Mermaid rules, and accuracy checklist.
