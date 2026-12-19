---
slug: multi-agent-handoffs
number: 220
title: Multi-agent Handoffs
track: ai-agents
summary: Transferring control and scoped state between specialized agents cleanly.
prerequisites:
  - the-agent-loop
  - state-and-checkpoints
related:
  - orchestrator-worker-pattern
  - openai-agents-sdk
  - stop-conditions
quiz:
  beginner:
    - question: What is a multi-agent handoff?
      options:
        - Deleting the user's session when an error occurs
        - Merging all system prompts into a single 50-page document
        - >-
          Transferring conversation control and relevant state from one
          specialized agent to another
        - Running two models on the exact same GPU without batching
      answer: 2
      explanation: >-
        A handoff lets an active agent (such as a triage agent) pass control to
        a specialist agent (such as a billing or technical support agent) along
        with the context needed to continue.
    - question: How does a handoff differ from the Orchestrator-Worker pattern?
      options:
        - Handoffs cannot use tool calls
        - Handoffs require no system prompts
        - Orchestrator-Worker only works for image generation
        - >-
          In a handoff, the receiving agent takes over control of the
          conversation rather than returning a subtask result to a central
          coordinator
      answer: 3
      explanation: >-
        Orchestrator-Worker keeps a central coordinator in charge of all steps;
        handoffs transfer ownership of the active turn loop to the next
        specialist agent.
    - question: >-
        Why should you pass a structured handoff summary instead of blindly
        forwarding raw internal scratchpads?
      options:
        - >-
          To keep the receiving agent focused, reduce token waste, and avoid
          leaking irrelevant tool noise
        - Because LLMs cannot read more than two messages
        - To bypass authorization checks on the receiving agent
        - Because structured summaries disable streaming
      answer: 0
      explanation: >-
        Passing only verified state and a concise summary prevents context bloat
        and stops intermediate reasoning from confusing the specialist.
  intermediate:
    - question: What is "ping-ponging" in a multi-agent handoff system?
      options:
        - Load balancing requests evenly across two GPUs
        - >-
          Two agents repeatedly handing the user back and forth without
          resolving the request
        - Caching prompt prefixes across two turns
        - Streaming tokens alternately from two models
      answer: 1
      explanation: >-
        If Agent A thinks a query belongs to Agent B and Agent B's routing rules
        send it back to Agent A, the loop burns turns until the max-handoff
        limit trips.
    - question: >-
        What security risk arises if Agent A hands off to a privileged Agent B
        without re-verifying user permissions?
      options:
        - Context window compaction
        - Higher KV cache hit rates
        - >-
          Confused-deputy privilege escalation via prompt injection or
          misrouting
        - Deterministic JSON parsing
      answer: 2
      explanation: >-
        Every specialist agent must enforce authorization based on the
        authenticated user's identity, not merely because an upstream agent
        triggered a handoff.
    - question: How are handoffs commonly implemented in agent runtimes?
      options:
        - By restarting the Python process on every turn
        - By rewriting model weights at runtime
        - By storing system prompts in browser cookies
        - >-
          As a special tool call (e.g., `transfer_to_billing`) that swaps the
          active agent configuration and tools
      answer: 3
      explanation: >-
        Modeling a handoff as a tool call lets the LLM invoke it naturally when
        appropriate, while the runtime swaps the active system prompt, model,
        and allowed tools cleanly.
