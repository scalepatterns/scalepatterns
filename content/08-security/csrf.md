---
slug: csrf
number: 77
title: CSRF
track: security
summary: >-
  Cross-site request forgery tricks a browser into sending an authenticated
  state-changing request when cookies are sent automatically.
prerequisites:
  - cors
related:
  - oauth
  - xss
  - tls
quiz:
  beginner:
    - question: >-
        Why can a Cross-Site Request Forgery (CSRF) attack succeed even if the
        attacker never sees the victim's session cookie?
      options:
        - Because TLS sends cookies to every website
        - Because cookies are always stored in plaintext in DNS
        - >-
          Because browsers automatically attach cookies for a domain to any
          request sent to that domain, even when triggered from another site
        - Because GET requests bypass authentication
      answer: 2
      explanation: >-
        When a malicious page submits a hidden `<form>` or image request to
        `bank.example.com`, the browser automatically includes the victim's
        `bank.example.com` session cookies unless prevented by `SameSite` or
        CSRF tokens.
    - question: >-
        Which `SameSite` cookie attribute blocks the cookie on almost all
        cross-site requests while still allowing it when the user clicks a
        normal top-level link?
      options:
        - SameSite=None
        - HttpOnly=false
        - SameSite=Disabled
        - SameSite=Lax
      answer: 3
      explanation: >-
        `SameSite=Lax` (the modern browser default) withholds cookies on
        cross-site `POST` forms and `fetch` calls, while still sending them on
        safe top-level `GET` navigations.
    - question: >-
        Why should `GET` endpoints never perform state-changing actions like
        deleting a user or transferring money?
      options:
        - >-
          GET requests can be triggered by an `<img>` tag, link prefetch, or
          top-level navigation—even bypassing `SameSite=Lax` cookies
        - GET requests cannot return JSON
        - GET requests are not encrypted by TLS
        - Browsers limit GET URLs to 10 characters
      answer: 0
      explanation: >-
        `SameSite=Lax` still sends cookies on top-level `GET` navigations! If a
        `GET /delete-account` endpoint mutates state, an attacker's link can
        trigger it.
  intermediate:
    - question: >-
        Why is `SameSite=Lax` alone sometimes insufficient as a complete CSRF
        defense?
      options:
        - '`SameSite=Lax` is ignored over HTTPS'
        - >-
          If a sibling subdomain (`blog.example.com`) is compromised via XSS, it
          is considered 'same-site' (sharing the eTLD+1 `example.com`) and can
          still send `SameSite` cookies to `app.example.com`
        - '`SameSite=Lax` deletes the cookie after one request'
        - Browsers send `SameSite=Lax` cookies on cross-site POST forms
      answer: 1
      explanation: >-
        SameSite checks the registrable site (eTLD+1), not the strict origin.
        Compromised subdomains, legacy browsers, or `GET` state-changers still
        require anti-CSRF tokens or `Sec-Fetch-Site` checks.
    - question: >-
        Why does sending an authentication token in a custom `Authorization:
        Bearer ...` header (not a cookie) naturally resist CSRF?
      options:
        - HTML `<form>` tags only support XML
        - Bearer tokens are automatically encrypted by HTML forms
        - >-
          Browsers never attach `Authorization` headers automatically on
          cross-site requests, and custom headers trigger a CORS preflight
        - TLS strips `Authorization` headers on cross-origin calls
      answer: 2
      explanation: >-
        CSRF exploits *ambient credentials* (cookies, HTTP Basic auth) that the
        browser attaches automatically. Explicitly attached headers from JS
        cannot be forged cross-origin without CORS permission.
    - question: >-
        How does the `Sec-Fetch-Site` header help defend against CSRF on modern
        browsers?
      options:
        - It replaces TLS certificates
        - It stores the CSRF token inside localStorage
        - It disables cookies for the entire domain
        - >-
          It lets the server reject state-changing requests where
          `Sec-Fetch-Site` is `cross-site` (a browser-controlled header
          JavaScript cannot spoof)
      answer: 3
      explanation: >-
        `Sec-Fetch-Site` is a forbidden header name set by the browser
        (`same-origin`, `same-site`, `cross-site`, or `none`). Servers can
        reject `cross-site` mutations directly.
