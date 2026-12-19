---
slug: tls
number: 71
title: TLS
track: security
summary: >-
  TLS authenticates the server and encrypts traffic in transit; mutual TLS also
  authenticates clients.
prerequisites: []
related:
  - encryption-in-transit
  - secrets-management
  - iam
quiz:
  beginner:
    - question: What are the three core guarantees provided by standard TLS?
      options:
        - 'Compression, caching, and load balancing'
        - 'SQL injection prevention, XSS encoding, and DDoS scrubbing'
        - >-
          Confidentiality (encryption), integrity (tamper detection), and server
          authentication
        - 'Password hashing, disk encryption, and DNSSEC'
      answer: 2
      explanation: >-
        TLS encrypts data in transit, detects any modification with
        authenticated encryption (AEAD), and proves the server's identity via an
        X.509 certificate chain.
    - question: How does mutual TLS (mTLS) differ from standard server-only TLS?
      options:
        - mTLS disables encryption to double throughput
        - mTLS replaces TCP with UDP
        - mTLS only works for static HTML files
        - >-
          In mTLS, both the server AND the client present and verify X.509
          certificates during the handshake
      answer: 3
      explanation: >-
        Standard TLS authenticates only the server; mTLS requires the client to
        present a valid certificate signed by a trusted CA, ideal for
        service-to-service identity.
    - question: What happens if a server's TLS certificate expires in production?
      options:
        - >-
          Compliant clients and browsers reject the connection with a
          certificate-expired error, causing an outage
        - Clients automatically renew it
        - Traffic silently falls back to HTTP
        - TLS switches to self-signed mode automatically
      answer: 0
      explanation: >-
        An expired certificate fails chain validation, causing browsers and HTTP
        clients to abort the connection.
  intermediate:
    - question: >-
        Why does TLS 1.3 remove static RSA key exchange in favor of ephemeral
        Diffie-Hellman (ECDHE)?
      options:
        - ECDHE does not require a server certificate
        - >-
          Static RSA lacks Perfect Forward Secrecy (PFS): if the server's
          private key is later stolen, recorded past traffic can be decrypted
        - Static RSA cannot encrypt JSON payloads
        - ECDHE eliminates the TCP handshake
      answer: 1
      explanation: >-
        ECDHE generates fresh ephemeral session keys per handshake and discards
        them afterward, so compromising the server's long-term private key does
        not compromise past sessions.
    - question: >-
        What is the main operational risk of terminating TLS only at the edge
        load balancer and sending plaintext HTTP inside the VPC?
      options:
        - The load balancer cannot use health checks
        - TLS 1.3 does not support reverse proxies
        - >-
          Any compromised host, sidecar, or misrouted packet inside the VPC can
          sniff or tamper with internal traffic
        - HTTP/2 stops working on localhost
      answer: 2
      explanation: >-
        Zero-trust architectures re-encrypt (or use mTLS) between internal
        services so a single compromised pod cannot eavesdrop on plaintext
        east-west traffic.
    - question: >-
        Why do many production outages occur when rotating a private CA for
        mTLS?
      options:
        - TCP ports must be changed during CA rotation
        - OpenSSL cannot read PEM files larger than 1 KB
        - mTLS certificates cannot have Subject Alternative Names (SANs)
        - >-
          Clients or servers only trust the new CA, rejecting certificates
          signed by the old CA before all workloads have reloaded
      answer: 3
      explanation: >-
        Like JWT rotation, CA rotation requires a trust-bundle overlap:
        distribute both old and new CA certificates to verifiers before issuing
        leaf certificates from the new CA.
scenario:
  prompt: >
    Your internal `billing-api` currently listens on plain HTTP inside a
    Kubernetes cluster behind an ingress controller. A compliance audit requires
    service-to-service authentication and encryption between `checkout-service`
    and `billing-api`, and last year an expired ingress certificate caused a
    45-minute outage.

    Design an mTLS + automated certificate lifecycle setup to satisfy the audit
    and prevent expiry outages.
  hints:
    - >-
      Think about how `billing-api` verifies that the caller is specifically
      `checkout-service` (SAN/SPIFFE ID).
    - >-
      Consider automated issuance and renewal (ACME, cert-manager, or a service
      mesh CA).
  answer: >
    1. **Enable mTLS between services:** Configure `billing-api` (directly or
    via a service mesh sidecar) to require client certificates
    (`ssl_verify_client on`) signed by an internal private CA, and validate the
    client certificate's SAN/SPIFFE URI (e.g.,
    `spiffe://prod.cluster/ns/checkout/sa/checkout-service`) rather than
    trusting any cert from the CA.

    2. **Automate issuance & rotation:** Use `cert-manager` (or mesh CA / Vault
    PKI) to issue short-lived leaf certificates (e.g., 24-hour to 7-day TTL) and
    renew them automatically at ~2/3 of their lifetime, plus ACME for public
    ingress certs.

    3. **Alerting on expiry:** Export certificate `notAfter` timestamps as
    Prometheus metrics and alert at 14 days and 3 days remaining (for long-lived
    certs) or if renewal fails for >1 hour (for short-lived certs).

    4. **Zero-downtime CA rotation:** Publish a trust bundle containing both old
    and new root/intermediate CAs before switching leaf issuance.
