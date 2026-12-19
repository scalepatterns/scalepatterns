---
slug: api-gateways
number: 5
title: API Gateways
track: traffic
summary: >-
  An API gateway centralizes ingress concerns such as authentication, routing,
  quotas, and observability across microservices.
prerequisites:
  - reverse-proxies
  - rate-limiting
related:
  - load-balancing
  - oauth
  - jwt-rotation
quiz:
  beginner:
    - question: >-
        What is the primary role of an API gateway in a microservices
        architecture?
      options:
        - >-
          To provide a single entry point that handles routing, authentication,
          rate limiting, and telemetry
        - To store relational database tables
        - To replace container orchestration
        - To compile frontend JavaScript bundles
      answer: 0
      explanation: >-
        An API gateway centralizes cross-cutting ingress concerns so individual
        backend services do not have to reimplement auth, quotas, and request
        logging.
    - question: How does an API gateway differ from a basic L4 load balancer?
      options:
        - An L4 load balancer inspects JSON request bodies
        - >-
          An API gateway understands API-level concepts like JWT validation,
          per-key quotas, and path-based routing
        - An API gateway only works over UDP
        - An L4 load balancer manages OAuth scopes
      answer: 1
      explanation: >-
        While an L4 load balancer forwards TCP/UDP packets, an API gateway
        operates at L7 with API-specific policies such as auth, rate limits, and
        schema checks.
    - question: >-
        What is a common risk of putting complex business logic inside an API
        gateway?
      options:
        - Backend services lose their IP addresses
        - TLS certificates stop renewing
        - >-
          The gateway becomes a tightly coupled bottleneck that is hard to test
          and deploy independently
        - DNS caching stops working
      answer: 2
      explanation: >-
        Gateways should handle cross-cutting infrastructure concerns, not domain
        business rules, otherwise every feature change requires updating the
        shared gateway.
  intermediate:
    - question: What is the Backend for Frontend (BFF) pattern?
      options:
        - Running the database on the client browser
        - Merging all microservices into one monolith
        - Disabling authentication for internal APIs
        - >-
          Providing dedicated gateway/aggregation endpoints tailored to each
          client type (e.g., mobile vs. web)
      answer: 3
      explanation: >-
        A BFF tailors payloads and aggregation for specific clients (e.g.,
        compact payloads for mobile, richer payloads for web) without bloating
        core domain services.
    - question: >-
        Why should an API gateway remain horizontally stateless and avoid
        synchronous calls to slow external identity providers on every request?
      options:
        - >-
          A slow external auth call on every request adds latency to all routes
          and creates a single point of failure; local JWKS verification is much
          faster
        - Because stateless gateways cannot read HTTP headers
        - JWKS keys cannot be cached
        - Stateless gateways do not support HTTPS
      answer: 0
      explanation: >-
        Verifying JWT signatures locally against cached JWKS keys keeps auth
        checks sub-millisecond and avoids turning an IdP blip into a total API
        outage.
    - question: >-
        If an API gateway aggregates responses from 4 downstream services
        sequentially, what happens to tail latency?
      options:
        - Tail latency is determined by the fastest service
        - >-
          Latencies add up across all 4 calls, and a slowdown in any one service
          degrades the whole response unless fan-out is parallelized with
          timeouts
        - The gateway automatically caches all POST requests
        - Tail latency drops to zero
      answer: 1
      explanation: >-
        Sequential aggregation sums latencies; parallel fan-out with tight
        per-dependency timeouts and graceful fallbacks keeps p99 bounded.
