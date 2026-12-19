---
slug: a2a-protocol
number: 227
title: A2A Protocol
track: ai-agents
summary: >-
  Agent-to-Agent interoperability protocol for discovering and delegating tasks
  across remote agents.
prerequisites:
  - mcp-vs-api-vs-tool-call
  - multi-agent-handoffs
related:
  - mcp-servers
  - async-job-pipelines
  - authorization-for-agents
quiz:
  beginner:
    - question: What is the primary goal of the A2A (Agent2Agent) protocol?
      options:
        - To run local Python functions faster inside a single process
        - To replace SQL databases with JSON files
        - >-
          To let independent, remote AI agents discover each other and
          collaborate on tasks across frameworks and vendors
        - To compress transformer model weights
      answer: 2
      explanation: >-
        A2A standardizes agent-to-agent communication over HTTP so a client
        agent can discover a remote agent's capabilities and delegate tasks
        without sharing internal prompts or frameworks.
    - question: How does A2A complement MCP?
      options:
        - A2A replaces HTTP with UDP while MCP uses TCP
        - MCP is only for images and A2A is only for audio
        - They are identical protocols with different names
        - >-
          MCP connects an agent to tools and data sources, whereas A2A connects
          autonomous agents to other autonomous agents
      answer: 3
      explanation: >-
        In a layered architecture, an agent uses MCP to access its own tools and
        resources, and uses A2A to delegate high-level tasks to peer or vendor
        agents.
    - question: What is an "Agent Card" in the A2A protocol?
      options:
        - >-
          A JSON metadata document advertising an agent's identity, endpoint,
          skills, and authentication requirements
        - A physical smartcard plugged into a GPU
        - A prompt template for chain-of-thought reasoning
        - A billing invoice sent after a task finishes
      answer: 0
      explanation: >-
        An Agent Card lets client agents discover what a remote agent can do,
        which input/output modalities it supports, and how to authenticate.
  intermediate:
    - question: >-
        Why does A2A model delegated work as a stateful Task with lifecycle
        states (such as `submitted`, `working`, `input-required`, `completed`)?
      options:
        - Because A2A forbids synchronous responses
        - >-
          Because remote agent tasks can take seconds to hours and may need
          follow-up clarification or streaming updates via SSE
        - Because HTTP does not support POST requests
        - To bypass authentication tokens
      answer: 1
      explanation: >-
        Unlike fast CRUD APIs, autonomous agents may run multi-step research or
        workflows asynchronously and pause for `input-required` before producing
        final artifacts.
    - question: >-
        What is a major architectural difference between A2A delegation and
        in-process multi-agent handoffs?
      options:
        - A2A requires both agents to use the exact same LLM weights
        - In-process handoffs cannot pass JSON
        - >-
          A2A crosses network, organization, and trust boundaries with opaque
          internals, whereas in-process handoffs share a single runtime
        - A2A cannot return structured artifacts
      answer: 2
      explanation: >-
        With A2A, the caller does not see the remote agent's private system
        prompt, memory, or internal tools—only the task contract, status
        updates, and returned artifacts.
    - question: >-
        Which security practice is critical when an agent delegates tasks to an
        external A2A agent?
      options:
        - Sending the user's entire private conversation history by default
        - Allowing the remote agent to trigger local shell tools
        - Disabling TLS on internal endpoints
        - >-
          Enforcing scoped authentication (OAuth/tokens), least-privilege task
          inputs, and validating returned artifacts as untrusted
      answer: 3
      explanation: >-
        Crossing organizational boundaries means you must minimize shared data,
        authenticate callers properly, and treat remote agent outputs as
        untrusted input (`indirect-prompt-injection`).
scenario:
  prompt: |
    Your company is building an enterprise procurement assistant. It needs to
    submit quote requests and compliance checks to external supplier agents
    built by different vendors (some on LangGraph, some on custom Java/Python
    stacks). Those negotiations can take 30 seconds to several minutes and
    sometimes require the supplier agent to ask a clarifying question.

    Explain why A2A fits this problem better than MCP or in-process handoffs,
    and outline the key protocol pieces you would use.
  hints:
    - Contrast cross-org agent delegation with tool invocation.
    - >-
      Mention Agent Card discovery, Task states (`working`, `input-required`),
      and SSE/async polling.
  answer: |
    1. **Why A2A fits:** Supplier agents are autonomous, cross-organization
       services built on heterogeneous stacks. In-process handoffs cannot cross
       vendor boundaries, and MCP models tools/resources rather than long-lived,
       negotiated agent-to-agent tasks.
    2. **Discovery via Agent Cards:** Fetch each supplier's Agent Card JSON to
       verify their endpoint, supported skills (e.g., `request_quote`),
       streaming support, and OAuth/API auth requirements.
    3. **Stateful Task lifecycle + SSE:** Submit a Task over JSON-RPC/HTTP and
       subscribe via SSE (or poll) for state transitions: `submitted` ->
       `working` -> `input-required` (if the supplier needs delivery dates) ->
       `completed` with typed **Artifacts**.
    4. **Security & bounds:** Send only scoped procurement fields (never
       unrelated internal chat history), enforce timeouts/cancellation, and
       validate returned quote artifacts before presenting them to the buyer.
