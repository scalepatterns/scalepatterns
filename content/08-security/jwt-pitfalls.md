---
slug: jwt-pitfalls
number: 344
title: JWT Pitfalls
track: security-engineering
summary: >-
  Avoiding classic JWT flaws by enforcing trusted algorithms, signature
  verification, iss/aud/exp/nbf claims, and revocation.
prerequisites:
  - oauth
related:
  - jwt-rotation
  - session-management
  - authentication-vs-authorization
quiz:
  beginner:
    - question: >-
        Are standard signed JWT (JWS) payloads encrypted by default so users or
        attackers cannot read their contents?
      options:
        - Yes, JWTs are encrypted with AES-256 by default
        - >-
          No; JWT headers and payloads are Base64URL-encoded, meaning anyone
          holding the token can decode and read the claims
        - Yes, unless sent over HTTP
        - Only the `sub` claim is readable
      answer: 1
      explanation: >-
        Never put secrets, passwords, or sensitive PII inside a standard JWS
        payload—signing proves integrity, not confidentiality.
    - question: >-
        Which claims must an API validate on every incoming JWT?
      options:
        - Only that the token has three dot-separated parts
        - >-
          Signature, expected algorithm, trusted issuer (`iss`), intended
          audience (`aud`), expiration (`exp`), and `nbf` / scopes
        - Only the `name` field
        - Only that `alg` is present in the header
      answer: 1
      explanation: >-
        Validating only the signature without checking `iss` and `aud` can allow
        a valid token issued for another service or tenant to be replayed here.
    - question: >-
        What happens if an application calls `jwt.decode()` instead of
        `jwt.verify()`?
      options:
        - It validates the RSA signature faster
        - >-
          It parses the Base64URL claims without verifying the cryptographic
          signature, letting an attacker forge any `sub` or `role`
        - It automatically refreshes the token
        - "It blocks `alg: none`"
      answer: 1
      explanation: >-
        `decode()` only reads the JSON; `verify()` checks the cryptographic
        signature against trusted keys.
  intermediate:
    - question: >-
        Why must the server enforce an explicit algorithm allowlist (e.g.,
        `["RS256", "ES256"]`) instead of trusting the token's `alg` header?
      options:
        - To reduce token size
        - >-
          To prevent `alg: none` bypasses and key-confusion attacks (where an
          attacker switches `RS256` to `HS256` and signs using your public key)
        - Because browsers only support HS256
        - To disable JWKS caching
      answer: 1
      explanation: >-
        Trusting attacker-controlled JWT header fields (`alg`, `jwk`, `jku`, or
        unvalidated `kid` paths) is a classic signature-verification bypass.
    - question: >-
        What is the revocation limitation of stateless JWTs, and how do
        production systems handle immediate logout or compromise?
      options:
        - >-
          A signed JWT remains valid until `exp` unless you use short TTLs
          (e.g., 5–15 min) paired with a revocation denylist (`jti`) or stateful
          session/refresh-token revocation
        - Stateless JWTs expire the instant a user closes their browser tab
        - Rotating the JWKS key never affects active tokens
        - Revoking a user's password automatically deletes JWTs from browsers
      answer: 0
      explanation: >-
        Because stateless verifiers don't hit a database by default, short
        access-token lifetimes plus refresh-token revocation (or a `jti`
        blocklist for high-risk events) are essential.
    - question: >-
        Why is `kid` (Key ID) injection dangerous if passed directly into a file
        path or SQL query?
      options:
        - "`kid` must always be an integer"
        - >-
          An attacker can set `kid: "../../dev/null"` or SQL injection payloads
          if the server uses `kid` without strict allowlist lookup against
          trusted JWKS keys
        - "`kid` disables TLS"
        - "`kid` encrypts the payload"
      answer: 1
      explanation: >-
        Treat `kid` as an untrusted lookup key into a pre-configured map or
        trusted JWKS set—never as a filesystem path, URL, or SQL string.
