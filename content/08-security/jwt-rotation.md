---
slug: jwt-rotation
number: 70
title: JWT Rotation
track: security
summary: >-
  JWT security relies on short-lived access tokens and safe signing-key rotation
  via JWKS.
prerequisites:
  - oauth
related:
  - secrets-management
  - tls
  - iam
quiz:
  beginner:
    - question: What is the purpose of the `kid` (Key ID) field in a JWT header?
      options:
        - >-
          It tells the verifier which public key in the JWKS endpoint should
          verify the token's signature
        - It encrypts the user's password inside the payload
        - It sets the token's expiration time
        - It bypasses signature verification during emergencies
      answer: 0
      explanation: >-
        During key rotation, multiple public keys coexist in the JWKS endpoint.
        The `kid` header lets verifiers select the exact public key that signed
        the token.
    - question: Why should JWT access tokens have a short expiration time (`exp`)?
      options:
        - Long JWTs cannot be base64-encoded
        - >-
          Because stateless JWTs are hard to revoke immediately before `exp`, so
          short lifetimes limit the damage of a leaked token
        - Short tokens do not need a signature
        - Browsers delete cookies after 5 minutes
      answer: 1
      explanation: >-
        Stateless verification means a service trusts a valid signature until
        `exp` without calling the auth server. Keeping `exp` short (5–15
        minutes) bounds exposure.
    - question: What is a JWKS (JSON Web Key Set) endpoint?
      options:
        - A database table storing plaintext user passwords
        - A private key backup stored in Git
        - >-
          A public HTTPS endpoint (e.g., `/.well-known/jwks.json`) publishing
          the current and recent public keys used to verify JWTs
        - A firewall rule blocking port 80
      answer: 2
      explanation: >-
        Resource servers fetch public keys from the JWKS endpoint to verify
        asymmetric JWT signatures (`RS256`, `ES256`, `EdDSA`) without sharing
        private signing keys.
  intermediate:
    - question: >-
        What happens if an auth server immediately removes the old public key
        from JWKS at the exact moment it starts signing with a new key?
      options:
        - TLS connections close immediately
        - Old tokens automatically re-sign themselves
        - New tokens become invalid
        - >-
          Tokens already in flight signed with the old key will suddenly fail
          verification with 401 Unauthorized
      answer: 3
      explanation: >-
        Safe rotation requires an overlap window: publish the new public key in
        JWKS first, wait for verifier caches to refresh, switch signing to the
        new key, and keep the old public key in JWKS until all old tokens
        expire.
    - question: >-
        Why must a JWT verifier explicitly enforce an allowlist of expected
        algorithms (e.g., `ES256` or `RS256`) rather than trusting the token's
        `alg` header?
      options:
        - >-
          To prevent algorithm-confusion attacks such as `alg: none` or `HS256`
          verification using a public RSA key as the HMAC secret
        - To make the JWT payload smaller
        - Because JSON does not support strings
        - To allow symmetric and asymmetric keys to be swapped freely
      answer: 0
      explanation: >-
        If a verifier trusts `alg` from an untrusted token header, an attacker
        can set `alg: none` or trick an `RS256` verifier into using the public
        key as an `HS256` shared secret.
    - question: >-
        How should a resource server handle an unknown `kid` in an incoming JWT
        without opening itself up to a DDoS against the auth server?
      options:
        - Refetch JWKS on every single request unconditionally
        - >-
          Rate-limit JWKS cache-miss refreshes (e.g., at most once per 30–60
          seconds) and reject invalid `kid` formats
        - Disable signature verification on cache misses
        - Restart the pod on every unknown `kid`
      answer: 1
      explanation: >-
        Refreshing JWKS on unknown `kid` enables seamless rotation, but
        rate-limiting the refresh prevents attackers from flooding your auth
        server with random `kid` values.
scenario:
  prompt: >
    At 14:00, your platform team rotates the JWT signing key in the Auth Service
    by generating a new RSA keypair and replacing the single key at
    `/.well-known/jwks.json`. Immediately, 35% of API requests start failing
    with `401 Invalid Token` for the next 15 minutes.

    Explain why this outage occurred and design a zero-downtime JWT key rotation
    procedure.
  hints:
    - >-
      Think about tokens issued at 13:55 with a 15-minute TTL and how API
      gateways cache JWKS.
    - >-
      Break the rotation into ordered phases: publish, wait, switch signing,
      retire.
  answer: >
    - **Root cause:** Removing the old public key immediately broke verification
    for all valid tokens issued before 14:00 (up to 15 minutes of remaining
    TTL). Additionally, API services caching JWKS for e.g. 5–15 minutes did not
    yet have the new public key when the Auth Service started signing with it.


    **Zero-downtime rotation procedure:**

    1. **Phase 1 — Publish new public key (`kid-2`):** Add `kid-2` to
    `/.well-known/jwks.json` alongside `kid-1`, while still signing new tokens
    with `kid-1`.

    2. **Phase 2 — Wait for cache propagation:** Wait longer than the maximum
    JWKS cache TTL across all services (e.g., 15 minutes).

    3. **Phase 3 — Switch signing key:** Configure the Auth Service to sign new
    tokens with `kid-2`, keeping `kid-1` in JWKS.

    4. **Phase 4 — Wait for token expiry:** Wait longer than the maximum access
    token TTL (e.g., 15 minutes + clock skew) so all `kid-1` tokens have
    expired.

    5. **Phase 5 — Retire old key:** Remove `kid-1` from JWKS and destroy the
    old private key.