---

## Beginner

The **A2A (Agent2Agent) protocol** is an open standard for allowing independent, remote AI agents—potentially built with different frameworks, models, and vendors—to discover each other, negotiate capabilities, and collaborate on tasks over HTTP.

**Analogy:** If **MCP** is how a worker picks up tools from a toolbox (a hammer, a database query, a search API), **A2A** is how two separate companies' project managers email or message each other to delegate a job: "Here is what I need, tell me when it's `working`, ask me if `input-required`, and send back the final deliverable."

```mermaid
flowchart LR
  Client["Client Agent"] -- "1. Fetch Agent Card" --> Remote["Remote A2A Agent"]
  Client -- "2. Send Task (JSON-RPC / HTTP)" --> Remote
  Remote -- "3. SSE: working / input-required" --> Client
  Remote -- "4. Completed + Artifacts" --> Client
```

### When to use A2A
- **Cross-organization or cross-team agents:** Delegating work to a partner's billing agent, travel agent, or a separate internal microservice agent without coupling frameworks.
- **Long-running, stateful delegation:** Tasks that take seconds to minutes, stream progress, or pause for user clarification (`input-required`).

### When not to use A2A
- **Single-process multi-agent workflows:** If all agents live in your own Python app, in-process orchestration (`langgraph`, `openai-agents-sdk`) is much faster and simpler.
- **Calling stateless tools or databases:** Use `mcp-servers` or direct REST APIs for tools and data sources.

## Intermediate

A2A treats remote agents as **opaque peers**: the calling agent sees only the remote agent's advertised **Agent Card** and **Task** interface, never its private system prompt, internal memory, or tool definitions.

### Core protocol concepts
- **Agent Card:** A JSON metadata document describing the agent's name, endpoint URL, skills, supported modalities (text, files, structured data), streaming support, and authentication schemes.
- **Task Lifecycle:** Work is tracked by a `task_id` moving through explicit states such as `submitted`, `working`, `input-required`, `completed`, `failed`, or `canceled`.
- **Messages, Parts, and Artifacts:** Multi-turn exchanges carry typed `Part`s (text, JSON data, files), and completed deliverables are returned as structured **Artifacts**.
- **Transport:** Built on HTTP(S) and JSON-RPC, supporting synchronous responses, Server-Sent Events (SSE) for real-time streaming, and push notifications/webhooks for long-running async jobs.

### Trade-offs and failure modes
- **Latency and network serialization:** Every A2A hop adds HTTP overhead, auth checks, and potential timeouts compared to in-process calls.
- **Opaque debugging:** Because remote agents hide internal traces, debugging why a partner agent returned a bad artifact requires correlation IDs and clear error codes.
- **Indirect prompt injection across agents:** A compromised or malicious external agent can embed instructions inside returned text or artifacts (`indirect-prompt-injection`). Validate and sanitize remote outputs before feeding them into privileged local tools.
- **Runaway delegation chains:** If Agent A calls Agent B which calls Agent C, enforce hop limits, deadlines, and per-task budgets.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Task timeout / deadline | `15 s – 5 min` | Prevents hanging on unresponsive remote agents |
| Delivery mode | SSE stream or webhook | Matches task duration (seconds vs. minutes) |
| Shared context scope | Minimal task payload | Avoids leaking private session history across orgs |
| Auth scope | Per-task OAuth / JWT | Enforces least privilege on remote capabilities |

### Common mistakes
- **Confusing A2A with MCP:** They are complementary—an agent uses MCP internally to call its tools and A2A externally to collaborate with other agents.
- **Forwarding full user transcripts to remote agents:** Send only the specific parameters needed for the delegated task.

## Worked Example

Below is a simplified A2A interaction flow: first, a remote agent's **Agent Card** advertising its skill, followed by a client submitting a task and handling `input-required` / `completed` states.

```json
{
  "name": "SupplierQuoteAgent",
  "url": "https://vendor.example.com/a2a",
  "version": "1.0",
  "capabilities": {
    "streaming": true,
    "pushNotifications": false
  },
  "authentication": {
    "schemes": ["Bearer"]
  },
  "skills": [
    {
      "id": "request_quote",
      "name": "Request Hardware Quote",
      "description": "Generates a formal price and lead-time quote for SKU quantities."
    }
  ]
}
```

```python
async def delegate_quote_task(client, sku: str, qty: int) -> dict:
    # 1. Submit scoped task (never send unrelated internal chat history)
    task = await client.send_task(
        skill_id="request_quote",
        message={"parts": [{"type": "data", "data": {"sku": sku, "qty": qty}}]},
    )

    # 2. Handle asynchronous lifecycle states
    while task["status"]["state"] in ("submitted", "working"):
        task = await client.get_task(task["id"])

    if task["status"]["state"] == "input-required":
        # Remote agent needs clarification before finishing
        return {"status": "needs_info", "prompt": task["status"]["message"]}

    if task["status"]["state"] == "completed":
        return {"status": "ok", "artifacts": task["artifacts"]}

    raise RuntimeError(f"Remote agent task failed: {task['status']}")
```
