---
slug: session-management
number: 326
title: Session Management
track: security-engineering
summary: >-
  Maintaining authenticated state safely with unpredictable IDs, hardened
  cookies, timeouts, rotation, and server-side revocation.
prerequisites:
  - authentication-vs-authorization
related:
  - csrf
  - xss
  - jwt-pitfalls
quiz:
  beginner:
    - question: >-
        Which cookie attribute prevents client-side JavaScript from reading a
        session cookie via `document.cookie`?
      options:
        - Secure
        - HttpOnly
        - SameSite
        - Max-Age
      answer: 1
      explanation: >-
        `HttpOnly` blocks JavaScript from reading the cookie, reducing session
        token theft via XSS (though XSS can still make authenticated requests).
    - question: Why must session identifiers be generated using a CSPRNG?
      options:
        - To make cookies smaller
        - >-
          To make session IDs unpredictable so attackers cannot guess or brute
          force another user's active session
        - To allow browsers to cache HTML pages
        - To disable TLS requirements
      answer: 1
      explanation: >-
        Sequential or predictable session IDs let attackers hijack active
        sessions simply by incrementing or guessing values.
    - question: >-
        When should an application rotate (regenerate) a user's session ID?
      options:
        - Never, until the browser is uninstalled
        - >-
          Upon authentication and any privilege change (e.g., MFA step-up or
          password reset)
        - Only when the user clicks a marketing link
        - Every time a static CSS file is loaded
      answer: 1
      explanation: >-
        Rotating the session ID after login or privilege elevation prevents
        session fixation attacks.
  intermediate:
    - question: >-
        Why does `HttpOnly` alone not completely eliminate the impact of XSS or
        CSRF?
      options:
        - Browsers ignore `HttpOnly` over HTTPS
        - >-
          XSS can still trigger authenticated requests on the user's behalf, and
          CSRF still attaches cookies automatically unless `SameSite` or CSRF
          tokens are enforced
        - "`HttpOnly` disables `Secure` cookies"
        - "`HttpOnly` only works on GET requests"
      answer: 1
      explanation: >-
        `HttpOnly` protects the raw cookie value from exfiltration, not from
        forged or in-page requests; pair it with XSS output encoding, CSP,
        `SameSite`, and CSRF tokens.
    - question: >-
        What is the difference between idle timeout and absolute timeout for a
        session?
      options:
        - >-
          Idle timeout expires a session after inactivity; absolute timeout
          forces re-authentication after a maximum total lifetime regardless of
          activity
        - Idle timeout only applies to mobile apps
        - Absolute timeout never expires if the user stays active
        - They are identical settings
      answer: 0
      explanation: >-
        Both timeouts are needed: idle timeouts protect unattended devices,
        while absolute timeouts cap how long a stolen session can be kept alive.
    - question: >-
        What happens if a web app's "Logout" button only deletes the cookie in
        the browser without invalidating the session server-side?
      options:
        - Nothing; the session is destroyed everywhere
        - >-
          A previously captured session cookie or token remains valid until
          natural expiration
        - The user's password is automatically reset
        - TLS connections are terminated globally
      answer: 1
      explanation: >-
        Server-side session revocation ensures that stolen or logged-out session
        identifiers are immediately rejected.
scenario:
  prompt: >
    Your security audit finds that a web application stores session IDs in
    `localStorage`, never expires sessions as long as the user makes a request
    every 12 hours, does not rotate session IDs after login, and implements
    logout by only clearing `localStorage` on the client.

    Identify all session management risks and design the hardened replacement.
  hints:
    - >-
      Cover storage (`HttpOnly; Secure; SameSite` cookies vs `localStorage`),
      session fixation, idle + absolute timeouts, and server-side revocation.
  answer: >
    1. **Risks:** `localStorage` is readable by any XSS payload; missing
    rotation enables session fixation; missing absolute timeout allows indefinite
    session replay; client-only logout leaves stolen tokens active.

    2. **Hardened Design:**
       - Issue opaque, 128+ bit CSPRNG session IDs stored in `Set-Cookie` with
         `Secure; HttpOnly; SameSite=Lax` (plus CSRF token for state changes).
       - Rotate the session ID on login, MFA step-up, and password change,
         invalidating the pre-login session.
       - Enforce both an **idle timeout** (e.g., 30 min) and an **absolute
         timeout** (e.g., 8–12 hours) in the server-side session store (Redis).
       - On logout, password change, or suspected compromise, delete the session
         record server-side and clear the cookie.

    3. **Validation:** Inspect `Set-Cookie` headers in automated tests, verify
    old session IDs return `401` after login rotation and logout, and test both
    idle and absolute expiration.
