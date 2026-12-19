---
slug: case-shopify-modular-monolith
number: 400
title: "Shopify: Modular Monolith & Packwerk"
track: "production-case-studies"
summary: >-
  Scaling hundreds of engineers in one deployable monolith using explicit domain
  packs, public APIs, and CI-enforced static dependency boundaries.
prerequisites:
  - ci-cd
  - event-driven-architecture
related:
  - modular-monolith-vs-microservices
  - ci-cd
  - case-whatsapp-scale-by-subtraction
quiz:
  beginner:
    - question: >-
        Why did Shopify choose a modular monolith over splitting immediately
        into hundreds of microservices?
      options:
        - Ruby cannot make HTTP requests
        - >-
          To establish clear domain boundaries and ownership without paying the
          network latency, distributed-transaction, and operational tax of
          microservices
        - Because monoliths never need automated tests
        - To allow every controller to join every table directly
      answer: 1
      explanation: >-
        Microservices multiply deployment pipelines, network failure modes, and
        cross-service data joins; modularizing inside one repo fixes coupling
        first.
    - question: >-
        In Shopify's architecture, what is a 'pack' (package)?
      options:
        - A separate Kubernetes cluster per developer
        - A compressed Docker base image
        - >-
          A self-contained business domain (e.g., billing, shipping) inside the
          monolith with an explicit public API
        - A CSS stylesheet bundle
      answer: 2
      explanation: >-
        Each pack encapsulates its own models, services, and tests and exposes
        only a narrow public interface to neighboring packs.
    - question: >-
        Why did Shopify build Packwerk instead of relying solely on code review
        guidelines?
      options:
        - Code reviews cannot read Ruby syntax
        - >-
          Engineers under deadline pressure inevitably take shortcuts across
          domain boundaries unless CI enforces dependencies statically
        - Packwerk automatically deploys code to AWS
        - Packwerk converts Rails into Go
      answer: 1
      explanation: >-
        Automated static checks in CI prevent architectural boundaries from
        silently eroding back into a tangled big ball of mud.
  intermediate:
    - question: >-
        What problem arises when two packs inside a modular monolith both write
        to shared tables via direct SQL joins?
      options:
        - Queries run twice as fast
        - >-
          Schema changes and invariants in one domain silently break the other
          pack, defeating modular isolation
        - Packwerk deletes the database migrations
        - Sorbet refuses to parse JSON
      answer: 1
      explanation: >-
        Logical boundaries collapse if packs bypass each other's public APIs at
        the database layer; packs must own their tables and coordinate via
        public APIs or domain events.
    - question: >-
        How does Shopify handle gradual migration of an existing tangled monolith
        into Packwerk packs without freezing feature work?
      options:
        - Delete the entire codebase and rewrite from scratch
        - >-
          Record existing boundary violations in a todo list (`package_todo.yml`)
          to block NEW violations while teams pay down old ones incrementally
        - Disable all CI checks for 12 months
        - Split every file into its own Git repository
      answer: 1
      explanation: >-
          Ratcheting (`package_todo.yml`) stops boundary erosion immediately
          without blocking day-to-day shipping while legacy coupling is cleaned
          up.
    - question: >-
        When does extracting a pack out of a modular monolith into a standalone
        microservice actually pay off?
      options:
        - Whenever a team has more than 3 engineers
        - >-
          When that domain requires an incompatible runtime, radically different
          hardware scaling, or independent fault/deploy isolation
        - Whenever two files share a naming convention
        - Before any domain boundaries are understood
      answer: 1
      explanation: >-
          Clean boundaries inside a monolith make future extraction easy, and
          you only pay the distributed-systems tax where isolation or scaling
          truly demands it.
scenario:
  prompt: >
    Your 120-engineer Rails/Django monolith has become a "big ball of mud":
    `Billing` directly queries `Inventory` tables and calls private `Shipping`
    helpers. Half the team wants to split into 25 microservices next quarter.


    Propose a modular monolith transition plan explaining where the boundary
    sits and how you enforce it without halting product work.
  hints:
    - >-
      Define explicit domain packages with public interfaces and enforce
      cross-package imports in CI.
    - >-
      Use a violation ratchet for existing coupling and replace cross-domain
      table joins with public API calls or in-process domain events.
  answer: >
    1. **Define domain packs:** Group code by business capability (`billing`,
    `inventory`, `shipping`, `checkout`) with an explicit `public/` interface
    per pack.

    2. **Enforce in CI with a ratchet:** Add static dependency checks (`Packwerk`
    / import-linter) that fail PRs introducing *new* privacy or dependency
    violations while snapshotting legacy violations into a shrink-only allowlist.

    3. **Decouple data access:** Ban new cross-pack SQL joins; coordinate
    side effects through pack public methods or an in-process pub/sub/outbox
    boundary. Only extract a pack to a separate service if it needs independent
    runtime/scaling isolation.