---

## Beginner

A **JSON Web Token (JWT)** is a compact, signed token containing claims (such as `sub`, `iss`, `aud`, and `exp`) that lets services verify a caller's identity and permissions without hitting a central session database on every request. **JWT rotation** is the practice of periodically replacing the cryptographic signing keys—and keeping token lifetimes short—without breaking active users.

**Analogy:** When a concert venue changes the color of its entry wristbands at midnight, security guards don't kick out everyone wearing yesterday's wristband immediately. First, guards are told about the new color; then the box office starts handing out the new color; only after the old wristbands expire does security stop honoring them.

```mermaid
flowchart TD
  P1["1. Publish new public key kid-2 in JWKS"] --> P2["2. Wait for verifier JWKS caches to refresh"]
  P2 --> P3["3. Auth server signs new JWTs with kid-2"]
  P3 --> P4["4. Wait for all kid-1 tokens to expire"]
  P4 --> P5["5. Remove kid-1 from JWKS"]
```

### When to use JWKS rotation
- **Asymmetric signing (`ES256`, `RS256`, `EdDSA`):** Auth servers keep the private key secret and publish public keys via JWKS so any microservice can verify tokens independently.
- **Scheduled hygiene or incident response:** Routine 30–90 day rotations, or emergency rotation if a signing key is suspected of compromise.

### When not to rely on stateless JWTs alone
- **Instant revocation required:** If you must log out a user or revoke a stolen token in under a second (e.g., banking), pair short-lived JWTs with a token-revocation list or opaque reference tokens.

## Intermediate

JWT security depends on both **key lifecycle management** and **strict verification** at every resource server.

### Trade-offs and failure modes
- **JWKS cache TTL vs. rotation speed:** A long JWKS cache TTL reduces load on the auth server, but delays how quickly services learn about a new `kid`. Triggering a rate-limited refresh on an unknown `kid` gives both low steady-state load and fast rollout.
- **Algorithm confusion (`alg: none` / `HS256`):** Never let the incoming JWT header choose the verification algorithm. Pin `algorithms: ["ES256"]` (or `["RS256"]`) in your verifier configuration.
- **Missing `iss` / `aud` checks:** A token signed by your auth server for Service A should be rejected by Service B unless `aud` explicitly includes Service B.
- **Clock skew:** Distributed servers drift by seconds; allow a small `clockTolerance` (e.g., 30 seconds) when checking `exp` and `nbf`.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Access token TTL (`exp`) | `5–15 minutes` | Bounds exposure if a bearer token is leaked |
| Signing key rotation cadence | `30–90 days` | Limits cryptographic wear and blast radius |
| JWKS HTTP `Cache-Control` | `5–15 minutes` | Controls verifier cache freshness |
| Unknown-`kid` refresh cooldown | `30–60 seconds` | Prevents JWKS cache-busting DoS attacks |

### Common mistakes
- **Retiring the old key immediately:** Breaks all in-flight tokens issued just before rotation.
- **Using symmetric `HS256` across many microservices:** Every verifier needs the shared secret, meaning any compromised service can forge tokens for all other services.
- **Putting sensitive PII in the JWT payload:** JWTs are base64url-encoded, not encrypted—anyone who sees the token can decode the claims.

## Worked Example

A JWKS document during the overlap window of a rotation (`kid-2` is active for signing, `kid-1` remains published until old tokens expire):

```json
{
  "keys": [
    {
      "kty": "EC",
      "crv": "P-256",
      "use": "sig",
      "alg": "ES256",
      "kid": "2026-12-key-2",
      "x": "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU",
      "y": "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0"
    },
    {
      "kty": "EC",
      "crv": "P-256",
      "use": "sig",
      "alg": "ES256",
      "kid": "2026-11-key-1",
      "x": "MKBCTNIcKUSDii11ySs3526iDZ8AiTo7Tu6KPAqv7D4",
      "y": "4Etl6SRW2YiLUrN5vfvVHuhp7x8PxltmWWlbbM4IFyM"
    }
  ]
}
```

Verification in a resource server using `jose` with pinned algorithm, issuer, audience, and rate-limited JWKS refresh:

```typescript
import { createRemoteJWKSet, jwtVerify } from "jose";

const JWKS = createRemoteJWKSet(
  new URL("https://auth.example.com/.well-known/jwks.json"),
  {
    cacheMaxAge: 10 * 60 * 1000,   // Cache JWKS for 10 minutes
    cooldownDuration: 30 * 1000,   // At most one forced refresh per 30s on unknown kid
  }
);

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, JWKS, {
    algorithms: ["ES256"],         // Pin expected algorithm; never trust header alg blindly
    issuer: "https://auth.example.com",
    audience: "orders-api",
    clockTolerance: 30,            // 30s skew allowance
  });
  return payload;
}
```
