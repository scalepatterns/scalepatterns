---
slug: cold-starts
number: 89
title: Cold Starts
track: performance-networking
summary: >-
  A cold start is extra latency when an on-demand runtime, container, or
  function initializes before serving work.
prerequisites:
  - latency
  - autoscaling
related:
  - serverless-limits
  - p99-latency
  - tail-latency
  - cost-optimization
quiz:
  beginner:
    - question: What happens during a serverless function cold start?
      options:
        - >-
          The platform provisions an execution environment, loads the code,
          initializes the runtime, and runs module-level setup before handling
          the event
        - The platform reuses an already-warm container in memory
        - The client retries a failed DNS lookup
        - The database automatically rebuilds its B-tree indexes
      answer: 0
      explanation: >-
        A cold start includes infrastructure scheduling, image/package download,
        language runtime boot, and top-level initialization code before your
        handler executes.
    - question: Which factor most strongly increases cold-start duration?
      options:
        - Smaller deployment packages
        - >-
          Large dependency bundles, heavy runtimes (such as unoptimized JVM),
          and eager initialization of unused clients
        - Using HTTP keep-alive connections
        - Returning a 200 OK status code
      answer: 1
      explanation: >-
        Downloading and unpacking large artifacts or booting heavy runtimes with
        many dependencies takes hundreds of milliseconds to several seconds.
    - question: When does a warm invocation occur?
      options:
        - >-
          Only when a function is invoked for the very first time after
          deployment
        - Whenever a request fails with HTTP 500
        - >-
          When a subsequent request arrives while a previously initialized
          execution environment is still alive and idle
        - Only on scheduled cron triggers
      answer: 2
      explanation: >-
        Platforms keep idle environments alive for a window (often minutes) so
        subsequent requests skip initialization and hit the handler directly.
  intermediate:
    - question: >-
        Why do sudden traffic spikes trigger many simultaneous cold starts even
        for a frequently used function?
      options:
        - Cold starts only happen on GET requests
        - Serverless platforms delete warm containers every 50 milliseconds
        - TLS handshakes disable container reuse
        - >-
          Each concurrent request requires its own isolated execution
          environment if existing instances are busy
      answer: 3
      explanation: >-
        In per-request-concurrency FaaS models, 100 simultaneous requests
        require 100 concurrent instances; any gap between warm instances and
        incoming concurrency triggers parallel cold starts.
    - question: >-
        What is the main trade-off of configuring Provisioned Concurrency
        (pre-warmed instances)?
      options:
        - >-
          It eliminates cold starts up to the reserved count but incurs
          continuous idle cost even when traffic is zero
        - It increases cold-start latency for the first request
        - It prevents the function from connecting to databases
        - It disables automatic scaling beyond the provisioned number
      answer: 0
      explanation: >-
        Provisioned concurrency trades pure pay-per-use savings for predictable
        low latency by keeping a minimum pool of initialized instances running.
    - question: >-
        Why can placing a serverless function inside a private VPC historically
        worsen or complicate cold starts and connection limits?
      options:
        - VPCs block all outbound TCP packets
        - >-
          Attaching network interfaces and opening fresh database/TLS
          connections on every cold-started instance adds latency and can
          exhaust DB connection pools
        - VPCs force functions to run on 32-bit CPUs
        - VPCs disable JSON serialization
      answer: 1
      explanation: >-
        Each newly spun-up instance must establish network attachment and open
        new DB connections; under a burst of cold starts, hundreds of instances
        can overwhelm a relational database without a connection proxy.
