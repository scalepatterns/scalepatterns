---
slug: graphql
number: 389
title: GraphQL vs REST vs gRPC
track: apis-iac
summary: >-
  Comparing query-flexible GraphQL against resource-oriented REST and
  high-throughput binary gRPC, including GraphQL N+1, caching, and depth limits.
prerequisites:
  - rest-apis
  - grpc
  - n-plus-1-queries
related:
  - rest-apis
  - grpc
  - api-versioning
quiz:
  beginner:
    - question: >-
        Which client problem does GraphQL primarily solve compared to fixed
        REST endpoints?
      options:
        - >-
          Overfetching unused fields and underfetching across multiple
          round trips by letting clients request exact shapes in one query
        - Encrypting passwords without TLS
        - Eliminating all databases on the backend
        - Replacing HTTP with UDP
      answer: 0
      explanation: >-
        Mobile or rich dashboard clients can fetch nested views in a single
        request without asking backend teams for bespoke BFF endpoints.
    - question: >-
        Why is standard HTTP/CDN caching harder with GraphQL than with REST?
      options:
        - GraphQL cannot return JSON
        - >-
          GraphQL typically sends queries via `POST /graphql` to one URL,
          bypassing URL-based GET CDN caches unless persisted queries are used
        - CDNs refuse to cache HTTPS responses
        - GraphQL disables HTTP status codes
      answer: 1
      explanation: >-
        REST gives every resource a cacheable `GET` URL, whereas GraphQL
        multiplexes arbitrary queries over one endpoint.
    - question: >-
        Which protocol is usually the strongest default for low-latency
        internal service-to-service communication?
      options:
        - GraphQL over HTML
        - CSV over FTP
        - gRPC (Protocol Buffers over HTTP/2)
        - SOAP XML over email
      answer: 2
      explanation: >-
        gRPC offers compact binary payloads, strict `.proto` contracts,
        streaming, and low serialization CPU for internal RPCs.
  intermediate:
    - question: >-
        What classic backend bottleneck happens if GraphQL field resolvers run
        naive database queries per nested item?
      options:
        - >-
          Severe N+1 query explosions—one list query of 100 items triggers 100+
          separate downstream resolver calls unless batched with DataLoader
        - Automatic horizontal sharding
        - Zero memory allocation
        - Infinite TLS session reuse
      answer: 0
      explanation: >-
        Per-request batching (`DataLoader`) collects keys across sibling
        resolvers in the same tick and issues one batched `WHERE id IN (...)`
        query.
    - question: >-
        How can an attacker cause a denial-of-service on an unprotected public
        GraphQL API with a single valid request?
      options:
        - Sending a `GET /health` ping
        - Using gzip compression
        - Requesting only 1 scalar field
        - >-
          Sending deeply nested or cyclic queries (e.g., `user -> friends ->
          posts -> author ...` 15 levels deep) that explode resolver work
      answer: 3
      explanation: >-
        Public GraphQL servers must enforce max query depth, query complexity /
        cost budgets, timeouts, and persisted queries.
    - question: >-
        Why do many large teams keep REST or gRPC behind microservices while
        exposing GraphQL (or BFFs) only at the client-facing edge?
      options:
        - Microservices cannot parse GraphQL schemas
        - Browsers natively compile `.proto` files faster than JSON
        - >-
          It gives frontends a unified, flexible graph while keeping internal
          APIs simple, cacheable, and strongly typed with gRPC/REST
        - GraphQL bypasses authentication
      answer: 2
      explanation: >-
        GraphQL shines as an aggregation/BFF layer for diverse UIs, while
        gRPC/REST excel for service-to-service and public webhook/resource APIs.
scenario:
  prompt: >
    Your mobile and web clients use a single GraphQL API gateway backed by User,
    Order, and Inventory services. Last week, a partner script sent a 9-level
    nested query that triggered 40,000 resolver calls and brought down the Order
    DB. Also, CDN cache hit rate is 0% because every query hits `POST /graphql`.


    Design the production hardening plan for this GraphQL edge.
  hints:
    - >-
      Use DataLoader per-request batching, query depth + cost complexity caps,
      and Automatic Persisted Queries (APQ) over GET for cacheable reads.
  answer: >
    1. **Stop N+1 explosions:** Wrap downstream User/Inventory lookups in
    per-request `DataLoader` batchers (clearing per request so cross-user data
    never leaks) to collapse 100 item lookups into 1 batch call.

    2. **Defend against expensive queries:** Reject queries exceeding
    `maxDepth = 5` or `maxComplexityCost = 500` during static query parsing
    before any resolver executes, and prefer **allowlisted persisted queries**
    in production.

    3. **Enable HTTP/CDN caching:** Serve read-only persisted queries via `GET
    /graphql?queryHash=...` with `Cache-Control` headers so CDN edge nodes cache
    public/shared responses.
