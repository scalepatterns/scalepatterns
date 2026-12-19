---
slug: oauth
number: 69
title: OAuth
track: security
summary: >-
  OAuth 2.x delegates authorization, allowing clients to access scoped resources
  with tokens without sharing user passwords.
prerequisites:
  - tls
related:
  - jwt-rotation
  - iam
  - csrf
quiz:
  beginner:
    - question: What problem is OAuth 2.x primarily designed to solve?
      options:
        - Encrypting database columns at rest
        - Compressing HTTP/2 headers
        - >-
          Delegated authorization so a third-party app can access scoped
          resources without receiving the user's password
        - Replacing DNS resolution with static host files
      answer: 2
      explanation: >-
        OAuth lets a user grant an application limited, revocable access
        (scopes) via tokens from an authorization server without ever handing
        over their password.
    - question: >-
        What is the role of the `scope` parameter in an OAuth authorization
        request?
      options:
        - It sets the TLS cipher suite
        - It disables refresh tokens
        - It specifies the database shard key
        - It limits which permissions the issued access token grants
      answer: 3
      explanation: >-
        Scopes (such as `read:calendar` or `write:files`) restrict what the
        client can do with the token, enforcing least privilege.
    - question: >-
        Why does OAuth 2.1 deprecate the Implicit Grant flow
        (`response_type=token`)?
      options:
        - >-
          It returns the access token directly in the browser URL fragment,
          risking leakage via browser history, referrer headers, or XSS
        - It requires a hardware security module on every phone
        - It only works over FTP
        - It cannot issue JSON Web Tokens
      answer: 0
      explanation: >-
        Returning tokens in the URL fragment exposes them to browser history and
        scripts. Authorization Code + PKCE keeps tokens off the front-channel
        URL.
  intermediate:
    - question: >-
        How does PKCE (Proof Key for Code Exchange) protect the Authorization
        Code flow?
      options:
        - It encrypts the user's password inside localStorage
        - >-
          It binds the authorization code to a one-time secret `code_verifier`
          so a stolen code cannot be exchanged for a token
        - It replaces HTTPS with mutual TLS on public Wi-Fi
        - It removes the need for redirect URI validation
      answer: 1
      explanation: >-
        The client sends a SHA-256 hash (`code_challenge`) on the authorization
        request and proves possession of the original `code_verifier` at the
        token endpoint, stopping code-interception attacks.
    - question: >-
        What is the primary purpose of the `state` parameter in an OAuth
        authorization request?
      options:
        - To store the user's credit card number
        - To specify the JWT signing algorithm
        - >-
          To prevent CSRF / login-CSRF by binding the callback to the initiating
          browser session
        - To extend the access token lifetime indefinitely
      answer: 2
      explanation: >-
        The client generates a random `state` value bound to the user's session
        and verifies it on the redirect callback, preventing an attacker from
        forcing a victim to link or log into the attacker's account.
    - question: >-
        Why must the Authorization Server perform exact-match validation on
        `redirect_uri`?
      options:
        - It prevents the browser from caching CSS files
        - Exact matching speeds up DNS lookups
        - Wildcards are invalid in JSON
        - >-
          Wildcard or prefix matching lets an attacker redirect the
          authorization code to an attacker-controlled subdomain or open
          redirect
      answer: 3
      explanation: >-
        Loose redirect URI matching (e.g., `https://app.example.com/*`) lets
        attackers chain an open redirect to steal the authorization code.
scenario:
  prompt: >
    Your team is building a Single-Page Application (SPA) and a mobile app that
    need to call your backend API on behalf of users. A developer suggests using
    the OAuth 2.0 Implicit Grant (`response_type=token`) so the SPA can get an
    access token directly from the URL without a backend exchange, and using
    wildcard `redirect_uri` matching (`https://*.example.com/*`) to support
    preview environments.

    Identify the security flaws in this proposal and specify the OAuth 2.1
    architecture you would implement instead.
  hints:
    - >-
      Think about where tokens appear in the Implicit flow vs. Authorization
      Code + PKCE.
    - >-
      Consider how wildcard redirect URIs can be abused with open redirects or
      compromised subdomains.
  answer: >
    - **Flaws in the proposal:**
      1. **Implicit Grant leaks tokens:** Putting access tokens in the URL fragment exposes them to browser history, server/proxy logs if mishandled, and any XSS script on the page, with no sender/code binding.
      2. **Wildcard `redirect_uri` enables code/token theft:** An attacker who finds an open redirect or controls any `*.example.com` subdomain can exfiltrate authorization codes.

    **OAuth 2.1 Architecture:**

    1. **Authorization Code + PKCE (`S256`):** Use `response_type=code` with
    `code_challenge` and `code_verifier` for both the SPA and mobile app (OAuth
    2.1 requires PKCE for all clients).

    2. **Backend-for-Frontend (BFF) for the SPA (recommended):** Have a
    lightweight BFF exchange the code, store tokens server-side or in `HttpOnly;
    Secure; SameSite=Lax` cookies, and keep tokens out of `localStorage`.

    3. **Strict `redirect_uri` allowlist:** Register exact redirect URIs per
    environment (no wildcards) and enforce `state` verification on every
    callback.

    4. **Short-lived access tokens + refresh token rotation:** Issue 5–15 minute
    access tokens and rotate refresh tokens on each use with reuse detection.
