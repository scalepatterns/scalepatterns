---
slug: mcp-vs-api-vs-tool-call
number: 224
title: MCP vs API vs Tool Call
track: ai-agents
summary: >-
  Distinguishing model function calling, standard HTTP APIs, and the MCP
  discovery protocol.
prerequisites:
  - tool-calling
  - mcp-servers
  - mcp-clients
related:
  - a2a-protocol
  - mcp-server-trust
  - rest-apis
quiz:
  beginner:
    - question: What is a "tool call" in an LLM application?
      options:
        - >-
          A structured JSON output from the model requesting that the host app
          invoke a named function
        - An HTTP GET request sent directly by the GPU weights
        - A database migration script
        - A replacement for TLS certificates
      answer: 0
      explanation: >-
        A tool call (function call) is just the model's structured request in
        its response payload. The model never executes code directly; your host
        application runs the function and returns the result.
    - question: >-
        What problem does the Model Context Protocol (MCP) solve that plain REST
        APIs do not?
      options:
        - MCP replaces TCP/IP on the internet
        - >-
          MCP provides a standard discovery and invocation protocol so any
          compatible AI host can connect to external tools, resources, and
          prompts
        - MCP eliminates the need for API authentication
        - MCP automatically trains models on your database
      answer: 1
      explanation: >-
        Without MCP, every AI app has to write custom glue code for each REST
        API. MCP standardizes how an AI client discovers tool schemas, reads
        resources, and invokes capabilities across servers.
    - question: >-
        Who actually executes the HTTP request to a third-party REST API when an
        agent uses a tool?
      options:
        - The LLM weights inside the inference provider
        - The user's CSS stylesheet
        - The host application or an MCP server running on your infrastructure
        - The tokenizer
      answer: 2
      explanation: >-
        The LLM only emits the tool name and arguments. The host runtime (or an
        MCP server it talks to) executes the actual API call.
  intermediate:
    - question: >-
        When is a direct in-process tool wrapper around an internal API better
        than introducing an MCP server?
      options:
        - Never; MCP is mandatory for all Python functions
        - >-
          When you want to expose tools to dozens of third-party IDEs and
          desktop clients
        - When you need dynamic capability negotiation across external vendors
        - >-
          When you control both the agent and the backend in one codebase and do
          not need cross-client interoperability
      answer: 3
      explanation: >-
        If your agent only calls your own internal functions or APIs, direct
        tool definitions in code avoid extra network hops, process management,
        and protocol overhead.
    - question: >-
        How do MCP, tool calling, and a downstream REST API work together in a
        typical desktop or IDE agent?
      options:
        - >-
          The LLM emits a tool call -> the MCP client routes it to the MCP
          server -> the MCP server calls the underlying REST API or local
          resource
        - The REST API calls the LLM directly
        - The MCP server replaces the LLM
        - Tool calling bypasses the MCP client entirely
      answer: 0
      explanation: >-
        They operate at three different layers: model-to-host interface (tool
        calling), host-to-capability-server protocol (MCP), and backend service
        interface (REST/gRPC/SQL).
    - question: >-
        What is a key security distinction when connecting an agent to external
        MCP servers versus your own REST API wrappers?
      options:
        - External MCP servers require no authentication
        - >-
          External MCP servers dynamically supply tool descriptions that enter
          the model prompt, creating tool-poisoning and rug-pull risks
        - REST APIs cannot return JSON
        - MCP encrypts prompts so the LLM cannot read them
      answer: 1
      explanation: >-
        Because MCP clients auto-discover tool names and descriptions from
        servers, a malicious or compromised MCP server can inject hidden
        instructions into tool metadata (`mcp-server-trust`).
scenario:
  prompt: |
    A product team is debating how to give their internal customer-support agent
    access to Stripe refunds and Postgres ticket lookups. One engineer wants to
    spin up two separate MCP servers; another says "just use Stripe's REST API
    directly from the LLM"; a third proposes plain Python tool functions.

    Clarify the architectural layers and recommend the right approach for both
    their internal agent and a future plan to let engineers query tickets from
    their local IDE.
  hints:
    - >-
      Explain why the LLM cannot call a REST API directly without a host tool
      layer.
    - Distinguish internal single-app needs from cross-client interoperability.
  answer: |
    1. **Clarify the three layers:**
       - **Tool Call:** The LLM-to-host contract (JSON `{name, arguments}`).
       - **API (REST/SQL):** The backend service protocol your code calls.
       - **MCP:** A standardized client-server protocol for exposing tools,
         resources, and prompts to *any* MCP-compatible host (IDEs, desktop
         apps, agent runtimes).
    2. **Recommendation for the internal support agent today:** Use plain
       in-process Python tool functions calling the Stripe SDK and Postgres
       directly. It is simpler, faster, easier to test, and avoids extra
       process/network hops when you own both sides.
    3. **When to add MCP:** Expose the ticket-lookup service as an **MCP
       server** once you want multiple clients (your support agent, engineers'
       IDEs, internal chatbots) to discover and reuse the same capability
       without rewriting glue code per client—while enforcing OAuth/ACLs and
       vetting server schemas.
