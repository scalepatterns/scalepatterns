---
slug: case-snap-mcp-gateway-identity
number: 409
title: "Snap: MCP Gateway & User Identity Propagation"
track: "ai-production-case-studies"
summary: >-
  Fixing production authorization failures where agent tool calls lose
  end-user identity across microservice hops behind an MCP gateway.
prerequisites:
  - mcp-servers
  - authorization-for-agents
  - oauth
related:
  - mcp-server-trust
  - mcp-gateway-identity
  - case-cloudflare-kv-cache-isolation
quiz:
  beginner:
    - question: >-
        Why do MCP tool calls that worked on a developer's laptop frequently fail
        authorization in production?
      options:
        - Production servers disable HTTPS
        - >-
          Local tests use a personal static token, whereas production services
          sit behind an MCP gateway where end-user identity gets dropped or
          replaced by a generic service account
        - MCP servers cannot parse JSON in production
        - OAuth tokens only work on localhost
      answer: 1
      explanation: >-
        Without explicit identity propagation across agent -> MCP gateway ->
        backend service hops, downstream APIs either reject anonymous calls or
        dangerous service-account over-privileging occurs.
    - question: >-
        What is the security danger of fixing a '401 Unauthorized' MCP tool
        failure by giving the MCP server a broad admin service token?
      options:
        - Latency increases by 10 hours
        - >-
          Confused deputy / privilege escalation: any user interacting with the
          agent can trigger admin actions across other users' data
        - Tokens expire every millisecond
        - JSON schemas stop validating
      answer: 1
      explanation: >-
        Downstream services must enforce permissions on behalf of the specific
        calling user, not trust a shared all-powerful agent identity.
    - question: >-
        What architectural component centralizes auth, token exchange, and
        policy checks for enterprise MCP tool integrations?
      options:
        - A browser CSS file
        - >-
          An MCP Gateway that validates user identity, exchanges scoped
          tokens (e.g., OBO / RFC 8693), and audits every tool call
        - A local SQLite cache inside the LLM weights
        - Unauthenticated public webhooks
      answer: 1
      explanation: >-
        Centralizing token exchange, audience scoping, and audit logging in an
        MCP Gateway prevents every team from reinventing fragile auth glue.
  intermediate:
    - question: >-
        In an MCP Gateway architecture, how does OAuth On-Behalf-Of (OBO /
        Token Exchange) solve multi-hop tool authorization safely?
      options:
        - By sharing the user's raw password in plaintext headers
        - >-
          By exchanging the incoming user token for a short-lived,
          audience-restricted, downscoped token carrying both user identity and
          agent/tool constraints
        - By disabling RBAC checks in downstream microservices
        - By caching one user's token globally for all tenants
      answer: 1
      explanation: >-
        Downscoped OBO tokens preserve `sub` (who the user is), `aud` (which
        downstream API may accept it), and narrow scopes—blocking lateral token
        replay.
    - question: >-
        Why must an MCP Gateway enforce tool-level scope intersection (user
        permissions INTERSECT allowed agent scopes) rather than just forwarding
        full user tokens?
      options:
        - To make tokens longer
        - >-
          Even if a user has delete/admin permissions in the UI, a read-only
          assistant should not inherit destructive scopes vulnerable to prompt
          injection
        - Microservices reject tokens shorter than 4 KB
        - Forwarding tokens prevents logging
      answer: 1
      explanation: >-
        Intersecting user privileges with the agent's narrow allowed scopes
        contains blast radius if prompt injection hijacks a tool call.
    - question: >-
        What happens if an MCP Gateway caches tool discovery or tool results
        without keying by user/tenant identity and permission set?
      options:
        - Cross-user data leakage or stale permission bypass
        - Lower network utilization with zero risk
        - Automatic JWT rotation
        - Faster TLS handshakes
      answer: 0
      explanation: >-
        Both tool outputs and dynamic tool lists can vary by user entitlements,
        so caches must include user/permission scope keys.
scenario:
  prompt: >
    Your internal AI assistant uses an MCP server to query Jira and internal
    analytics APIs. Everything worked on localhost using the developer's
    personal API key. In production behind your API gateway, every tool call
    returns `403 Forbidden` because the MCP server only sees the agent service's
    mTLS identity, not the human employee.


    A teammate suggests giving the MCP server a global read-all admin key.
    Explain why that fails security review and design the MCP Gateway
    identity-propagation fix.
  hints:
    - >-
      Use OAuth token exchange (OBO) or signed short-lived user-context tokens
      with `sub`, `act` (actor/agent), and narrow `scope`/`aud`.
    - >-
      Enforce scope intersection (`user_perms ∩ agent_allowed_tools`) and
      centralized audit logs at the MCP Gateway.
  answer: >
    1. **Why admin key fails:** A shared global key creates a classic confused
    deputy vulnerability—any employee (or prompt injection) can read restricted
    HR/executive Jira tickets or analytics rows.

    2. **MCP Gateway Token Exchange:** Authenticate the human user at the edge,
    pass their assertion to an **MCP Gateway**, and perform OAuth 2.0 Token
    Exchange (RFC 8693) to mint a short-lived token (`TTL ~60–120s`) containing
    `sub` (employee), `act` (agent ID), target `aud` (Jira/Analytics), and
    `scope = user_scopes ∩ agent_max_scopes`.

    3. **Downstream Enforcement & Audit:** Downstream services enforce RBAC/ABAC
    on `sub` + `scope`, and the MCP Gateway logs `(user_id, agent_id, tool,
    args_hash, outcome)` for every invocation.
