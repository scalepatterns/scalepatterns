---
slug: intent-classification
number: 200
title: Intent Classification
track: ai-agents
summary: >-
  Routing user requests to deterministic code, RAG, or full agentic workflows
  upfront.
prerequisites:
  - prompt-engineering
  - structured-outputs
related:
  - skip-the-llm-when-you-can
  - model-routing
  - the-agent-loop
quiz:
  beginner:
    - question: >-
        Why do production AI systems classify user intent before starting an
        agent loop?
      options:
        - To replace TLS authentication on the API gateway
        - To force every user greeting through five external API calls
        - >-
          To route simple requests to fast deterministic code or cheap models
          instead of running an expensive multi-step agent
        - To increase the size of every prompt by 10x
      answer: 2
      explanation: >-
        Not every message needs an autonomous agent. Upfront intent routing
        sends deterministic actions to plain code, knowledge questions to RAG,
        and only complex multi-step tasks to the agent loop.
    - question: >-
        Which method is fastest and cheapest for obvious commands like `/reset`
        or `"cancel subscription"`?
      options:
        - A 70B reasoning model with 15 tools attached
        - Fine-tuning a new model on every request
        - Running a web search tool first
        - >-
          Deterministic rules, slash-command parsing, or keyword/regex matching
          before calling any LLM
      answer: 3
      explanation: >-
        Deterministic checks run in microseconds at zero token cost. Reserve LLM
        classifiers for genuinely ambiguous natural-language requests.
    - question: >-
        What should happen when an intent classifier has low confidence or
        encounters an out-of-scope request?
      options:
        - >-
          Route to a safe fallback, clarification prompt, or general chat
          handler
        - Guess a random destructive tool and run it
        - Crash with an HTTP 500 error
        - Retry the classifier 20 times in a loop
      answer: 0
      explanation: >-
        An explicit `unknown` or `clarify` route prevents misrouting ambiguous
        inputs into the wrong workflow or tool set.
  intermediate:
    - question: >-
        You use a small, fast LLM with Structured Outputs to classify requests
        into 6 intents. Why should you include an `other` or `ambiguous` class?
      options:
        - JSON Schema requires at least one field named `other`
        - >-
          Without a catch-all class, forced classification pushes out-of-domain
          queries into the closest wrong workflow
        - It reduces GPU VRAM usage by 80%
        - It disables prompt caching
      answer: 1
      explanation: >-
        Forcing a classifier to pick from narrow business intents causes
        off-topic or unclear messages to trigger unintended RAG or tool
        workflows. A catch-all route lets you clarify or deflect safely.
    - question: >-
        How does intent classification improve tool-calling accuracy in large
        multi-domain assistants?
      options:
        - It converts all tools into read-only GET requests
        - It removes the need for parameter validation
        - >-
          Each route loads only the 3–6 tools relevant to that domain instead of
          exposing 40 tools at once
        - It doubles the model's context window
      answer: 2
      explanation: >-
        Scoping tools per intent shrinks prompt size, reduces latency, and
        eliminates cross-domain tool confusion.
    - question: >-
        What is a key risk of chaining a slow LLM intent classifier in front of
        a single-turn LLM answer?
      options:
        - It breaks UTF-8 encoding
        - It prevents streaming the final response
        - It automatically deletes user memory
        - >-
          Adding an extra LLM round-trip increases Time to First Token (TTFT) if
          the classifier is too slow or large
      answer: 3
      explanation: >-
        A heavyweight classifier adds noticeable TTFT overhead. Production
        routers use fast rules, lightweight embeddings/encoders, or small
        low-latency models—and skip routing when unnecessary.
