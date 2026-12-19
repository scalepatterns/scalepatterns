---
slug: mcp-gateway-identity
number: 392
title: MCP Gateways & Identity Propagation
track: ai-agents
summary: >-
  Centralizing Model Context Protocol tool discovery, OAuth On-Behalf-Of token
  exchange, scope intersection, and audit logging across microservices.
prerequisites:
  - mcp-servers
  - authorization-for-agents
  - oauth
related:
  - mcp-servers
  - mcp-server-trust
  - case-snap-mcp-gateway-identity
quiz:
  beginner:
    - question: >-
        What problem does an MCP Gateway solve when an organization deploys many
        MCP servers across microservices?
      options:
        - >-
          It provides one central control point for user-identity propagation,
          token exchange, tool allowlisting, rate limits, and audit logging
        - It converts Python into C++
        - It disables authentication on internal tools
        - It trains new LLM weights automatically
      answer: 0
      explanation: >-
        Instead of every MCP server building bespoke OAuth/audit logic, the
        gateway enforces consistent identity and security policies at the tool
        boundary.
    - question: >-
        Why shouldn't an agent pass a single shared super-admin key when calling
        MCP tools for human users?
      options:
        - Admin keys are slower to hash
        - >-
          Users (or prompt injections) could access or mutate data they have no
          permission to touch (confused deputy attack)
        - Admin keys cannot travel over HTTPS
        - JSON-RPC forbids Authorization headers
      answer: 1
      explanation: >-
        Every tool call acting for a human user must carry that user's
        scoped identity downstream.
    - question: >-
        What is 'scope intersection' at an MCP Gateway?
      options:
        - Giving the agent the union of all company permissions
        - Stripping all user IDs from requests
        - >-
          Allowing only permissions held by BOTH the calling user AND the
          agent's minimal policy (`user_scopes ∩ agent_scopes`)
        - Allowing wildcard `*` scopes in production
      answer: 2
      explanation: >-
        Even an admin user's read-only summarization bot should not inherit
        write/delete permissions unnecessarily.
  intermediate:
    - question: >-
        How does OAuth 2.0 Token Exchange (RFC 8693 / OBO) improve security
        across multi-hop MCP tool calls?
      options:
        - >-
          The gateway swaps an incoming user token for a short-lived,
          audience-bound token (`aud` = target service) carrying `sub` and
          `act` claims
        - It broadcasts user cookies to every third-party domain
        - It stores plaintext passwords in Redis
        - It skips token signature verification downstream
      answer: 0
      explanation: >-
        Audience-restricted, short-lived OBO tokens prevent a compromised tool
        or MCP server from replaying the token against unrelated APIs.
    - question: >-
        Why must an MCP Gateway bind tool-discovery responses (`tools/list`) or
        cached outputs to user roles and tenant IDs?
      options:
        - To keep JSON alphabetical
        - Because MCP requires UDP broadcasts
        - To disable rate limiting
        - >-
          Because different users/tenants may see different permitted tools or
          data, and shared caches would leak restricted capabilities or results
      answer: 3
      explanation: >-
        Role-aware filtering and tenant-scoped caching stop metadata and
        output leakage across users.
    - question: >-
        What key telemetry fields belong in every MCP Gateway audit log entry?
      options:
        - Only the HTTP status code
        - Full raw unredacted PII and secret headers
        - >-
          Timestamp, trace ID, user subject (`sub`), agent ID (`act`), tool
          name, argument hash/redacted params, downstream `aud`, and allow/deny
          decision
        - Only model temperature
      answer: 2
      explanation: >-
        Structured, PII-redacted audit logs make forensic attribution clear
        whenever an agent triggers a sensitive action.
scenario:
  prompt: >
    Your engineering org now runs 12 separate MCP servers (GitHub, Jira,
    Snowflake, PagerDuty, Internal Billing). Three teams hard-coded service
    tokens inside their MCP containers, and security blocked production launch
    because billing tools can be discovered by interns and logs don't record
    which employee triggered a tool call.


    Design an MCP Gateway layer to unblock production launch safely.
  hints:
    - >-
      Terminate user/agent auth at the MCP Gateway, filter `tools/list` by user
      entitlements, and mint short-lived audience-bound OBO tokens per backend.
  answer: >
    1. **Central MCP Gateway:** Route all agent -> MCP traffic through a single
    gateway enforcing mTLS/OIDC auth, per-user/tool rate limits, and schema
    validation.

    2. **Entitlement-filtered discovery + OBO Exchange:** Filter `tools/list`
    based on the user's RBAC role so interns don't even see billing mutation
    tools. On `tools/call`, exchange the user assertion via RFC 8693 for a 60s
    token scoped to `aud = target_service` and `scope = user_perms ∩
    agent_policy` with both `sub` and `act`.

    3. **Zero static secrets & unified audit:** Remove hardcoded service tokens
    from MCP containers and emit structured, PII-redacted audit logs linking
    `trace_id`, `sub`, `act`, `tool`, and verdict.
