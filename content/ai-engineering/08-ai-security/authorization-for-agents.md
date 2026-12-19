---
slug: authorization-for-agents
number: 293
title: Authorization for Agents
track: ai-security
summary: >-
  Enforcing per-user permissions on every tool invocation so agents cannot
  escalate privileges.
prerequisites:
  - least-privilege-tools
related:
  - human-approval-for-actions
  - access-control-in-rag
  - never-trust-client-history
  - audit-logging
quiz:
  beginner:
    - question: What is the "confused deputy" problem in AI agents?
      options:
        - >-
          An agent with broad service credentials performs an action on behalf
          of a user who is not authorized to do it themselves
        - An agent forgets which model version it is running
        - A user forgets their password twice in a row
        - Two vector databases have different dimensions
      answer: 0
      explanation: >-
        If an agent runs with a shared admin token and fails to check the
        calling user's permissions on every tool call, a low-privilege user (or
        injected prompt) can trick it into acting as an admin.
    - question: >-
        Where must user identity (`user_id`, `roles`, `tenant_id`) come from
        when authorizing an agent's tool call?
      options:
        - From the LLM's system prompt summary
        - >-
          From the verified server-side session or OAuth token, never from the
          LLM's tool arguments
        - From a hidden HTML form field editable by the user
        - From the model's generated JSON arguments
      answer: 1
      explanation: >-
        The model can hallucinate or be tricked into passing someone else's
        `user_id`; authorization middleware must inject identity from the
        authenticated server context.
    - question: How often should authorization checks run in a multi-step agent loop?
      options:
        - Once at login and never again
        - Only after the final response is sent to the user
        - On every individual tool invocation before execution
        - Only on Mondays
      answer: 2
      explanation: >-
        Each tool call in an agent loop can target a different resource or
        action, so policy enforcement must wrap every tool execution.
  intermediate:
    - question: >-
        What is the difference between service-account delegation and
        on-behalf-of (OBO) user-scoped tokens for agent tools?
      options:
        - >-
          Service accounts automatically enforce row-level security for every
          user
        - Service-account delegation is always more secure than OBO
        - OBO tokens disable TLS verification
        - >-
          OBO tokens carry the actual user's scopes/permissions to downstream
          APIs, preventing the agent from exceeding the user's authority
      answer: 3
      explanation: >-
        With OAuth On-Behalf-Of or user-scoped tokens, downstream services
        enforce the user's own RBAC/ABAC rules directly rather than trusting a
        single over-privileged service key.
    - question: >-
        In an orchestrator-worker multi-agent system, how should permissions be
        passed to sub-agents?
      options:
        - >-
          Attenuate (narrow) permissions to the intersection of the user's
          rights and the worker's specific task
        - Give all worker agents full admin access
        - Store the user's password in the shared scratchpad
        - Skip authorization in internal worker calls
      answer: 0
      explanation: >-
        Permission attenuation ensures a specialized worker (e.g., a billing or
        search sub-agent) never receives more authority than either the user or
        its own role allows.
    - question: >-
        Why should an agent's tool-execution layer enforce object-level
        authorization (BOLA/IDOR checks) even when the user has a valid role?
      options:
        - Object-level checks speed up GPU attention
        - >-
          A user with the "viewer" or "editor" role may only own specific
          records and must not access other users' IDs
        - Role checks automatically validate JSON syntax
        - BOLA checks replace rate limiting
      answer: 1
      explanation: >-
        Broken Object Level Authorization (BOLA) occurs when an agent checks "is
        user allowed to call `get_invoice`?" without checking "does user own
        `invoice_id`?".
scenario:
  prompt: >
    Your company's internal Slack assistant uses a single HR service account

    that can read all employee salaries and update PTO balances. Any employee

    can DM the bot, and the `get_employee_profile(employee_id)` tool accepts

    `employee_id` directly from the LLM.


    Explain the security flaw and design the authorization architecture to fix
    it.
  hints:
    - Identify the confused deputy and object-level authorization gaps.
    - Think about how identity flows from Slack -> Agent -> HR API.
  answer: |
    1. **Root flaw (Confused Deputy + BOLA):** The bot uses a global HR service
       account and lets the LLM supply `employee_id` without checking whether
       the Slack caller is allowed to view that employee's salary or edit PTO.
       Any user can ask for the CEO's salary.
    2. **Bind verified caller identity:** Map the authenticated Slack user ID to
       an enterprise identity (`caller_id`, `roles`, `department`) on the
       server—never accept `caller_id` from LLM arguments.
    3. **Enforce per-tool + per-object AuthZ:** Before executing
       `get_employee_profile(target_id)`, call your policy engine (RBAC/ABAC)
       to verify `caller_id == target_id` or `caller_id` is `target_id`'s
       manager/HRBP, and strip restricted fields (like salary) if unauthorized.
    4. **Use user-scoped / OBO tokens + audit logs:** Where the HR API supports
       it, exchange for an On-Behalf-Of token scoped to the caller, and log
       every allow/deny decision with `caller_id`, tool name, and `target_id`.
