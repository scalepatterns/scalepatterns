---
slug: security-headers-csp
number: 343
title: Security Headers & CSP
track: security-engineering
summary: >-
  Browser-enforced HTTP defenses including Content-Security-Policy, HSTS,
  X-Content-Type-Options, Referrer-Policy, and frame-ancestors.
prerequisites:
  - xss
related:
  - cors
  - csrf
  - defense-in-depth
quiz:
  beginner:
    - question: What is the primary purpose of Content-Security-Policy (CSP)?
      options:
        - >-
          To instruct the browser which sources of scripts, styles, frames, and
          connections are allowed to execute or load, reducing XSS impact
        - To encrypt database backups
        - To replace server-side authentication
        - To compress JavaScript bundles
      answer: 0
      explanation: >-
        CSP acts as defense in depth in the browser: even if an attacker
        injects a `<script>` tag, a strict CSP blocks it from executing.
    - question: >-
        What does `Strict-Transport-Security` (HSTS) instruct the browser to do?
      options:
        - Allow HTTP fallback on port 80
        - >-
          Automatically upgrade and enforce HTTPS-only connections for the
          domain for a specified `max-age`
        - Disable TLS certificate checks
        - Store cookies in `localStorage`
      answer: 1
      explanation: >-
        HSTS protects users against SSL-stripping downgrade attacks on insecure
        networks.
    - question: >-
        Which directive/header prevents other websites from embedding your app
        inside an `<iframe>` (mitigating clickjacking)?
      options:
        - "`X-Content-Type-Options: nosniff`"
        - "`Content-Security-Policy: frame-ancestors 'none'`"
        - "`Referrer-Policy: no-referrer`"
        - "`Cache-Control: no-store`"
      answer: 1
      explanation: >-
        `frame-ancestors` in CSP (the modern replacement for `X-Frame-Options`)
        blocks clickjacking by forbidding unauthorized framing.
  intermediate:
    - question: >-
        Why does including `'unsafe-inline'` in `script-src` severely weaken a
        CSP?
      options:
        - It breaks CSS styling
        - >-
          It allows inline `<script>` tags and event handlers (`onerror=...`) to
          execute, which is the exact vector most XSS payloads use
        - It disables HTTPS
        - It blocks all external API calls
      answer: 1
      explanation: >-
          A strong CSP avoids `'unsafe-inline'` and `'unsafe-eval'` in
          `script-src`, using cryptographic nonces or hashes instead.
    - question: >-
        How should a team safely roll out a strict CSP on a large existing web
        app without breaking production?
      options:
        - Deploy `Content-Security-Policy` in enforce mode immediately with no testing
        - >-
          Deploy `Content-Security-Policy-Report-Only` first with a `report-to`
          endpoint, fix legitimate violations, then switch to enforcing mode
        - Allow `https://*` and `'unsafe-inline'` permanently
        - Disable JavaScript across the entire site
      answer: 1
      explanation: >-
        `Report-Only` mode collects real browser violation telemetry without
        blocking users, letting you tighten the policy safely.
    - question: "What does `X-Content-Type-Options: nosniff` prevent?"
      options:
        - SQL injection
        - >-
          Browsers MIME-sniffing an uploaded text/image file and executing it as
          JavaScript or HTML
        - Brute-force logins
        - DNS cache poisoning
      answer: 1
      explanation: >-
        `nosniff` forces the browser to honor the declared `Content-Type` rather
        than guessing executable script/HTML types.
scenario:
  prompt: >
    A security scan of your customer web portal shows missing HTTP security
    headers, and the current CSP is `default-src * 'unsafe-inline'
    'unsafe-eval'`.

    Design a hardened header set, explain how to eliminate `'unsafe-inline'`,
    and describe how to roll it out safely.
  hints:
    - >-
      Include HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
      `Permissions-Policy`, and a nonce-based CSP deployed via
      `Content-Security-Policy-Report-Only` first.
  answer: >
    1. **Hardened Header Set:**
       - `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'nonce-<random>' 'strict-dynamic'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';`
       - `Strict-Transport-Security`: `max-age=31536000; includeSubDomains`
       - `X-Content-Type-Options`: `nosniff`
       - `Referrer-Policy`: `strict-origin-when-cross-origin`
       - `Permissions-Policy`: disable unused features (`camera=(), microphone=(), geolocation=()`).

    2. **Eliminate `'unsafe-inline'`:** Move inline scripts to external bundled
    files or attach a fresh per-request CSPRNG `nonce` to legitimate `<script>`
    tags.

    3. **Safe Rollout & Validation:** Ship first with
    `Content-Security-Policy-Report-Only` pointing to a `report-to` collector,
    resolve any third-party script/style violations, then flip to enforcing
    mode. Validate headers in CI integration tests and browser DevTools.
---

## Beginner

**HTTP security headers** instruct modern browsers to enforce built-in protections on your web application. While they do **not** replace secure coding, output encoding, or server-side authorization, they provide strong defense in depth in the user's browser against XSS, clickjacking, MIME confusion, and protocol downgrade attacks.

| Header | Purpose | Recommended Baseline |
| --- | --- | --- |
| **Content-Security-Policy** | Restricts where scripts, styles, and frames can load/run | Nonce-based `script-src`, `object-src 'none'`, `frame-ancestors 'none'` |
| **Strict-Transport-Security** | Forces HTTPS and blocks downgrade attacks | `max-age=31536000; includeSubDomains` |
| **X-Content-Type-Options** | Prevents MIME-type sniffing attacks | `nosniff` |
| **Referrer-Policy** | Limits sensitive URL/query leakage to third parties | `strict-origin-when-cross-origin` |
| **Permissions-Policy** | Disables unused browser APIs (camera, mic, geo) | `camera=(), microphone=(), geolocation=()` |

## Intermediate

**Content Security Policy (CSP)** is the most impactful—and most commonly misconfigured—security header.

A weak CSP such as `script-src * 'unsafe-inline'` provides almost no XSS protection because an attacker can still inject `<script>...</script>` or load scripts from any domain. To make CSP effective:
1. **Avoid `'unsafe-inline'` and `'unsafe-eval'`** in `script-src`. Use per-response cryptographic **nonces** or **hashes** for any required inline scripts.
2. **Set `object-src 'none'` and `base-uri 'self'`** to block plugin execution and `<base>` tag hijacking.
3. **Set `frame-ancestors 'none'` (or trusted origins)** to stop clickjacking.
4. **Roll out with `Content-Security-Policy-Report-Only`** first so you catch legitimate third-party integrations before enforcing blocks.

### Common Mistakes and Validation
- **Treating CSP as a replacement for XSS output encoding:** CSP is defense in depth; always encode/sanitize untrusted data in templates.
- **Allowing `https:` or broad CDN wildcards in `script-src`:** Attackers can host malicious payloads on allowed public CDNs or JSONP endpoints.
- **Validation:** Inspect live response headers in CI integration tests and browser DevTools, and monitor CSP violation reports during `Report-Only` rollout before switching to enforcement.

## Worked Example

Middleware setting hardened security headers with a per-request CSP nonce:

```typescript
app.use((req, res, next) => {
  const nonce = crypto.randomBytes(16).toString("base64");
  res.locals.cspNonce = nonce;

  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}'`,
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join("; ")
  );
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
```
