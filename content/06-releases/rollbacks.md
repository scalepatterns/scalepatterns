---
slug: rollbacks
number: 55
title: Rollbacks
track: releases
summary: >-
  Rollback returns a service to a known-good state when a release degrades
  reliability.
prerequisites:
  - rolling-deployments
related:
  - blue-green-deployment
  - canary-releases
  - feature-flags
quiz:
  beginner:
    - question: What is the primary goal of a rollback during a production incident?
      options:
        - >-
          To restore service health as quickly as possible by returning to the
          last known-good version
        - To find and fix the exact root cause in code before restoring service
        - To delete all production logs
        - To run a full database vacuum
      answer: 0
      explanation: >-
        Mitigation comes before debugging: reverting to the known-good release
        stops user pain immediately so the team can investigate calmly.
    - question: >-
        Why is 'roll forward' (writing a quick hotfix) often riskier than
        rolling back?
      options:
        - Hotfixes cannot be compiled
        - >-
          Under incident pressure, a rushed fix bypasses thorough testing and
          can introduce a second, worse outage
        - Rollbacks automatically delete Git history
        - Hotfixes require changing DNS providers
      answer: 1
      explanation: >-
        A known-good artifact was already tested and proven in production; a
        rushed hotfix is untested.
    - question: What makes an artifact-based rollback fast and reliable?
      options:
        - Rebuilding the entire app from source during the incident
        - Manually SSHing into servers to edit files
        - >-
          Keeping immutable, pre-built container images or binaries tagged by
          version/SHA ready to redeploy
        - Disabling health checks
      answer: 2
      explanation: >-
        If CI/CD is down or slow, re-pointing to the previous immutable image
        digest avoids build delays and dependency drift.
  intermediate:
    - question: 'What most commonly prevents a clean, one-click application rollback?'
      options:
        - Using HTTPS
        - Using structured JSON logging
        - Having too many load balancers
        - >-
          An irreversible or backward-incompatible database migration (e.g.,
          dropping a column or altering data formats in place)
      answer: 3
      explanation: >-
        If the new release altered the database in a way the old code cannot
        read, rolling back the app alone causes crashes.
    - question: How do automated rollbacks work in modern deployment pipelines?
      options:
        - >-
          They monitor SLIs (5xx rate, p99 latency, crash loops) during rollout
          and automatically revert if thresholds breach
        - They roll back every deployment after 1 hour regardless of metrics
        - They email the CEO for approval before reverting
        - They delete the Kubernetes namespace
      answer: 0
      explanation: >-
        Automated rollback gates reduce Mean Time to Recovery (MTTR) from tens
        of minutes to seconds.
    - question: Why should teams periodically test rollbacks in staging or game days?
      options:
        - To increase cloud spend
        - >-
          Because untested rollback paths often fail during real emergencies due
          to expired secrets, deleted images, or incompatible config
        - To force developers to write more YAML
        - To bypass code review
      answer: 1
      explanation: >-
        Just like backups, an untested rollback is a gamble; verifying that
        `N-1` still boots cleanly ensures it works under pressure.
scenario:
  prompt: >
    Five minutes after deploying `orders-service v4.8`, checkout 5xx errors
    spike to 18%.

    The on-call engineer clicks "Rollback to v4.7" in the CI/CD dashboard, but
    the rollback fails:

    1. The CI pipeline tries to rebuild `v4.7` from Git, and `npm install` fails
    because an upstream package registry is having an outage.

    2. Even after manually deploying `v4.7`, pods crash because `v4.8` ran a
    migration that dropped the `legacy_total_cents` column `v4.7` queries.


    What two systemic changes prevent this rollback failure in the future?
  hints:
    - Why did rolling back `v4.7` require running `npm install`?
    - >-
      How do you sequence schema changes so `v4.7` still runs after `v4.8`
      deploys?
  answer: >
    1. **Deploy immutable pre-built artifacts (never rebuild on rollback):** Tag
    and retain previous container images by immutable digest/SHA in your
    registry so rolling back simply shifts traffic or updates the image tag to
    the already-built `v4.7` artifact—zero dependency on Git or `npm`.

    2. **Enforce backward-compatible (expand-and-contract) migrations:**
       - Never drop or rename columns used by `v4.7` in the same release as `v4.8`.
       - First deploy `v4.8` reading the new column while keeping `legacy_total_cents` intact (and dual-writing if needed); only drop `legacy_total_cents` in a separate cleanup release days later once `v4.8` is proven stable.
    3. **Add automated rollback gates & rollback drills:** Automatically
    abort/revert if 5xx exceeds threshold during canary/rolling deploy, and test
    `N -> N-1` rollback in staging.
---

## Beginner

A **rollback** is the act of reverting a service, configuration, or feature back to its last known-good state when a release causes errors, latency spikes, or broken functionality. In incident response, the golden rule is **mitigate first, debug second**: rolling back restores users quickly, leaving engineers free to investigate root cause without production burning.

**Analogy:** If you install a new car part and the engine starts sputtering on the highway, you don't redesign the part on the shoulder—you put the proven original part back on so you can drive safely home.

```mermaid
flowchart TD
  Deploy["Deploy v2.0"] --> Monitor["Watch 5xx, latency, and crashes"]
  Monitor --> Check{"Degradation detected?"}
  Check -- "No" --> Keep["Promote and complete rollout"]
  Check -- "Yes" --> Revert["Rollback to immutable v1.9 artifact"]
  Revert --> Verify["Verify SLIs recover, then debug v2.0 offline"]
```

### When to roll back immediately
- **Elevated 5xx errors or crash loops** right after a deploy or config change.
- **Severe latency (`p99`) or saturation regressions** even if error rates look flat.

### When another lever is even faster
- **Feature flag kill switch:** If the change is wrapped in a runtime flag, toggling the flag off takes 1–5 seconds without touching pods.

## Intermediate

Fast rollbacks are a cornerstone of low **Mean Time to Recovery (MTTR)**, but they only work if your architecture is **rollback-safe by design**.

### Trade-offs and failure modes
- **Rollback vs. roll-forward:** Rolling back to a proven `N-1` artifact is almost always safer than rushing an untested hotfix (`N+1`) under stress. Roll forward only when a rollback is impossible (for example, irreversible data corruption already occurred) or the fix is a trivial, verified config change.
- **Schema and data lock-in:** Dropping columns, changing enum meanings, or writing incompatible serialized payloads to Redis/Kafka breaks `N-1` if you revert. Use **expand-and-contract** migrations so `N` and `N-1` share the same data safely.
- **Config and secret coupling:** Rolling back an application image while leaving a newly updated ConfigMap or environment variable in place can crash the old version if config isn't versioned alongside the deployment.

### Rollback readiness checklist

| Element | Best practice | Why it matters |
| --- | --- | --- |
| Artifacts | Immutable container digests retained (`>= 10` releases) | Avoids rebuilding from source during outages |
| Database migrations | Backward-compatible (`N` and `N-1`) | Prevents `N-1` crashes after revert |
| Config / Secrets | Versioned per release | Keeps app code and config in sync |
| Automation | Auto-rollback on SLI breach | Cuts MTTR from minutes to seconds |

### Common mistakes
- **Rebuilding from Git to roll back:** External registries, build caches, or CI runners may be slow or down right when you need a 30-second revert.
- **Deleting old container images too aggressively:** Retaining the last 10–20 production images costs pennies and saves incidents.
- **Forgetting to roll back config/feature flags:** Reverting code while leaving a bad runtime flag or env var enabled keeps the outage alive.
