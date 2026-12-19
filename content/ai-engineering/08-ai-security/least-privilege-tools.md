---
slug: least-privilege-tools
number: 292
title: Least-privilege Tools
track: ai-security
summary: >-
  Scoping agent tools to minimal read/write permissions rather than broad admin
  credentials.
prerequisites:
  - tool-calling
related:
  - authorization-for-agents
  - human-approval-for-actions
  - tool-sandboxing
  - prompt-injection
quiz:
  beginner:
    - question: What does the principle of least privilege mean for AI agent tools?
      options:
        - Allow all tools to execute arbitrary shell commands
        - Give every agent a superuser database password so it never hits errors
        - >-
          Give each tool only the minimum permissions and data scope required
          for its specific task
        - Remove all parameter validation from tools
      answer: 2
      explanation: >-
        Least privilege limits what an agent can read or modify even if it makes
        a mistake or falls victim to prompt injection.
    - question: >-
        Why is exposing a raw `run_sql(query)` tool with write credentials
        dangerous for an agent?
      options:
        - Database connections do not work over TCP
        - SQL queries cannot return JSON
        - Read-only queries use more GPU memory
        - >-
          A hallucination or prompt injection could run DROP, DELETE, or read
          unauthorized tables
      answer: 3
      explanation: >-
        Replacing broad raw-query tools with narrow, parameterized functions
        (such as `get_order_status(order_id)`) eliminates arbitrary table reads
        and destructive writes.
    - question: >-
        How should read-only tasks (like summarizing a ticket) be configured
        with respect to write tools?
      options:
        - Do not bind write or delete tools to read-only workflows at all
        - Bind all tools but ask the model nicely not to call them
        - Enable admin mode only on weekends
        - Pass the admin API key inside the system prompt
      answer: 0
      explanation: >-
        If a tool is not registered in the model's tool list for that step, the
        model physically cannot invoke it.
  intermediate:
    - question: >-
        Why is splitting a broad `manage_account` tool into narrow tools like
        `get_profile` and `update_shipping_address` beneficial?
      options:
        - Broad tools are prohibited by OpenAI JSON schemas
        - >-
          Narrow tools allow distinct RBAC checks, parameter schemas, and
          human-approval gates per action
        - Splitting tools eliminates network latency
        - Narrow tools disable token counting
      answer: 1
      explanation: >-
        Granular tools make it easy to allow `get_profile` automatically while
        gating `update_shipping_address` or `delete_account` behind stricter
        authorization and confirmation.
    - question: >-
        How should database credentials for a read-only RAG or analytics agent
        be provisioned?
      options:
        - Sharing the root superuser account across all services
        - Using the migration admin user so schema changes work
        - >-
          Using a dedicated read-only database role scoped to specific
          views/tables and row-level security
        - Hardcoding credentials in the frontend bundle
      answer: 2
      explanation: >-
        Enforcing read-only and table/row scopes at the database engine layer
        provides a hard backstop even if application logic has a bug.
    - question: >-
        What is a common trade-off when making agent tools very narrow and
        numerous?
      options:
        - Narrow tools break HTTPS
        - Narrow tools cannot use Pydantic
        - Narrow tools prevent async Python execution
        - >-
          Having dozens of tiny tools bloats the prompt token count and can
          confuse model tool selection
      answer: 3
      explanation: >-
        Too many granular tools consume context tokens and hurt tool-selection
        accuracy; group into clean, task-oriented capabilities per agent role.
scenario:
  prompt: |
    Your support agent currently has a single `db_query(sql)` tool backed by
    the application's primary read-write PostgreSQL role, plus a
    `github_api(method, path, body)` tool using an organization-wide admin PAT.

    Refactor this tool design using least-privilege principles so a prompt
    injection cannot drop tables, read other customers' rows, or delete GitHub
    repositories.
  hints:
    - Replace generic pass-through tools with purpose-built parameterized tools.
    - Separate database roles and API token scopes by task.
  answer: |
    1. **Replace `db_query(sql)` with narrow parameterized tools:** Expose
       `get_customer_tickets(limit)` and `get_order_status(order_id)` using
       parameterized queries, backed by a dedicated **read-only** Postgres role
       with Row-Level Security (RLS) or mandatory `tenant_id` predicates.
    2. **Replace `github_api` with scoped read/comment tools:** Expose only
       `get_issue(repo, issue_id)` and `add_issue_comment(repo, issue_id, body)`
       allowlisted to specific support repositories.
    3. **Use minimal fine-grained tokens:** Replace the org-wide admin PAT with
       a fine-grained token granted only `issues:read` and `issues:write` on
       approved repos—zero repo-delete or org-admin scopes.
    4. **Bind tools per workflow:** Omit write tools entirely during initial
       triage/summarization turns.
