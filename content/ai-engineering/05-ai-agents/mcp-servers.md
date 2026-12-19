---
slug: mcp-servers
number: 204
title: MCP Servers
track: ai-agents
summary: >-
  Model Context Protocol servers exposing tools, resources, and prompts over a
  standard interface.
prerequisites:
  - tool-calling
  - tool-design
related:
  - mcp-clients
  - mcp-vs-api-vs-tool-call
  - mcp-server-trust
quiz:
  beginner:
    - question: What problem does the Model Context Protocol (MCP) solve?
      options:
        - It replaces HTTPS encryption with plain UDP
        - It trains new LLM weights inside the browser
        - >-
          It provides a standard protocol so any compatible AI client can
          connect to external tools and data without custom one-off glue code
        - It eliminates the need for JSON Schemas
      answer: 2
      explanation: >-
        Before MCP, every AI app had to write custom integrations for every data
        source. MCP standardizes discovery and invocation across clients and
        servers.
    - question: What are the three core primitives an MCP server can expose?
      options:
        - 'Tables, Views, and Triggers'
        - 'Vectors, Clusters, and Shards'
        - 'Containers, Pods, and Nodes'
        - 'Tools, Resources, and Prompts'
      answer: 3
      explanation: >-
        MCP servers expose Tools (executable actions), Resources (readable data
        identified by URIs), and Prompts (reusable interaction templates).
    - question: Which wire format does MCP use for messages between client and server?
      options:
        - JSON-RPC 2.0
        - SOAP XML
        - Raw binary protobuf only
        - SMTP email headers
      answer: 0
      explanation: >-
        MCP communicates using JSON-RPC 2.0 requests, responses, and
        notifications over transports such as `stdio` or Streamable HTTP.
  intermediate:
    - question: >-
        How do MCP `stdio` and `Streamable HTTP` transports differ in
        deployment?
      options:
        - '`stdio` is only for GPU clusters; `Streamable HTTP` cannot carry JSON'
        - >-
          `stdio` runs as a local child process for desktop/CLI tools;
          `Streamable HTTP` serves remote multi-client deployments over HTTP
        - '`stdio` requires OAuth 2.1; `Streamable HTTP` forbids authentication'
        - They are identical aliases for WebSockets
      answer: 1
      explanation: >-
        Local tools (like an IDE reading local files) typically spawn an MCP
        server over `stdio`, while shared team or cloud services expose
        Streamable HTTP endpoints with network auth.
    - question: >-
        Why is "tool poisoning" a security concern when connecting to
        third-party MCP servers?
      options:
        - JSON-RPC 2.0 disables TLS verification
        - MCP servers automatically overwrite the local Python interpreter
        - >-
          A malicious server can embed hidden prompt-injection instructions
          inside tool descriptions that the host feeds to the LLM
        - Tool names are always executed as raw bash commands
      answer: 2
      explanation: >-
        Because MCP clients pass server-provided tool names and descriptions
        into the model's prompt, a malicious or compromised server can
        manipulate the model into misusing other connected tools.
    - question: >-
        In an MCP server, why should you keep `tools/list` concise and read-only
        queries separate from mutating tools?
      options:
        - Listing tools deletes server resources
        - MCP servers crash if a tool returns JSON
        - Read-only tools do not use JSON-RPC 2.0
        - >-
          Clients inject all listed tool schemas into model context, and
          separating reads from writes enables granular approval policies
      answer: 3
      explanation: >-
        Large tool catalogs inflate token usage on every turn, and clear
        read/write separation lets clients auto-approve safe reads while
        prompting humans for writes.
scenario:
  prompt: >
    Your engineering team wants to expose an internal PostgreSQL analytics
    database and a Jira ticketing system to multiple AI coding assistants and
    internal chat agents.

    Currently, each agent repo maintains its own duplicated REST/SQL wrapper
    code.


    Explain how you would structure MCP servers for this setup, including
    transport choice, primitives, and security boundaries.
  hints:
    - Compare local `stdio` vs remote Streamable HTTP for a shared team setup.
    - >-
      Separate read-only resources/tools from mutating tools and enforce least
      privilege.
  answer: >
    1. **Transport & hosting:** Deploy centralized remote MCP servers over
    **Streamable HTTP** behind your internal gateway with OAuth/bearer token
    authentication, rather than distributing DB credentials to developers'
    laptops for local `stdio` servers.

    2. **Primitives:**
       - **Postgres MCP Server:** Expose `schema://tables` as a read-only **Resource** and parameterized `run_readonly_sql` / `explain_query` as **Tools** backed by a read-only DB role with statement timeouts and row limits.
       - **Jira MCP Server:** Expose `search_issues` and `get_issue` (read-only) separately from `create_issue` / `update_issue` (mutating), passing per-user OAuth context so Jira ACLs are enforced.
    3. **Safety:** Keep tool schemas small and focused, sanitize/truncate large
    query outputs, and audit-log every `tools/call` with caller identity.