tradeoff:
  constraint: >-
    Fixed REST endpoints force mobile/web teams into either overfetching large
    payloads or orchestrating many sequential round trips across screens.
  decision: >-
    Expose a strongly typed GraphQL aggregation layer at the client edge while
    using REST or gRPC for public resource APIs and internal service RPCs.
  tradeoffAccepted: >-
    Complex backend hardening required: DataLoader batching to prevent N+1
    queries, query depth/cost limits against DoS, and extra work (persisted
    GET queries) to regain CDN caching.
  flipCondition: >-
    For simple public developer APIs, file uploads/webhooks, or internal
    high-throughput RPCs, stick to REST or gRPC.
---

## Beginner

Choosing between **REST**, **GraphQL**, and **gRPC** is not about which technology is "modern"—it is about matching the API style to who calls it and what bottleneck hurts most.

**Analogy:** **REST** is ordering set combo meals from a menu (`GET /orders/123`). **GraphQL** is a custom salad bar where the client lists the exact ingredients it wants in one bowl. **gRPC** is an automated pneumatic tube shooting compact binary capsules between internal factory floors.

```mermaid
flowchart LR
  Clients["Web & Mobile Apps"] --> GQL["GraphQL Edge / BFF (Batching + Depth Limits)"]
  GQL -- "gRPC (Binary, Fast)" --> SvcA["Orders Service"]
  GQL -- "gRPC / REST" --> SvcB["Inventory Service"]
  Partners["External Webhook / Public APIs"] --> REST["REST /v1 (HTTP Cache + OpenAPI)"]
```

### Quick selector
- **REST:** Best default for public APIs, resource CRUD, HTTP caching, and webhooks where every entity benefits from standard HTTP status codes and cacheable `GET` endpoints.
- **GraphQL:** Best when diverse UIs (mobile, web, TV) need flexible nested views without waiting on custom backend endpoints or shipping bloated overfetched JSON payloads over slow mobile networks.
- **gRPC:** Best for low-latency internal microservices and bi-directional streaming where compact binary serialization and strict schemas matter most.

## Intermediate

### Protocol Trade-Off Matrix

| Criterion | REST (HTTP/JSON) | GraphQL | gRPC (HTTP/2 + Protobuf) |
| :--- | :--- | :--- | :--- |
| **Payload size & CPU** | Moderate (JSON text) | Moderate (JSON text) | Smallest / fastest (binary) |
| **CDN / HTTP Caching** | Native via `GET` URLs | Requires Persisted Queries over `GET` | Not browser/CDN cache-friendly |
| **Over/underfetching** | Fixed shapes (unless sparse fieldsets) | Exact client-selected fields | Fixed `.proto` messages |
| **Primary failure pitfall** | Version drift, chatty multi-endpoint waterfalls | N+1 resolvers, unbounded nested DoS queries | Browser support needs grpc-web/proxy |

### Hardening GraphQL for scale
Never expose an unbounded GraphQL playground directly to the internet: enforce **query depth limits**, **weighted complexity budgets**, **per-request DataLoader batching**, and **persisted query allowlists** in production.

### Operational pitfalls and monitoring
- **Per-request DataLoader scoping:** Never share a single `DataLoader` cache across HTTP requests or users, or one tenant can accidentally read another tenant's cached objects.
- **Error masking and HTTP status codes:** GraphQL often returns `HTTP 200 OK` even when partial field errors occur inside `errors[]`, so gateways and SLO alerts must inspect GraphQL error payloads rather than relying solely on HTTP 5xx counters.
- **Field-level authorization:** Enforce permission checks inside shared domain services or resolver middleware rather than assuming top-level query auth covers every nested edge.

## Worked Example

An illustrative static GraphQL query complexity/depth guard rejecting abusive nested queries before resolvers run:

```ts
interface QueryAstNode {
  field: string;
  multiplier?: number; // e.g., list argument `first: 50`
  children?: QueryAstNode[];
}

function analyzeQueryCost(
  node: QueryAstNode,
  depth = 1,
  multiplier = 1
): { maxDepth: number; totalCost: number } {
  const localWeight = multiplier * (node.multiplier ?? 1);
  let maxDepth = depth;
  let totalCost = localWeight;

  for (const child of node.children ?? []) {
    const sub = analyzeQueryCost(child, depth + 1, localWeight);
    maxDepth = Math.max(maxDepth, sub.maxDepth);
    totalCost += sub.totalCost;
  }
  return { maxDepth, totalCost };
}

const suspiciousQuery: QueryAstNode = {
  field: "users",
  multiplier: 50,
  children: [{ field: "orders", multiplier: 50, children: [{ field: "items", multiplier: 20 }] }],
};

const stats = analyzeQueryCost(suspiciousQuery);
console.log({ ...stats, rejected: stats.maxDepth > 5 || stats.totalCost > 1000 });
```
