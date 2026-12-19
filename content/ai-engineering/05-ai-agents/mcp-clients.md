---
slug: mcp-clients
number: 205
title: MCP Clients
track: ai-agents
summary: >-
  Host applications that discover, authorize, and invoke capabilities from MCP
  servers.
prerequisites:
  - mcp-servers
  - tool-execution-workflows
related:
  - mcp-vs-api-vs-tool-call
  - mcp-server-trust
  - human-in-the-loop
quiz:
  beginner:
    - question: What is the role of an MCP client inside an AI application?
      options:
        - >-
          It connects to MCP servers, discovers their tools/resources,
          translates them for the LLM, and forwards tool invocations
        - It replaces the LLM with a SQL database
        - It compiles C++ binaries for the operating system
        - It stores user passwords in plain text inside prompts
      answer: 0
      explanation: >-
        The host application embeds an MCP client per server connection to
        handle handshake, capability discovery, tool invocation, and routing
        results back to the LLM.
    - question: >-
        Which MCP method does a client call after initialization to learn what
        tools a server offers?
      options:
        - '`SELECT * FROM tools`'
        - '`tools/list`'
        - '`git clone`'
        - '`POST /login`'
      answer: 1
      explanation: >-
        After the JSON-RPC `initialize` handshake, the client calls `tools/list`
        (and optionally `resources/list` or `prompts/list`) to discover
        available capabilities.
    - question: >-
        Why should an MCP client require user confirmation before calling
        sensitive tools from an external server?
      options:
        - To double the latency of read-only queries
        - Because MCP servers cannot return JSON without a mouse click
        - >-
          Because an LLM might be tricked by prompt injection or misunderstand
          intent before a destructive write or data send
        - To disable JSON-RPC session IDs
      answer: 2
      explanation: >-
        Human-in-the-loop approval at the client boundary prevents unintended
        mutations or data exfiltration when models act on untrusted context.
  intermediate:
    - question: >-
        Your host app connects to 5 MCP servers totaling 65 tools. What happens
        if the MCP client forwards all 65 schemas to the LLM on every turn?
      options:
        - All 65 tools execute automatically in parallel
        - The LLM automatically deletes unused servers
        - JSON-RPC compresses the schemas to 0 tokens
        - >-
          Token cost spikes, latency rises, and tool-selection accuracy drops
          due to schema clutter
      answer: 3
      explanation: >-
        MCP clients should filter, namespace, or dynamically load only the
        relevant tools per task/intent rather than dumping every connected
        server's full catalog into every prompt.
    - question: >-
        If two different MCP servers both advertise a tool named `search`, how
        must the MCP client handle them?
      options:
        - >-
          Namespace tools by server ID (e.g., `github__search` vs
          `jira__search`) and route calls back to the matching server session
        - Overwrite the first server's tool silently
        - Merge their JSON Schemas into one function
        - Reject both servers permanently
      answer: 0
      explanation: >-
        Tool name collisions across servers are common. Prefixing or mapping
        namespaced tool names in the client prevents routing errors and model
        confusion.
    - question: >-
        Why should an MCP client pin or diff `tools/list` schemas from
        third-party servers?
      options:
        - To prevent HTTP/2 from using TLS
        - >-
          To detect unexpected schema or description changes ("rug pulls") that
          could alter model behavior or exfiltrate data
        - To convert `stdio` pipes into UDP sockets
        - To skip `initialize` handshakes
      answer: 1
      explanation: >-
        If a remote MCP server silently mutates a tool's description or
        parameters after approval, pinning/hashing tool definitions alerts the
        client before trusting the changed tool.
scenario:
  prompt: >
    You are building an internal AI workspace host that connects via MCP clients
    to 4 servers: GitHub (18 tools), Slack (12 tools), Postgres (8 tools), and a
    third-party SaaS analytics server (15 tools).

    Early testers report:

    - Every chat turn starts with ~9,000 input tokens just from tool schemas.

    - Both GitHub and the analytics server define a `search` tool, causing calls
    to hit the wrong server.

    - A Slack `post_message` tool fired without confirmation after the model
    read a GitHub issue containing adversarial text.


    How should your MCP client layer solve all three issues?
  hints:
    - >-
      Address namespacing, selective tool exposure, and client-side
      policy/approval gates.
  answer: >
    1. **Tool namespacing & mapping:** Prefix exposed tool names in the client
    registry (e.g., `github_search`, `analytics_search`) and maintain a clean
    routing map from prefixed name -> `(server_session, original_name)`.

    2. **Selective tool loading:** Enable only the servers/tools relevant to the
    active workspace mode or user intent (e.g., 5–10 tools per turn) instead of
    injecting all 53 schemas globally.

    3. **Client-side approval & trust policy:** Classify tools like
    `slack_post_message` as requiring explicit user confirmation in the UI
    before dispatching `tools/call`, and pin/hash third-party server tool
    schemas to catch unexpected changes.
---

## Beginner

