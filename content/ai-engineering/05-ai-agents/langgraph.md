---
slug: langgraph
number: 206
title: LangGraph
track: ai-agents
summary: >-
  Stateful graph-based orchestration for cyclical, checkpointed, and
  human-in-the-loop agents.
prerequisites:
  - the-agent-loop
related:
  - state-and-checkpoints
  - human-in-the-loop
  - react-pattern
quiz:
  beginner:
    - question: >-
        Why does LangGraph model agent workflows as a directed graph rather than
        a strictly linear chain?
      options:
        - Linear chains are forbidden in HTTP APIs
        - Graphs cannot run Python functions
        - >-
          Agent loops require cycles—such as calling tools, observing results,
          and looping back to the model—plus conditional branching
        - Graphs automatically train new foundation models
      answer: 2
      explanation: >-
        Classic DAGs or linear pipelines cannot easily express iterative
        reason-act-observe loops or retry branches. LangGraph supports cyclical
        graphs with explicit state transitions.
    - question: What are the three core building blocks of a LangGraph `StateGraph`?
      options:
        - 'Tables, Indexes, and Foreign Keys'
        - 'Prompts, Embeddings, and Rerankers'
        - 'Containers, Volumes, and Ingress'
        - >-
          State schema, Nodes (functions), and Edges (fixed or conditional
          transitions)
      answer: 3
      explanation: >-
        A `StateGraph` defines a shared typed `State`, `nodes` that read and
        return partial updates to that state, and `edges` (including conditional
        edges) that route execution.
    - question: >-
        What does a LangGraph checkpointer enable when paired with a
        `thread_id`?
      options:
        - >-
          Persisting state after each step so conversations can pause, survive
          crashes, and resume later
        - Compressing JPEG images inside prompts
        - Bypassing all LLM API rate limits
        - Running SQL migrations on external SaaS apps
      answer: 0
      explanation: >-
        Checkpointers save a snapshot of graph state at every superstep under a
        `thread_id`, enabling multi-turn memory, crash recovery, and
        human-in-the-loop interrupts.
  intermediate:
    - question: >-
        In a LangGraph `State` definition, why is `Annotated[list[BaseMessage],
        add_messages]` used instead of a plain `list` overwrite?
      options:
        - Plain Python lists cannot hold strings
        - >-
          A reducer (`add_messages`) appends new messages or updates by ID
          instead of overwriting the entire conversation history on each node
          return
        - Reducers automatically delete system prompts after 2 turns
        - It encrypts messages with AES-256
      answer: 1
      explanation: >-
        By default, returning a key from a node overwrites that state field.
        Reducer annotations tell LangGraph how to merge partial updates—such as
        appending new messages cleanly.
    - question: How does `interrupt()` in LangGraph support human-in-the-loop workflows?
      options:
        - It kills the Kubernetes pod immediately
        - It blocks the Python worker thread with `input()` for 24 hours
        - >-
          It pauses graph execution, persists the checkpoint, and waits until
          the caller resumes the thread with `Command(resume=...)`
        - It skips remaining nodes and returns `200 OK`
      answer: 2
      explanation: >-
        `interrupt()` cleanly suspends execution at a checkpoint without holding
        an open HTTP connection or worker thread, resuming later when a human
        submits approval.
    - question: >-
        When should you NOT use LangGraph and instead write a plain Python async
        function?
      options:
        - Whenever you deploy on Linux
        - Whenever an agent has more than one tool
        - Whenever you use Pydantic
        - >-
          For simple single-turn LLM calls or fixed 2-step pipelines that do not
          need cycles, branching, or durable pause/resume
      answer: 3
      explanation: >-
        Graph orchestration adds abstraction and state-schema boilerplate. If a
        workflow is a straightforward linear script without durable checkpoints
        or complex cycles, plain Python is simpler and easier to debug.
scenario:
  prompt: >
    Your team is building an expense-reimbursement agent that:

    1. Extracts receipt fields and checks policy rules in a loop.

    2. Pauses for manager approval if the amount exceeds $500 (which may take
    hours).

    3. Must survive server deploys without losing in-flight approvals.


    Explain how you would model this in LangGraph and what production components
    you need around it.
  hints:
    - >-
      Think about StateGraph nodes, conditional edges, `interrupt()`, and
      durable checkpointer storage.
  answer: >
    1. **Graph structure:** Define a `StateGraph` with typed state (`messages`,
    `receipt_data`, `policy_violations`, `approved`) and nodes:
    `extract_receipt` -> `check_policy` -> conditional edge (`> $500` ->
    `human_approval`, else -> `submit_payout`).

    2. **Pause/resume with `interrupt()`:** Inside `human_approval`, call
    `interrupt({"amount": ..., "reason": ...})` so the graph suspends cleanly
    without blocking a worker.

    3. **Durable checkpointer:** Compile the graph with a persistent
    checkpointer (such as `PostgresSaver`) keyed by `thread_id =
    expense_request_id` so state survives deploys and resumes via
    `Command(resume=...)` when the manager approves.

    4. **Bounds:** Pass `recursion_limit` in config so any policy/extraction
    retry edge cannot loop indefinitely.
