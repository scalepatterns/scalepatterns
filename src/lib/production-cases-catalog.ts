import type { CatalogTopic, Track } from "./catalog";

export const PRODUCTION_CASE_TRACKS: Track[] = [
  {
    number: 30,
    slug: "production-case-studies",
    stream: "system-design",
    title: "Production Engineering Case Studies",
    folder: "14-production-case-studies",
    description:
      "Real-world architecture decisions, cost math, blast-radius guardrails, and trade-offs from Netflix, Google, Stripe, Cloudflare, Discord, Figma, Shopify, WhatsApp, Zerodha, 37signals, and Jeff Dean.",
  },
  {
    number: 31,
    slug: "ai-production-case-studies",
    stream: "ai-engineering",
    title: "Production AI Case Studies",
    folder: "ai-engineering/10-ai-case-studies",
    description:
      "Real production AI engineering lessons on model distillation, thin orchestrators, MCP identity propagation, eval regressions, judge calibration, determinism, batching, and KV-cache isolation.",
  },
];

export const PRODUCTION_CASE_TOPICS: CatalogTopic[] = [
  {
    number: 394,
    slug: "case-netflix-chaos-experiment-design",
    title: "Netflix: Chaos Experiment Design",
    track: "production-case-studies",
    summary:
      "Designing production fault-injection experiments with steady-state business metrics, strict blast-radius caps, and automated abort conditions.",
  },
  {
    number: 395,
    slug: "case-google-sre-slis-error-budgets",
    title: "Google SRE: SLIs, Error Budgets & Load Balancing",
    track: "production-case-studies",
    summary:
      "Turning user-facing SLIs and error budgets into objective release gates alongside least-loaded datacenter load balancing.",
  },
  {
    number: 396,
    slug: "case-stripe-api-idempotency-versioning",
    title: "Stripe: Idempotency & Date-Pinned Versioning",
    track: "production-case-studies",
    summary:
      "Safe payment retries with Idempotency-Key locks and backward-compatible API evolution using date-pinned versions and response transform gates.",
  },
  {
    number: 397,
    slug: "case-cloudflare-postmortems",
    title: "Cloudflare: Edge Postmortems & Blast Radius",
    track: "production-case-studies",
    summary:
      "Dissecting global edge outages: control-plane vs data-plane isolation, canary POPs, rule bounds, and verifying whether fixes hold.",
  },
  {
    number: 398,
    slug: "case-discord-live-migrations",
    title: "Discord: Trillion-Message Migrations & Coalescing",
    track: "production-case-studies",
    summary:
      "Evolving live message storage from MongoDB to Cassandra to ScyllaDB without write downtime, plus Rust request coalescing for hot partitions.",
  },
  {
    number: 399,
    slug: "case-figma-postgres-sharding",
    title: "Figma: Scaling Postgres with Colos & DBProxy",
    track: "production-case-studies",
    summary:
      "Knowing when replicas and caching saturate, grouping tables into colocation units, and migrating via logical views to sharded Postgres behind DBProxy.",
  },
  {
    number: 400,
    slug: "case-shopify-modular-monolith",
    title: "Shopify: Modular Monolith & Packwerk",
    track: "production-case-studies",
    summary:
      "Scaling hundreds of engineers in one deployable monolith using explicit domain packs, public APIs, and CI-enforced static dependency boundaries.",
  },
  {
    number: 401,
    slug: "case-whatsapp-scale-by-subtraction",
    title: "WhatsApp: Massive Scale With a Tiny Team",
    track: "production-case-studies",
    summary:
      "High-density Erlang/FreeBSD concurrency and deliberate architectural restraint—what a 50-engineer team chose not to build.",
  },
  {
    number: 402,
    slug: "case-zerodha-boring-tech",
    title: "Zerodha: Boring Tech Stack Economics",
    track: "production-case-studies",
    summary:
      "Handling bursty retail brokerage traffic with a lean team by squeezing maximum predictability out of Postgres, Redis, Go, and Python.",
  },
  {
    number: 403,
    slug: "case-37signals-cloud-exit",
    title: "37signals: Leaving the Cloud (Cost & Control Math)",
    track: "production-case-studies",
    summary:
      "The CapEx vs OpEx break-even math behind migrating predictable baseline SaaS workloads and petabyte storage off public cloud onto colocation.",
  },
  {
    number: 404,
    slug: "case-jeff-dean-latency-numbers",
    title: "Jeff Dean's Latency Numbers at Scale",
    track: "production-case-studies",
    summary:
      "How each order of magnitude of latency and traffic shifts your bottleneck across L1 cache, RAM, NVMe, intra-DC RPC, and cross-region WAN.",
  },
];

