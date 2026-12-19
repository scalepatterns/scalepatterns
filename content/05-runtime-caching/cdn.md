---
slug: cdn
number: 48
title: CDN
track: runtime-caching
summary: >-
  A CDN serves content from globally distributed edge points, reducing latency,
  bandwidth, and origin load.
prerequisites:
  - caching
related:
  - edge-caching
  - cache-invalidation
  - ddos-protection
quiz:
  beginner:
    - question: What is a Content Delivery Network (CDN)?
      options:
        - A relational database backup tool
        - A programming language for writing backend APIs
        - >-
          A globally distributed network of edge servers (PoPs) that cache and
          deliver content close to users
        - A replacement for TLS encryption
      answer: 2
      explanation: >-
        CDNs place edge Points of Presence (PoPs) near users worldwide so
        requests travel shorter network distances and hit origin servers less
        often.
    - question: >-
        Which two benefits does a CDN provide for static assets like images, JS
        bundles, and video?
      options:
        - Zero need for DNS
        - Automatic SQL query optimization and schema migrations
        - Elimination of all client-side JavaScript
        - Lower user latency and reduced bandwidth/load on the origin server
      answer: 3
      explanation: >-
        Serving cached assets from a nearby PoP cuts round-trip time and shields
        the origin from repetitive traffic.
    - question: How does a CDN typically route a user to the nearest edge location?
      options:
        - Using Anycast IP routing and/or latency-aware DNS
        - By asking the user to pick a city from a dropdown
        - By forwarding every request through the origin server first
        - By storing all files in browser localStorage
      answer: 0
      explanation: >-
        Anycast announces the same IP from many PoPs so BGP routes packets to
        the topologically closest edge, often combined with geo-DNS.
  intermediate:
    - question: What is 'origin shield' (tiered caching) in a CDN architecture?
      options:
        - A firewall that blocks all CDN traffic
        - >-
          An intermediate caching layer between edge PoPs and the origin that
          consolidates cache misses into a single origin fetch
        - A method for encrypting database backups
        - A browser header that disables caching
      answer: 1
      explanation: >-
        Without an origin shield, 100 edge PoPs experiencing a cache miss on the
        same asset all hit the origin simultaneously; a shield collapses those
        misses.
    - question: >-
        Why should you never cache a response containing user-specific private
        data on a shared CDN without careful Vary/Cache-Control headers?
      options:
        - CDNs cannot cache JSON payloads
        - It slows down TLS handshakes
        - >-
          Another user hitting the same edge PoP could receive the first user's
          private response (cache poisoning / data leak)
        - It deletes cookies from the origin database
      answer: 2
      explanation: >-
        Shared CDN caches serve the same cached object to all matching requests;
        personalized responses must use `Cache-Control: private` or `no-store`.
    - question: >-
        How do content-hashed filenames (e.g., `app.8f3a2c.js`) solve CDN cache
        invalidation for static builds?
      options:
        - They disable CDN caching completely
        - They compress JavaScript by 90%
        - They force the CDN to purge all files every 5 seconds
        - >-
          They allow long-lived immutable caching (`max-age=31536000,
          immutable`) because every new version gets a brand-new URL
      answer: 3
      explanation: >-
        When the file content changes, its hash and URL change too, so the HTML
        page references the new URL with zero stale-cache risk.
