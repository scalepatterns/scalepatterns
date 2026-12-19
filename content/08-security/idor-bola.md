---
slug: idor-bola
number: 333
title: Broken Object-Level Authorization (IDOR / BOLA)
track: security-engineering
summary: >-
  Preventing unauthorized access or modification of specific objects by
  enforcing server-side ownership and tenant checks.
verifiedAt: "2026-12-04"
sources:
  - title: "OWASP API Security Top 10 — API1:2023 Broken Object Level Authorization"
    org: "OWASP"
    url: "https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "OWASP Insecure Direct Object Reference Prevention Cheat Sheet"
    org: "OWASP"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html"
    type: "standard"
    verifiedAt: "2026-12-04"
prerequisites:
  - authentication-vs-authorization
related:
  - trust-boundaries
  - audit-logs
  - rate-limiting
quiz:
  beginner:
    - question: >-
        What is Broken Object-Level Authorization (BOLA), often manifested as
        IDOR?
      options:
        - A missing TLS certificate on the load balancer
        - >-
          An application allowing an authenticated user to access or modify a
          specific object (e.g., `/api/orders/1002`) without verifying they are
          authorized for that object
        - A syntax error in a SQL query
        - A browser blocking cross-origin CSS
      answer: 1
      explanation: >-
        BOLA/IDOR occurs when endpoints trust user-supplied object IDs without
        checking ownership, tenant membership, or object-level permissions.
    - question: >-
        Does replacing sequential integer IDs (`/orders/1001`) with random
        UUIDs fix BOLA/IDOR?
      options:
        - Yes, UUIDs are mathematically impossible to leak
        - >-
          No; UUIDs only make IDs harder to guess—if they leak in logs, URLs,
          or shared links, missing authorization still exposes the object
        - Yes, because UUIDs encrypt the database
        - Yes, browsers block requests with UUIDs
      answer: 1
      explanation: >-
        Unpredictable IDs are defense in depth against enumeration, never a
        substitute for server-side authorization checks.
    - question: >-
        Why is BOLA consistently ranked #1 on the OWASP API Security Top 10?
      options:
        - Because WAFs cannot parse JSON
        - >-
          Because object-level ownership rules depend on application business
          logic and cannot be inferred automatically by generic edge firewalls
        - Because HTTP does not support `DELETE` requests
        - Because TLS 1.3 disables cookies
      answer: 1
      explanation: >-
        Only your backend knows whether User A is allowed to view Order 1002;
        automated scanners and WAFs cannot enforce business-logic ownership.
  intermediate:
    - question: >-
        What is the cleanest way to prevent BOLA/IDOR in database queries for
        multi-tenant APIs?
      options:
        - Fetch by `id` first, then hide fields in the frontend
        - >-
          Scope queries directly by the authenticated `tenantId` / `ownerId`
          from the verified session or token (e.g., `WHERE id = $1 AND
          tenant_id = $2`)
        - Encode the object ID in Base64
        - Return HTTP 200 with an empty array when unauthorized
      answer: 1
      explanation: >-
        Embedding tenant/ownership predicates directly in the data-access layer
        or centralized policy guard makes it much harder for a single route to
        forget the check.
    - question: >-
        What is "second-order" or batch BOLA in GraphQL or bulk APIs?
      options:
        - >-
          Checking authorization on the parent object but forgetting to check
          ownership on nested child IDs or arrays of `ids: [...]` passed in a
          bulk request
        - Using HTTP/2 multiplexing
        - Compressing responses with gzip
        - Caching public images on a CDN
      answer: 0
      explanation: >-
        Attackers often pass another tenant's `childId` or include unauthorized
        IDs in a batch array hoping the server only checks the first item.
    - question: How do you test for BOLA/IDOR in CI/CD?
      options:
        - Run a static linter on CSS files
        - >-
          Maintain automated cross-user and cross-tenant integration tests
          where User A attempts to read, update, and delete User B's resources
          and must receive 403/404
        - Check that `/healthz` returns 200
        - Verify TLS cipher suites
      answer: 1
      explanation: >-
        Automated cross-tenant negative tests catch missing ownership checks
        before code reaches production.