scenario:
  prompt: >
    Your web app uses cookie-based sessions (`session_id=abc123; Path=/;
    HttpOnly; Secure; SameSite=None`) because it used to be embedded in a
    partner iframe. Users report that clicking a link on an external forum
    silently changed their account email address via a hidden auto-submitting
    form to `POST https://app.example.com/account/email`.

    Explain why this happened and how you will eliminate the CSRF vulnerability.
  hints:
    - >-
      Look at `SameSite=None` and the lack of an anti-CSRF token or
      `Sec-Fetch-Site` check.
    - Consider both cookie attributes and server-side token validation.
  answer: >
    1. **Root cause:** `SameSite=None` tells the browser to send `session_id` on
    cross-site `POST` form submissions, and the `/account/email` endpoint did
    not require a per-session anti-CSRF token or check
    `Origin`/`Sec-Fetch-Site`.

    2. **Harden session cookies:** Switch `SameSite=None` to `SameSite=Lax` (or
    `SameSite=Strict` if top-level links don't need the session), keeping
    `HttpOnly; Secure; Path=/`. (If an iframe embed is still required for one
    route, scope a separate non-privileged token rather than exposing the main
    session cookie.)

    3. **Add anti-CSRF tokens:** Issue a cryptographically random, session-bound
    CSRF token (synchronizer token pattern or HMAC-signed double-submit cookie)
    and require it in a custom header (`X-CSRF-Token`) or hidden form field on
    all `POST`/`PUT`/`PATCH`/`DELETE` routes.

    4. **Verify Fetch Metadata / Origin:** Reject state-changing requests when
    `Sec-Fetch-Site: cross-site` or when `Origin` does not match
    `https://app.example.com`.
---

## Beginner

**Cross-Site Request Forgery (CSRF)** is an attack where a malicious website tricks a victim's browser into sending an unwanted, state-changing request (like transferring funds, changing an email, or adding an admin user) to another site where the victim is already logged in.

CSRF works because browsers automatically attach **cookies** for `bank.example.com` to any request targeting `bank.example.com`—even if that request was triggered by a hidden `<form>` on `evil.com`.

**Analogy:** You are logged into your bank at home, and you open a junk-mail envelope that secretly presses "Send $500" on your bank's keypad using your own finger. Your bank sees your valid session badge and obeys, unless it asks for a secret confirmation code that only the real bank page knows.

```mermaid
sequenceDiagram
  participant V as Victim Browser
  participant Evil as evil.com
  participant App as app.example.com

  V->>App: Login -> Set-Cookie: session=...
  V->>Evil: Visit malicious page
  Evil-->>V: Hidden auto-submit POST /account/email
  V->>App: POST /account/email (Browser attaches cookie, NO CSRF token)
  App-->>V: 403 Forbidden (Missing/invalid X-CSRF-Token or SameSite blocked cookie)
```

### When CSRF applies
- **Cookie-authenticated web apps:** Any endpoint that relies on cookies (or HTTP Basic/Client Certs) that the browser sends automatically.
- **State-changing operations:** `POST`, `PUT`, `PATCH`, `DELETE`—and any `GET` endpoint that accidentally mutates state.

### When CSRF does not apply
- **Pure Bearer-token APIs:** APIs that only accept `Authorization: Bearer <token>` from memory (never cookies) are not vulnerable to CSRF because browsers do not attach `Authorization` headers automatically.

## Intermediate

Defense-in-depth against CSRF combines **cookie hardening (`SameSite`)**, **unpredictable anti-CSRF tokens**, and **Fetch Metadata (`Sec-Fetch-Site`)** checks.

### Trade-offs and failure modes
- **`SameSite=Strict` vs. `SameSite=Lax`:** `Strict` blocks cookies even when a user clicks a link to your app from an email or search engine, making them appear logged out. `Lax` allows cookies on safe top-level `GET` navigations while blocking cross-site `POST` forms and `fetch` requests.
- **Same-site vs. same-origin:** `SameSite` treats `evil.example.com` and `app.example.com` as the *same site*. If an attacker compromises any sibling subdomain (e.g., via XSS or subdomain takeover), `SameSite` alone will not protect `app.example.com`.
- **XSS defeats CSRF tokens:** If your site has an XSS vulnerability, attacker JavaScript can read the CSRF token from the DOM or make `fetch()` calls directly.
- **Content-Type `text/plain` bypass:** Simply checking `Content-Type: application/json` without CORS/CSRF validation fails if your framework still parses or if an attacker uses `text/plain` in a `<form>` body; always require `application/json` *and* validate a CSRF token or custom header.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Cookie `SameSite` | `Lax` (or `Strict` for admin) | Blocks cross-site `POST` cookie attachment |
| CSRF token entropy | `>= 128 bits` (32 hex / 22 base64url chars) | Prevents token guessing |
| Token binding | Bound to user `session_id` (HMAC) | Stops token fixation across sessions |
| Fetch metadata check | Reject `Sec-Fetch-Site: cross-site` | Blocks cross-site mutations on modern browsers |

### Common mistakes
- **Using `SameSite=None` globally:** Disables browser CSRF protection for all endpoints.
- **Accepting `GET` for state changes:** `SameSite=Lax` still sends cookies on top-level `GET` navigations.
- **Static or non-session-bound CSRF tokens:** If a token is not tied to the victim's session, an attacker can plant their own CSRF token in a double-submit cookie.

## Worked Example

Setting a hardened session cookie alongside server-side Fetch Metadata + HMAC-bound anti-CSRF token validation:

```http
Set-Cookie: session_id=eyJhbGci...; Path=/; HttpOnly; Secure; SameSite=Lax
```

```typescript
import crypto from "node:crypto";

const CSRF_SECRET = process.env.CSRF_SECRET!;

export function createCsrfToken(sessionId: string): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  const sig = crypto
    .createHmac("sha256", CSRF_SECRET)
    .update(`${sessionId}:${nonce}`)
    .digest("hex");
  return `${nonce}.${sig}`;
}

export function verifyCsrf(req: Request, sessionId: string): boolean {
  // 1. Defense-in-depth: block cross-site browser mutations via Fetch Metadata
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    return false;
  }

  // 2. Verify session-bound anti-CSRF token from custom header or form body
  const token = req.headers.get("x-csrf-token") ?? "";
  const [nonce, sig] = token.split(".");
  if (!nonce || !sig) return false;

  const expected = crypto
    .createHmac("sha256", CSRF_SECRET)
    .update(`${sessionId}:${nonce}`)
    .digest("hex");

  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
```
