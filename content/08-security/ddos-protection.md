---
slug: ddos-protection
number: 75
title: DDoS Protection
track: security
summary: >-
  DDoS defenses absorb or filter malicious traffic using edge capacity, anycast,
  network controls, and L7 rate limiting.
prerequisites:
  - rate-limiting
related:
  - waf
  - cdn
  - load-balancing
quiz:
  beginner:
    - question: >-
        What is the main difference between a volumetric L3/L4 DDoS attack and
        an L7 (application-layer) DDoS attack?
      options:
        - Volumetric attacks only use HTTPS POST requests
        - L7 attacks only target DNS servers
        - >-
          Volumetric attacks saturate network bandwidth or packet rates (e.g.,
          UDP floods), while L7 attacks send valid-looking HTTP requests to
          exhaust app CPU or database connections
        - There is no difference; both only affect JavaScript
      answer: 2
      explanation: >-
        L3/L4 floods overwhelm pipes and TCP state tables with massive packet
        volume, whereas L7 attacks mimic real users hitting expensive endpoints
        like `/search` or `/login`.
    - question: How does Anycast routing help absorb a DDoS attack?
      options:
        - It encrypts all UDP packets
        - It increases database connection pool size
        - It blocks all traffic from mobile devices
        - >-
          It announces the same IP across many globally distributed edge PoPs so
          attack traffic is spread across dozens of data centers instead of one
          origin
      answer: 3
      explanation: >-
        With BGP Anycast, attackers near each region are routed to the nearest
        edge PoP, dispersing the attack volume across the provider's global
        network.
    - question: >-
        Why can't a single origin web server defend against a 100 Gbps
        volumetric flood by simply adding Nginx rate limiting?
      options:
        - >-
          The server's upstream network link is already saturated before packets
          even reach Nginx
        - Nginx only runs on Windows
        - Nginx cannot read HTTP headers
        - Rate limiting increases bandwidth
      answer: 0
      explanation: >-
        If a 100 Gbps flood hits a 10 Gbps link, the pipe fills upstream of the
        server. Volumetric attacks must be absorbed or scrubbed at the
        ISP/edge/CDN layer.
  intermediate:
    - question: How do SYN cookies protect a server during a TCP SYN flood?
      options:
        - They block all incoming TCP connections
        - >-
          They encode the connection state into the initial TCP sequence number
          so the kernel does not allocate a half-open socket table entry until
          the client completes the 3-way handshake
        - They switch TCP traffic to HTTP/3 QUIC
        - They cache responses in Redis
      answer: 1
      explanation: >-
        SYN floods exhaust the kernel's SYN backlog with spoofed source IPs. SYN
        cookies keep the server stateless until the client echoes the ACK.
    - question: >-
        Why is caching + graceful degradation (shedding expensive features)
        effective against L7 DDoS attacks?
      options:
        - Graceful degradation deletes the database
        - Caching disables TLS
        - >-
          Serving cached responses from the edge CDN costs almost zero origin
          CPU/DB work, absorbing orders of magnitude more requests
        - It forces attackers to solve CAPTCHAs on every TCP packet
      answer: 2
      explanation: >-
        L7 attackers target expensive uncached endpoints (search, checkout,
        SSR). Edge caching, strict rate limits, and load shedding protect the
        origin database.
    - question: >-
        What happens if an attacker discovers your origin server's direct IP
        address behind your DDoS-scrubbing CDN?
      options:
        - The origin server automatically gains Anycast
        - The CDN automatically rotates the origin IP
        - DNSSEC blocks the packets
        - >-
          The attacker can send traffic straight to the origin IP, bypassing all
          CDN Anycast scrubbing, WAF, and edge rate limits
      answer: 3
      explanation: >-
        Origin-IP exposure is a classic failure mode. Always restrict origin
        firewall/security groups to accept traffic only from the CDN/scrubbing
        provider's IP ranges (or use authenticated origin pulls).
