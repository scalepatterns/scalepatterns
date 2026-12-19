---
slug: blue-green-deployment
number: 52
title: Blue-Green Deployment
track: releases
summary: >-
  Blue-green maintains two production-capable environments and switches traffic
  from the old to the new after verification.
prerequisites:
  - load-balancing
related:
  - canary-releases
  - rolling-deployments
  - rollbacks
quiz:
  beginner:
    - question: How does a blue-green deployment work?
      options:
        - It shuts down production for 1 hour to upgrade servers in place
        - It deploys only to developers' laptops
        - >-
          It runs two identical production environments (Blue and Green),
          deploys and verifies the new version on the idle one, then switches
          traffic over
        - It randomly restarts half the pods every 5 minutes
      answer: 2
      explanation: >-
        Because the new environment is fully provisioned and tested before
        receiving live user traffic, cutover and rollback are fast.
    - question: >-
        What is the biggest operational advantage of blue-green deployment when
        a newly released version misbehaves?
      options:
        - It requires half the servers of a normal deployment
        - It automatically rewrites buggy code
        - It eliminates the need for monitoring
        - >-
          Instant rollback by switching the router/load balancer back to the
          previous environment
      answer: 3
      explanation: >-
        Since the old environment (e.g., Blue) remains warm and intact during
        cutover, reverting traffic takes seconds.
    - question: What is a major cost trade-off of blue-green deployments?
      options:
        - >-
          They require 2x compute capacity during the deployment window (or
          permanently if kept warm)
        - They cannot use HTTPS
        - They only work for static HTML files
        - They disable database indexes
      answer: 0
      explanation: >-
        Maintaining two full production-sized environments side by side
        temporarily doubles compute footprint.
  intermediate:
    - question: Why can switching a database during a blue-green deployment be tricky?
      options:
        - Databases do not support TCP
        - >-
          Both Blue and Green usually share the same production database, so
          schema migrations must be backward-compatible with both versions
        - Databases cannot run in cloud environments
        - SQL queries change syntax between Blue and Green
      answer: 1
      explanation: >-
        You cannot easily duplicate and resync a live transactional database for
        each deploy; shared-DB migrations must use expand-and-contract
        compatibility.
    - question: >-
        What risk occurs when switching 100% of traffic from Blue to Green all
        at once?
      options:
        - Blue servers automatically format their disks
        - DNS records are permanently deleted
        - >-
          Cold caches or uninitialized connection pools on Green can cause a
          sudden latency spike under full production load
        - TLS certificates expire immediately
      answer: 2
      explanation: >-
        Even if smoke tests pass, Green's JIT compiler, in-memory caches, and DB
        pools may be cold; pre-warming or gradual weighted cutover helps.
    - question: >-
        Why is switching at the load balancer / reverse proxy preferred over
        switching DNS records for blue-green cutover?
      options:
        - DNS does not support IPv4
        - DNS cannot route HTTPS traffic
        - Load balancers are free
        - >-
          DNS TTLs and client/ISP caching cause slow, unpredictable cutovers and
          slow rollbacks compared to instant load balancer target switching
      answer: 3
      explanation: >-
        Clients and resolvers often ignore short DNS TTLs, leaving traffic split
        for minutes or hours, whereas a load balancer switches targets in
        seconds.