scenario:
  prompt: >
    Your customer-facing checkout API runs as a TypeScript serverless function
    bundled with 45 MB of dependencies.

    Normally, p50 latency is 35 ms, but every morning at 9:00 AM when traffic
    jumps from 5 RPS to 120 RPS in 10 seconds, p99 latency spikes to 3.8 seconds
    and 4% of requests time out.

    Inspecting traces shows 2.9 seconds spent in `init` before the handler
    starts, plus 500 ms opening a new TLS connection to PostgreSQL.


    Propose concrete changes to bring 9:00 AM p99 latency under 400 ms without
    blowing up monthly cost.
  hints:
    - >-
      Separate what can be fixed in the code/bundle from what requires platform
      configuration.
    - >-
      Think about both cold-start duration and cold-start frequency during a
      predictable 9:00 AM ramp.
  answer: >
    1. **Shrink the bundle and lazy-load:** Tree-shake unused SDKs/dependencies
    from 45 MB down to a few MB, and lazily initialize optional clients so
    module-level `init` only loads what the checkout path needs.

    2. **Use scheduled provisioned concurrency:** Pre-warm enough instances from
    8:55 AM to 9:15 AM (e.g., ~15–20 instances) to absorb the predictable
    morning ramp, then scale provisioned concurrency back to zero during quiet
    hours.

    3. **Add a database connection proxy:** Place a managed connection pooler
    (such as PgBouncer or RDS Proxy) in front of PostgreSQL so cold-started
    instances reuse pooled connections instead of paying full TCP + TLS + auth
    handshakes and exhausting DB max_connections.

    4. **Consider runtime/snapshot options:** If `init` remains slow, evaluate
    ahead-of-time compilation, runtime snapshotting, or moving the
    latency-sensitive checkout path to an always-on autoscaled container
    service.
---

## Beginner

A **cold start** is the extra latency incurred when an on-demand compute platform (such as a serverless function or scale-to-zero container) must provision and initialize a fresh execution environment before it can process a request. Once initialized, the environment stays "warm" for a period so subsequent requests run immediately.

**Analogy:** Imagine ordering espresso at a café. If the espresso machine is already heated up (warm), your drink takes 30 seconds. If the barista has to turn on the machine, wait for the boiler to reach temperature, and grind fresh beans first (cold start), your first cup takes several minutes.

```mermaid
sequenceDiagram
  participant Client
  participant Platform
  participant Instance
  Client->>Platform: Request 1 arrives
  Platform->>Instance: Provision container + load code
  Note over Instance: Runtime boot + init code (Cold Start)
  Instance->>Client: Response 1 (slow)
  Client->>Platform: Request 2 arrives soon after
  Platform->>Instance: Route to warm instance
  Instance->>Client: Response 2 (fast)
```

### When cold starts matter
- **Synchronous user-facing APIs:** A 1–3 second cold start directly hurts p99 latency and user experience.
- **Bursty traffic:** Sudden spikes force the platform to spin up many new instances simultaneously.
- **Scale-to-zero microservices:** Services that go idle between requests hit cold starts repeatedly.

### When cold starts rarely matter
- **Asynchronous background jobs:** Queue consumers, nightly batch reports, and webhook processors usually tolerate an extra second of startup.
- **Steady high-RPS traffic:** When traffic is constant, existing warm instances handle nearly 100% of requests.

## Intermediate

Cold starts affect **tail latency** (`p95`/`p99`) far more than median latency (`p50`). Even if only 1% of requests trigger a cold start, that 1% defines your p99 latency.

### Trade-offs and failure modes
- **Pay-per-use vs. pre-warmed capacity:** Scaling to zero minimizes idle spend, while provisioned concurrency or always-on containers eliminate cold starts at the cost of paying for idle baseline capacity.
- **Bundle size vs. developer convenience:** Importing entire monorepo libraries or unbundled SDKs bloats artifact size, slowing download and module parsing on every cold start.
- **Connection storm on scale-out:** When 50 cold starts happen together, 50 instances open fresh TCP/TLS connections to downstream databases, risking connection-pool exhaustion.
- **Keep-alive / cron warmers:** Pinging a function every 5 minutes keeps one instance warm, but does not prevent cold starts when concurrent traffic spikes above 1.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Deployment package size | `< 5–15 MB` | Minimizes download, unzip, and module-load time |
| Provisioned concurrency | `Peak ramp RPS * avg duration` | Pre-warms enough instances to absorb predictable bursts |
| Memory allocation | `512 MB–2048 MB` | Often allocates proportional CPU, speeding runtime init |
| Idle keep-alive window | `5–15 minutes` (platform-managed) | Determines how long warm instances survive between bursts |

### Common mistakes
- **Eagerly initializing every client at startup:** Connecting to S3, Redis, Stripe, and Postgres at module top-level even when an endpoint only uses one of them.
- **Using heavy runtimes without tuning:** Running large JVM/.NET apps in scale-to-zero functions without snapshots, AOT compilation, or tuned memory.
- **Assuming warmers solve concurrency spikes:** A single cron ping only keeps one instance warm; a burst of 20 concurrent users still triggers 19 cold starts.
