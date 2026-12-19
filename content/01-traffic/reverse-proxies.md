---
slug: reverse-proxies
number: 4
title: Reverse Proxies
track: traffic
summary: >-
  A reverse proxy sits in front of upstream services to terminate TLS, route
  requests, cache responses, and enforce controls.
prerequisites: []
related:
  - load-balancing
  - api-gateways
  - tls
quiz:
  beginner:
    - question: What is the key difference between a forward proxy and a reverse proxy?
      options:
        - A forward proxy terminates TLS for backend databases
        - 'A reverse proxy only works with FTP, never HTTP'
        - >-
          A forward proxy acts on behalf of clients reaching the internet; a
          reverse proxy sits in front of servers handling incoming client
          requests
        - There is no difference; the terms are interchangeable
      answer: 2
      explanation: >-
        Forward proxies hide or govern outbound client traffic, while reverse
        proxies sit in front of backend servers to protect, route, and
        accelerate inbound traffic.
    - question: Which task is commonly offloaded to a reverse proxy like Nginx or Envoy?
      options:
        - Running database schema migrations
        - Managing Kubernetes etcd consensus
        - Compiling TypeScript on every request
        - >-
          Terminating TLS, compressing responses, and serving cached static
          assets
      answer: 3
      explanation: >-
        Offloading TLS handshakes, gzip/brotli compression, and static caching
        keeps application servers focused on business logic.
    - question: >-
        Why do reverse proxies buffer slow client responses before forwarding
        them?
      options:
        - >-
          To free up expensive application worker threads quickly instead of
          waiting on slow mobile networks
        - To intentionally double request latency
        - To bypass DNS resolution
        - To disable HTTP keep-alive
      answer: 0
      explanation: >-
        Response buffering lets the app server finish and release its worker in
        milliseconds while the reverse proxy trickles bytes to a slow client.
  intermediate:
    - question: >-
        Which HTTP header must a reverse proxy set so upstream services know the
        original client's IP address?
      options:
        - Accept-Encoding
        - X-Forwarded-For (or Forwarded)
        - Cache-Control
        - Content-Security-Policy
      answer: 1
      explanation: >-
        Because the TCP connection to the upstream originates from the proxy's
        IP, the proxy appends the client IP to X-Forwarded-For or the standard
        Forwarded header.
    - question: >-
        What security risk arises if a backend trusts X-Forwarded-For from any
        caller without stripping or overwriting it at the edge?
      options:
        - TLS certificates expire faster
        - Static files cannot be compressed
        - >-
          Clients can spoof arbitrary IP addresses to bypass IP allowlists or
          rate limits
        - HTTP/2 multiplexing stops working
      answer: 2
      explanation: >-
        An attacker can send a forged X-Forwarded-For header; the edge proxy
        must overwrite or only append while the backend trusts only the
        rightmost hop added by a known proxy.
    - question: >-
        What causes intermittent 502 Bad Gateway errors between a reverse proxy
        and an upstream application?
      options:
        - The client uses HTTP/3
        - The reverse proxy has too much RAM
        - Brotli compression is enabled
        - >-
          The upstream closes an idle keep-alive connection right as the proxy
          reuses it
      answer: 3
      explanation: >-
        A keep-alive race condition occurs when the upstream's idle timeout is
        shorter than the proxy's, leaving the proxy sending a request over a
        half-closed socket.
scenario:
  prompt: >
    Your Node.js API sits behind an Nginx reverse proxy.

    You added IP-based rate limiting inside the Node.js app using
    `req.headers["x-forwarded-for"]`, and you also notice sporadic `502 Bad
    Gateway` errors during low traffic.

    Nginx's upstream keepalive timeout is 65 seconds, while Node.js's default
    `keepAliveTimeout` is 5 seconds.


    Identify both issues and explain how to fix them.
  hints:
    - What happens when a client sends their own X-Forwarded-For header?
    - Compare Nginx's 65s keepalive timeout with Node.js's 5s timeout.
  answer: >
    - **Header spoofing:** Trusting the raw `X-Forwarded-For` header lets
    attackers forge any IP address unless Nginx overwrites it or the app only
    trusts the hop added by Nginx (`trust proxy` configured to the proxy
    subnet).

    - **Keep-alive race (`502 Bad Gateway`):** Node.js closes idle connections
    after 5 seconds, while Nginx tries to reuse them for up to 65 seconds,
    hitting a closed socket mid-request.


    **What to change**

    1. **Set Node.js `keepAliveTimeout` higher than Nginx's** (e.g., 75 s in
    Node vs. 65 s in Nginx) so the proxy always closes idle connections first.

    2. **Configure `X-Forwarded-For` / `X-Real-IP` safely** at the trusted edge
    proxy (stripping untrusted client values or enforcing rate limits at Nginx
    itself).