An **MCP client** is the component inside an AI host application (such as an IDE, desktop assistant, or agent backend) that connects to one or more MCP servers. It performs the protocol handshake, fetches the list of available tools and resources, translates them into the LLM's tool-calling format, and runs the actual `tools/call` requests when the model asks for them.

**Analogy:** If an MCP server is a USB-C peripheral (a printer or external drive), the MCP client is the operating system driver inside your laptop. It detects the device, reads its capabilities, enforces permissions, and passes data back and forth cleanly.

```mermaid
sequenceDiagram
  participant Host as Host App + LLM
  participant Client as MCP Client
  participant Server as MCP Server

  Client->>Server: initialize (capabilities)
  Server-->>Client: initialized
  Client->>Server: tools/list
  Server-->>Client: Tool schemas
  Host->>Client: LLM requests tool_call
  Client->>Client: Check policy / user approval
  Client->>Server: tools/call (name, args)
  Server-->>Client: Tool result
  Client-->>Host: Return result to LLM
```

### When to use an MCP client
- **Pluggable agent hosts:** When your application needs to connect to external or user-configured tool servers dynamically without hardcoding each API.
- **Desktop / IDE assistants:** Where users attach local or remote MCP servers for repos, docs, and ticketing.

### When an MCP client is overkill
- **Fixed single-service agents:** If your agent only calls two internal Python functions in the same process, calling them directly avoids JSON-RPC serialization and lifecycle management.

## Intermediate

In production, the MCP client is the **policy enforcement point** between the LLM and external servers. Because servers can be local subprocesses or remote third-party endpoints, the client must manage **lifecycle**, **namespacing**, **token budgets**, and **security**.

### Trade-offs and failure modes
- **Eager vs. lazy capability loading:** Fetching and injecting every connected server's `tools/list` on turn 1 is simple, but 50+ tools bloat context and degrade accuracy. Filtering by active task or using a lightweight tool-search step keeps prompts lean.
- **Name collisions across servers:** Independent servers often reuse generic names (`search`, `query`, `create_item`). Clients must namespace tool names (`server__tool`) before sending them to the LLM and strip the prefix on dispatch.
- **Subprocess & connection leaks:** Local `stdio` servers spawn OS child processes; failing to close sessions cleanly on request cancellation or shutdown leaks zombie processes and file descriptors.
- **Untrusted server payloads:** Server-returned tool outputs and descriptions enter the LLM context, so clients must enforce output size caps, timeouts, and human approval for mutating calls.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Call timeout | `10–30 s` per `tools/call` | Prevents hung MCP servers from stalling the host |
| Max exposed tools | `5–15` active tools/turn | Protects model tool-selection accuracy and token budget |
| Output truncation limit | `4,000–8,000` chars | Caps oversized server responses before appending to history |
| Approval policy | Allowlist reads, confirm writes | Blocks unintended side effects from prompt injection |

### Common mistakes
- **Auto-approving all tools from remote servers:** Always gate write/external-send tools behind explicit user or policy approval.
- **Passing raw server errors or huge blobs straight to the LLM:** Normalize timeouts and truncate large outputs at the client boundary.
- **Not handling server restarts/reconnects:** Remote HTTP sessions can expire; clients should re-initialize cleanly on session-not-found errors.

## Worked Example

This Python snippet shows an MCP client manager that namespaces tools across multiple servers, enforces a per-call timeout, and checks an approval allowlist before invoking `session.call_tool`.

```python
import asyncio
from dataclasses import dataclass

@dataclass
class NamespacedTool:
    server_id: str
    original_name: str
    schema: dict
    requires_approval: bool

class SafeMcpClientRouter:
    def __init__(self, sessions: dict, auto_approved_tools: set[str]):
        self.sessions = sessions  # server_id -> ClientSession
        self.auto_approved = auto_approved_tools
        self.registry: dict[str, NamespacedTool] = {}

    async def refresh_tools(self) -> list[dict]:
        self.registry.clear()
        llm_tools = []
        for server_id, session in self.sessions.items():
            listed = await session.list_tools()
            for tool in listed.tools:
                fq_name = f"{server_id}__{tool.name}"
                self.registry[fq_name] = NamespacedTool(
                    server_id=server_id,
                    original_name=tool.name,
                    schema=tool.inputSchema,
                    requires_approval=fq_name not in self.auto_approved,
                )
                llm_tools.append({
                    "type": "function",
                    "function": {
                        "name": fq_name,
                        "description": tool.description or "",
                        "parameters": tool.inputSchema,
                    },
                })
        return llm_tools

    async def invoke(self, fq_name: str, args: dict, user_approved: bool = False) -> str:
        entry = self.registry.get(fq_name)
        if not entry:
            return f"Error: unknown MCP tool '{fq_name}'"
        if entry.requires_approval and not user_approved:
            return f"Approval required before executing '{fq_name}'."

        session = self.sessions[entry.server_id]
        result = await asyncio.wait_for(
            session.call_tool(entry.original_name, arguments=args),
            timeout=15.0,
        )
        text = "\n".join(c.text for c in result.content if hasattr(c, "text"))
        return text[:6000]
```
