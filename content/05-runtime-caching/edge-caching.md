---
slug: edge-caching
number: 49
title: Edge Caching
track: runtime-caching
summary: >-
  Edge caching keeps eligible responses near users at PoPs while balancing
  freshness and cache-control headers.
prerequisites:
  - cdn
  - caching
related:
  - cache-invalidation
  - reverse-proxies
  - rate-limiting
quiz:
  beginner:
    - question: >-
        What is the difference between `max-age` and `s-maxage` in a
        `Cache-Control` header?
      options:
        - >-
          `s-maxage` applies only to shared caches (such as a CDN edge or
          reverse proxy) and overrides `max-age` there, while browsers still use
          `max-age`
        - There is no difference; they are aliases
        - '`max-age` is measured in milliseconds and `s-maxage` in hours'
        - '`s-maxage` disables HTTPS'
      answer: 0
      explanation: >-
        Using `s-maxage=300, max-age=30` lets the edge cache responses for 5
        minutes (where you can purge it) while browsers only cache for 30
        seconds.
    - question: 'What does `Cache-Control: private` tell a CDN edge server?'
      options:
        - Cache the response for 24 hours across all users
        - >-
          Do not store this response in a shared cache; only the user's browser
          may cache it
        - Encrypt the response body with AES-256
        - Strip all HTTP headers
      answer: 1
      explanation: >-
        Shared edge caches must never store `private` responses because they may
        contain user-specific data.
    - question: What does `stale-while-revalidate=60` enable?
      options:
        - Deleting the cache every 60 milliseconds
        - Blocking all users for 60 seconds during revalidation
        - >-
          Serving an expired cached response immediately while asynchronously
          fetching a fresh copy from the origin in the background
        - Redirecting users to HTTP instead of HTTPS
      answer: 2
      explanation: >-
        Stale-while-revalidate hides origin revalidation latency from users by
        returning the slightly stale entry right away and updating the cache
        asynchronously.
  intermediate:
    - question: >-
        How can a site serve personalized pages quickly while still leveraging
        edge caching?
      options:
        - >-
          Cache the full HTML with `public, max-age=86400` including user
          cookies
        - 'Set `Vary: Cookie` on every endpoint'
        - Disable cookies for all logged-in users
        - >-
          Edge-cache the shared public shell/catalog and fetch small
          user-specific fragments (or assemble via Edge Side Includes / client
          API) separately
      answer: 3
      explanation: >-
        Separating public cacheable content from small private API calls keeps
        90%+ of bytes cached at the edge without leaking private data.
    - question: What does `stale-if-error=3600` protect against?
      options:
        - >-
          Origin outages: if the origin returns 5xx or times out during
          revalidation, the edge serves the stale cached copy for up to 1 hour
        - Browser syntax errors in JavaScript
        - SQL injection attacks
        - Expired TLS certificates
      answer: 0
      explanation: >-
        Stale-if-error acts as an availability fallback, keeping public pages
        online even when the origin database or app tier is down.
    - question: Why is `ETag` + `If-None-Match` useful even when `max-age=0`?
      options:
        - It eliminates DNS lookups
        - >-
          The edge or browser can revalidate cheaply; if content hasn't changed,
          the origin replies `304 Not Modified` with no response body
        - It bypasses TLS
        - It doubles the TTL automatically
      answer: 1
      explanation: >-
        Conditional requests save origin bandwidth and serialization cost when
        data changes infrequently but freshness must be checked on every
        request.