---

## Beginner

**Least-privilege tools** means giving an AI agent only the exact tools, data scopes, and credentials needed for its current task—and nothing more. Instead of handing an agent a Swiss Army knife with admin superpowers, you give it narrow, purpose-built tools backed by minimal permissions.

**Analogy:** A hotel valet needs a key that starts the car and locks the doors, not a key that opens your house, your safe, and your bank account. If the valet key is misused or lost, the damage stays strictly contained.

```mermaid
flowchart TD
  Agent["Support Agent"] --> ReadTool["get_order_status (Read-Only DB Role)"]
  Agent --> WriteTool["draft_reply (No External Send)"]
  AdminDB[("Primary Admin DB")] -. "Blocked" .- Agent
  AdminAPI["Org Admin APIs"] -. "Blocked" .- Agent
```

### How to apply least privilege to tools
- **Prefer specific tools over generic pass-throughs:** Replace `run_sql(query)` or `http_request(url)` with `get_invoice(invoice_id)`.
- **Use scoped credentials:** Back read tools with read-only DB roles and fine-grained API tokens.
- **Bind tools dynamically:** Only attach write tools on steps that actually require them.

## Intermediate

Because LLMs can be misled by prompt injection or simply hallucinate wrong arguments, **tool permissions are your primary blast-radius control**.

### Trade-offs and failure modes
- **Tool granularity vs. context bloat:** Splitting 1 generic tool into 50 hyper-specific tools increases tool-schema tokens and can degrade tool-selection accuracy. Aim for 5–15 well-scoped tools per agent role, or route intents to specialized sub-agents.
- **Credential mismatch:** Even a narrow Python function is unsafe if it connects to Postgres as `superuser`; enforce least privilege at *both* the tool-schema layer and the underlying IAM/DB-role layer.
- **Privilege creep over time:** Teams often add "just one more scope" to a shared service token for convenience, silently turning a read-only agent into an admin.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Tools bound per agent turn | `3–12` tools | Keeps selection accurate and minimizes attack surface |
| DB role permissions | `SELECT` on specific views | Hard engine-level block against writes or unrelated tables |
| API token scope | Single-resource, short TTL | Caps impact if a tool or token is abused |
| Network egress | Domain allowlist | Blocks SSRF or arbitrary external calls from tools |

### Common mistakes
- **Exposing raw `exec`, `bash`, or `sql` tools in general assistants:** Always use parameterized, allowlisted operations unless a sandboxed coding environment is explicitly required.
- **Sharing one service account across all agents:** Separate credentials for read-only triage agents vs. billing or deployment agents.
- **Trusting tool docstrings as security:** Writing "Only use this for reading" in a tool description does not stop a model from passing a destructive payload if the underlying API allows it.

## Worked Example

Below is an overly broad SQL/HTTP tool design contrasted with a least-privilege parameterized tool backed by a read-only connection and explicit field allowlists.

```python
# VULNERABLE: arbitrary SQL execution with a read-write DB connection
def run_sql_vulnerable(sql: str, rw_db_conn) -> list[dict]:
    # Prompt injection can run: DELETE FROM orders; or SELECT * FROM users;
    return rw_db_conn.execute(sql).fetchall()


# DEFENSIVE: narrow parameterized tool + read-only DB role + session scope
from pydantic import BaseModel, Field

class OrderLookupArgs(BaseModel):
    order_id: str = Field(pattern=r"^ORD-[0-9]{6}$")

def get_order_status_secure(
    raw_args: dict,
    session_tenant_id: str,
    ro_db_conn,  # Connected as a DB role with SELECT-only on orders_view
) -> dict:
    args = OrderLookupArgs.model_validate(raw_args)
    row = ro_db_conn.execute(
        """
        SELECT order_id, status, updated_at
        FROM orders_view
        WHERE order_id = :order_id AND tenant_id = :tenant_id
        """,
        {"order_id": args.order_id, "tenant_id": session_tenant_id},
    ).fetchone()
    if row is None:
        return {"error": "Order not found"}
    return dict(row)
```
