---
slug: dns
number: 97
title: DNS
track: performance-networking
summary: >-
  DNS maps names to records through hierarchical recursive resolution and
  TTL-based caching.
prerequisites: []
related:
  - load-balancing
  - failover
  - cdn
  - tcp-vs-udp
quiz:
  beginner:
    - question: What is the primary job of DNS (Domain Name System)?
      options:
        - >-
          Translating human-readable domain names (like api.example.com) into IP
          addresses and service records
        - Encrypting HTTP payloads with TLS
        - Compressing images at a CDN edge
        - Balancing CPU threads inside a single server
      answer: 0
      explanation: >-
        DNS acts as the internet's distributed directory, resolving domain names
        to A/AAAA IP records, CNAME aliases, MX mail servers, and TXT records.
    - question: What does a DNS record's TTL (Time To Live) control?
      options:
        - The maximum size of an HTTP response
        - >-
          How long a recursive resolver or client may cache the record before
          querying again
        - The number of CPU cores on the DNS server
        - How many times TCP retries a lost packet
      answer: 1
      explanation: >-
        TTL (in seconds) tells caches how long a DNS answer remains valid;
        higher TTLs cut lookup latency, while lower TTLs speed up IP changes.
    - question: Which DNS record type maps a hostname to an IPv4 address?
      options:
        - CNAME
        - MX
        - A
        - TXT
      answer: 2
      explanation: >-
        An A record maps a hostname to an IPv4 address, AAAA maps to IPv6, and
        CNAME creates an alias to another hostname.
  intermediate:
    - question: >-
        Why can setting a very high DNS TTL (e.g., 86,400 seconds / 24 hours)
        hurt incident recovery?
      options:
        - It causes browsers to disable HTTPS
        - It doubles the size of every HTTP header
        - It forces all DNS queries to use TCP instead of UDP
        - >-
          During a failover to a new IP, recursive resolvers and clients
          continue sending traffic to the dead IP until their cached TTL expires
      answer: 3
      explanation: >-
        DNS has no push invalidation; if a record has a 24-hour TTL, changing it
        during an outage can take up to 24 hours to propagate.
    - question: >-
        What happens if an authoritative DNS server returns an NXDOMAIN
        (non-existent domain) response?
      options:
        - >-
          Resolvers cache the negative response for the SOA minimum/negative
          TTL, so accidentally deleting a record can outlast fixing it
        - The browser automatically tries `.org` instead of `.com`
        - The client immediately opens a raw UDP socket to port 80
        - Nothing; NXDOMAIN is never cached
      answer: 0
      explanation: >-
        Negative caching (RFC 2308) caches NXDOMAIN responses; a brief DNS
        misconfiguration can keep a domain unreachable until the negative TTL
        expires.
    - question: >-
        Why do some long-lived backend services (e.g., older JVM or Go/Python
        clients) keep hitting an old database IP even after DNS TTL expires?
      options:
        - DNS only works for web browsers
        - >-
          They cache resolved IPs indefinitely in application memory or reuse
          persistent HTTP/DB connections without re-resolving
        - IPv4 addresses never expire in Linux
        - TLS certificates pin the server's MAC address
      answer: 1
      explanation: >-
        Persistent connection pools and JVM/app-level DNS caches ignore
        OS/resolver TTLs unless configured to refresh or cycle connections.
scenario:
  prompt: >
    You need to migrate `api.example.com` from an old load balancer IP
    (`203.0.113.10`) to a new one (`198.51.100.25`) with zero downtime.

    Currently, `api.example.com` has a TTL of `86400` seconds (24 hours), and
    mobile/partner clients connect from around the world.

    One engineer suggests: "Just swap the A record IP at midnight and wait 5
    minutes."


    Explain why swapping the IP with a 24-hour TTL will cause split traffic for
    a day, and write the exact step-by-step DNS migration runbook.
  hints:
    - Remember that DNS caches hold the old record for up to the *previous* TTL.
    - >-
      Think about lowering TTL in advance and keeping both old and new endpoints
      alive during the overlap.
  answer: >
    **Why swapping directly fails:** Any resolver that fetched `api.example.com`
    right before midnight will cache `203.0.113.10` for up to 24 hours—even
    after you lower the TTL or change the IP.


    **Zero-downtime migration runbook:**

    1. **At least 24–48 hours before migration:** Lower the TTL on
    `api.example.com` from `86400` to `60` seconds and wait for the old 24-hour
    TTL to drain across all caches.

    2. **Verify new endpoint:** Confirm `198.51.100.25` serves valid TLS
    certificates and passes health checks for `api.example.com`.

    3. **Switch the A record:** Update `api.example.com` to `198.51.100.25`
    (with `60 s` TTL).

    4. **Drain the old IP:** Keep `203.0.113.10` running and forwarding traffic
    for several hours/days to catch misbehaving clients or ISPs that ignore
    short TTLs.

    5. **Raise TTL back:** Once traffic on the old IP drops to zero,
    decommission it and optionally raise the TTL to `300–3600` seconds.
---

## Beginner

**DNS (Domain Name System)** is the hierarchical naming system that translates human-readable domain names (such as `api.example.com`) into IP addresses (`198.51.100.25`) and other service metadata. Because querying authoritative servers on every packet would be slow, DNS relies heavily on **TTL-based caching** at every hop.