---

## Beginner

A **reverse proxy** is an intermediary server placed in front of one or more backend applications. Clients connect to the reverse proxy thinking it is the origin server; the proxy inspects the request, handles cross-cutting network tasks, and forwards the request to an internal upstream service.

**Analogy:** A corporate receptionist who greets visitors at the lobby, checks their badges, answers common questions from a binder, and routes everyone else to the right internal department.

```mermaid
flowchart LR
  Client["Client (HTTPS)"] --> RP["Reverse Proxy (TLS + Cache)"]
  RP -- "HTTP /api" --> API["API Service"]
  RP -- "HTTP /static" --> Static["Static Bucket"]
```

### When to use a reverse proxy
- **TLS termination and security:** Centralize certificate management, enforce modern TLS ciphers, and hide internal server topology.
- **Performance offloading:** Compress responses (`gzip`/`brotli`), cache static or cacheable responses, and buffer slow client connections so app workers stay free.
- **Path and host routing:** Serve `/app` from one service and `/api` from another under a single domain without CORS issues.

### When a reverse proxy is overkill
- **Pure L4 pass-through:** If you only need raw TCP forwarding without inspecting HTTP, an L4 load balancer is simpler and faster.

## Intermediate

Reverse proxies (such as Nginx, Envoy, HAProxy, or Caddy) sit on the critical path of every request, so subtle header, timeout, and buffering settings directly affect correctness and reliability.

### Trade-offs and failure modes
- **Buffering vs. streaming:** Request/response buffering shields app workers from slow clients, but **breaks streaming** (SSE, large file downloads, or LLM token streams) unless explicitly disabled per route (`proxy_buffering off`).
- **Keep-alive timeout mismatch:** If the upstream server's idle timeout is shorter than the proxy's, the proxy will occasionally send a request on a socket the upstream just closed, producing `502 Bad Gateway`. Always set `upstream_keepalive_timeout > proxy_keepalive_timeout`.
- **Header trust boundaries:** Proxies add `X-Forwarded-For`, `X-Forwarded-Proto`, and `Host`. If an app trusts client-supplied `X-Forwarded-For` without validating the immediate peer IP, attackers can spoof their IP.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Upstream `keepalive_timeout` | `> proxy timeout` (e.g., `75 s` vs `60 s`) | Prevents `502` races on reused sockets |
| `proxy_connect_timeout` | `1–3 s` | Fails fast if an upstream pod is unreachable |
| `proxy_read_timeout` | `15–60 s` | Bounds how long proxy waits for upstream response |
| `client_max_body_size` | `1–50 MB` | Rejects oversized uploads before hitting app memory |

### Common mistakes
- **Forgetting to disable buffering on SSE/streaming routes:** Clients receive nothing until the entire response finishes or times out.
- **Not forwarding `Host` or `X-Forwarded-Proto`:** Backend apps generate `http://` redirect URLs instead of `https://`, causing redirect loops.
- **Infinite proxy loops:** Misconfigured rewrite rules that route back to the proxy's own public hostname.

## Worked Example

```nginx
upstream app_backend {
    server app:3000;
    keepalive 64;
}

server {
    listen 443 ssl;

    # Trust only the edge load balancer CIDR before reading X-Forwarded-For
    set_real_ip_from 10.0.0.0/16;
    real_ip_header X-Forwarded-For;
    real_ip_recursive on;

    location /api/stream {
        proxy_pass http://app_backend;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;       # Required for SSE / LLM token streaming
        proxy_read_timeout 60s;
    }
}
```

Ensure the upstream Node/Go server sets `keepAliveTimeout > 65s` (e.g., `75s`) so it never closes an idle pooled socket right as Nginx reuses it.