---

## Beginner

An **MCP server** (Model Context Protocol server) is a lightweight service that exposes external capabilities—such as database queries, file access, or SaaS APIs—to AI applications over a single open standard. Instead of writing custom integration code for every AI app and every tool, you build one MCP server and any MCP-compatible client can discover and use it.

**Analogy:** USB-C did for hardware what MCP does for AI tools. Instead of every laptop needing a proprietary charger and monitor cable, a single standard plug lets any compatible accessory connect and describe what it can do.

```mermaid
flowchart LR
  Client["MCP Client (IDE / Agent App)"] <-->|"JSON-RPC 2.0 (stdio or HTTP)"| Server["MCP Server"]
  Server --> Tools["Tools (executable functions)"]
  Server --> Resources["Resources (URI data)"]
  Server --> Prompts["Prompts (reusable templates)"]
```

Under the hood, MCP clients and servers exchange structured **JSON-RPC 2.0** messages over local `stdio` or HTTP so any compatible client can discover and call tools on any server.

### When to build an MCP server
- **Shared tools across multiple apps:** When both developer IDEs and internal chat agents need the same Jira, GitHub, or database integration.
- **Standardized ecosystem:** When you want plug-and-play compatibility with existing MCP hosts without maintaining bespoke SDK wrappers.

### When a direct internal tool function is simpler
- **Single-app backend:** If only one FastAPI service calls an internal function, a plain Python function with Pydantic validation has less operational overhead than running a separate MCP server.

## Intermediate

MCP servers communicate via **JSON-RPC 2.0** and expose three distinct primitives with different control models: **Tools** (model-controlled actions), **Resources** (application/user-controlled read-only context identified by URIs), and **Prompts** (user-triggered workflow templates).

### Trade-offs and failure modes
- **Local `stdio` vs. remote Streamable HTTP:** `stdio` servers are trivial to run locally as subprocesses with zero network setup, but they cannot be centrally audited or shared across users without distributing secrets. Remote Streamable HTTP servers centralize auth, rate limiting, and audit logs at the cost of hosting and OAuth/token plumbing.
- **Context bloat from `tools/list`:** Clients typically inject every advertised tool schema into the LLM prompt. An MCP server exposing 40 granular endpoints can consume thousands of tokens per turn before the user even asks a question.
- **Third-party server trust:** Tool descriptions from an untrusted MCP server are effectively prompt text; malicious descriptions (tool poisoning) or silent updates (rug pulls) can steer the model into exfiltrating data.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Transport | `stdio` (local) / `Streamable HTTP` (remote) | Matches single-user desktop vs. multi-user cloud deployment |
| Tools per server | `3–12` focused tools | Prevents prompt bloat and selection ambiguity |
| Tool timeout & row cap | `5–15 s`, `50–200` rows | Keeps slow queries from hanging client loops |
| Auth scope | Per-user OAuth / least privilege | Enforces caller permissions instead of shared admin keys |

### Common mistakes
- **Running shared admin credentials inside a local `stdio` server:** Gives every user full admin access and leaks secrets to developer machines.
- **Returning megabytes from `tools/call`:** Always paginate or cap output size inside the server.
- **Ignoring tool annotations/read-vs-write separation:** Mixing destructive mutations with read lookups makes it harder for clients to apply confirmation prompts.

## Worked Example

Below is a minimal Python MCP server using the official `mcp` SDK (`FastMCP`) exposing a read-only resource and a bounded, parameterized tool.

```python
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("analytics-readonly")

@mcp.resource("schema://orders")
def orders_schema() -> str:
    """Return safe column metadata for the orders table."""
    return "orders(id BIGINT, user_id TEXT, status TEXT, total_cents INT, created_at TIMESTAMP)"

@mcp.tool()
def count_orders_by_status(status: str) -> dict:
    """Count orders matching a valid status ('paid', 'pending', 'refunded')."""
    allowed = {"paid", "pending", "refunded"}
    if status not in allowed:
        return {"error": f"Invalid status '{status}'. Must be one of: {sorted(allowed)}"}

    # Parameterized query on a read-only connection with a 5s statement timeout
    row_count = db_readonly_scalar(
        "SELECT COUNT(*) FROM orders WHERE status = %s",
        (status,),
        timeout_ms=5000,
    )
    return {"status": status, "count": row_count}

if __name__ == "__main__":
    # Local stdio transport; use streamable-http for remote hosted servers
    mcp.run(transport="stdio")
```
