---
slug: encryption-in-transit
number: 73
title: Encryption in Transit
track: security
summary: >-
  Encryption in transit protects data between clients and services against
  interception and tampering, typically with TLS.
prerequisites:
  - tls
related:
  - encryption-at-rest
  - waf
  - secrets-management
quiz:
  beginner:
    - question: What does encryption in transit protect against?
      options:
        - Stolen hard drives in a data center
        - SQL injection in stored procedures
        - >-
          Eavesdropping and man-in-the-middle tampering while data travels over
          networks (Wi-Fi, ISPs, internal VPCs)
        - Memory leaks in garbage-collected languages
      answer: 2
      explanation: >-
        Encryption in transit (TLS) wraps network traffic so intermediaries on
        public or private networks cannot read or alter payloads.
    - question: What is the purpose of the HTTP Strict-Transport-Security (HSTS) header?
      options:
        - It compresses JSON responses with Brotli
        - It stores session cookies in localStorage
        - It disables TLS 1.3
        - >-
          It instructs browsers to only connect to the domain over HTTPS and
          never fall back to plaintext HTTP
      answer: 3
      explanation: >-
        HSTS prevents SSL-stripping downgrade attacks by telling browsers to
        automatically upgrade any `http://` link or typed URL to `https://` for
        `max-age` seconds.
    - question: Why should TLS 1.0 and TLS 1.1 be disabled on modern servers?
      options:
        - >-
          They have known cryptographic weaknesses and lack modern AEAD cipher
          suites
        - They only work on IPv6
        - They block HTTP GET requests
        - They require 4096-bit RSA keys
      answer: 0
      explanation: >-
        TLS 1.0 and 1.1 are deprecated by RFC 8996 due to vulnerabilities
        (BEAST, POODLE, weak CBC/RC4 ciphers). Modern services should require
        TLS 1.2+ and prefer TLS 1.3.
  intermediate:
    - question: 'What is an SSL-stripping attack, and how does HSTS preload stop it?'
      options:
        - An attacker steals the server's private key from DNS
        - >-
          An attacker intercepts the very first plaintext `http://` request
          before the server can redirect to HTTPS; HSTS preload bakes the domain
          into the browser's built-in HTTPS-only list
        - An attacker floods port 443 with SYN packets
        - An attacker injects SQL into the TLS SNI header
      answer: 1
      explanation: >-
        Without HSTS preload, a user's very first visit to `http://example.com`
        on hostile Wi-Fi can be intercepted before the HSTS header is ever
        received.
    - question: >-
        Why should internal service-to-service traffic (e.g., API Gateway to
        Payments Service) also use encryption in transit?
      options:
        - Browsers connect directly to internal databases
        - Internal networks cannot route TCP packets without TLS
        - >-
          Inside a shared VPC or Kubernetes node network, a compromised neighbor
          pod or misconfigured tap can sniff plaintext traffic
        - TLS disables connection pooling
      answer: 2
      explanation: >-
        Perimeter-only TLS assumes the internal network is trustworthy;
        zero-trust architectures encrypt east-west traffic too so lateral
        movement cannot sniff credentials or PII.
    - question: >-
        What is the risk of enabling HTTP-to-HTTPS 301 redirects for an API
        endpoint without rejecting plaintext API clients?
      options:
        - It disables HSTS
        - 301 redirects break DNS resolution
        - HTTPS servers cannot return 301
        - >-
          API clients may send `Authorization` headers or API keys in plaintext
          on the initial HTTP request before following the redirect
      answer: 3
      explanation: >-
        Browsers upgrade via HSTS, but automated API clients (`curl`, SDKs)
        often send credentials on the first unencrypted `http://` hop. APIs
        should reject plaintext HTTP with `403`/`426` rather than silently
        redirecting.
scenario:
  prompt: >
    Users report a "Not Secure" warning when typing `app.example.com` on
    coffee-shop Wi-Fi, and your security scanner flags two issues:

    1. The edge load balancer still accepts TLS 1.0 and CBC cipher suites.

    2. After terminating TLS at the edge, traffic to the backend `auth-service`
    travels over plaintext HTTP across a multi-tenant cloud VPC.

    Outline the configuration changes needed to harden encryption in transit
    end-to-end.
  hints:
    - >-
      Address first-visit plaintext HTTP (HSTS + preload), protocol/cipher
      hardening, and east-west re-encryption.
    - Consider how APIs vs. browsers behave on plaintext HTTP.
  answer: >
    1. **Enforce HSTS:** Add `Strict-Transport-Security: max-age=31536000;
    includeSubDomains; preload` on all HTTPS responses, redirect browser
    `http://` requests to `https://`, and reject plaintext `http://` calls on
    API endpoints with `403` so clients do not leak Bearer tokens.

    2. **Harden TLS protocols & ciphers:** Disable TLS 1.0/1.1 and weak
    CBC/RC4/3DES suites; allow only `TLSv1.2` (with ECDHE + AES-GCM/ChaCha20)
    and `TLSv1.3`.

    3. **Encrypt east-west traffic:** Enable TLS/mTLS between the edge load
    balancer and `auth-service` (and between internal services), using private
    CA certificates or a service mesh so VPC neighbors cannot sniff credentials.

    4. **Audit non-HTTP links:** Verify database (`sslmode=verify-full`), Redis
    (`rediss://`), and Kafka connections also enforce TLS with certificate
    verification.