---

## Beginner

**LangGraph** is a stateful orchestration framework for building cyclical, multi-step AI agents as explicit graphs. You define a shared **State** object, **Nodes** (Python or JS functions that read and update state), and **Edges** (rules that decide which node runs next—including looping back to an LLM node after a tool runs).

**Analogy:** Think of LangGraph like a flowchart on a whiteboard where each box updates a shared clipboard (State) and arrows decide where to go next. Unlike a straight assembly line, arrows can loop back when more work is needed or pause at an "Approval Desk" until a manager signs off.

```mermaid
flowchart TD
  Start(["START"]) --> Agent["agent node (call LLM)"]
  Agent --> Cond{"tool_calls present?"}
  Cond -- "Yes" --> Tools["tools node (execute tools)"]
  Tools --> Agent
  Cond -- "No" --> End(["END"])
```

### When to use LangGraph
- **Stateful, cyclical agents:** Workflows with tool loops, reflection, conditional routing, or multi-agent handoffs.
- **Long-lived human-in-the-loop flows:** Tasks that must pause for hours or days awaiting human approval and resume from a durable database checkpoint.

### When not to use LangGraph
- **Simple single-turn or linear pipelines:** A 1-step RAG call or fixed 2-prompt script is cleaner in plain Python without graph abstractions.

## Intermediate

LangGraph models execution using **supersteps** inspired by Pregel/BSP systems: at each step, active nodes read the current state, run in parallel if independent, and emit partial state updates merged via **reducers** before the next edge evaluates.

### Trade-offs and failure modes
- **Explicit graph control vs. framework overhead:** Defining state schemas, reducers, and edges makes complex flows inspectable and checkpointable, but adds boilerplate compared to a 30-line `while` loop.
- **Unbounded cycles:** Because graphs allow cycles (`tools -> agent`), forgetting a `recursion_limit` (default 25 in LangGraph) or explicit step counter can let a confused agent spin until it hits the limit error.
- **State serialization pitfalls:** Persistent checkpointers (like PostgreSQL) serialize state between turns. Storing non-serializable objects (open DB connections, lambdas) inside `State` breaks checkpointing.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `recursion_limit` | `10–30` steps | Hard cap on graph supersteps per invocation |
| Checkpointer backend | `MemorySaver` (dev) / `PostgresSaver` (prod) | Persists thread state across crashes and restarts |
| `thread_id` | Unique per conversation/job | Isolates checkpointed state per session |
| Interrupt points | Before high-impact nodes or via `interrupt()` | Enables async human-in-the-loop pause/resume |

### Common mistakes
- **Using `MemorySaver` in production:** In-memory checkpoints vanish on container restart or horizontal scaling across replicas.
- **Overwriting list fields instead of using reducers:** Missing `Annotated[list, add_messages]` (or `operator.add`) causes nodes to wipe earlier messages.
- **Putting giant raw blobs in graph state:** Every checkpoint writes state to the DB; keep large files in object storage (S3) and store only references/summaries in state.

## Worked Example

Below is a minimal LangGraph agent loop with a typed state, `add_messages` reducer, conditional tool routing, and an explicit `recursion_limit`.

```python
from typing import Annotated, TypedDict
from langchain_core.messages import BaseMessage
from langgraph.graph import StateGraph, START, END
from langgraph.graph.message import add_messages
from langgraph.checkpoint.memory import MemorySaver

class AgentState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]

def agent_node(state: AgentState) -> dict:
    # Call LLM bound with tools; returns AIMessage (possibly with tool_calls)
    reply = llm_with_tools.invoke(state["messages"])
    return {"messages": [reply]}

def tools_node(state: AgentState) -> dict:
    last_msg = state["messages"][-1]
    results = [run_tool(tc) for tc in last_msg.tool_calls]
    return {"messages": results}

def route_after_agent(state: AgentState) -> str:
    last_msg = state["messages"][-1]
    return "tools" if getattr(last_msg, "tool_calls", None) else END

builder = StateGraph(AgentState)
builder.add_node("agent", agent_node)
builder.add_node("tools", tools_node)
builder.add_edge(START, "agent")
builder.add_conditional_edges("agent", route_after_agent, {"tools": "tools", END: END})
builder.add_edge("tools", "agent")

graph = builder.compile(checkpointer=MemorySaver())  # Use PostgresSaver in production
result = graph.invoke(
    {"messages": [("user", "Check order ORD-42 status")]},
    config={"configurable": {"thread_id": "req-101"}, "recursion_limit": 12},
)
```
