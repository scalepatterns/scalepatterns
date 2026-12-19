---
slug: api-gateway-vs-lb-vs-reverse-proxy
number: 393
title: API Gateway vs Load Balancer vs Reverse Proxy
track: traffic
summary: >-
  Distinguishing Layer 4/7 load balancers, reverse proxies, and API gateways so
  each ingress tier handles the right responsibilities without duplication.
prerequisites:
  - load-balancing
  - reverse-proxies
  - api-gateways
related:
  - load-balancing
  - reverse-proxies
  - api-gateways
  - rate-limiting
quiz:
  beginner:
    - question: >-
        Which ingress component focuses primarily on spreading traffic evenly
        across healthy backend instances and removing failed nodes?
      options:
        - Database migration script
        - Load Balancer
        - CSS preprocessor
        - CI artifact cache
      answer: 1
      explanation: >-
        A load balancer distributes TCP (L4) or HTTP (L7) traffic across
        backends using health checks and routing algorithms.
    - question: >-
        What differentiates an API Gateway from a basic reverse proxy or load
        balancer?
      options:
        - API Gateways cannot speak HTTPS
        - >-
          API Gateways specialize in application-API governance: JWT/OAuth
          validation, per-tenant quotas, API keys, versioning/transforms, and
          developer portals
        - API Gateways replace relational databases
        - Reverse proxies never terminate TLS
      answer: 1
      explanation: >-
        While capabilities overlap at L7, API Gateways manage API contracts,
        auth, and tenant quotas rather than raw packet distribution alone.
    - question: >-
        Why do production stacks often place an L4 Load Balancer IN FRONT OF a
        fleet of Reverse Proxies or API Gateways?
      options:
        - To make DNS lookups slower
        - >-
          So the L4 load balancer scales high-throughput TCP connections across
          multiple stateless L7 proxy/gateway instances
        - Because API Gateways cannot read IP addresses
        - To bypass TLS encryption
      answer: 1
      explanation: >-
        Combining an L4/NLB tier with horizontally scaled L7 reverse proxies or
        API gateways gives both raw throughput and rich HTTP control.
  intermediate:
    - question: >-
        When does putting heavy business orchestration inside an API Gateway
        become an anti-pattern?
      options:
        - When validating JWT signatures
        - >-
          When domain logic, multi-service joins, and stateful workflows bloat
          the gateway into an untestable, tightly coupled bottleneck
        - When enforcing per-plan rate limits
        - When routing `/v1/orders` to the orders service
      answer: 1
      explanation: >-
        Keep the API gateway thin (auth, rate limits, routing, header hygiene)
        and keep domain logic inside services or dedicated BFFs.
    - question: >-
        Which layer is best suited for ultra-low-latency TCP/UDP passthrough
        where TLS terminates directly on backend pods (e.g., mTLS or gRPC)?
      options:
        - Layer 4 Network Load Balancer
        - GraphQL schema stitcher
        - Static CDN edge cache
        - Browser service worker
      answer: 0
      explanation: >-
        L4 load balancers forward packets based on IP/port without inspecting or
        re-terminating HTTP/TLS payloads, minimizing CPU and latency overhead.
    - question: >-
        What problem arises when teams stack an ALB, Nginx reverse proxy, API
        Gateway, and service mesh ingress with conflicting timeouts and retries?
      options:
        - Latency shrinks to zero
        - >-
          Unintended timeout mismatches and multiplicative retry storms across
          every hop during downstream slowdowns
        - TLS certificates renew automatically twice per second
        - Bandwidth usage drops 90%
      answer: 1
      explanation: >-
        Every proxy hop adds latency, failure surfaces, and retry/timeout rules
        that must be budgeted coherently from outer edge inward.
scenario:
  prompt: >
    A growing startup currently routes browser and mobile traffic through:
    Cloud L4 NLB -> Nginx Reverse Proxy -> Managed API Gateway -> Backend
    Microservices. All three L7 tiers run redundant rate limits and retries, and
    engineers don't know where to put JWT validation, static asset caching, and
    canary traffic splitting.


    Simplify and assign clean responsibilities across the ingress layers.
  hints:
    - >-
      Avoid stacking two redundant L7 proxy/gateway tiers unless each has a
      distinct role, and keep rate limits + auth in one authoritative place.
    - >-
      Assign L4 routing/TLS scale, static/edge caching, and API auth/quotas
      explicitly.
  answer: >
    1. **Eliminate redundant L7 hops:** Merge Nginx and API Gateway
    responsibilities into a single L7 Envoy/API Gateway tier behind the L4 NLB
    (and put static assets on a CDN rather than backend Nginx).

    2. **Clean responsibility split:**
       - **L4 NLB:** Spread raw TCP/TLS traffic across multi-AZ gateway instances.
       - **L7 API Gateway:** Terminate TLS, validate JWTs/API keys, enforce
         authoritative per-tenant rate limits, route `/v1/*` paths, and manage
         canary weights.
       - **Backend Services:** Enforce fine-grained object authorization (`IDOR`)
         and business logic with aligned inner timeouts (`gateway_timeout >
         service_timeout`).

    3. **Fix retry multiplication:** Disable blind automatic retries on mutating
    routes at the outer proxies; keep bounded retries only on idempotent calls.
