---
slug: tool-design
number: 196
title: Tool Design
track: ai-agents
summary: "Writing unambiguous schemas, narrow scopes, and helpful error messages for agent tools."
prerequisites:
  - tool-calling
related:
  - tool-execution-workflows
  - tool-call-validation
  - least-privilege-tools
quiz:
  beginner:
    - question: Why should an agent tool have a narrow, well-defined responsibility?
      options:
        - Narrow tools have fewer parameters, clearer descriptions, and lower risk of misuse by the model
        - Narrow tools bypass JSON Schema validation completely
        - Narrow tools automatically run 10x faster on the database
        - Models cannot accept tools with more than one parameter
      answer: 0
      explanation: >-
        When a tool does one clear job (e.g., `get_invoice` instead of a generic
        `run_billing_action`), the model selects it more accurately and fills
        fewer erroneous arguments.
    - question: What makes a tool error message useful to an LLM agent?
      options:
        - A raw 40-line stack trace with internal file paths
        - A generic `"Error 500"` string with no details
        - A concise explanation of what failed and what the model should try instead
        - An empty string `""`
      answer: 2
      explanation: >-
        Agents read tool outputs to decide their next step. Telling the model
        "Invalid date format; use YYYY-MM-DD" lets it self-correct immediately.
    - question: How should you handle parameters that only accept a fixed set of values, like `status` or `priority`?
      options:
        - Leave them as unconstrained free-text strings
        - Define them as JSON Schema `enum` values with clear descriptions
        - Ask the model to invent its own labels
        - Pass them inside the tool's name string
      answer: 1
      explanation: >-
        Using `enum` in the JSON Schema constrains the allowed values and makes
        the valid options explicit in the tool contract.
  intermediate:
    - question: >-
        You wrap a REST API that requires 18 optional query flags into an agent
        tool. The model frequently leaves out key filters or misuses flags. What
        is the best redesign?
      options:
        - Paste the entire 50-page OpenAPI spec into the system prompt
        - Create 2–3 task-oriented tools with sensible defaults and only the 3–4 parameters the agent actually needs
        - Remove all parameter descriptions so the schema is shorter
        - Set temperature to 2.0 so the model explores more flags
      answer: 1
      explanation: >-
        Wrapping raw REST endpoints 1:1 often exposes developer-centric flags
        that confuse models. Task-oriented tools with curated parameters and
        server-side defaults dramatically improve accuracy.
    - question: >-
        Why is returning human-readable identifiers (or short mapped IDs) often
        better than returning opaque internal UUIDs when tools chain together?
      options:
        - Models can copy short, structured IDs accurately without dropping characters, reducing hallucinated IDs
        - UUIDs are forbidden in JSON payloads
        - Short IDs encrypt the database automatically
        - Models cannot read strings longer than 8 characters
      answer: 0
      explanation: >-
        Long random UUIDs are token-heavy and prone to subtle transcription
        errors if the model reproduces them across turns; concise IDs or
        server-side handle maps reduce argument errors.
    - question: >-
        Which design choice best supports safe agent recovery when a search tool
        finds zero matches?
      options:
        - Raise an unhandled HTTP 500 exception
        - >-
          Return `{"results": [], "hint": "No matches for exact SKU; try broader keywords."}`
        - Return `null` with no explanation
        - Automatically delete the user's query from memory
      answer: 1
      explanation: >-
        Returning an explicit empty-result object with a short hint guides the
        model to broaden its search or ask the user instead of looping on the
        exact same query.
scenario:
  prompt: |
    Your team exposed an internal `manage_users(action, user_id, email, role, org_id, send_invite, reset_password, soft_delete)` god-tool to an admin assistant agent.
    In testing, the agent:
    - Accidentally passes `soft_delete=true` when asked to "remove a pending invite."
    - Passes `"admin"` when the backend expects `"ORG_ADMIN"`.
    - Loops 3 times when `user_id` is unknown because the tool returns `"400 Bad Request"`.

    Redesign this tool interface for reliability and safety.
  hints:
    - Split one multi-purpose tool into separate, scoped tools with clear names.
    - Use enums and actionable error messages.
  answer: |
    1. **Split into focused tools:** Replace `manage_users` with separate tools such as `find_user(email)`, `invite_user(email, role)`, and `revoke_pending_invite(invite_id)`. Keep destructive actions like `soft_delete_user` separate and gated by human approval.
    2. **Constrain schemas:** Use `enum: ["ORG_ADMIN", "MEMBER", "VIEWER"]` for `role` and document each option in the parameter description.
    3. **Actionable errors:** Replace `"400 Bad Request"` with specific guidance such as `{"error": "user_id is required; call find_user(email) first to look it up."}` so the agent immediately takes the right next step.