tradeoff:
  constraint: >-
    Agent tool calls that work locally with static developer keys fail in
    multi-service production when end-user identity gets stripped between the
    agent runtime and downstream MCP tools.
  decision: >-
    Place an MCP Gateway at the tool boundary to verify user assertions, mint
    short-lived downscoped On-Behalf-Of tokens, and enforce centralized
    authorization and audit logs.
  tradeoffAccepted: >-
    Added gateway network hop, OAuth token-exchange complexity, and friction
    updating legacy downstream services to validate user+actor claims.
  flipCondition: >-
    For single-tenant internal batch jobs with no interactive user context,
    narrow workload IAM roles (without user delegation) are simpler.
---

## Beginner

One of the most common surprises when moving AI agents from laptop demos to production is **broken identity**: on localhost, an MCP server uses your personal API token and everything works. In production, the request hops from User → Frontend → Agent Service → MCP Gateway → Microservice, and somewhere along the way **who the user actually is** gets lost.

**Analogy:** Imagine a concierge (the AI agent) walking up to a bank teller on your behalf. If the concierge leaves your ID at the door and only shows their own building badge, the teller either refuses service (`403`) or—if the teller lets the concierge open *anyone's* vault—you have a security disaster.

```mermaid
flowchart LR
  User["End User (JWT / Session)"] --> Agent["Agent Runtime"]
  Agent --> GW["MCP Gateway (Validate + Downscope OBO Token)"]
  GW -- "sub=user, act=agent, scope=read_only" --> Tool["Downstream Microservice (Enforces User ACL)"]
```

### Why "just use a service account" breaks security
1. **Confused deputy:** An agent holding broad service credentials lets low-privilege users access restricted data.
2. **Prompt injection blast radius:** A malicious document retrieved by the agent could trick it into calling high-privilege tools if user permissions aren't enforced downstream.
3. **Broken audit trails:** Security logs only show `agent-service` did it, hiding which human triggered the action.

## Intermediate

### Identity Propagation Patterns Across MCP Hops

| Pattern | Security Strength | Trade-Off |
| :--- | :--- | :--- |
| **Shared Service Key** | Broken (confused deputy) | Never use for user-scoped data |
| **Raw Token Passthrough** | Weak (over-privileged replay) | Any compromised tool receives full user session token |
| **MCP Gateway + OAuth Token Exchange (OBO)** | Strong (least privilege) | Requires gateway + STS/token-exchange integration |

### Three rules for an enterprise MCP Gateway
1. **Scope intersection:** Grant `effective_scope = user_permissions ∩ agent_allowed_scopes`, never more than either party is allowed.
2. **Audience (`aud`) & short TTL:** Mint tokens bound strictly to the target downstream service (`aud`) expiring in seconds/minutes so stolen tokens cannot be replayed laterally.
3. **Dual identity (`sub` + `act`):** Downstream audit logs record both *who* authorized the call (`sub`) and *which agent* executed it (`act`).

### Operational traps in multi-service MCP deployments
- **Async background jobs losing user context:** When an agent kicks off a deferred workflow, bind a short-lived delegated refresh or scoped job token with explicit expiration rather than falling back to an unrestricted global worker key.
- **Unfiltered `tools/list` discovery:** If every user's LLM prompt sees admin tools they lack permission to invoke, the model wastes turns attempting forbidden calls and leaks internal capability metadata.
- **Tenant-scoped caching:** Any gateway cache for tool results or schemas must include `(tenant_id, user_sub, role_hash)` in its cache key.

## Worked Example

An illustrative MCP Gateway authorization & scope-intersection policy check before exchanging an On-Behalf-Of token for a downstream tool:

```ts
interface GatewayRequest {
  userId: string;
  userScopes: string[];
  agentAllowedScopes: string[];
  requiredToolScope: string;
  targetAudience: string;
}

function authorizeMcpToolCall(req: GatewayRequest): {
  allowed: boolean;
  effectiveScopes: string[];
  reason?: string;
} {
  const userSet = new Set(req.userScopes);
  const effectiveScopes = req.agentAllowedScopes.filter((s) => userSet.has(s));

  if (!effectiveScopes.includes(req.requiredToolScope)) {
    return {
      allowed: false,
      effectiveScopes,
      reason: `Denied for user=${req.userId} on aud=${req.targetAudience}: missing intersected scope ${req.requiredToolScope}`,
    };
  }
  return { allowed: true, effectiveScopes };
}

console.log(
  authorizeMcpToolCall({
    userId: "emp_42",
    userScopes: ["jira:read", "jira:write"],
    agentAllowedScopes: ["jira:read"], // Read-only assistant
    requiredToolScope: "jira:write",
    targetAudience: "https://jira-proxy.internal",
  })
);
```