---

## Beginner

**OAuth 2.x** is an open standard for **delegated authorization**. It allows a user to grant a client application limited access to their resources on another service (like reading calendar events or posting to a repo) without ever sharing their password with that client.

Note the distinction: **OAuth** is about *authorization* (what the app is allowed to access). **OpenID Connect (OIDC)** builds an *authentication* layer on top of OAuth by adding an `id_token` that proves who the user is.

**Analogy:** Giving a valet key to a parking attendant. The valet key starts the car and locks the doors (limited `scope`), but it cannot open the glovebox or trunk (restricted resources), and you can revoke it without changing the master key.

```mermaid
sequenceDiagram
  participant User as User Browser
  participant Client as Client App
  participant Auth as Authorization Server
  participant API as Resource Server

  Client->>User: Redirect to /authorize (code_challenge, state)
  User->>Auth: Authenticate and approve scopes
  Auth-->>User: Redirect back with ?code=...&state=...
  User->>Client: Deliver code + state
  Client->>Auth: POST /token (code + code_verifier)
  Auth-->>Client: Access Token (+ Refresh Token)
  Client->>API: GET /data (Authorization: Bearer token)
```

### When to use OAuth
- **Third-party integrations:** Letting external apps access user data with revocable, scoped tokens.
- **First-party SPAs, mobile apps, and microservices:** Standardizing login (with OIDC) and API authorization across clients.

### When not to use OAuth
- **Simple internal monoliths:** If a server-rendered app only talks to its own database, standard `HttpOnly` session cookies are simpler and have a smaller attack surface.

## Intermediate

OAuth 2.1 consolidates best practices from OAuth 2.0: it removes the Implicit and Resource Owner Password Credentials flows and **mandates PKCE** even for confidential clients.

### Trade-offs and failure modes
- **Browser token storage (BFF vs. SPA):** Storing tokens in `localStorage` makes them readable by any XSS payload. Using a Backend-for-Frontend (BFF) keeps tokens off the browser entirely and uses `HttpOnly; Secure; SameSite` cookies instead.
- **Authorization code interception:** Without PKCE (`S256`), a malicious app on a mobile OS or an attacker observing a redirect can exchange a stolen `code` for an access token.
- **Refresh token theft:** Long-lived refresh tokens are high-value targets. **Refresh token rotation** issues a new refresh token on every use and invalidates the entire token family if a previously used token is replayed.
- **Scope creep:** Issuing broad scopes like `admin` or `read:all` turns every minor client compromise into a full account takeover.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Access token TTL | `5–15 minutes` | Minimizes damage from a leaked bearer token |
| Refresh token TTL | `7–30 days` (with rotation) | Balances user convenience with session expiry |
| PKCE challenge method | `S256` only (never `plain`) | Protects `code_verifier` in transit |
| Authorization code TTL | `30–60 seconds`, single-use | Prevents replay of intercepted codes |

### Common mistakes
- **Using OAuth without OIDC for login:** Treating an opaque or third-party access token as proof of user identity without verifying an `id_token` (`iss`, `aud`, `nonce`).
- **Skipping `state` validation:** Leaves the callback vulnerable to login CSRF.
- **Allowing wildcard `redirect_uri` patterns:** Enables open-redirect attacks that steal authorization codes.

## Worked Example

An **OAuth 2.1 Authorization Code + PKCE** flow for a client app:

1. **Client generates PKCE pair and `state`:**
```typescript
import crypto from "node:crypto";

const codeVerifier = crypto.randomBytes(32).toString("base64url");
const codeChallenge = crypto
  .createHash("sha256")
  .update(codeVerifier)
  .digest("base64url");
const state = crypto.randomBytes(16).toString("base64url");

// Persist codeVerifier and state in the user's HttpOnly session before redirecting
```

2. **Browser redirects to the Authorization Server:**
```http
GET /authorize?
  response_type=code&
  client_id=checkout-web&
  redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback&
  scope=openid%20profile%20orders:read&
  state=9xK2mP...&
  code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&
  code_challenge_method=S256 HTTP/1.1
Host: auth.example.com
```

3. **Callback verifies `state` and exchanges `code` + `code_verifier`:**
```http
POST /token HTTP/1.1
Host: auth.example.com
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&
code=SplxlOBeZQQYbYS6WxSbIA&
redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback&
client_id=checkout-web&
code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk
```

The Authorization Server computes `BASE64URL(SHA256(code_verifier))`, confirms it matches the stored `code_challenge`, verifies the exact `redirect_uri`, marks `code` as used, and returns a short-lived `access_token` plus a rotating `refresh_token`.