scenario:
  prompt: >
    Your e-commerce site is hit by two simultaneous issues during a flash sale:

    1. A 40 Gbps UDP amplification flood targeting your public IP.

    2. A wave of 50,000 req/s HTTP GET requests to `/api/search?q=<random>` from
    thousands of rotating residential proxy IPs, causing PostgreSQL CPU to hit
    100%.

    Design a layered DDoS mitigation plan covering L3/L4, edge/L7, and origin
    protection.
  hints:
    - >-
      Separate how you stop the 40 Gbps pipe saturation from how you stop the
      rotating-IP `/api/search` flood.
    - >-
      Think about origin-IP hiding, Anycast scrubbing, edge caching, and L7 rate
      limits/challenges.
  answer: >
    1. **L3/L4 Volumetric Mitigation:** Place the domain behind an Anycast
    DDoS-scrubbing CDN/provider so the 40 Gbps UDP flood is absorbed and dropped
    at the edge (only ports 80/443 allowed).

    2. **Hide Origin IP:** Lock the origin load balancer's security
    group/firewall to allow inbound traffic *only* from the CDN's published IP
    ranges (and rotate the origin IP if it was already leaked).

    3. **L7 `/api/search` Mitigation:**
       - Cache normalized search queries at the edge (even a 10–30 second TTL + query-string normalization stops cache-busting `?q=<random>` floods from hitting the DB).
       - Apply per-IP / per-ASN / per-JA3-fingerprint rate limiting and progressive challenges (JS challenge / CAPTCHA) for suspicious traffic patterns.
       - Add origin backpressure: timeout expensive search queries, shed non-critical recommendations, and protect PostgreSQL with connection-pool limits.
---

## Beginner

**DDoS (Distributed Denial of Service) protection** defends your availability when attackers flood your infrastructure with massive traffic from many sources (botnets) to exhaust network bandwidth, server sockets, CPU, or database connections.

**Analogy:** Imagine thousands of prank callers jamming a pizza shop's phone lines at once so real customers cannot place orders. You cannot solve it by hiring one faster cashier inside the shop (scaling your database); you need the phone carrier (Anycast edge/CDN) to filter out the prank calls before they ever ring your store's phone.

```mermaid
flowchart TD
  Attackers["Botnet Flood (L3/L4 + L7)"] --> Edge["Anycast Edge / Scrubbing Center"]
  Users["Legitimate Users"] --> Edge
  Edge -- "Drop UDP floods & bad packets" --> Drop1["Dropped at Edge"]
  Edge -- "L7 Rate Limit / Bot Challenge" --> Drop2["Challenged / 429"]
  Edge -- "Clean traffic + Cache Hits" --> Origin["Origin (Firewall locked to Edge IPs)"]
```

### When to use DDoS protection
- **Any public-facing service:** Web apps, APIs, DNS, and gaming/streaming endpoints exposed to the internet.
- **High-profile launches or adversarial targets:** Flash sales, political/financial targets, or services prone to competitor/bot abuse.

### When DDoS protection is not enough
- **Unprotected origin IPs or uncached expensive endpoints:** If attackers know your origin IP or can trigger heavy database work on every unauthenticated request, edge protection alone can still be bypassed or strained.

## Intermediate

Effective DDoS defense is **layered** because no single control stops both L3/L4 bandwidth saturation and low-and-slow L7 resource exhaustion.

### Trade-offs and failure modes
- **Strict edge challenges vs. user/API friction:** Aggressive JS challenges or CAPTCHAs stop headless bots, but break legitimate mobile apps, webhooks, and partner APIs unless you exempt authenticated/signed API traffic or use token-based bot signals.
- **Cache-busting L7 floods:** Attackers append random query parameters (`?cb=982341`) to bypass CDN caching and hit the origin database. Normalize or strip unknown query parameters at the edge and apply short micro-caches (5–30s) on expensive read endpoints.
- **Auto-scaling into a DDoS ("Denial of Wallet"):** Blindly autoscaling origin pods in response to attack traffic burns cloud budget without stopping the flood. Rate-limit and shed load at the edge *before* autoscaling triggers.
- **Origin IP leakage:** Historical DNS records, outbound webhooks, or email headers (`SPF`/SMTP) often leak the real origin IP, letting attackers bypass the CDN entirely.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| L7 IP/ASN rate limit | `50–300 req/10s` per IP (endpoint-dependent) | Throttles bursts without blocking shared NATs |
| Micro-cache TTL | `5–30 seconds` | Absorbs L7 read floods on hot/search endpoints |
| Challenge trigger | Risk score / anomalous ASN / high 4xx rate | Challenges bots without hurting normal users |
| Connection / header timeouts | `5–10 seconds` | Mitigates Slowloris / slow-POST socket exhaustion |

### Common mistakes
- **Leaving the origin IP open to `0.0.0.0/0`:** Attackers scan IPv4 space or historical DNS and hit the origin directly.
- **Rate limiting only by IPv4 address:** Corporate NATs and mobile carriers share IPs across thousands of real users, while attackers rotate IPs; combine IP, ASN, TLS fingerprint, and session/API-key limits.
- **Skipping load shedding at the origin:** Always protect the database with strict timeouts and bounded connection pools.