---

## Beginner

**Session management** securely maintains a user's authenticated state across stateless HTTP requests. A secure login flow is not enough if an attacker can guess, steal, fixate, or indefinitely replay an active session.

For a browser-based application, hardened session cookies use:
- **`Secure`**: ensures the browser only sends the cookie over HTTPS, never plaintext HTTP.
- **`HttpOnly`**: prevents client-side JavaScript from reading the cookie via `document.cookie`, reducing cookie theft through XSS.
- **`SameSite=Lax` (or `Strict`)**: restricts cross-site cookie transmission to reduce CSRF risks.
- **CSPRNG session IDs**: at least 128 bits of cryptographic randomness so session identifiers cannot be guessed or enumerated.
- **Server-side timeouts and revocation**: idle timeouts, absolute timeouts, and real server-side invalidation on logout.

```mermaid
flowchart LR
  Login["User Authenticates"] --> Rotate["Rotate Session ID (prevent fixation)"]
  Rotate --> Cookie["Set-Cookie: Secure; HttpOnly; SameSite=Lax"]
  Cookie --> Store["Server Store: Idle + Absolute TTL"]
  Store --> Logout["Logout / Password Change -> Server-Side Revoke"]
```

## Intermediate

Production session management must defend against **session hijacking**, **session fixation**, and **stale sessions**:

| Control | Purpose | Recommended Practice |
| --- | --- | --- |
| **Session Rotation** | Blocks session fixation | Regenerate session ID on login, MFA, and privilege change |
| **Idle Timeout** | Protects unattended terminals | Expire after 15–30 min of inactivity (app-dependent) |
| **Absolute Timeout** | Caps stolen session lifetime | Force re-auth after 8–24 hours even if active |
| **Server-Side Revocation** | Ensures logout actually works | Delete session from Redis/DB on logout, password reset, or risk alert |

### Common Mistakes and Validation
- **Storing session tokens in `localStorage`:** Any XSS vulnerability can immediately exfiltrate the token.
- **Assuming `HttpOnly` stops all XSS/CSRF:** `HttpOnly` prevents reading the cookie, not triggering authenticated `fetch()` requests from an XSS payload or cross-origin form posts without CSRF defenses.
- **Client-only logout:** Clearing a browser cookie without invalidating the server-side session record leaves a stolen cookie valid until expiration.
- **Validation:** Verify `Set-Cookie` flags in automated integration tests, confirm pre-login session IDs are rejected after login rotation, and test that logged-out or expired cookies immediately return `401` across all protected endpoints.

## Worked Example

Hardened Express/Node session cookie configuration with rotation and server-side revocation:

```typescript
// Issue hardened cookie after login (rotating any prior session ID)
app.post("/api/login", async (req, res) => {
  const user = await authenticateUser(req.body.email, req.body.password);
  if (!user) return res.status(401).end();

  if (req.cookies?.sid) {
    await sessionStore.revoke(req.cookies.sid); // Prevent session fixation
  }

  const newSessionId = crypto.randomBytes(32).toString("hex");
  await sessionStore.create(newSessionId, {
    userId: user.id,
    idleTtlSeconds: 1800,
    absoluteExpiresAt: Date.now() + 8 * 3600 * 1000,
  });

  res.cookie("sid", newSessionId, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 8 * 3600 * 1000,
  });
  return res.status(200).json({ ok: true });
});
```