**Analogy:** DNS is like a global phone book with sticky notes. Instead of calling the central directory every time you dial a friend, you write their number on a sticky note with an expiration time (`TTL`). Once the sticky note expires, you look up the number again in case they moved.

```mermaid
flowchart TD
  Client["Client / Stub Resolver"] --> Rec["Recursive Resolver (ISP / 1.1.1.1)"]
  Rec -- "Cache hit?" --> Client
  Rec -- "Cache miss 1" --> Root["Root Nameserver (.)"]
  Root -- "Refer to .com" --> TLD["TLD Nameserver (.com)"]
  TLD -- "Refer to example.com" --> Auth["Authoritative NS (example.com)"]
  Auth -- "A record + TTL" --> Rec
```

### When DNS works seamlessly
- **Global traffic routing:** Geo-DNS and CDN CNAMEs direct users to the nearest healthy edge PoP.
- **Service discovery:** Internal cluster DNS (e.g., CoreDNS) maps service names to pod or VIP addresses.

### When DNS causes surprises
- **Instant failover expectations:** Because clients and ISPs cache records for `TTL` seconds (and some ignore very low TTLs), DNS changes propagate gradually, not instantaneously.

## Intermediate

DNS resolution normally runs over **UDP port 53** for speed (single packet, no handshake), falling back to **TCP port 53** when responses exceed size limits (or for zone transfers) and **DoT/DoH** (DNS over TLS/HTTPS) for encrypted client-to-resolver transport.

### Trade-offs and failure modes
- **Low TTL vs. lookup latency & cost:** A `30–60 s` TTL enables fast failover, but forces resolvers to query authoritative servers far more often, adding tail latency on cache misses and increasing DNS query bills. A `3600+ s` TTL maximizes cache hit rate but slows emergency IP cutovers.
- **Negative caching (`NXDOMAIN`):** Deleting a record or breaking delegation causes resolvers to cache "domain does not exist" for the SOA minimum TTL—meaning outages linger even after you restore the record.
- **Stale connection pools:** Even when DNS updates in 60 seconds, clients using HTTP keep-alive or database connection pools stay pinned to the old IP until connections close or max-age expires.
- **DNSSEC & CNAME chains:** Long CNAME chains (`a -> b -> c -> IP`) multiply resolution hops; a broken DNSSEC signature causes resolvers to return `SERVFAIL` for the entire domain.

### Tunable knobs

| Setting | Typical value | Purpose |
| --- | --- | --- |
| Active/failover A/CNAME TTL | `30–60 s` | Allows rapid health-checked DNS failover |
| Stable static record TTL | `300–3,600 s` | Reduces resolver miss latency and query volume |
| Negative cache (SOA min) | `60–300 s` | Limits blast radius of accidental `NXDOMAIN` |
| Client connection max-age | `1–5 minutes` | Forces long-lived pools to pick up new DNS IPs |

### Common mistakes
- **Lowering TTL *after* an outage starts:** Resolvers already holding the old 24-hour TTL will not see your new 60-second TTL until their old timer expires.
- **Putting a CNAME at the zone apex (`example.com`):** Standard DNS forbids CNAMEs alongside SOA/NS records at the root domain; use `ALIAS`/`ANAME` flattening or `A`/`AAAA` records instead.
- **Running a single authoritative DNS provider:** A single DNS provider outage takes down your entire domain even if every backend server is healthy.

## Worked Example

Running `dig +trace api.example.com` bypasses recursive caches and walks the full delegation hierarchy from the root servers down to the authoritative answer:

```text
$ dig +trace +nodnssec api.example.com

; <<>> DiG 9.18.24 <<>> +trace +nodnssec api.example.com
.                       518400  IN  NS  a.root-servers.net.
.                       518400  IN  NS  b.root-servers.net.
;; Received 239 bytes from 192.168.1.1#53(192.168.1.1) in 4 ms

com.                    172800  IN  NS  a.gtld-servers.net.
com.                    172800  IN  NS  b.gtld-servers.net.
;; Received 498 bytes from 198.41.0.4#53(a.root-servers.net) in 18 ms

example.com.            172800  IN  NS  ns1.example-dns.net.
example.com.            172800  IN  NS  ns2.example-dns.net.
;; Received 164 bytes from 192.5.6.30#53(a.gtld-servers.net) in 22 ms

api.example.com.        60      IN  CNAME edge.cdn-provider.net.
edge.cdn-provider.net.  300     IN  A     198.51.100.25
;; Received 112 bytes from 198.51.100.53#53(ns1.example-dns.net) in 11 ms
```

**Reading the trace step by step:**
1. **Root referral (`4 ms` + `18 ms`):** Your local stub asks `a.root-servers.net`, which does not know `api.example.com`—it delegates `.com` to `a.gtld-servers.net`.
2. **TLD referral (`22 ms`):** `a.gtld-servers.net` delegates `example.com` to its authoritative nameservers (`ns1.example-dns.net`).
3. **Authoritative answer (`11 ms`):** `ns1.example-dns.net` returns a `CNAME` to `edge.cdn-provider.net` with a `60 s` TTL, which resolves to IPv4 `198.51.100.25` with a `300 s` TTL.
4. **Total cold resolution:** `4 + 18 + 22 + 11 = 55 ms` on a completely cold cache; for the next `60 s`, the recursive resolver serves `198.51.100.25` from memory in `< 2 ms`.
