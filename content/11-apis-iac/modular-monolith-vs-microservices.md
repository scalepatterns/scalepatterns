---
slug: modular-monolith-vs-microservices
number: 388
title: "Monolith, Modular Monolith & Microservices"
track: apis-iac
summary: >-
  Choosing deployment and process boundaries intentionally—when to stay a
  monolith, enforce domain modules in-process, or extract distributed services.
prerequisites:
  - layered-architecture
  - ci-cd
related:
  - case-shopify-modular-monolith
  - service-discovery
  - event-driven-architecture
quiz:
  beginner:
    - question: >-
        How does a modular monolith differ from a traditional 'big ball of mud'
        monolith?
      options:
        - >-
          Code is split into isolated business modules with explicit public
          APIs and CI-enforced boundaries, while still deploying as one unit
        - It deploys every file into a separate Kubernetes pod
        - It bans unit tests
        - It stores data only in JSON files
      answer: 0
      explanation: >-
        A modular monolith gives you clean ownership and decoupled modules
        without paying network latency and distributed-systems overhead.
    - question: >-
        Why do small startups often regret adopting 20 microservices on day one?
      options:
        - Microservices cannot run in Docker
        - >-
          Distributed tracing, cross-service schema changes, network retries,
          and deployment orchestration consume massive engineering time before
          product-market fit
        - Monoliths cannot use PostgreSQL
        - Microservices do not support HTTPS
      answer: 1
      explanation: >-
        Premature distribution replaces simple in-process refactoring with
        multi-repo coordination and network failure modes.
    - question: >-
        What is a legitimate reason to extract one module out of a monolith into
        an independent service?
      options:
        - A developer prefers a new variable naming style
        - The file has more than 200 lines
        - >-
          That module has radically different hardware/scaling needs (e.g., GPU
          inference), strict security isolation, or independent release cadences
        - Two teams disagree on tab width
      answer: 2
      explanation: >-
        Extract services for concrete scaling, security, runtime, or team
        autonomy constraints—not architectural fashion.
  intermediate:
    - question: >-
        What happens when a team splits a monolith into microservices without
        separating the underlying shared database tables first?
      options:
        - >-
          You get a 'distributed monolith'—paying both network RPC overhead AND
          tight schema coupling across deployments
        - Latency drops to zero
        - ACID transactions become faster across HTTP
        - Database migrations become optional
      answer: 0
      explanation: >-
        Distributed monoliths suffer the worst of both worlds: lockstep releases
        combined with network timeouts and partial failures.
    - question: >-
        In a modular monolith, how should Module A read or mutate data owned by
        Module B?
      options:
        - Run direct `SELECT`/`UPDATE` SQL against Module B's internal tables
        - Share global mutable singletons
        - Copy Module B's models into Module A
        - >-
          Call Module B's public in-process interface or react to published
          domain events
      answer: 3
      explanation: >-
        Keeping database tables private per module preserves boundaries and
        makes future service extraction trivial if ever needed.
    - question: >-
        Which organizational signal most strongly suggests a module is ready to
        become an independent service?
      options:
        - Fewer than 5 engineers work on the whole product
        - The module has clean unit tests
        - >-
          Independent teams deploy at conflicting cadences, hit shared runtime
          blast-radius limits, or need distinct language/hardware stacks
        - The API uses REST instead of GraphQL
      answer: 2
      explanation: >-
        Conway's Law + isolation needs—not arbitrary LOC counts—dictate when
        process boundaries earn their operational tax.
scenario:
  prompt: >
    A 15-engineer SaaS company runs one clean Python/Rails monolith. Traffic is
    moderate (400 RPS), except video transcoding jobs occasionally spike CPU to
    100% and starve web API requests, while 3 developers keep accidentally
    importing billing internals into onboarding code.


    Decide what stays in the modular monolith versus what—if anything—should be
    extracted into a separate deployable unit.
  hints:
    - >-
      Fix code coupling inside the repo using module boundaries and CI import
      checks rather than splitting CRUD domains into microservices.
    - >-
      Isolate the CPU-heavy video transcoding workload onto separate worker
      processes/service queues.
  answer: >
    1. **Keep core CRUD in a Modular Monolith:** Separate `billing`,
    `onboarding`, and `catalog` into explicit packages with public interfaces
    and enforce import rules in CI (e.g., `import-linter` / `Packwerk`) so
    onboarding cannot touch billing internals.

    2. **Extract ONLY the heavy workload:** Move video transcoding behind an
    async message queue into an independently scaled worker service (using a
    bulkhead/autoscaling pool) so 100% transcoding CPU never starves web API
    latency.

    3. **Defer broader microservices:** With 15 engineers and 400 RPS, avoiding
    10 extra service deployments preserves shipping speed.
