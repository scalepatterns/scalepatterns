---
slug: strangler-fig
number: 391
title: Strangler Fig Pattern
track: data-dr
summary: >-
  Gradually migrating a legacy system to a new architecture by intercepting
  routes at an edge proxy and shifting slices of traffic incrementally.
prerequisites:
  - reverse-proxies
  - database-migrations
  - canary-releases
related:
  - database-migrations
  - reverse-proxies
  - feature-flags
quiz:
  beginner:
    - question: >-
        What is the core strategy of the Strangler Fig pattern during a legacy
        system rewrite?
      options:
        - >-
          Place a routing proxy in front of the legacy app and migrate one
          capability/route at a time while keeping production live
        - Freeze all product development for 18 months and perform a big-bang cutover
        - Delete the legacy database before building the replacement
        - Run two completely disconnected products with separate logins
      answer: 0
      explanation: >-
          Incremental route-by-route migration delivers early value, limits
          blast radius, and allows instant rollback per capability.
    - question: >-
        Why do 'big-bang' full rewrites fail so often in large production
        systems?
      options:
        - Compilers reject new languages
        - >-
          Requirements keep shifting during the multi-month freeze, hidden edge
          cases surface all at once on cutover day, and rollback becomes almost
          impossible
        - Proxies cannot route HTTP POST requests
        - Old systems never have bugs
      answer: 1
      explanation: >-
          Long big-bang rewrites accumulate massive untested risk while forcing
          teams to build against a moving target.
    - question: >-
        Which edge component typically sits in front during a Strangler Fig
        migration?
      options:
        - A local browser cookie
        - A SQL foreign key
        - A reverse proxy or API gateway routing paths/tenants between Legacy and New
        - A cron job
      answer: 2
      explanation: >-
        The routing layer lets `/v1/search` move to the new service while
        `/v1/billing` stays safely on the legacy app.
  intermediate:
    - question: >-
        What is the hardest part of almost every Strangler Fig migration?
      options:
        - >-
          Syncing shared database state between the legacy system and new
          service (via CDC, anti-corruption layers, or dual-writes) during the
          coexistence phase
        - Picking a new HTTP router color
        - Writing Dockerfile health checks
        - Serving static CSS files
      answer: 0
      explanation: >-
        Routing stateless HTTP is easy; keeping overlapping reads and writes
        consistent while both systems coexist requires careful CDC/outbox and
        shadow-read verification.
    - question: >-
        How does 'shadow traffic' (dark launching) reduce cutover risk for a
        migrated endpoint?
      options:
        - It drops 50% of customer requests randomly
        - It bypasses authentication checks
        - It doubles database primary keys
        - >-
          It mirrors live requests to the new service asynchronously and
          compares responses against legacy without affecting the user response
      answer: 3
      explanation: >-
        Shadow comparison catches subtle behavioral discrepancies under real
        production load before a single user sees the new service's output.
    - question: >-
        What happens if a Strangler Fig migration stalls at 60% completion for
        two years?
      options:
        - Legacy code deletes itself automatically
        - Latency improves by 50%
        - >-
          You permanently pay the operational tax of maintaining two stacks,
          sync pipelines, and cross-system edge rules
        - Database storage shrinks to zero
      answer: 2
      explanation: >-
        Every slice must have a clear retirement plan so the legacy system is
        actually decommissioned rather than becoming permanent dual-stack debt.
scenario:
  prompt: >
    Your company runs a 10-year-old legacy monolith where checkout, search, and
    reporting all read/write a shared SQL database. Leadership asks to move
    search and catalog onto a new service cleanly without a risky big-bang
    cutover.


    Outline a Strangler Fig migration plan covering edge routing, data sync,
    shadow parity, and legacy cleanup.
  hints:
    - >-
      Use an API gateway / reverse proxy at the edge, CDC (Debezium/outbox) to
      keep the new search store fresh, and shadow reads before flipping live
      traffic.
  answer: >
    1. **Edge Routing Layer:** Put an API gateway/reverse proxy in front of the
    monolith so all paths initially route to Legacy while enabling per-route or
    percentage-based splitting.

    2. **Anti-Corruption & CDC Sync:** Stream catalog updates from the legacy DB
    via CDC (e.g., Debezium -> Kafka) into the new Search service's index so it
    stays synced without legacy code calling it directly.

    3. **Shadow -> Canary -> Retire:** Mirror `GET /search` traffic in shadow
    mode to compare latency and top-K parity against Legacy, shift live reads
    `1% -> 10% -> 100%`, then delete the legacy search code path.
