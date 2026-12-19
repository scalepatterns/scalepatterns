---
slug: trust-boundaries
number: 322
title: Trust Boundaries
track: security-engineering
summary: >-
  Interfaces where data or requests cross between different trust levels,
  requiring explicit authentication, authorization, and validation.
prerequisites:
  - threat-modeling
related:
  - zero-trust
  - network-segmentation
  - authentication-vs-authorization
quiz:
  beginner:
    - question: What defines a trust boundary in a software architecture?
      options:
        - A physical wall around a data center
        - >-
          Any point where data or requests cross between components with
          different security assumptions or levels of trust
        - A line of code inside a pure math function
        - Only the boundary between a browser and a CDN
      answer: 1
      explanation: >-
        A trust boundary exists wherever execution or data moves from a
        less-trusted or differently-scoped context into another (e.g., internet
        to API gateway, or app pod to database).
    - question: >-
        Why is it dangerous to trust traffic simply because it originates inside
        a corporate VPN or Kubernetes cluster?
      options:
        - Internal traffic is always slower than external traffic
        - >-
          A trusted network location does not prove a trusted identity; a single
          compromised pod or laptop can send malicious internal requests
        - Kubernetes automatically encrypts all JSON payloads
        - Internal IPs cannot be logged
      answer: 1
      explanation: >-
        Assuming internal traffic is safe enables lateral movement when any
        internal workload or endpoint is compromised.
    - question: What must happen whenever a request crosses a trust boundary?
      options:
        - Skip validation to reduce latency
        - >-
          Enforce appropriate authentication, authorization, input validation,
          and monitoring
        - Downgrade TLS to plaintext HTTP
        - Share one global admin token across all services
      answer: 1
      explanation: >-
        Every boundary crossing requires explicit verification of who is
        calling, what they are allowed to do, and whether the input is valid.
  intermediate:
    - question: >-
        In the flow Internet -> API Gateway -> Backend Service -> Database,
        where do trust boundaries exist?
      options:
        - Only between Internet and API Gateway
        - Only between Backend Service and Database
        - >-
          At every transition where privilege, identity, or validation
          assumptions change
        - Nowhere if all components run in the same AWS account
      answer: 2
      explanation: >-
        Each hop changes security context: external client to edge, edge to
        internal microservice, and microservice to data store.
    - question: >-
        How should a backend microservice authenticate requests coming from an
        internal API Gateway?
      options:
        - Trust any request with an `X-Forwarded-For` header
        - >-
          Verify cryptographic workload identity (such as mTLS) and signed
          caller/user tokens rather than trusting network source IP alone
        - Allow all traffic on port 8080 from 10.0.0.0/8
        - Pass the user's plaintext password in a query parameter
      answer: 1
      explanation: >-
        Network-only trust can be bypassed via SSRF or compromised sibling pods;
        mTLS plus signed JWT/claims preserve identity across boundaries.
    - question: >-
        In an AI agent system, why does retrieved RAG context or tool output
        cross a trust boundary?
      options:
        - Because LLMs cannot read JSON
        - >-
          Because external documents may contain untrusted instructions (prompt
          injection) that must not be treated as system-level commands
        - Because vector databases use UDP
        - Because embeddings are stored in Base64
      answer: 1
      explanation: >-
        Retrieved documents come from untrusted or differently-permissioned
        sources, so feeding them directly into privileged tool execution
        violates trust boundaries.
scenario:
  prompt: >
    Your architecture routes traffic from the Internet -> API Gateway -> Order
    Service -> Payment Service -> Postgres Database. Currently, the Order
    Service and Payment Service trust a plain `X-User-Id` HTTP header set by
    the API Gateway and accept any traffic inside the `10.0.0.0/8` VPC.

    Identify the trust-boundary flaws and explain how to harden each crossing.
  hints:
    - >-
      Consider what happens if an attacker exploits SSRF in another pod or
      compromises a low-privilege container in the same VPC to spoof `X-User-Id`.
  answer: >
    1. **Flaw:** Trusting `X-User-Id` based solely on VPC membership (`10.0.0.0/8`)
    means any compromised pod or SSRF bug inside the cluster can forge
    `X-User-Id` and call the Payment Service directly.

    2. **Edge Boundary (Internet -> API Gateway):** Terminate TLS, apply WAF/rate
    limiting, validate JWT/session tokens, and strip any client-supplied
    internal identity headers.

    3. **Service-to-Service Boundary (Gateway -> Order -> Payment):** Enforce
    mTLS (via service mesh/SPIFFE) so services verify workload identity, and
    pass a short-lived signed JWT/assertion for user context rather than raw
    unsigned headers. Apply Kubernetes `NetworkPolicy` so only Order Service can
    reach Payment Service.

    4. **Data Boundary (Payment -> Postgres):** Use TLS, dedicated least-privilege
    DB roles per service, and parameterized queries.