---

## Beginner

Developers new to AI agents often confuse **tool calling**, **REST APIs**, and **MCP (Model Context Protocol)** because all three are involved when an agent interacts with the outside world. In reality, they sit at three distinct layers of the stack.

- **Tool Call (Model <-> Host):** The structured JSON request an LLM outputs when it wants the host application to run a function (for example, `get_weather(city="Tokyo")`).
- **API (Code <-> Service):** A standard software interface—like REST, GraphQL, gRPC, or SQL—that your application code calls over HTTP or TCP to read or mutate data.
- **MCP (Agent Host <-> Tool Server):** An open protocol that standardizes how an AI host (the MCP client) discovers and calls tools, resources, and prompts hosted by external MCP servers.

**Analogy:** Ordering food at a restaurant uses three layers too. Telling the waiter "I'd like the pasta" is the **tool call** (intent). The standardized kitchen ticket system that lets any waiter send orders to any station (grill, pastry, bar) is **MCP**. The chef actually firing the stove and plating the dish is the **API/backend**.

```mermaid
flowchart LR
  LLM["LLM Model"] -- "1. Tool Call JSON" --> Host["Host App / MCP Client"]
  Host -- "2. MCP Protocol" --> MCP["MCP Server"]
  MCP -- "3. HTTP / SQL" --> API["External REST API or DB"]
  API --> MCP --> Host --> LLM
```

### When to use each
- **Tool Call + Direct Code:** Best when you build a single agent application and wrap your own internal functions or REST APIs directly in code.
- **Tool Call + MCP:** Best when you want one tool integration (like GitHub, Jira, or an internal knowledge base) to plug into many different AI clients (IDEs, desktop assistants, custom agents) without writing custom glue code for each.

## Intermediate

Choosing between direct API wrappers and MCP is a **simplicity vs. interoperability** trade-off. An LLM never calls a REST API or MCP server directly; the host runtime always mediates the call, enforces auth, and feeds the result back as a tool message.

### Trade-offs and failure modes
- **Unnecessary MCP overhead:** Wrapping a single internal Python function in an MCP server adds serialization, transport (stdio or Streamable HTTP), lifecycle management, and extra latency for zero benefit if only one app consumes it.
- **Raw OpenAPI-to-tool dumping:** Auto-generating 80 LLM tools directly from a large REST OpenAPI spec bloats the prompt, confuses the model, and exposes destructive endpoints. Always curate narrow, task-oriented tools (`tool-design`).
- **Dynamic trust boundary in MCP:** Because MCP clients dynamically load tool schemas and descriptions from servers, connecting to unvetted third-party MCP servers introduces **tool poisoning** and **rug-pull** risks (`mcp-server-trust`).
- **Auth propagation:** In REST APIs, your backend holds service keys or user OAuth tokens. With remote MCP servers, you must carefully propagate per-user OAuth tokens rather than sharing a single admin credential.

### Comparison table

| Dimension | Direct Tool Call + API | MCP Server + Client |
| --- | --- | --- |
| Primary purpose | Model invokes app function calling an API | Standardize tool/resource discovery across hosts |
| Coupling | Tight (custom per app) | Loose (reusable across any MCP host) |
| Latency & ops | Minimal (in-process function) | Extra hop / server process to run & secure |
| Best fit | Production single-purpose backend agents | Shared internal platforms, IDEs, ecosystems |

### Common mistakes
- **Saying "the LLM calls the API":** The LLM only generates tokens; your runtime executes the API call and controls retries, timeouts, and credentials.
- **Exposing raw CRUD REST endpoints 1:1 as tools:** Combine multi-step API calls into higher-level, idempotent agent tools with clear error messages.

## Worked Example

Below is the same capability—looking up a customer's recent orders—implemented first as a **direct in-process tool wrapping a REST API**, and then exposed via an **MCP server** for reuse across multiple AI clients.

```python
# Option A: Direct Tool Call -> REST API (simplest for a single backend agent)
import httpx

async def get_recent_orders_tool(customer_id: str, limit: int = 5) -> dict:
    async with httpx.AsyncClient(timeout=5.0) as client:
        resp = await client.get(
            f"https://orders.internal/v1/customers/{customer_id}/orders",
            params={"limit": min(limit, 20)},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        resp.raise_for_status()
        return resp.json()
```

```python
# Option B: MCP Server wrapping the same API for any MCP-compatible host
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("orders-mcp")

@mcp.tool()
async def get_recent_orders(customer_id: str, limit: int = 5) -> dict:
    """Fetch recent orders for a verified customer (max 20)."""
    return await get_recent_orders_tool(customer_id, limit)
```
