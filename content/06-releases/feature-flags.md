---
slug: feature-flags
number: 51
title: Feature Flags
track: releases
summary: >-
  Feature flags separate code deployment from feature exposure, enabling gradual
  rollouts and instant kill switches.
prerequisites: []
related:
  - canary-releases
  - blue-green-deployment
  - rollbacks
quiz:
  beginner:
    - question: What is the primary benefit of feature flags (feature toggles)?
      options:
        - >-
          They decouple deploying code to production from releasing a feature to
          users, allowing gradual rollouts and instant disablement
        - They eliminate the need for automated tests
        - They automatically scale database storage
        - They replace version control systems like Git
      answer: 0
      explanation: >-
        With feature flags, new code can ship safely turned off and be enabled
        for 1%, 10%, or 100% of users—or turned off in seconds without
        redeploying.
    - question: What is a 'kill switch' (ops toggle) feature flag?
      options:
        - A flag that shuts down the entire Kubernetes cluster
        - >-
          A runtime flag that lets operators immediately disable a non-critical
          or degrading feature during an incident
        - A flag that deletes user accounts
        - A compiler flag for faster builds
      answer: 1
      explanation: >-
        Kill switches let on-call engineers shed expensive features (like
        recommendations or third-party integrations) in seconds without a code
        rollback.
    - question: >-
        Why should feature flag evaluation be fast and resilient if the flag
        service is unreachable?
      options:
        - Because flag services cannot use HTTPS
        - Because flags are only evaluated once a year
        - >-
          Because flags are evaluated on every hot-path request; they need local
          in-memory caching and safe fallback defaults
        - Because browsers block all feature flags
      answer: 2
      explanation: >-
        If every API request made a synchronous network call to a flag server, a
        flag-service outage would take down your whole application.
  intermediate:
    - question: >-
        Why should deterministic hashing (e.g., `hash(user_id + flag_key) %
        100`) be used for percentage rollouts instead of `Math.random()`?
      options:
        - Random numbers are slower than SHA-256
        - Random numbers cannot generate values between 0 and 100
        - Deterministic hashing encrypts the user's password
        - >-
          Deterministic hashing ensures a user gets a consistent experience
          across requests and sessions rather than flickering on/off
      answer: 3
      explanation: >-
        Sticky deterministic bucketing keeps a user consistently in the
        treatment or control group across page reloads and multiple backend
        pods.
    - question: What is 'flag debt' and why is it dangerous?
      options:
        - >-
          Accumulating stale, permanent flags whose dead code paths are never
          cleaned up, increasing complexity and risking accidental flips
        - Paying too much for cloud bandwidth
        - Using boolean flags instead of string flags
        - Evaluating flags in the frontend
      answer: 0
      explanation: >-
        Old flags create combinatorial branching (`2^N` states) that are rarely
        tested together; stale flags have caused major outages when accidentally
        toggled years later.
    - question: How should a feature flag interact with database schema changes?
      options:
        - Drop old columns as soon as the flag is created
        - >-
          Keep the schema backward-compatible with both flag ON and flag OFF
          states until the flag is 100% rolled out and retired
        - Only run migrations when the flag is at 50%
        - Store the database schema inside the feature flag JSON
      answer: 1
      explanation: >-
        If you toggle a flag off during an incident, the old code path must
        still work cleanly with the current database schema.