scenario:
  prompt: >
    Your media site serves 40 TB/day of product images and JS/CSS bundles from
    an origin object store in `us-east-1` behind a CDN.

    During a major product launch, the origin experiences a 15x traffic spike
    and starts returning 503s:

    - Edge cache hit ratio dropped from 96% to 58%.

    - Investigation shows marketing shared links with random `?fbclid=...` and
    `?utm_source=...` tracking query parameters.

    - Each unique query string is treated as a separate CDN cache key, causing
    misses across 80 global PoPs.


    How do you restore the cache hit ratio and protect the origin?
  hints:
    - Why did `?utm_source=...` drop the cache hit ratio?
    - Think about cache key normalization and origin shielding.
  answer: >
    1. **Normalize the CDN cache key:** Configure the CDN to ignore
    marketing/tracking query parameters (`utm_*`, `fbclid`, `gclid`) when
    computing the cache key for static assets and public pages.

    2. **Enable Origin Shield / Request Coalescing:** Place a tiered origin
    shield in front of `us-east-1` and enable request collapsing so simultaneous
    misses for the same asset result in only one origin fetch.

    3. **Verify `Cache-Control` headers:** Serve versioned static assets with
    `Cache-Control: public, max-age=31536000, immutable` so edge PoPs and
    browsers don't revalidate unnecessarily.

    4. **Add stale-while-revalidate / stale-if-error:** Allow the CDN to serve
    slightly stale cached content if the origin ever slows down or returns 5xx.
---

## Beginner

A **Content Delivery Network (CDN)** is a geographically distributed network of proxy servers (Points of Presence, or **PoPs**) that cache and deliver content from locations physically close to end users. Instead of every user in Tokyo or London fetching images from a single origin server in Virginia, the nearby CDN edge serves cached copies in a few milliseconds.

**Analogy:** Instead of shipping every loaf of bread from one central bakery across the country, a chain stocks local neighborhood stores each morning so customers walk a few blocks instead of waiting days for delivery.

```mermaid
flowchart LR
  User["User in Tokyo"] -->|"5 ms"| Edge["CDN Edge PoP in Tokyo"]
  Edge -->|"Cache Hit"| User
  Edge -->|"Cache Miss: 140 ms"| Origin["Origin Server in US-East"]
```

### When to use a CDN
- **Static assets and media:** Images, videos, fonts, CSS, and JavaScript bundles.
- **Public, cacheable API or HTML responses:** Product catalogs, documentation, or news pages that are identical for many users.
- **TLS termination and DDoS absorption:** Offloading SSL handshakes and absorbing volumetric attacks at the network edge.

### When a CDN cannot cache directly
- **Strictly private or uncacheable writes:** `POST`/`PUT`/`DELETE` mutations and personalized account balances must pass through to the origin (though CDNs can still accelerate TCP/TLS setup).

## Intermediate

A CDN sits at the intersection of **networking, caching, and security**. Misconfiguring cache keys or headers can either collapse your cache hit ratio or leak private user data.

### Trade-offs and failure modes
- **Cache key fragmentation:** By default, many CDNs include the full URL query string (and sometimes headers like `Accept-Encoding` or `Cookie`) in the cache key. Unstripped tracking parameters (`?utm_source=...`) turn one popular object into thousands of cache misses.
- **Thundering herd on cold cache / purge:** Purging a popular key across 100+ edge PoPs simultaneously can send 100+ concurrent miss requests to your origin. **Origin Shield** (a mid-tier cache) and **request coalescing** collapse those into a single origin fetch.
- **Private data leakage:** Caching a response that contains `Set-Cookie` or personalized HTML without `Cache-Control: private` or `no-store` can serve User A's page to User B.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Versioned static assets TTL | `max-age=31536000, immutable` | Maximizes edge & browser hit ratio |
| Dynamic public HTML TTL | `s-maxage=60, stale-while-revalidate=300` | Keeps origin load low while refreshing in background |
| Origin Shield | Enabled in origin's region | Collapses multi-PoP cache misses |
| Query string allowlist | Only content-affecting params | Prevents cache-key fragmentation |

### Common mistakes
- **Setting long TTLs on unversioned HTML or JS:** Users get stuck with broken or mismatched JS/CSS bundles after a deploy; always version asset filenames with content hashes.
- **Leaving `Vary: User-Agent` or `Vary: Cookie` enabled:** High-cardinality `Vary` headers destroy cache hit ratios.
- **Assuming CDN shields origin during cache-busting attacks:** Attackers sending random query strings (`?rand=123`) bypass the cache unless you normalize keys and apply edge rate limiting / WAF rules.