scenario:
  prompt: >
    Your team uses blue-green deployments for a stateful-backed checkout API.

    During yesterday's release of `v2.4` (Green):

    1. A database migration renamed column `zip_code` to `postal_code` before
    traffic cutover.

    2. Cutover was done by updating a Route53 DNS record (TTL 60s) from Blue's
    LB to Green's LB.

    3. `v2.4` had a bug, so you switched DNS back to Blue—but for 12 minutes,
    half of users still hit Green, and Blue threw 500 errors because `zip_code`
    was gone.


    Identify what went wrong and how to make blue-green safe next time.
  hints:
    - >-
      Look at two things: how traffic was switched (DNS vs. load balancer) and
      how the DB migration affected Blue.
  answer: >
    - **Root causes:**
      1. **Breaking schema change:** Renaming `zip_code` to `postal_code` broke `v2.3` (Blue), making rollback impossible without a DB rollback.
      2. **DNS-based cutover:** Clients and ISPs cached the old/new DNS record beyond 60s, causing split-brain traffic and a slow 12-minute rollback.

    **Fixes**

    1. **Switch at the load balancer / ingress layer:** Keep one stable DNS
    endpoint pointing to an ALB/reverse proxy, and switch target groups between
    Blue and Green for near-instant cutover and rollback.

    2. **Use backward-compatible (expand-and-contract) migrations:** Add
    `postal_code` alongside `zip_code` and dual-write/backfill before deploying
    `v2.4`; only drop `zip_code` in a later release after `v2.3` is retired.

    3. **Run smoke tests + warm up Green** before switching live traffic, and
    keep Blue warm for at least 15–30 minutes post-cutover.
---

## Beginner

**Blue-green deployment** is a release strategy that runs two identical production environments: **Blue** (currently serving live users) and **Green** (idle or staging the new version). You deploy and test the new release on Green while users stay on Blue, then switch the router or load balancer to send traffic to Green.

**Analogy:** Imagine building a brand-new bridge right next to an old bridge. You inspect and test the new bridge with no commuters on it, then move the traffic cones so cars drive onto the new bridge—and if a pothole appears, you move the cones back in seconds.

```mermaid
flowchart LR
  Users["Users"] --> LB["Load Balancer / Router"]
  LB -->|"Active Traffic"| Blue["Blue Environment: v1.0"]
  LB -.->|"Switch after verification"| Green["Green Environment: v1.1"]
```

### When to use blue-green deployment
- **Fast, clean cutover and rollback:** When you want zero-downtime releases and the ability to revert in seconds by flipping traffic back.
- **Full pre-cutover verification:** When you need to run automated smoke tests against the exact production environment before real users hit it.

### When blue-green is harder
- **Massive compute cost:** Keeping 2x full production capacity running is expensive for very large fleets unless you spin Green up on demand and tear Blue down shortly after.

## Intermediate

While blue-green makes application cutovers clean, **shared state, cold caches, and traffic-switching mechanics** determine whether it is truly zero-downtime.

### Trade-offs and failure modes
- **All-at-once blast radius:** Unlike a 5% canary, a pure blue-green flip sends 100% of users to Green at once. If a bug only surfaces under real user concurrency or specific payloads, 100% of users feel it until you flip back.
- **Cold-start thundering herd:** Green's in-memory caches, JIT-compiled code paths, and database connection pools start cold. Pre-warming Green with synthetic read traffic or ramping weights (`10% -> 50% -> 100%`) prevents cutover latency spikes.
- **Shared database coupling:** Blue and Green almost always share the same database. Any schema migration must be **backward-compatible** with *both* Blue and Green so rolling back to Blue never crashes on missing columns or changed types.

### Operational knobs

| Knob / Practice | Typical value | Purpose |
| --- | --- | --- |
| Traffic switch mechanism | Load balancer / service mesh | Instant cutover & rollback (avoids DNS caching) |
| Old environment retention | `15–60 minutes` post-cutover | Keeps instant rollback available before scale-down |
| Drain timeout on switch | `30–60 seconds` | Lets in-flight requests on Blue finish cleanly |
| Schema compatibility | N and N-1 compatible | Allows safe rollback without DB restore |

### Common mistakes
- **Using DNS for cutover:** DNS TTLs are often ignored by resolvers and browsers, causing prolonged split traffic and slow rollbacks.
- **Destructive DB migrations before cutover:** Dropping or renaming columns breaks the old environment and traps you in a forward-only failure.
- **Deleting Blue immediately:** Tearing down Blue the second Green passes health checks removes your instant rollback safety net.