scenario:
  prompt: >
    Your team is launching a new ML-powered search ranker behind a feature flag
    `use-ml-ranker`.

    During a 10% rollout, two issues happen:

    1. Users complain that refreshing the search page alternates randomly
    between old and new results.

    2. When the external feature-flag SaaS has a 5-minute outage, your search
    API latency spikes from 40 ms to 2,000 ms and starts returning 500s.


    What caused both issues, and how do you fix the flag architecture?
  hints:
    - Why did the same user see different results on page refresh?
    - How was the search API fetching flag values on each request?
  answer: >
    - **Root causes:**
      1. The 10% rollout used non-deterministic randomness per request instead of deterministic user/session hashing.
      2. The search API made synchronous network calls to the flag service on every request without local caching, short timeouts, or safe fallback defaults.

    **Fixes**

    1. **Deterministic bucketing:** Hash `user_id` (or `session_id`) +
    `flag_key` modulo 100 so a given user consistently stays in the 10% cohort
    across reloads and pods.

    2. **Local in-memory evaluation + streaming/polling:** Sync flag rulesets
    asynchronously to each pod's memory (via SSE/polling) and evaluate rules
    locally in microseconds with zero network I/O on the request path.

    3. **Safe fallback defaults:** Always pass a conservative hardcoded default
    (`false`) to `getFlag("use-ml-ranker", user, false)` so flag-provider
    outages degrade gracefully to the stable path.

    4. **Set a flag expiration:** Track an owner and removal date to delete
    `use-ml-ranker` once it reaches 100% and stabilizes.
---

## Beginner

A **feature flag** (also called a feature toggle) is a conditional switch in code that controls whether a feature is active at runtime without requiring a new deployment. By wrapping new behavior in a flag, teams **decouple code deployment from feature release**.

**Analogy:** Think of installing new stage lighting in a theater during the day, then keeping the circuit breaker off until opening night—and being able to flip it back off in half a second if a spotlight flickers.

```mermaid
flowchart TD
  Req["Incoming Request for User 42"] --> Eval["Evaluate local flag rule"]
  Eval -->|"Bucket in 0..9%"| New["Run New Feature Path"]
  Eval -->|"Bucket in 10..99% or Flag Off"| Old["Run Stable Existing Path"]
```

### When to use feature flags
- **Gradual rollouts:** Exposing a feature to internal staff, then 1%, 10%, 50%, and 100% of users while watching error and latency metrics.
- **Kill switches:** Wrapping expensive or risky dependencies so on-call engineers can disable them instantly during traffic spikes.
- **Trunk-based development:** Merging incomplete work behind an off-by-default flag instead of maintaining long-lived feature branches.

### When NOT to use feature flags
- **Every trivial one-line bug fix:** Wrapping tiny, low-risk changes in flags adds unnecessary branching and cleanup work.

## Intermediate

Feature flags are powerful operational controls, but poorly managed flags can introduce **latency, non-determinism, and combinatorial complexity**.

### Trade-offs and failure modes
- **Remote evaluation vs. local SDK evaluation:** Fetching flags over the network on every request couples your availability to the flag service. Production SDKs stream or poll rulesets in the background and evaluate them locally in memory in nanoseconds.
- **Flag debt and combinatorial explosion:** Every active flag doubles the number of possible code paths. Leaving old release flags in codebases for years leads to untested dead paths—and catastrophic incidents if someone toggles a forgotten flag.
- **Data and schema compatibility:** Toggling a flag off must not break data written while it was on. Pair flags with backward-compatible database schemas and dual-read/dual-write patterns when needed.

### Flag lifecycle & knobs

| Flag type | Typical lifespan | Evaluation fallback |
| --- | --- | --- |
| Release toggle | `1–4 weeks` | `false` (old stable path) |
| Experiment / A-B test | `1–8 weeks` | Control group (`false`) |
| Ops kill switch | Permanent (for non-critical features) | Safe degraded mode |
| Permission / entitlement | Permanent (stored in user/plan data) | Deny / base tier |

### Common mistakes
- **Evaluating flags randomly per request:** Always hash a stable identifier (`user_id`, `org_id`, or `session_id`) + `flag_key` so users don't flip-flop between experiences.
- **No owner or cleanup ticket:** Create a Jira/GitHub cleanup task with an expiration date the same day you create a release flag.
- **Testing only the `flag=true` path:** CI tests should exercise both `true` and `false` states for critical flows so the fallback path doesn't silently rot.
