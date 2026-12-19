---
slug: cors
number: 76
title: CORS
track: security
summary: >-
  Cross-Origin Resource Sharing is a browser mechanism controlling which origins
  can read cross-origin responses.
prerequisites: []
related:
  - csrf
  - xss
  - oauth
quiz:
  beginner:
    - question: What is an 'origin' in a web browser?
      options:
        - 'The combination of scheme (protocol), host (domain), and port'
        - 'Only the domain name (e.g., example.com)'
        - The user's IP address
        - The TLS certificate issuer
      answer: 0
      explanation: >-
        Two URLs share the same origin only if scheme, host, and port all match
        (e.g., `https://app.example.com:443` vs `http://app.example.com:80` are
        different origins).
    - question: What does CORS actually control?
      options:
        - Whether a server receives an HTTP request from curl or Python
        - >-
          Whether a browser allows JavaScript on one origin to read the response
          from another origin
        - Whether TLS encryption is enabled
        - Whether SQL queries are parameterized
      answer: 1
      explanation: >-
        CORS is enforced by the browser, not as a server-side firewall.
        Non-browser clients (curl, scripts) ignore CORS headers completely.
    - question: >-
        Why is `Access-Control-Allow-Origin: *` combined with
        `Access-Control-Allow-Credentials: true` invalid?
      options:
        - It breaks HTTP/1.1 keep-alive
        - JSON responses cannot contain asterisks
        - >-
          Browsers forbid wildcard `*` when credentials (cookies/auth headers)
          are allowed, because any malicious website could read authenticated
          user data
        - TLS 1.3 blocks credentials on port 443
      answer: 2
      explanation: >-
        The Fetch/CORS specification rejects `*` with `Allow-Credentials: true`
        to prevent any arbitrary site from reading a logged-in user's private
        API responses.
  intermediate:
    - question: When does a browser send a CORS preflight (`OPTIONS`) request?
      options:
        - Before every single GET request
        - Only over WebSockets
        - Only when the server returns 500
        - >-
          Before non-simple cross-origin requests, such as `PUT`/`DELETE`,
          `Content-Type: application/json`, or custom headers like
          `Authorization`
      answer: 3
      explanation: >-
        Simple requests (`GET`/`HEAD`/`POST` with standard headers and
        `text/plain` or form content types) skip preflight; `application/json`
        or `Authorization` triggers an `OPTIONS` preflight check first.
    - question: >-
        What is the security vulnerability in dynamically reflecting the
        incoming `Origin` header directly into `Access-Control-Allow-Origin`?
      options:
        - >-
          It effectively behaves like `*` with credentials, allowing any
          malicious website to make credentialed requests and read private
          responses
        - It disables browser caching
        - It exposes the server's private TLS key
        - It causes infinite redirect loops
      answer: 0
      explanation: >-
        Blindly echoing `req.headers.origin` without checking an exact allowlist
        lets `https://evil.com` read authenticated responses when
        `Allow-Credentials: true` is set.
    - question: >-
        Why must a server include `Vary: Origin` when returning dynamic
        `Access-Control-Allow-Origin` values?
      options:
        - To enable HTTP/2 server push
        - >-
          So CDNs and shared caches do not serve a response cached for `Origin:
          https://app.example.com` to a request from `https://admin.example.com`
        - To encrypt the Origin header
        - To bypass preflight caching
      answer: 1
      explanation: >-
        Without `Vary: Origin`, a CDN may cache the
        `Access-Control-Allow-Origin: https://app.example.com` header and serve
        it to other allowed origins, causing intermittent CORS errors.
scenario:
  prompt: >
    Your frontend at `https://app.example.com` calls your API at
    `https://api.example.com` with `Authorization: Bearer ...` and
    `Content-Type: application/json`. A developer "fixes" a CORS error by
    setting:

    `Access-Control-Allow-Origin: <echoed req.headers.origin>`

    `Access-Control-Allow-Credentials: true`

    Explain why this is dangerous, why CORS is not a substitute for
    authentication or CSRF protection, and write the exact safe CORS policy.
  hints:
    - >-
      Think about what happens if a user visits `https://evil.com` while logged
      into `api.example.com`.
    - >-
      Remember `Vary: Origin`, `Access-Control-Max-Age`, and exact origin
      allowlisting.
  answer: >
    - **Why echoing `Origin` is dangerous:** Any website (`https://evil.com`)
    can trigger credentialed `fetch()` calls to `api.example.com` and read the
    victim's private data in the response.

    - **Why CORS is not auth or CSRF defense:** Attackers using `curl` ignore
    CORS completely (so auth/authz is still mandatory), and "simple"
    cross-origin `POST` requests execute on the server *even if* CORS blocks the
    browser from reading the response (so CSRF defense is still required if
    cookies are used).


    **Safe CORS configuration:**

    1. Maintain an **exact allowlist** of trusted origins (e.g.,
    `["https://app.example.com", "https://admin.example.com"]`)—never use
    substring/regex matching without anchors or wildcard reflection.

    2. If `Origin` is in the allowlist, return `Access-Control-Allow-Origin:
    <origin>`, `Vary: Origin`, and (only if cookies/credentials are needed)
    `Access-Control-Allow-Credentials: true`.

    3. On `OPTIONS` preflight, return `Access-Control-Allow-Methods: GET, POST,
    PUT, DELETE`, `Access-Control-Allow-Headers: Authorization, Content-Type`,
    and `Access-Control-Max-Age: 600` to cache preflight responses.