scenario:
  prompt: >
    A customer reports that after downloading their invoice at
    `GET /api/v1/invoices/88412`, changing the URL to `88413` downloads
    another company's PDF invoice. Your backend currently authenticates the
    JWT, then runs `SELECT * FROM invoices WHERE id = $1`.

    Design the immediate fix, architectural guardrails to prevent this across
    all endpoints, and validation tests.
  hints:
    - >-
      Include tenant/owner scoping in the query/service layer, consider UUIDs as
      secondary defense, add rate limiting + audit alerts on 403/404 spikes, and
      write cross-tenant tests.
  answer: >
    1. **Immediate Fix:** Update the query and service layer to scope by the
    authenticated caller's `tenant_id` (from the verified JWT, never from query
    params): `SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2`. Return
    `403` or `404` if no matching row exists.

    2. **Architectural Guardrails:**
       - Enforce tenant/ownership context in a shared repository/ORM scope or
         authorization policy layer (e.g., OPA/Casbin/Postgres RLS) rather than
         ad-hoc `if` checks in each controller.
       - Use UUIDv4/ULIDs for public resource IDs as defense in depth against
         enumeration.
       - Apply rate limiting and alert on repeated `403`/`404` enumeration
         patterns.

    3. **Validation:** Add CI integration tests creating two tenants (Tenant A
    and Tenant B) and asserting that Tenant A's token cannot `GET`, `PATCH`, or
    `DELETE` Tenant B's invoices or nested line items.
---

## Beginner

**Broken Object-Level Authorization (BOLA)**—commonly known as **IDOR (Insecure Direct Object Reference)**—occurs when an application allows an authenticated user to access or modify a specific object without verifying that the user is authorized for *that specific object*.

For example, User A logs in legitimately and requests:
`GET /api/orders/1001`
Then User A changes the ID to:
`GET /api/orders/1002`
If the backend returns User B's order simply because User A has a valid login session, object-level authorization is broken.

```mermaid
flowchart LR
  UserA["User A (Valid JWT)"] -->|"GET /api/orders/1002"| API["Backend API"]
  API -->|"Vulnerable: WHERE id = 1002"| Leak["Returns User B's Order!"]
  API -->|"Fixed: WHERE id = 1002 AND owner_id = UserA"| Deny["403 / 404 Denied"]
```

**Key rule:** Authentication proves *who* you are, not *which objects* you own. Using random UUIDs makes IDs harder to guess, but **UUIDs do not fix missing authorization**—if a UUID leaks in a URL, email, or log, an unauthorized user can still access it.

## Intermediate

BOLA/IDOR is the #1 vulnerability on the OWASP API Security Top 10 because generic tools (WAFs, SAST) rarely know your application's ownership rules.

### Defense Patterns

| Layer | Control | Why It Helps |
| --- | --- | --- |
| **Service / Policy Layer** | Explicit `authorize(actor, "read", resource)` check | Centralizes ownership, role, and sharing logic |
| **Data-Access / DB Layer** | Scope queries by `tenant_id` / `owner_id` or Postgres RLS | Prevents a forgotten `if` check in a new endpoint from leaking data |
| **API Design** | Derive `userId`/`tenantId` from verified token, not request body | Stops parameter tampering (`{ "userId": "victim" }`) |
| **Enumeration Defense** | UUIDs + rate limiting + 403/404 anomaly alerts | Slows down and detects probing attempts |

### Common Mistakes and Validation
- **Checking only top-level resources:** Checking ownership on `GET /projects/:id` while leaving `GET /projects/:id/tasks/:taskId` or bulk `POST /exports { ids: [...] }` unchecked allows attackers to bypass parent checks.
- **Trusting `tenantId` in a header or JSON body:** Always extract `tenantId` and `userId` from the verified server-side session or signed JWT, never from client-editable parameters.
- **Returning different error codes inconsistently:** Decide intentionally between `403` and `404` (often `404` prevents confirming whether an object ID exists across tenants).
- **Validation:** Write automated cross-user and cross-tenant integration tests in CI verifying that User A attempting to read, update, or delete User B's objects (including nested and batch IDs) always fails closed.

## Worked Example

Enforce object ownership directly in the data-access and authorization layer, and verify it with automated cross-tenant tests:

```typescript
// VULNERABLE: Looks up by ID only
app.get("/api/orders/:orderId", requireAuth, async (req, res) => {
  const order = await db.orders.findUnique({ where: { id: req.params.orderId } });
  return res.json(order);
});

// FIXED: Scope query by authenticated user's tenantId/userId from verified token
app.get("/api/orders/:orderId", requireAuth, async (req, res) => {
  const order = await db.orders.findFirst({
    where: {
      id: req.params.orderId,
      tenantId: req.auth.tenantId, // Derived strictly from verified JWT/session
    },
  });
  if (!order) return res.status(404).json({ error: "Order not found" });
  return res.json(order);
});
```