tradeoff:
  constraint: >-
    Hundreds of engineers working in a flat monolith caused severe coupling and
    unclear ownership, while jumping to microservices would multiply network
    latency, distributed data complexity, and operational overhead.
  decision: >-
    Keep one deployable monolith partitioned into domain packages ("packs")
    with strict public APIs enforced in CI via Packwerk and Sorbet types.
  tradeoffAccepted: >-
    Shared deployment and failure fate (one bad build or DB migration can still
    impact the entire monolith) plus ongoing discipline to police boundaries.
  flipCondition: >-
    Extract a pack into an independent service when it requires a different
    runtime (e.g., GPU/ML), strict blast-radius isolation, or independent
    release cadence.
---

## Beginner

When a monolith slows down engineering velocity, many teams assume microservices are the only cure. Shopify proved the opposite at massive scale: the real problem was **missing boundaries**, not a single deployment unit.

**Analogy:** You do not demolish an apartment building and build 20 separate houses just because roommates keep leaving dishes in each other's rooms. You put locks on the doors and agree on shared hallway rules first.

```mermaid
flowchart LR
  Checkout["Checkout Pack"] -- "Allowed: Public API" --> BillingPub["Billing Public API"]
  BillingPub --> BillingPriv["Billing Private Models & Tables"]
  Checkout -. "Blocked by CI (Packwerk)" .-> BillingPriv
```

### Why Shopify stayed on a modular monolith
1. **In-process speed:** Function calls cost nanoseconds instead of millisecond RPCs with retries, serialization, and partial failures.
2. **Simpler transactions:** Same-database workflows remain straightforward while boundaries are still stabilizing.
3. **Clear ownership via tooling:** Each domain lives in a **pack** with explicit public interfaces and dependency declarations checked automatically in CI.

## Intermediate

### Where the boundary actually sits

| Boundary Layer | What Is Allowed | What Is Forbidden |
| :--- | :--- | :--- |
| **Code Imports** | Calling another pack's declared `public/` API | Referencing private classes, services, or helpers inside another pack |
| **Dependency Graph** | Explicit edges listed in `package.yml` (acyclic where possible) | Ad-hoc cross-domain imports anywhere in the repo |
| **Data & Events** | Owning your pack's tables; emitting domain events via pub/sub | Direct cross-pack SQL `JOIN`s or mutating another pack's models |
| **Typing & Contracts** | Typed public signatures (`Sorbet` / `Tapioca`) | Untyped dynamic hashes crossing pack boundaries |

### How `Packwerk` prevents boundary erosion
Manual architecture docs fail because urgent bug fixes cut corners. Static analysis parses the AST on every pull request and fails builds when code reaches into another pack's private internals. For legacy codebases, a **ratchet (`package_todo.yml`)** records existing violations so teams never add *new* coupling while burning down old violations incrementally.

### Coordinating data across packs without distributed transactions
When `Checkout` completes, `Inventory` and `Fulfillment` still need updates without cross-pack SQL joins. Inside a modular monolith, packs coordinate through explicit public API calls (for synchronous invariants) or an in-process pub/sub / transactional outbox (for async side effects)—giving clean logical decoupling while retaining single-database reliability.

## Worked Example

An illustrative package manifest (`package.yml`) and static boundary rule enforcing modular monolith dependencies in CI:

```yaml
# packs/checkout/package.yml
enforce_dependencies: true
enforce_privacy: true
dependencies:
  - packs/billing
  - packs/inventory
```

```ts
// Illustrative CI boundary check verifying pack privacy & declared dependencies
interface PackRule {
  pack: string;
  allowedDeps: string[];
}

function checkImport(
  fromPack: string,
  targetPack: string,
  isPublicApi: boolean,
  rules: Map<string, PackRule>
): string | null {
  if (fromPack === targetPack) return null;
  const rule = rules.get(fromPack);
  if (!rule?.allowedDeps.includes(targetPack)) {
    return `Dependency violation: ${fromPack} must declare ${targetPack} in package.yml`;
  }
  if (!isPublicApi) {
    return `Privacy violation: ${fromPack} imported private symbol from ${targetPack}`;
  }
  return null;
}

const rules = new Map([["checkout", { pack: "checkout", allowedDeps: ["billing"] }]]);
console.log(checkImport("checkout", "billing", false, rules));
```