---

## Beginner

**Tool design** is the practice of crafting function names, descriptions, JSON Schemas, and return payloads specifically for an LLM consumer rather than a human programmer. Good tool design makes it obvious *when* to call a tool, *what* arguments to pass, and *how* to recover if a call fails.

**Analogy:** Designing an agent tool is like designing a cockpit switchboard. Instead of one unlabeled dial with 20 modes, each critical action has a clearly labeled switch, guarded covers on dangerous actions, and clear indicator lights showing what happened.

```mermaid
flowchart LR
  Raw["Raw 20-param REST API"] -->|"Refactor for LLM"| Task["Focused Task Tool (3-4 params)"]
  Task --> Schema["Clear descriptions + enums"]
  Schema --> Output["Compact JSON + actionable errors"]
```

### When to invest in tool design
- **Wrapping existing APIs:** Internal REST or GraphQL endpoints almost always need a thin, task-oriented wrapper before an agent can use them reliably.
- **High-frequency agent loops:** Any tool called on most user turns pays immediate dividends in accuracy and fewer wasted retries when well designed.

### When simple schemas suffice
- **Single-argument lookups:** Tools like `get_weather(city: str)` need only a crisp description and clear units in the response.

## Intermediate

API design for humans optimizes for flexibility and DRY reuse; **tool design for agents** optimizes for low ambiguity, minimal token footprint, and self-correction. Models read tool names, descriptions, parameter schemas, and error strings as part of their prompt.

### Trade-offs and failure modes
- **Granular tools vs. mega-tools:** A single `database_query(action, table, payload)` tool keeps the tool list short but shifts complex argument rules into prose, causing frequent mistakes. Splitting into 3–5 focused tools increases token count slightly while sharply improving call accuracy.
- **Rich responses vs. token bloat:** Returning every database column wastes context and distracts the model. Return only the fields needed for the next reasoning step or user reply.
- **Flexible strings vs. strict enums:** Free-text parameters invite casing or naming mismatches (`"admin"` vs `"ORG_ADMIN"`). `enum` constraints and regex patterns prevent invalid values early.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Parameters per tool | `1–5` parameters | Reduces argument omission and cross-field confusion |
| Description length | `1–3` concise sentences | States purpose, edge cases, and when NOT to use the tool |
| Return payload size | `< 500` tokens typical | Keeps only decision-relevant fields in context |
| Default pagination limit | `5–20` items | Prevents list tools from flooding the context window |

### Common mistakes
- **Exposing raw SQL or arbitrary shell tools:** Unless building a sandboxed coding/analytics agent, giving an LLM raw query power invites syntax errors and security risks.
- **Silent defaults on destructive flags:** Never make a boolean like `force_delete` optional or ambiguous; separate destructive operations into distinct tools.
- **Writing descriptions for engineers instead of the model:** Mentioning internal microservice names helps nobody; explain *when the user's intent maps to this tool*.

## Worked Example

Compare a brittle raw-API wrapper against a well-designed, LLM-friendly tool definition for searching support tickets.

```python
from typing import Literal
from pydantic import BaseModel, Field

# BAD: Too many raw flags, vague types, no defaults documented
# def search_tickets(q: str, sort: str, order: str, include_archived: bool, fields: list[str], limit: int, offset: int)

# GOOD: Task-oriented schema with enums, tight bounds, and clear guidance
class SearchTicketsInput(BaseModel):
    query: str = Field(
        min_length=2,
        description="Keywords from the ticket subject or body, or an exact ticket ID like TKT-1042.",
    )
    status: Literal["open", "pending", "closed", "all"] = Field(
        default="open",
        description="Filter by ticket status. Use 'open' unless the user asks for historical tickets.",
    )
    limit: int = Field(
        default=5,
        ge=1,
        le=20,
        description="Maximum tickets to return (1-20).",
    )

def format_search_response(tickets: list[dict], total_count: int) -> dict:
    if not tickets:
        return {
            "tickets": [],
            "total_count": 0,
            "hint": "No matching tickets found. Try status='all' or fewer keywords.",
        }
    return {
        "total_count": total_count,
        "tickets": [
            {"id": t["id"], "subject": t["subject"], "status": t["status"], "updated_at": t["updated_at"]}
            for t in tickets
        ],
    }
```