tradeoff:
  constraint: >-
    Load balancers, reverse proxies, and API gateways overlap at Layer 7,
    leading teams to either stack redundant proxy hops or overload one tier
    with unmaintainable business logic.
  decision: >-
    Assign strict roles: L4/L7 Load Balancer for health-checked distribution,
    Reverse Proxy for TLS/compression/static routing, and thin API Gateway for
    auth, quotas, and API governance.
  tradeoffAccepted: >-
    Extra architectural discipline (and potentially one managed gateway hop) to
    keep ingress policies centralized while avoiding "smart gateway" domain
    bloat and retry amplification.
  flipCondition: >-
    Smaller monoliths can run a single reverse proxy/load balancer (e.g., Nginx
    or Envoy) handling TLS, routing, and basic rate limits in one tier until API
    productization demands a dedicated gateway.
---

## Beginner

**Load Balancers**, **Reverse Proxies**, and **API Gateways** all sit in front of your servers, so it is easy to confuse them—or worse, accidentally stack all three doing the exact same jobs.

**Analogy:** A **Load Balancer** is a highway traffic director sending cars evenly into open toll lanes. A **Reverse Proxy** is a building receptionist checking tickets, handing out cached brochures, and shielding the back offices. An **API Gateway** is an enterprise security & billing desk checking API keys, enforcing plan quotas, and translating API versions.

```mermaid
flowchart LR
  Client["Clients"] --> LB["L4 Load Balancer (TCP Scale + Health)"]
  LB --> GW["L7 Reverse Proxy / API Gateway (TLS, AuthN, Quotas, Routing)"]
  GW --> SvcA["Orders Service"]
  GW --> SvcB["Users Service"]
```

### One-sentence roles
- **Load Balancer:** Distributes traffic across healthy backend instances (L4 TCP or L7 HTTP).
- **Reverse Proxy:** Sits in front of upstreams to terminate TLS, cache responses, compress payloads, and hide internal topology.
- **API Gateway:** An API-aware reverse proxy adding developer-API features—JWT/OAuth auth, per-client rate plans, schema/version routing, and telemetry.

## Intermediate

### Side-by-Side Comparison

| Capability | L4 Load Balancer | L7 Reverse Proxy (Nginx / Envoy) | API Gateway (Kong / AWS API GW / Envoy) |
| :--- | :--- | :--- | :--- |
| **OSI Layer** | Layer 4 (IP + Port) | Layer 7 (HTTP/gRPC) | Layer 7 (API contracts) |
| **Core Job** | High-speed packet distribution & failover | TLS termination, caching, headers, routing | AuthN, API keys, tenant quotas, versioning |
| **Latency overhead** | Lowest (microseconds) | Low (sub-ms to ~1 ms) | Low–moderate (depending on auth/plugins) |
| **Anti-pattern** | Expecting URL/header inspection | Stacking another identical proxy behind it | Cramming domain joins/business logic into gateway |

### Aligning timeouts across hops
Always ensure outer timeouts exceed inner timeouts (`Client > API Gateway > Service > DB`). If a backend service takes 5 seconds and the gateway times out at 3 seconds *and* retries twice, the backend gets hammered 3× harder during slowdowns.

### Common ingress anti-patterns to avoid
- **Double rate limiting & duplicated auth:** Running JWT validation and token-bucket counters at both an Nginx reverse proxy and a downstream API gateway wastes CPU, skews quota counts, and produces inconsistent error payloads.
- **Header spoofing across hops:** Strip untrusted client headers (like `X-User-Id` or `X-Forwarded-For` overrides) at the outermost trusted boundary and authenticate internal hops with mTLS or signed gateway assertions.
- **Static assets through API gateways:** Serve JS, CSS, and media from a CDN or object storage rather than burning expensive gateway worker capacity and request quotas.

## Worked Example

An illustrative ingress timeout & retry-budget checker verifying that stacked proxy hops do not trigger cascading retry amplification:

```ts
interface IngressHop {
  name: string;
  timeoutMs: number;
  maxRetries: number;
}

function auditIngressChain(hops: IngressHop[]): string[] {
  const warnings: string[] = [];
  let worstCaseMultiplier = 1;

  for (let i = 0; i < hops.length; i++) {
    worstCaseMultiplier *= 1 + hops[i].maxRetries;
    if (i > 0 && hops[i].timeoutMs >= hops[i - 1].timeoutMs) {
      warnings.push(
        `Timeout inversion: inner hop "${hops[i].name}" (${hops[i].timeoutMs}ms) >= outer "${hops[i - 1].name}" (${hops[i - 1].timeoutMs}ms)`
      );
    }
  }
  if (worstCaseMultiplier > 4) {
    warnings.push(`Retry amplification risk: ${worstCaseMultiplier}x worst-case multiplier`);
  }
  return warnings;
}

console.log(
  auditIngressChain([
    { name: "CDN / Edge", timeoutMs: 8000, maxRetries: 1 },
    { name: "API Gateway", timeoutMs: 5000, maxRetries: 2 },
    { name: "Backend Service", timeoutMs: 6000, maxRetries: 2 },
  ])
);
```