scenario:
  prompt: >
    Your support assistant currently sends every user message straight into a
    single frontier-model agent loop with 24 tools.

    Traffic analysis shows:

    - 35% of messages are simple greetings or FAQ questions ("What are your
    support hours?").

    - 25% are exact order-status lookups containing an `ORD-xxxx` ID.

    - 40% are complex multi-step troubleshooting or refund requests.


    Design an intent-classification front door to cut cost and latency without
    hurting accuracy.
  hints:
    - >-
      Apply deterministic checks first, then lightweight classification for
      ambiguous text.
    - Route each bucket to the simplest capable handler.
  answer: >
    1. **Tier 0 — Deterministic fast path:** Use regex/pattern matching to
    detect `ORD-\d+` order-status queries (when no refund/dispute keywords
    appear) and slash commands, routing directly to a single DB lookup +
    templated or mini-model response.

    2. **Tier 1 — Lightweight classifier:** For remaining messages, use a fast
    small model (or fine-tuned encoder) with strict JSON enum output (`faq`,
    `order_lookup`, `billing_refund`, `tech_support`, `greeting_or_other`) and a
    confidence/ambiguity fallback.

    3. **Scoped execution:**
       - `greeting_or_other` -> small model reply (0 tools).
       - `faq` -> single-turn RAG lookup (0 agent loop).
       - `billing_refund` / `tech_support` -> full agent loop loaded with only the 4–6 domain-relevant tools.
---

## Beginner

**Intent classification** is a fast routing step at the front of an AI system that determines *what kind of request* the user just sent so you can send it to the simplest, cheapest, and safest handler. Instead of sending every message into a full multi-step agent loop, you route greetings to a tiny model, policy questions to RAG, and only open-ended tasks to an agent.

**Analogy:** A hospital triage desk does not send every visitor straight into an operating room. A nurse checks your symptoms first and directs you to pharmacy pickup, an X-ray, or emergency surgery depending on what you actually need.

```mermaid
flowchart TD
  Msg["User Message"] --> Rules{"Deterministic match? (slash cmd / regex)"}
  Rules -- "Yes" --> Direct["Run direct code handler"]
  Rules -- "No" --> Clf["Fast Classifier (small LLM / encoder)"]
  Clf --> FAQ["FAQ -> Single-turn RAG"]
  Clf --> Agent["Complex task -> Scoped Agent Loop"]
  Clf --> Other["Ambiguous -> Ask clarification"]
```

### When to use upfront intent classification
- **Multi-domain assistants:** When your system handles billing, docs Q&A, account settings, and casual chat with different tools.
- **High-volume traffic with simple queries:** When 30–60% of requests do not need multi-step reasoning or external tools.

### When to skip upfront classification
- **Single-purpose agents:** If every user query goes to the same small 3-tool coding or search loop, an extra classifier hop just adds latency.

## Intermediate

Intent classification is a classic **latency-and-cost optimization** that also boosts reliability by shrinking the active tool set per route. However, every router introduces a **misclassification risk**: if the router picks the wrong bucket, downstream steps may lack the tools needed to recover.

### Trade-offs and failure modes
- **Extra TTFT vs. downstream savings:** Adding an LLM classifier adds 100–400 ms before the main response starts streaming. Deterministic rules and small models (or embedding/encoder classifiers) keep this overhead small.
- **Rigid buckets vs. compound intents:** Users often combine two intents in one message ("Check order ORD-123 and also update my billing email"). Supporting a multi-label output or a `general_agent` fallback avoids dropping half the request.
- **Silent misrouting:** If a route lacks an escape hatch, the user gets stuck. Allow downstream handlers to escalate back to the general agent or ask a clarifying question when confidence is low.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Number of intent classes | `4–10` buckets | Keeps classification accuracy high and prompt short |
| Classifier model tier | Small/fast model or encoder | Minimizes TTFT overhead on every request |
| Confidence / ambiguity threshold | Explicit `ambiguous` class | Routes unclear queries to clarification instead of guessing |
| Tools loaded per route | `0` (RAG/chat) to `6` (agent) | Cuts token cost and prevents cross-domain tool errors |

### Common mistakes
- **Using a frontier reasoning model just to classify:** Defeats the cost and latency purpose of routing.
- **Omitting an `other` / `out_of_scope` category:** Forces off-topic queries into business workflows.
- **Evaluating only end-to-end answers:** Track router confusion matrices separately on a labeled golden dataset so misroutes are visible.

## Worked Example

A two-stage router in Python: deterministic regex rules handle exact patterns at zero cost, and a small model with Structured Outputs classifies everything else into explicit routes.

```python
import re
from typing import Literal
from pydantic import BaseModel

ORDER_ID_RE = re.compile(r"\bORD-\d{4,8}\b")

class RouteDecision(BaseModel):
    intent: Literal["faq", "billing_action", "technical_support", "chitchat", "ambiguous"]
    reason: str

async def classify_intent(user_text: str) -> RouteDecision:
    text = user_text.strip()
    # Stage 1: Deterministic fast path (0 ms LLM latency, $0 cost)
    if text.lower() in {"hi", "hello", "thanks", "thank you"}:
        return RouteDecision(intent="chitchat", reason="Exact greeting match")
    if ORDER_ID_RE.search(text) and "refund" not in text.lower():
        return RouteDecision(intent="faq", reason="Order status lookup pattern")

    # Stage 2: Fast small model with strict JSON schema
    decision = await small_llm_structured(
        system="Classify the user message into one intent. Choose 'ambiguous' if unclear.",
        user=text,
        schema=RouteDecision,
    )
    return decision
```