---

## Beginner

**Transport Layer Security (TLS)** is the cryptographic protocol that secures network communication. Standard TLS guarantees three things: **confidentiality** (nobody on the wire can read the data), **integrity** (nobody can alter it undetected), and **server authentication** (the client knows it is talking to the real `api.example.com`). **Mutual TLS (mTLS)** extends this so the server also verifies the client's certificate.

**Analogy:** Standard TLS is like checking a bank teller's official ID badge and then speaking through a soundproof tube. Mutual TLS is when the bank teller also checks *your* ID badge before handing over sensitive account records.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server

  C->>S: ClientHello (TLS 1.3, supported ciphers, key share)
  S-->>C: ServerHello (key share) + Server Certificate + CertVerify
  Note over C: Verify Server Cert against trusted CA
  S-->>C: CertificateRequest (mTLS only)
  C->>S: Client Certificate + CertVerify (mTLS only)
  Note over S: Verify Client Cert + SAN/Identity
  C->>S: Encrypted Application Data (AEAD)
```

### When to use TLS and mTLS
- **Public traffic:** Always use TLS 1.2+ (prefer TLS 1.3) for every external HTTP, gRPC, or WebSocket endpoint.
- **Internal service-to-service traffic:** Use mTLS when you need cryptographic workload identity and defense-in-depth inside a cluster or VPC.

### When not to terminate-and-forget
- **High-sensitivity workloads:** Do not leave east-west traffic unencrypted inside a shared network; re-encrypt or use mTLS between services.

## Intermediate

TLS introduces a small handshake latency (1-RTT in TLS 1.3, 0-RTT with resumption) and CPU overhead for asymmetric signatures during handshakes, while symmetric bulk encryption (`AES-GCM`, `ChaCha20-Poly1305`) is hardware-accelerated and negligible on modern CPUs.

### Trade-offs and failure modes
- **TLS termination at LB vs. end-to-end TLS/mTLS:** Terminating at the load balancer lets the LB inspect HTTP headers and cache responses, but leaves backend hops exposed unless traffic is re-encrypted.
- **Certificate expiry outages:** Manual certificate renewals inevitably fail on a weekend. Automate issuance (ACME for public certs, Vault/cert-manager/mesh CA for internal certs) and alert on `notAfter`.
- **Over-broad client CA trust in mTLS:** If `billing-api` only checks that a client cert was signed by the company CA, *any* internal service can call `billing-api`. Always authorize the specific identity in the certificate's SAN (`DNS` or `URI` SPIFFE ID).
- **0-RTT replay risk:** TLS 1.3 0-RTT early data saves a round trip but is replayable; never enable 0-RTT for non-idempotent endpoints.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Minimum TLS version | `TLS 1.2` (prefer `TLS 1.3`) | Blocks vulnerable legacy protocols (SSLv3, TLS 1.0/1.1) |
| Public cert TTL | `90 days` (ACME automated) | Balances automation cadence with revocation window |
| Internal mTLS cert TTL | `24 hours – 7 days` | Reduces need for complex CRL/OCSP revocation checks |
| Session resumption | Enabled (rotated ticket keys) | Cuts handshake RTT and CPU on repeat connections |

### Common mistakes
- **Skipping hostname/SAN verification:** Disabling certificate verification (`verify=False` or `InsecureSkipVerify: true`) in production silently turns TLS into unauthenticated encryption vulnerable to MITM attacks.
- **Using Common Name (CN) instead of SAN:** Modern clients ignore CN and require Subject Alternative Names (`subjectAltName`).
- **Forgetting intermediate certificates:** Omitting the intermediate chain breaks validation on clients that do not fetch AIA extensions.

## Worked Example

An Nginx reverse-proxy configuration enforcing TLS 1.3/1.2 and mTLS for an internal API, followed by `openssl` verification:

```nginx
server {
    listen 8443 ssl http2;
    server_name billing.internal;

    # Server identity
    ssl_certificate     /etc/certs/billing/tls.crt;
    ssl_certificate_key /etc/certs/billing/tls.key;

    # Mutual TLS: require and verify client certificate against internal CA
    ssl_client_certificate /etc/certs/ca/internal-ca-bundle.crt;
    ssl_verify_client      on;
    ssl_verify_depth       2;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;

    location / {
        # Authorize specific client identity (SAN/DN), not just any cert from the CA
        if ($ssl_client_s_dn !~ "CN=checkout-service") {
            return 403;
        }
        proxy_pass http://127.0.0.1:8080;
    }
}
```

Verify the mTLS handshake, certificate chain, and expiry date from the command line:

```bash
# Test mTLS connection presenting client cert + key and verifying against internal CA
openssl s_client -connect billing.internal:8443 \
  -CAfile /etc/certs/ca/internal-ca-bundle.crt \
  -cert /etc/certs/checkout/tls.crt \
  -key /etc/certs/checkout/tls.key \
  -tls1_3

# Inspect certificate expiry and Subject Alternative Names
openssl x509 -in /etc/certs/billing/tls.crt -noout -dates -ext subjectAltName
```
