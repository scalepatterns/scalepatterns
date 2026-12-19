---
slug: authentication-vs-authorization
number: 325
title: Authentication vs Authorization
track: security-engineering
summary: >-
  Authentication establishes who or what is making a request; authorization
  enforces what that identity is permitted to do.
prerequisites: []
related:
  - oauth
  - idor-bola
  - trust-boundaries
quiz:
  beginner:
    - question: What is the difference between authentication and authorization?
      options:
        - >-
          Authentication establishes who you are; authorization determines what
          you are allowed to do
        - Authentication is only for APIs; authorization is only for browsers
        - They are synonyms for password hashing
        - Authorization always happens before authentication
      answer: 0
      explanation: >-
        Authentication verifies identity (AuthN), while authorization enforces
        permissions and access policies for that identity (AuthZ).
    - question: >-
        A user logs in with valid SSO and MFA, then changes the URL from
        `/api/users/10` to `/api/users/11` and views another customer's data.
        What failed?
      options:
        - Authentication
        - Authorization
        - TLS handshake
        - DNS resolution
      answer: 1
      explanation: >-
        The user was properly authenticated, but the server failed to enforce
        authorization checks on the target resource.
    - question: Where must authorization always be enforced?
      options:
        - Only in React/frontend UI components by hiding buttons
        - Only during initial login
        - Server-side on every protected operation and resource
        - Inside browser cookies
      answer: 2
      explanation: >-
        Hiding UI buttons is UX, not security; attackers can call backend APIs
        directly, so authorization must be enforced server-side on every request.
  intermediate:
    - question: >-
        How do RBAC and ABAC differ when implementing server-side
        authorization?
      options:
        - RBAC uses encryption while ABAC uses plaintext
        - >-
          RBAC grants permissions based on assigned roles; ABAC evaluates
          attributes of the user, resource, action, and environment (e.g.,
          tenant ID, ownership, time)
        - ABAC cannot be used in cloud APIs
        - RBAC does not require authentication
      answer: 1
      explanation: >-
          RBAC is simple for coarse roles (admin, editor), while ABAC or
          relationship-based checks (ReBAC) handle fine-grained ownership and
          multi-tenant rules.
    - question: >-
        Why is checking `if (req.user)` insufficient for a protected admin
        endpoint?
      options:
        - "`req.user` is always undefined in HTTPS"
        - >-
          It only verifies authentication (that someone is logged in), not
          authorization (that this user has the admin role or resource
          permission)
        - It breaks CORS preflight requests
        - It causes password hashes to leak
      answer: 1
      explanation: >-
        Confusing "is authenticated" with "is authorized" allows any
        low-privilege registered user to invoke privileged endpoints.
    - question: >-
        How should an organization validate authorization controls across its
        APIs?
      options:
        - Check that the login page rejects wrong passwords
        - >-
          Write automated negative integration tests (cross-tenant, low-role,
          unauthenticated) for every endpoint and run periodic pentests
        - Rely on frontend route guards
        - Disable HTTP 403 responses
      answer: 1
      explanation: >-
        Negative authorization tests verify that cross-user, cross-tenant, and
        privilege-escalation requests consistently fail closed with HTTP 403.
scenario:
  prompt: >
    Your SaaS platform uses corporate SSO with MFA. During a security review, a
    tester logs in as a standard "Viewer" in Tenant A and successfully sends a
    `DELETE /api/deployments/prod-123` request belonging to Tenant B because the
    frontend only hides the Delete button for Viewers.

    Explain the root cause and how to fix and validate authorization across the
    API.
  hints:
    - >-
      Distinguish between authentication (SSO/MFA worked) and missing
      server-side role + tenant/resource authorization.
  answer: >
    1. **Root Cause:** Authentication succeeded, but authorization was enforced
    only in the frontend UI. The backend endpoint did not verify either the
    caller's role (`Viewer` vs `Admin`) or tenant/resource ownership (`Tenant A`
    vs `Tenant B`).

    2. **Controls:**
       - Add server-side authorization middleware/policy checks on every
         protected endpoint, failing closed (`403 Forbidden`) by default.
       - Verify both **action permission** (role/scope allows `delete:deployment`)
         and **object/tenant ownership** (`deployment.tenantId === caller.tenantId`).
       - Derive `caller.tenantId` and `roles` from the verified server-side
         session or signed token, never from request body/headers.

    3. **Validation:** Add automated negative integration tests asserting `403`
    when a Viewer or cross-tenant user calls `DELETE /api/deployments/{id}`, and
    audit all routes in CI for missing authz middleware.