---

## Beginner

A **trust boundary** exists wherever data, requests, or execution cross between components that have different security assumptions or levels of trust. Classic examples include traffic arriving from the public internet into an API gateway, a frontend passing input to a backend, a microservice querying a database, or a host kernel running an untrusted container.

```mermaid
flowchart LR
  Internet["Untrusted Internet"] -->|"Boundary 1: TLS + AuthN + WAF"| GW["API Gateway"]
  GW -->|"Boundary 2: mTLS + Signed Claims"| Svc["Backend Service"]
  Svc -->|"Boundary 3: Least-Privilege Role + Parameterized SQL"| DB["Database"]
```

A core rule of security engineering is: **a trusted network location does not automatically establish a trusted identity or request.** Simply being inside a corporate VPC or a Kubernetes cluster does not make traffic safe. Crossing any trust boundary requires explicit **authentication**, **authorization**, **input validation**, and **monitoring**. If an attacker compromises a single front-end pod or exploits an SSRF vulnerability in an unrelated service, any internal endpoint that skips boundary checks becomes immediately exploitable.

## Intermediate

Many high-impact breaches happen when engineers assume that once a request passes the perimeter API gateway, everything downstream is "internal and safe." In reality, modern cloud architectures have dozens of internal trust boundaries: between microservices, between an application and its database, between a CI runner and an artifact registry, and between external RAG documents and an LLM agent.

### Hardening Boundary Crossings

| Boundary | Threat if Unchecked | Required Controls |
| --- | --- | --- |
| **Internet -> API Gateway** | Unauthenticated access, injection, DoS | TLS, WAF, rate limiting, strong auth, schema validation |
| **Gateway -> Backend Service** | Header spoofing, lateral movement | mTLS workload identity, signed user context (JWT), NetworkPolicies |
| **Backend -> Database** | SQL injection, over-privileged access | Parameterized queries, per-service DB credentials, TLS |
| **External Data -> LLM / Tool** | Indirect prompt injection, unauthorized tool use | Treat retrieved data as untrusted, enforce tool-level authz |

### Common Mistakes and Validation
- **Trusting unsigned internal headers:** Forwarding `X-User-Id` or `X-Admin: true` without cryptographic verification or strict network/mTLS enforcement lets any internal caller impersonate any user.
- **Skipping validation on internal RPCs:** Backend services often validate external REST payloads but trust internal gRPC or queue messages blindly.
- **Validation:** Test boundary enforcement by sending unauthenticated or spoofed-header requests directly between internal pods in staging and verifying they fail closed with `401` or `403`.

## Worked Example

To prevent header spoofing across internal service boundaries, downstream services should verify both **transport identity (mTLS)** and a **signed token**, rather than trusting raw `X-User-Id` headers:

```typescript
// VULNERABLE: Trusts an unsigned header from anywhere in the VPC
app.post("/internal/refund", (req, res) => {
  const userId = req.headers["x-user-id"];
  if (!userId) return res.status(401).end();
  // Any compromised pod in 10.0.0.0/8 can forge x-user-id
});

// HARDENED: Require mTLS peer identity + verified signed assertion
app.post("/internal/refund", async (req, res) => {
  const peerSpiffeId = req.socket.getPeerCertificate()?.subjectaltname;
  if (peerSpiffeId !== "URI:spiffe://prod.internal/ns/orders/sa/order-svc") {
    return res.status(403).json({ error: "Untrusted caller identity" });
  }
  const claims = await verifyInternalJwt(req.headers.authorization, {
    audience: "payment-service",
    issuer: "api-gateway",
  });
  // Now both the calling service and end-user context are cryptographically verified
});
```