tradeoff:
  constraint: >-
    Point-to-point MCP servers quickly accumulate duplicated auth glue, static
    over-privileged service keys, and lost end-user identity across backend
    hops.
  decision: >-
    Introduce a centralized MCP Gateway handling user-identity verification,
    OAuth On-Behalf-Of token exchange, scope intersection, and unified audit
    logging.
  tradeoffAccepted: >-
    Extra network hop and gateway single-point-of-failure engineering (HA/low
    latency required), plus work to integrate STS token exchange across services.
  flipCondition: >-
    For local single-developer stdio MCP tools or non-user batch agents with one
    narrow IAM role, a full OBO gateway is unnecessary overhead.
---

## Beginner

As AI agents connect to more internal systems over the **Model Context Protocol (MCP)**, managing authentication and permissions separately in every MCP server becomes fragile and dangerous. An **MCP Gateway** acts like an API gateway specifically built for agent tool calls.

**Analogy:** Instead of giving 12 different contractors spare keys to every office in a building, everyone passes through one staffed security desk that checks *whose* request you are carrying, hands you a 5-minute badge good for *one specific door*, and logs every entry.

```mermaid
flowchart LR
  Agent["AI Agent"] --> GW["MCP Gateway (AuthN, Role Filter, Rate Limit, Audit)"]
  GW -- "OAuth OBO Token (sub + act, aud=Jira, TTL=60s)" --> JiraMCP["Jira MCP Server"]
  GW -- "OAuth OBO Token (sub + act, aud=SQL, TTL=60s)" --> SqlMCP["Analytics MCP Server"]
```

### Core jobs of an MCP Gateway
1. **Identity Propagation:** Preserve end-user identity (`sub`) alongside agent identity (`act`) across hops.
2. **Scope Downscoping:** Intersect user rights with the agent's allowed capabilities (`user ∩ agent`).
3. **Filtered Discovery & Audit:** Hide unauthorized tools from `tools/list` and log every tool invocation centrally.

## Intermediate

### Direct MCP Connections vs. MCP Gateway

| Capability | Direct Agent → N MCP Servers | Centralized MCP Gateway |
| :--- | :--- | :--- |
| **Token handling** | Static API keys or raw token forwarding | Short-lived, audience-bound OAuth OBO exchange |
| **Authorization** | Ad-hoc per server (easy to forget) | Consistent policy engine + role-filtered `tools/list` |
| **Blast radius on compromise** | Wide token replay across services | `aud`-pinned tokens expire in seconds |
| **Observability** | Fragmented per-container logs | Unified trace + `(sub, act, tool, decision)` audit stream |

### Watch-outs when operating an MCP Gateway
- **High availability & low latency:** Every agent tool call flows through the gateway, so run it statelessly behind redundant load balancers with strict per-tool timeouts and circuit breakers.
- **Tool poisoning / rug-pull checks:** Pin approved MCP server manifests and tool schemas at the gateway so third-party servers cannot silently mutate tool descriptions to inject hidden instructions.
- **Cache isolation by identity:** Never cache `tools/list` discovery responses or tool outputs globally—key any gateway caching strictly by `(tenant_id, role_set, user_id)` so restricted tools or data never leak across users.
- **Break-glass & revocation:** Short 60-second OBO token TTLs plus instant gateway policy kill switches let security disable a misbehaving agent or compromised tool integration within seconds.

## Worked Example

An illustrative gateway policy evaluator enforcing tool allowlists, scope intersection, and audit-record generation on `tools/call`:

```ts
interface McpCallContext {
  traceId: string;
  userSub: string;
  agentAct: string;
  userScopes: string[];
  agentAllowedScopes: string[];
  toolName: string;
  requiredScope: string;
  targetAudience: string;
}

function evaluateGatewayPolicy(ctx: McpCallContext) {
  const userSet = new Set(ctx.userScopes);
  const intersected = ctx.agentAllowedScopes.filter((s) => userSet.has(s));
  const allowed = intersected.includes(ctx.requiredScope);

  const auditRecord = {
    traceId: ctx.traceId,
    sub: ctx.userSub,
    act: ctx.agentAct,
    tool: ctx.toolName,
    aud: ctx.targetAudience,
    decision: allowed ? "ALLOW" : "DENY",
  };

  return { allowed, intersectedScopes: intersected, auditRecord };
}

console.log(
  evaluateGatewayPolicy({
    traceId: "tr_991",
    userSub: "alice@company.com",
    agentAct: "support-copilot",
    userScopes: ["tickets:read", "billing:refund"],
    agentAllowedScopes: ["tickets:read"],
    toolName: "issue_refund",
    requiredScope: "billing:refund",
    targetAudience: "billing-mcp",
  })
);
```