---

## Beginner

**Encryption in transit** protects data while it moves across networks—between a user's browser and your edge, between microservices inside a data center, and between your application and its database or cache. Without it, anyone on the same Wi-Fi network, ISP path, or compromised network switch can read or modify the traffic.

**Analogy:** Sending a letter in a locked armored truck instead of writing your bank PIN on a postcard. Even if someone watches the road, they cannot read or alter what is inside.

```mermaid
flowchart LR
  Browser["Browser (HSTS enforced)"] -- "HTTPS (TLS 1.3)" --> Edge["Edge Load Balancer"]
  Edge -- "mTLS (TLS 1.3)" --> App["API Service"]
  App -- "TLS (sslmode=verify-full)" --> DB["PostgreSQL / Redis"]
```

### When to use encryption in transit
- **Every external connection:** Web apps, mobile APIs, webhooks, and third-party integrations.
- **Every internal hop:** Service-to-service RPCs, database connections, message brokers, and cache clusters.

### When plaintext might appear (and how to handle it)
- **Localhost loopback inside a single pod:** Sidecar-to-app communication over `127.0.0.1` inside the same network namespace is often plaintext because the kernel loopback never leaves the host.

## Intermediate

Securing traffic in transit requires more than just turning on HTTPS—you must also eliminate **downgrade paths**, **weak ciphers**, and **unencrypted internal hops**.

### Trade-offs and failure modes
- **TLS 1.3 vs. legacy client compatibility:** TLS 1.3 cuts handshake latency from 2-RTT to 1-RTT and removes all legacy weak ciphers. Keeping TLS 1.2 enabled with strict AEAD ciphers supports older enterprise clients without sacrificing forward secrecy.
- **Redirecting HTTP vs. rejecting HTTP:** Browsers benefit from `301` HTTP-to-HTTPS redirects paired with HSTS. Programmatic API clients, however, may transmit `Authorization: Bearer ...` on the initial plaintext request if you redirect instead of failing closed (`403`/`426`).
- **Database TLS without verification (`sslmode=require` vs. `verify-full`):** In PostgreSQL and similar drivers, `require` encrypts the stream but does *not* verify the server certificate hostname, leaving the connection open to active MITM attacks. Always use `verify-full`.
- **HSTS lock-in:** Once `includeSubDomains` and `preload` are set with a 1-year `max-age`, every subdomain must support HTTPS or browsers will refuse to connect. Test with a short `max-age` (e.g., `300`) before scaling up to `31536000`.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Allowed TLS versions | `TLS 1.2, TLS 1.3` | Eliminates SSLv3 and TLS 1.0/1.1 |
| HSTS `max-age` | `300` (rollout) -> `31536000` (prod) | Forces browsers to use HTTPS exclusively |
| DB TLS mode | `verify-full` | Enforces encryption plus CA and hostname verification |
| OCSP stapling | Enabled | Lets clients check cert revocation without extra DNS/HTTP lookups |

### Common mistakes
- **Terminating TLS at the CDN/LB and leaving backend + DB connections unencrypted:** East-west sniffing and cloud-provider metadata/VPC misconfigurations remain a real risk.
- **Forgetting `includeSubDomains` on HSTS:** Leaves `staging.example.com` or cookie-sharing sibling subdomains vulnerable to cookie injection over HTTP.
- **Disabling cert verification in staging/prod SDKs:** `NODE_TLS_REJECT_UNAUTHORIZED=0` silently disables authentication for the entire process.

## Worked Example

An Nginx edge configuration enforcing TLS 1.3/1.2 AEAD ciphers, HSTS, OCSP stapling, and re-encrypted upstream traffic:

```nginx
server {
    listen 443 ssl http2;
    server_name app.example.com;

    ssl_certificate     /etc/letsencrypt/live/app.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.example.com/privkey.pem;

    # Modern protocols and AEAD-only ciphers (TLS 1.3 + strong TLS 1.2)
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;
    ssl_prefer_server_ciphers off;

    # Enforce HTTPS in browsers for 1 year across all subdomains
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;

    # Re-encrypt traffic to the internal upstream with CA verification
    location / {
        proxy_pass https://auth-service.internal:8443;
        proxy_ssl_trusted_certificate /etc/certs/internal-ca.crt;
        proxy_ssl_verify on;
        proxy_ssl_verify_depth 2;
    }
}
```

And for database clients (e.g., PostgreSQL connection string), always verify both the CA and hostname:

```text
postgresql://app_user@db.internal:5432/orders?sslmode=verify-full&sslrootcert=/etc/certs/db-ca.crt
```