scenario:
  prompt: >
    Your news homepage updates every 2–3 minutes and receives 30,000 req/s
    globally.

    Currently it sends `Cache-Control: no-cache` so users always see fresh
    headlines, forcing all 30,000 req/s to hit the origin cluster.

    Meanwhile, logged-in subscribers see a small "Welcome, Alice" badge in the
    top-right corner, which is why someone originally disabled edge caching.


    How do you redesign caching for this homepage to cut origin load by >95%
    without showing Alice's name to Bob?
  hints:
    - >-
      How can you separate the shared public news feed from the tiny
      personalized badge?
    - 'Look at `s-maxage`, `stale-while-revalidate`, and `stale-if-error`.'
  answer: >
    1. **Split public vs. private data:** Remove the user's name from the
    server-rendered homepage HTML so the HTML is identical for every visitor.
    Fetch the user's profile badge via a small client-side `/api/me` call
    (marked `Cache-Control: private, no-store`) or assemble it at the edge.

    2. **Enable edge caching with short TTL + SWR:** Serve the public homepage
    with `Cache-Control: public, max-age=15, s-maxage=60,
    stale-while-revalidate=120, stale-if-error=1800`.

    3. **Use surrogate keys / tag purging:** Tag the homepage response so
    breaking news publishes can trigger an instant edge purge without waiting 60
    seconds.

    4. **Result:** Edge PoPs absorb >99% of homepage traffic, origin QPS drops
    from 30,000 req/s to a handful of background revalidations, and personalized
    data never enters the shared edge cache.
---

## Beginner

**Edge caching** stores HTTP responses at geographically distributed proxy servers (CDN PoPs or reverse proxies) between the user and your origin servers. By controlling `Cache-Control` headers, you decide *what* can be stored at the edge, *how long* it stays fresh, and *when* stale copies can be served.

**Analogy:** Think of a local newspaper stand receiving bundles of the morning edition. Readers pick up a copy from the corner stand in seconds instead of driving to the printing press across town—as long as the stand doesn't hand out yesterday's paper or someone's private mail.

```mermaid
flowchart TD
  Req["Client Request"] --> Edge["Edge PoP"]
  Edge --> Check{"Fresh in edge cache?"}
  Check -- "Yes" --> Hit["Return cached response"]
  Check -- "Stale + SWR" --> Stale["Return stale now + revalidate async"]
  Check -- "Miss or Private" --> Origin["Fetch from Origin"]
```

### When to cache at the edge
- **Read-heavy public pages and APIs:** Product listings, marketing pages, public feeds, and reference data.
- **High-traffic spikes:** Edge caches absorb viral bursts that would otherwise overwhelm origin databases.

### When NOT to cache at the edge
- **User-specific or sensitive responses:** Account settings, shopping carts, or PII—always mark these `Cache-Control: private, no-store`.
- **State-changing requests:** `POST`, `PUT`, `PATCH`, and `DELETE` requests should pass through to the origin.

## Intermediate

Mastering edge caching means tuning HTTP caching semantics so you get **near-origin freshness** with **edge-level scale and resilience**.

### Trade-offs and failure modes
- **Browser cache vs. edge cache (`max-age` vs. `s-maxage`):** You can purge a CDN edge cache in seconds, but you *cannot* purge a user's browser cache. Setting a short browser `max-age` (e.g., `10s`) and a longer edge `s-maxage` (e.g., `300s`) gives you fast updates when you purge the edge.
- **Revalidation latency spikes:** When a popular object's TTL expires, synchronous revalidation makes the unlucky user wait for the origin. Pairing `s-maxage` with `stale-while-revalidate` serves the cached copy immediately while refreshing in the background.
- **Cookie and header leaks:** Many frameworks attach `Set-Cookie` or `Vary: Cookie` by default. If an edge cache honors `Set-Cookie` or keys on cookies, it can either leak sessions or drop hit rates to near zero.

### Key `Cache-Control` directives

| Directive | Typical use | Effect |
| --- | --- | --- |
| `public, s-maxage=60, max-age=15` | Public dynamic pages | Edge caches 60s; browser caches 15s |
| `stale-while-revalidate=120` | Fast-changing feeds | Serves stale while refreshing in background |
| `stale-if-error=1800` | Resilience fallback | Serves stale up to 30m if origin returns 5xx |
| `private, no-store` | Authenticated user data | Never stored in shared edge or browser disk |

### Common mistakes
- **Confusing `no-cache` with `no-store`:** `no-cache` actually *allows* storing the response, requiring revalidation before reuse; `no-store` forbids storing it anywhere.
- **Caching `5xx` error pages:** Ensure your CDN does not cache `500`/`502`/`503` responses (or only caches them for 1–2 seconds as micro-caching) so transient outages don't linger.
- **Forgetting to strip auth cookies on public routes:** Sending session cookies on static/public paths can accidentally bypass edge caching.