export const AI_PRODUCTION_CASE_TOPICS: CatalogTopic[] = [
  {
    number: 405,
    slug: "case-airbnb-fine-tuned-small-models",
    title: "Airbnb: Frontier Quality at 1% Cost",
    track: "ai-production-case-studies",
    summary:
      "Replacing expensive frontier API calls on narrow production tasks with fine-tuned compact models that match accuracy at a fraction of latency and spend.",
  },
  {
    number: 406,
    slug: "case-shopify-open-model-specialists",
    title: "Shopify: Turning Open Models into Task Experts",
    track: "ai-production-case-studies",
    summary:
      "Curating task-specific training data and evals so fine-tuned open-weight models outperform general frontier models on domain workflows.",
  },
  {
    number: 407,
    slug: "case-meta-thin-orchestrator",
    title: "Meta: Thin Orchestrator & Specialist Agents",
    track: "ai-production-case-studies",
    summary:
      "Why a single all-knowing agent hallucinates in production and how splitting into a lightweight router plus focused specialist agents restores reliability.",
  },
  {
    number: 408,
    slug: "case-openai-performance-factory",
    title: "OpenAI: Performance Factory & Adversarial Verification",
    track: "ai-production-case-studies",
    summary:
      "Automating production slowdown triage with an investigation agent paired against a skeptical falsification agent that tries to disprove root causes.",
  },
  {
    number: 409,
    slug: "case-snap-mcp-gateway-identity",
    title: "Snap: MCP Gateway & User Identity Propagation",
    track: "ai-production-case-studies",
    summary:
      "Fixing production authorization failures where agent tool calls lose end-user identity across microservice hops behind an MCP gateway.",
  },
  {
    number: 410,
    slug: "case-coinbase-fraud-agent-evals",
    title: "Coinbase: Fraud Agent Evals & Regressions",
    track: "ai-production-case-studies",
    summary:
      "Why upgrading to newer frontier models silently degraded fraud recall, and how domain evals plus post-training protect high-stakes agents.",
  },
  {
    number: 411,
    slug: "case-netflix-llm-as-a-judge",
    title: "Netflix: Lifecycle of LLM-as-a-Judge",
    track: "ai-production-case-studies",
    summary:
      "Catching judges that give the right verdict for the wrong reason by auditing reasoning traces, calibrating against humans, and maintaining judge evals.",
  },
  {
    number: 412,
    slug: "case-pinterest-loop-engineering",
    title: "Pinterest: Loop Engineering & Agent Determinism",
    track: "ai-production-case-studies",
    summary:
      "Addressing 1-in-10 result flips in analytics agents through loop engineering, deterministic state transitions, and variance-aware verification.",
  },
  {
    number: 413,
    slug: "case-doordash-batch-reasoning",
    title: "DoorDash: Moving Slow Reasoning to Batch",
    track: "ai-production-case-studies",
    summary:
      "Cutting grocery reorder latency from 16 seconds to 2 seconds by precomputing heavy LLM reasoning offline in daily batch jobs.",
  },
  {
    number: 414,
    slug: "case-cloudflare-kv-cache-isolation",
    title: "Cloudflare: Cross-Request KV Cache Isolation",
    track: "ai-production-case-studies",
    summary:
      "How prompts exceeding cache boundaries broke tenant isolation in shared inference KV caches, and the hard partitioning controls required to stop leaks.",
  },
];