tradeoff:
  constraint: >-
    Big-bang rewrites of mature production systems stall product velocity for
    months and concentrate catastrophic cutover risk into one irreversible day.
  decision: >-
    Route traffic through an edge proxy and migrate individual capabilities
    incrementally (Strangler Fig), syncing overlapping state via CDC/anti-corruption
    layers until legacy paths can be retired.
  tradeoffAccepted: >-
    Temporary dual-stack complexity—maintaining the edge router, CDC sync
    pipelines, and shadow verification—plus the risk of permanent half-migrated
    sprawl if decommissioning isn't finished.
  flipCondition: >-
    For tiny low-risk internal apps with few users and simple state, a clean
    weekend cutover can be cheaper than building CDC + proxy plumbing.
---

## Beginner

Rewriting a large production system all at once almost always ends in missed deadlines and painful outages. The **Strangler Fig pattern**—named after vines that gradually grow around an old tree until they replace it—lets you modernize a system **one slice at a time** while production keeps running.

**Analogy:** Replacing a busy airport's terminals does not mean closing the airport for two years. You build Terminal B next door, move domestic flights there first while international flights still use Terminal A, verify everything works, and only tear down Terminal A once the last gate moves.

```mermaid
flowchart LR
  Users["Users"] --> Proxy["Edge Proxy / API Gateway"]
  Proxy -- "/search (Migrated)" --> NewSvc["New Search Service"]
  Proxy -- "/checkout (Legacy)" --> Legacy["Legacy Monolith"]
  Legacy -. "CDC / Outbox Sync" .-> NewSvc
```

### The four stages of strangling a legacy route
1. **Intercept:** Place a reverse proxy or API gateway in front of the legacy app.
2. **Build & Sync:** Build one new capability behind the proxy and feed it data via CDC or an anti-corruption adapter.
3. **Shadow & Shift:** Mirror live traffic to compare parity, then shift `1% → 100%` with instant rollback.
4. **Retire:** Delete the replaced legacy code path and keep going until the old system can shut down.

## Intermediate

### Handling the Coexistence Data Problem

| Scenario | Recommended Sync Pattern | Watch Out For |
| :--- | :--- | :--- |
| **Read-only slice extracted (e.g., Search)** | Legacy owns writes; stream CDC (`Debezium`) to new read store | Replication lag causing brief search-after-edit staleness |
| **Write path extracted (e.g., Orders)** | Dual-write or flip ownership to new service + sync back via outbox | Split-brain writes if both legacy and new write the same row |
| **Schema mismatch** | Anti-Corruption Layer (ACL) translating legacy concepts | Letting ugly legacy column shapes leak into the new domain |

### Avoiding "half-strangled" sprawl
Set explicit milestone criteria for turning off each legacy route. Leaving a system 70% migrated forever doubles on-call cognitive load, sync pipelines, and infrastructure bills.

### Operational checks before every route cutover
- **Shadow parity verification:** Replay or mirror production `GET` traffic to the new service asynchronously and diff status codes, response schemas, and p99 latency before routing live users.
- **Per-route rollback kill switch:** Keep the legacy route warm behind a feature flag or weighted edge-proxy rule during the burn-in window so reverting takes seconds without redeploying code.
- **Idempotent backfill & reconciliation:** When syncing legacy tables to new stores via CDC, run continuous row-count and checksum audits so missed edge cases surface before read cutover.