---

## Beginner

**Authorization for agents** ensures that an AI agent can only read data and trigger actions that the *current authenticated user* is actually permitted to perform. Even if an agent uses powerful backend integrations, it must never become a shortcut around your application's access controls.

**Analogy:** Imagine a helpful concierge at an apartment building who holds a master key ring. When a resident asks to open Apartment 4B, the concierge must first check the resident's ID to confirm they actually live in 4B—not just unlock any door they name.

```mermaid
sequenceDiagram
  participant User
  participant AuthN as Auth Middleware
  participant LLM as Agent LLM
  participant Policy as AuthZ Policy Check
  participant API as Downstream Tool API

  User->>AuthN: Request + Session Token
  AuthN->>LLM: Prompt (with verified user_id in server context)
  LLM->>Policy: Tool Call (target_id)
  Policy->>Policy: Check user_id owns target_id + role allows action
  alt Authorized
    Policy->>API: Execute with scoped credentials
    API-->>User: Result
  else Denied
    Policy-->>LLM: 403 Permission Denied
  end
```

### Key principles
- **Identity comes from the server, not the prompt:** Inject `user_id` and `tenant_id` from verified session/JWT claims.
- **Check every tool call:** Validate permissions right before each tool executes, including object ownership (`user_id` owns `order_id`).

## Intermediate

Without strict per-user authorization, agents suffer from the **confused deputy problem**: a high-privilege service account executes unauthorized actions on behalf of a low-privilege user (or an attacker who injected instructions into a document the agent read).

### Trade-offs and failure modes
- **Service account + middleware vs. OAuth On-Behalf-Of (OBO):** Centralizing checks in your agent's tool-gateway middleware is fast to implement, whereas OBO tokens propagate the user's real permissions all the way to downstream microservices (stronger defense in depth, but requires OAuth token exchange support).
- **Broken Object Level Authorization (BOLA):** Checking only "can this user call `read_ticket`?" without checking "does this user's org own `ticket_id`?" is one of the most common agent vulnerabilities.
- **Information leakage via error messages:** Returning `"Denied: user does not own secret project X"` can confirm the existence of `X`; return uniform `"Not found or access denied"` errors.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Policy check placement | Every tool call | Prevents multi-step privilege escalation inside loops |
| Token scope | Intersection of user + agent role | Enforces permission attenuation |
| OBO token lifetime | `1–5` minutes | Limits replay window for delegated credentials |
| Denied-call handling | Return structured `403` to agent | Lets agent apologize cleanly without exposing internals |

### Common mistakes
- **Letting the LLM pass `user_id` or `role` as a tool parameter:** Never expose caller identity as a model-controlled argument.
- **Checking auth only at the chat endpoint:** A user allowed to *open* the chat may still be unauthorized to invoke specific tools or access specific records.
- **Skipping auth between sub-agents:** Internal orchestrator-to-worker calls must still carry and verify the original caller's attenuated permissions.

## Worked Example

Below is a vulnerable tool dispatcher that trusts `employee_id` from the model using a global HR client, contrasted with a defensive dispatcher that injects the verified caller and checks object-level policy before execution.

```python
# VULNERABLE: global HR admin client + model-supplied caller/target IDs
def update_pto_vulnerable(tool_args: dict, hr_admin_client) -> dict:
    # Any user can ask the LLM to pass another employee's ID
    return hr_admin_client.set_pto_days(
        employee_id=tool_args["employee_id"],
        days=tool_args["days"],
    )


# DEFENSIVE: server-verified caller context + explicit AuthZ policy check
from dataclasses import dataclass

@dataclass(frozen=True)
class CallerContext:
    user_id: str
    roles: frozenset[str]
    direct_reports: frozenset[str]

def update_pto_secure(
    tool_args: dict,
    caller: CallerContext,  # Derived from verified JWT/session on server
    hr_client,
) -> dict:
    target_id = str(tool_args["target_employee_id"])
    days = int(tool_args["days"])

    is_hr_admin = "hr_admin" in caller.roles
    is_manager = target_id in caller.direct_reports

    if not (is_hr_admin or is_manager):
        raise PermissionError("Access denied: insufficient permissions for target employee")

    if not (0 <= days <= 30):
        raise ValueError("Invalid PTO range")

    return hr_client.set_pto_days(
        employee_id=target_id,
        days=days,
        approved_by=caller.user_id,
    )
```