---

## Beginner

**Authentication (AuthN)** establishes *who or what* is making a request. **Authorization (AuthZ)** determines *what that authenticated identity is permitted to do*.

- **Authentication = Who are you?** (e.g., logging in with SSO + MFA, or a workload proving identity via mTLS/OIDC).
- **Authorization = What are you allowed to do?** (e.g., checking whether that user can modify a production deployment, read a customer's records, or call an admin API).

```mermaid
flowchart LR
  Req["Incoming Request"] --> AuthN{"AuthN: Valid Identity?"}
  AuthN -- "No" --> R401["401 Unauthorized"]
  AuthN -- "Yes" --> AuthZ{"AuthZ: Permitted for Action & Resource?"}
  AuthZ -- "No" --> R403["403 Forbidden"]
  AuthZ -- "Yes" --> Allow["Execute Operation"]
```

Both are necessary, and they solve different security problems. A successfully authenticated user can still attempt to access resources belonging to another user or escalate to administrative actions. For example, an engineer signing in with corporate SSO and MFA is authenticated, but authorization still checks whether they are permitted to modify a particular production deployment or view customer records. Authorization must always be enforced server-side on every protected operation.

## Intermediate

The most common authorization failure in production APIs is **enforcing permissions only in the UI** or **checking only that a user is logged in** (`if (!user) return 401`) without checking *which* role, scope, or object they are allowed to touch.

### Choosing an Authorization Model

| Model | Best Used For | Example |
| --- | --- | --- |
| **RBAC (Role-Based)** | Coarse operational roles | `admin`, `editor`, `viewer` |
| **ABAC (Attribute-Based)** | Contextual & multi-tenant rules | `user.tenant_id == resource.tenant_id && env == "staging"` |
| **ReBAC (Relationship-Based)** | Complex sharing graphs (docs, folders) | `user` is `owner` of `parent_folder` |

### Common Mistakes and Validation
- **Trusting client-supplied tenant or role fields:** Never read `tenantId` or `isAdmin` from the JSON body; derive identity and entitlements from the verified token/session.
- **Failing open:** If an authorization check throws an error or a route forgets to register authz middleware, default to **deny (`403`)**.
- **Validation:** Maintain automated negative integration tests in CI verifying that unauthenticated requests return `401` and cross-tenant or low-privilege requests consistently return `403`. Also audit route definitions automatically so no newly added endpoint can accidentally omit authorization middleware.

## Worked Example

Server-side authorization must verify both the caller's role/permissions and the target resource's tenant/ownership on every protected route:

```typescript
// Enforce both action-level permission and tenant/object ownership server-side
app.delete("/api/deployments/:id", requireAuth, async (req, res) => {
  const { userId, tenantId, role } = req.auth; // From verified JWT/session

  if (role !== "admin" && role !== "deployer") {
    return res.status(403).json({ error: "Insufficient role permissions" });
  }

  const deployment = await db.deployments.findUnique({
    where: { id: req.params.id },
  });

  if (!deployment || deployment.tenantId !== tenantId) {
    return res.status(403).json({ error: "Access denied to deployment" });
  }

  await db.deployments.delete({ where: { id: deployment.id } });
  await auditLog.record({ actor: userId, action: "deployment.delete", target: deployment.id });
  return res.status(204).end();
});
```