scenario:
  prompt: >
    During a code review of a Node.js API, you find:
    `const claims = jwt.verify(token, publicKey);` (with no `algorithms`,
    `issuer`, or `audience` options), access tokens have a 30-day `exp`, and
    the `role` and `email` + `ssn` are stored in the JWT payload.

    List every security flaw in this setup and show the hardened configuration.
  hints:
    - >-
      Cover algorithm confusion (`RS256` -> `HS256`), missing `iss`/`aud`,
      30-day TTL without revocation, and sensitive PII (`ssn`) in Base64URL
      payloads.
  answer: >
    1. **Flaws:**
       - No `algorithms` allowlist -> vulnerable to `HS256` key-confusion if
         the library accepts HMAC using the RSA public key.
       - Missing `issuer` and `audience` checks -> tokens from other apps/envs
         can be replayed against this API.
       - 30-day `exp` -> stolen tokens stay valid for a month with no revocation.
       - `ssn` in payload -> Base64URL is readable by anyone who sees the token
         in browser storage, proxies, or logs.

    2. **Hardened Configuration:**
       - Enforce `algorithms: ["RS256"]` (or `["ES256"]`), `issuer`, and
         `audience` in `jwt.verify()`.
       - Reduce access token `exp` to 5–15 minutes and use revocable refresh
         tokens (or a Redis `jti` denylist on logout/compromise).
       - Remove `ssn` and unnecessary PII from the JWT; fetch sensitive fields
         server-side when authorized.

    3. **Validation:** Write unit tests sending `alg: none`, `HS256`-signed
    tokens, wrong `aud`/`iss`, and expired tokens to confirm all are rejected.
---

## Beginner

**JSON Web Tokens (JWTs)** are a compact format for passing signed claims between systems. A standard signed JWT (JWS) has three Base64URL-encoded parts: `header.payload.signature`.

Two foundational facts every engineer must remember:
1. **JWT payloads are Base64URL-encoded, NOT encrypted by default.** Anyone who obtains a JWT—from browser storage, proxy logs, or network traces—can decode and read its claims, so never store secrets or sensitive PII inside it.
2. **A signed JWT remains valid until `exp`**, unless the system implements an explicit revocation mechanism (short TTLs paired with refresh token revocation, or a server-side `jti` blocklist for logout and compromise).
3. **Always select the verification key from trusted configuration**, never from unvalidated attacker-controlled header fields inside the token itself.

```mermaid
flowchart LR
  Token["Incoming JWT"] --> Alg{"1. Allowed alg? (RS256/ES256)"}
  Alg -->|"Untrusted alg / none"| Reject["401 Reject"]
  Alg -->|"OK"| Sig{"2. Valid Signature from Trusted JWKS?"}
  Sig -->|"Invalid"| Reject
  Sig -->|"OK"| Claims{"3. Valid iss, aud, exp, nbf, scopes?"}
  Claims -->|"Mismatch / Expired"| Reject
  Claims -->|"OK"| Allow["Accept Claims"]
```

## Intermediate

JWT vulnerabilities rarely come from breaking cryptography—they come from **trusting unverified or attacker-controlled token metadata**.

### Checklist for Safe JWT Verification

| Check | Attack Prevented |
| --- | --- |
| **Enforce `algorithms: ["RS256"]`** | `alg: none` bypass and `RS256` -> `HS256` key-confusion attacks |
| **Select key from trusted config/JWKS** | Attacker-supplied `jwk` / `jku` headers or `kid` path traversal |
| **Validate `iss` (Issuer) & `aud` (Audience)** | Cross-service or cross-environment token replay |
| **Validate `exp` & `nbf` (with small clock skew)** | Stale or premature token acceptance |
| **Short `exp` (5–15 min) + revocation** | Long-lived stolen token abuse after logout/compromise |

### Common Mistakes and Validation
- **Calling `decode()` instead of `verify()`:** Parsing claims without checking the signature lets anyone forge admin roles.
- **Fetching `jku` URLs dynamically from the token header:** Creates both an SSRF vector and allows attackers to host their own signing key.
- **Skipping `aud` checks in multi-service architectures:** A valid token issued for a billing service could be replayed against an admin service if `aud` is not enforced.
- **Validation:** Add unit tests sending `alg: none`, `HS256`-signed tokens, expired tokens, and mismatched `iss`/`aud` claims to verify the API rejects every invalid case.

## Worked Example

Hardened JWT verification using explicit algorithm, issuer, and audience enforcement:

```typescript
import jwt from "jsonwebtoken";

export function verifyAccessToken(token: string, trustedPublicKey: string) {
  return jwt.verify(token, trustedPublicKey, {
    algorithms: ["RS256"], // Never accept HS256 or "none" with an asymmetric key
    issuer: "https://auth.example.com/",
    audience: "https://api.example.com",
    clockTolerance: 30, // 30s max clock skew
  });
}
```