scenario:
  prompt: >
    Your company has 12 microservices behind a single API gateway.

    Recently, you added a Lua plugin in the gateway that calls the User Service
    over HTTP on every incoming request to fetch user permissions, and also
    aggregates 3 downstream services for `/dashboard`.

    Now, whenever the User Service slows down, *every* API route times out, and
    `/dashboard` p99 latency has tripled.


    Diagnose the architectural anti-patterns and explain how to fix them.
  hints:
    - Think about coupling every route to a synchronous User Service RPC.
    - >-
      Consider how JWT claims + JWKS caching or parallel fan-out with timeouts
      help.
  answer: >
    - **Synchronous auth/permission coupling:** Calling the User Service on
    every request turns a single service slowdown into a global gateway outage.

    - **Heavy aggregation in the shared gateway:** Putting `/dashboard`
    orchestration in the core gateway couples domain logic to ingress
    infrastructure and likely runs calls sequentially or without tight
    fallbacks.


    **What to change**

    1. **Verify short-lived JWTs locally at the gateway** using cached JWKS
    public keys (and keep coarse roles/scopes in claims or a fast local cache
    with short TTL) so the gateway does not make a synchronous RPC per request.

    2. **Move `/dashboard` aggregation out of the core gateway** into a
    dedicated BFF (Backend for Frontend) service that fans out in parallel with
    per-call timeouts and partial-response fallbacks.
---

## Beginner

An **API gateway** is the single managed front door for a system's APIs. Clients send requests to the gateway, which authenticates the caller, enforces rate limits, routes the request to the right backend service, and records metrics and traces.

**Analogy:** Airport security and check-in desks: every passenger passes through one controlled checkpoint for ID verification, boarding-pass routing, and baggage limits before walking to their specific gate.

```mermaid
flowchart LR
  Mobile["Mobile / Web Clients"] --> GW["API Gateway (Auth + Rate Limit + Trace)"]
  GW -- "/orders/*" --> Orders["Order Service"]
  GW -- "/users/*" --> Users["User Service"]
  GW -- "/catalog/*" --> Catalog["Catalog Service"]
```

### When to use an API gateway
- **Multiple backend services:** Expose one clean domain (`api.example.com`) instead of forcing clients to track dozens of internal service URLs.
- **Consistent security and quotas:** Enforce JWT/OAuth validation, API keys, and rate limiting in one place rather than duplicating middleware in every language and repo.

### When not to over-use an API gateway
- **Single-service monolith:** A simple reverse proxy or cloud load balancer is enough until you actually have multiple services or complex API policies.
- **Domain business logic:** Keep pricing rules, workflows, and heavy data joins in application services, not gateway plugins.

## Intermediate

An API gateway sits on the critical path of 100% of external traffic, making its **latency overhead**, **availability**, and **blast radius** top design concerns.

### Trade-offs and failure modes
- **Centralization vs. single point of failure:** A bad gateway config push or overloaded plugin can take down every API simultaneously. Canary gateway config changes and keep plugins lightweight.
- **Gateway vs. BFF (Backend for Frontend):** A shared gateway handles generic cross-cutting policies (TLS, auth, quotas). A BFF is a separate, team-owned service that aggregates and shapes responses for a specific client (web vs. iOS).
- **Synchronous auth bottlenecks:** Calling an external identity service on every request adds latency and couples uptime. Instead, validate signed JWTs locally using cached **JWKS** keys.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Gateway timeout | `5–30 s` | Bounds total client wait time before returning `504` |
| JWKS cache TTL | `5–15 min` | Avoids hitting the IdP per request while supporting key rotation |
| Request body limit | `1–10 MB` | Protects gateway memory from oversized payloads |
| Rate-limit burst | `2x` sustained rate | Allows normal client bursts without false `429`s |

### Common mistakes
- **Turning the gateway into an ESB (Enterprise Service Bus):** Embedding SQL queries, complex transformations, or multi-step workflows inside gateway scripts makes deployments brittle.
- **No internal auth between gateway and backends:** Relying solely on perimeter security leaves internal services exposed if an attacker reaches the VPC; propagate identity claims or use mTLS.
- **Ignoring config validation in CI:** Deploying unvalidated route regexes or plugin configs directly to production risks a global outage.