scenario:
  prompt: |
    You run a customer-support agent with three specialists: `TriageAgent`,
    `BillingAgent`, and `TechSupportAgent`. Users complain that when they ask
    about "a failed API charge," `TriageAgent` sends them to `BillingAgent`,
    which sees "API" and hands them to `TechSupportAgent`, which sees "charge"
    and hands them back to `BillingAgent`.

    Identify the failure mode and design a clean handoff protocol to fix it.
  hints:
    - Address both routing ambiguity and loop prevention.
    - Consider what state should travel with the handoff.
  answer: |
    1. **Diagnose the failure:** The system is experiencing **handoff
       ping-ponging** caused by overlapping routing descriptions ("API" vs.
       "charge") and no hop limit or visited-agent tracking.
    2. **Clarify ownership rules:** Define explicit boundaries in system
       prompts (e.g., "Any payment, invoice, or failed charge is owned by
       `BillingAgent`, even if triggered via API; only API 4xx/5xx integration
       errors without billing impact go to `TechSupportAgent`").
    3. **Bound handoffs in the runtime:** Track `handoff_count` and
       `visited_agents` in session state. Cap `max_handoffs = 2` per user turn
       and disallow handing back to an already-visited agent without new user
       input.
    4. **Pass structured handoff context:** Require the handoff tool to include
       `reason`, `user_intent`, and `verified_account_id`, while re-checking
       user permissions in the target agent's tools.
---

## Beginner

**Multi-agent handoffs** occur when one specialized agent transfers control of an ongoing conversation or workflow to another specialized agent, passing along the state needed to continue seamlessly. Instead of one generalist agent holding dozens of tools and conflicting instructions, each specialist handles its own domain and hands off when the user's need crosses a boundary.

**Analogy:** Calling a hospital reception desk works like a handoff. Reception checks your name and reason for visiting, then transfers your call to the billing department—with your chart attached—so you do not have to start over, and reception steps out of the conversation.

```mermaid
flowchart LR
  User["User Turn"] --> Triage["Triage Agent"]
  Triage -- "transfer_to_billing(reason)" --> Billing["Billing Agent"]
  Triage -- "transfer_to_tech(reason)" --> Tech["Tech Support Agent"]
  Billing --> Reply["Respond to User"]
  Tech --> Reply
```

### When to use multi-agent handoffs
- **Distinct domain personas and policies:** Customer support, healthcare intake, or sales workflows where billing, legal, and technical agents need separate rules and compliance checks.
- **Large toolsets:** Keeping 5–8 focused tools per specialist improves tool-calling accuracy compared to giving one agent 30+ tools.

### When not to use multi-agent handoffs
- **Simple intent routing upfront:** If you can classify the request once with a lightweight router (`intent-classification`) and stay on that agent, you do not need mid-conversation handoffs.
- **Tasks needing central aggregation:** When you need three specialists to run in parallel and merge their findings into one report, use `orchestrator-worker-pattern` instead.

## Intermediate

Multi-agent handoffs trade **routing complexity and state-transfer overhead** for **focused prompts and modular specialist tools**. In most runtimes, a handoff is exposed to the LLM as a tool (for example, `transfer_to_billing`) that triggers the loop to swap the active agent's instructions, model, and tool registry.

### Trade-offs and failure modes
- **Handoff ping-ponging:** If specialist boundaries overlap, Agent A hands to Agent B and Agent B hands back to Agent A until the turn budget runs out.
- **Context whiplash:** Passing raw internal tool calls from Agent A can confuse Agent B, while passing zero history forces the user to repeat themselves. Use a structured handoff payload plus a filtered transcript.
- **Privilege escalation across boundaries:** If a low-privilege triage agent can hand off to a high-privilege admin agent based on unverified user text, prompt injection can hijack the transfer. Always enforce per-user authorization inside the target agent's tools.
- **Prompt cache invalidation:** Swapping system prompts and tool definitions mid-session changes the prompt prefix, reducing prefix cache hits (`prefix-caching`) compared to a single persistent agent.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max handoffs per turn | `1–2` | Prevents ping-pong loops between specialists |
| Handoff payload schema | `reason`, `summary`, `entities` | Ensures clean, unambiguous state transfer |
| History filter | Last `N` user/assistant turns | Strips noisy intermediate tool logs from prior agent |
| Specialist tool count | `3–10` per agent | Keeps tool selection accurate |

### Common mistakes
- **Allowing arbitrary bidirectional handoffs without cycle guards:** Track `visited_agents` per turn and block circular transfers.
- **Trusting handoff arguments as authorization:** Never pass `is_admin=True` from an LLM handoff call; derive permissions from the server-side session.
- **Creating too many micro-agents:** Two or three well-scoped agents usually outperform ten overlapping ones.

## Worked Example

This Python loop models handoffs as tool calls, tracks `handoff_count` and `visited` agents to prevent ping-ponging, and swaps the active agent cleanly.

```python
from dataclasses import dataclass, field


@dataclass
class SessionState:
    user_id: str
    messages: list[dict] = field(default_factory=list)
    active_agent: str = "triage"
    visited_this_turn: set[str] = field(default_factory=set)


def handle_turn(state: SessionState, user_text: str, max_handoffs: int = 2) -> str:
    state.messages.append({"role": "user", "content": user_text})
    state.visited_this_turn = {state.active_agent}
    handoffs = 0

    for _ in range(6):  # total step budget
        agent = AGENT_REGISTRY[state.active_agent]
        response = agent.step(state.messages)

        if response.handoff_to:
            target = response.handoff_to
            if handoffs >= max_handoffs or target in state.visited_this_turn:
                return "Let me connect you with a human specialist to resolve this."
            handoffs += 1
            state.visited_this_turn.add(target)
            state.active_agent = target
            state.messages.append({
                "role": "system",
                "content": f"Handoff note from {agent.name}: {response.handoff_summary}",
            })
            continue

        state.messages.append({"role": "assistant", "content": response.text})
        return response.text

    return "Reached turn limit; please try again."
```