tradeoff:
  constraint: >-
    Unstructured monoliths degrade into tangled coupling as teams grow, while
    jumping straight to microservices multiplies network failure modes,
    distributed transactions, and DevOps overhead.
  decision: >-
    Default to a modular monolith with CI-enforced domain boundaries and private
    module data, extracting separate services only for clear scaling, runtime,
    or fault-isolation boundaries.
  tradeoffAccepted: >-
    Shared process fate and single-release blast radius inside the monolith,
    requiring strict CI boundary linting so modules don't re-tangle.
  flipCondition: >-
    At large org scale (hundreds of engineers across independent domains) or
    for distinct hardware/SLA tiers (GPU inference, edge proxies), extract
    explicitly bounded services.
---

## Beginner

The debate between **monoliths** and **microservices** often skips the best middle ground for most teams: the **modular monolith**.

**Analogy:** A **monolith** is a studio apartment where everything sits in one pile. A **modular monolith** is a well-organized house with separate, labeled rooms and doors—fast to walk between, shared utilities, and clean boundaries. **Microservices** are separate houses across town connected by roads (networks), delivery trucks (RPCs), and traffic jams (latency).

```mermaid
flowchart LR
  M["Big Ball of Mud"] -- "Enforce Module APIs + CI Lint" --> MM["Modular Monolith (1 Deploy, Clean Domains)"]
  MM -- "Extract ONLY High-Isolation / Distinct-Scale Domains" --> MS["Selective Microservices + Async Events"]
```

### Three rules of thumb
1. **Start as a clean monolith:** Optimize iteration speed before you know your true domain boundaries.
2. **Modularize before distributing:** If you cannot draw clean module boundaries inside one repository, splitting across networks creates a slow "distributed monolith."
3. **Extract selectively:** Pull out a separate service only when workload isolation, hardware (GPUs/media), compliance, or independent team deploys justify the network tax.

## Intermediate

### Architecture Comparison Matrix

| Dimension | Monolith (Unstructured) | Modular Monolith | Microservices |
| :--- | :--- | :--- | :--- |
| **Call latency** | Nanoseconds (in-process) | Nanoseconds (in-process) | Milliseconds (network + serialization) |
| **Data consistency** | Single ACID transaction | Single DB (module-owned schemas) | Sagas / outbox / eventual consistency |
| **Blast radius** | Shared process crash/OOM | Shared process crash/OOM | Isolated per service (if bulkheads/timeouts exist) |
| **Ops complexity** | Lowest | Low (CI boundary checks) | High (service discovery, tracing, versioning, mesh) |

### Keeping module boundaries real
A modular monolith works only when two boundaries hold:
- **Code boundary:** Static analysis fails CI if Module A imports private symbols from Module B.
- **Data boundary:** No cross-module SQL `JOIN`s on private tables—coordinate via public module methods or an internal event bus/outbox.

### Organizational and migration guardrails
- **Avoid the "distributed monolith" trap:** Never extract a service until its database tables are cleanly owned and callers talk exclusively through versioned contracts; otherwise both services still deploy in lockstep.
- **Shared runtime risks:** Because all modules share memory, CPU, and database connections in a modular monolith, pair it with connection-pool quotas, background job queues for heavy CPU tasks, and fast CI pipelines so one slow domain test suite does not stall every team.
- **Gradual ratcheting:** Use dependency-allowlist ratchets on legacy monoliths to block *new* boundary violations immediately while cleaning up existing coupling incrementally.

## Worked Example

An illustrative static dependency policy manifest checking module boundaries in CI before code merges:

```ts
interface ModuleManifest {
  name: string;
  publicExports: string[];
  allowedDependencies: string[];
}

const MODULES: Record<string, ModuleManifest> = {
  billing: {
    name: "billing",
    publicExports: ["createInvoice", "getSubscriptionStatus"],
    allowedDependencies: [],
  },
  onboarding: {
    name: "onboarding",
    publicExports: ["startTrial"],
    allowedDependencies: ["billing"],
  },
};

function validateImport(caller: string, target: string, symbol: string): string {
  const callerMod = MODULES[caller];
  const targetMod = MODULES[target];
  if (!callerMod.allowedDependencies.includes(target)) {
    return `FAIL: ${caller} is not allowed to depend on ${target}`;
  }
  if (!targetMod.publicExports.includes(symbol)) {
    return `FAIL: ${symbol} is private to ${target}`;
  }
  return "PASS";
}

console.log(validateImport("onboarding", "billing", "createInvoice"));
console.log(validateImport("onboarding", "billing", "ChargeRowModel"));
```