verifiedAt: "2026-12-02"
sources:
  - title: "Fetch Living Standard — CORS Protocol"
    org: "WHATWG"
    url: "https://fetch.spec.whatwg.org/"
    type: "standard"
    verifiedAt: "2026-12-02"
  - title: "Cross-Origin Resource Sharing (CORS)"
    org: "MDN Web Docs"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS"
    type: "official-doc"
    verifiedAt: "2026-12-02"
---

## Beginner

**Cross-Origin Resource Sharing (CORS)** is a browser security mechanism that relaxes the **Same-Origin Policy (SOP)**. By default, a browser allows JavaScript on `https://app.example.com` to read responses only from `https://app.example.com`. If your frontend needs to call `https://api.example.com`, the API must opt in using `Access-Control-Allow-Origin` headers.

**Analogy:** Imagine your browser is a strict personal assistant. By default, it will not let a stranger's website read your bank statements from another tab. CORS is the bank putting a signed note on the envelope saying, "Yes, `https://app.example.com` is allowed to read this."

```mermaid
sequenceDiagram
  participant B as Browser (app.example.com)
  participant API as API (api.example.com)

  B->>API: OPTIONS /orders (Origin, Access-Control-Request-Method: POST)
  API-->>B: 204 No Content (Allow-Origin, Allow-Methods, Max-Age)
  B->>API: POST /orders (Origin, Authorization, JSON body)
  API-->>B: 200 OK (Access-Control-Allow-Origin, Vary: Origin)
```

### When to use CORS
- **Separate frontend and API domains:** e.g., `https://app.example.com` calling `https://api.example.com`.
- **Public read-only APIs:** Returning `Access-Control-Allow-Origin: *` (without credentials) so any web client can fetch public data.

### When not to use CORS
- **As an authentication or authorization control:** Non-browser clients (`curl`, scripts, mobile apps) ignore CORS headers completely. Always authenticate and authorize requests on the server.

## Intermediate

CORS is frequently misunderstood, leading to both **broken preflight caching** and **critical data-exfiltration vulnerabilities**.

### Trade-offs and failure modes
- **Reflecting `Origin` blindly:** Echoing `req.headers.origin` with `Access-Control-Allow-Credentials: true` allows *any* site on the internet to read authenticated responses from your API.
- **Regex pitfalls:** Checking `origin.endsWith("example.com")` matches `https://evil-example.com`. Always use an exact `Set` lookup or anchor subdomains carefully (`^https://[a-z0-9-]+\.example\.com$`).
- **Simple requests bypass preflight:** A cross-origin `<form>` or `fetch` with `Content-Type: text/plain` sends the `POST` *before* checking CORS. CORS only blocks reading the response—meaning state changes still happen unless you defend against CSRF!
- **Preflight latency:** Every non-simple request incurs an extra `OPTIONS` round trip unless `Access-Control-Max-Age` is set.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `Access-Control-Max-Age` | `600–7200 seconds` | Caches preflight `OPTIONS` responses in the browser |
| `Vary: Origin` | Always when dynamic | Prevents CDNs from poisoning cached CORS headers |
| `Access-Control-Allow-Methods` | Exact needed verbs | Avoids exposing unused methods like `TRACE` |
| `Access-Control-Allow-Credentials` | `true` only if cookies/auth needed | Never combine with `*` |

### Common mistakes
- **Forgetting `Vary: Origin` behind a CDN:** Causes intermittent CORS failures when one origin's response is served from cache to another origin.
- **Requiring auth on `OPTIONS` preflight:** Browsers never send cookies or `Authorization` headers on `OPTIONS` preflight requests; returning `401` on `OPTIONS` breaks all cross-origin API calls.
- **Relying on CORS for security:** Treating CORS as a substitute for CSRF tokens or server-side authorization.

## Worked Example

A CORS preflight and response header handler with an exact origin allowlist:

```typescript
const ALLOWED_ORIGINS = new Set([
  "https://app.example.com",
  "https://admin.example.com",
]);

export function applyCorsHeaders(req: Request, headers: Headers): Response | null {
  const origin = req.headers.get("origin");

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Credentials", "true");
  }

  // Handle preflight OPTIONS without requiring authentication
  if (req.method === "OPTIONS") {
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
    return new Response(null, { status: 204, headers });
  }

  return null;
}
```

Example HTTP exchange:

```http
OPTIONS /v1/orders HTTP/1.1
Host: api.example.com
Origin: https://app.example.com
Access-Control-Request-Method: POST
Access-Control-Request-Headers: authorization, content-type

HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://app.example.com
Access-Control-Allow-Credentials: true
Access-Control-Allow-Methods: GET, POST, PUT, DELETE
Access-Control-Allow-Headers: Authorization, Content-Type
Access-Control-Max-Age: 600
Vary: Origin
```
