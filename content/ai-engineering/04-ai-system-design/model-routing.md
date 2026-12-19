---
slug: model-routing
number: 173
title: Model Routing
track: ai-system-design
summary: "Directing requests to small, specialized, or frontier models based on query complexity and SLA."
prerequisites:
  - model-selection
  - intent-classification
related:
  - llm-gateways
  - model-fallbacks
  - cost-optimization
quiz:
  beginner:
    - question: What is the primary goal of model routing in an AI application?
      options:
        - To train a new foundation model on every incoming user query
        - To send each request to the cheapest, fastest model capable of meeting quality requirements
        - To encrypt prompts before they reach the vector database
        - To replace all deterministic application code with LLM calls
      answer: 1
      explanation: >-
        Model routing matches query complexity and SLA needs to the right model
        tier so simple requests do not pay frontier-model latency and cost.
    - question: Which signal is commonly used by a router to choose between a small model and a frontier model?
      options:
        - The user's browser viewport width
        - Predicted task complexity, intent class, or required tool-calling depth
        - The TLS certificate expiration date
        - The number of CSS files loaded on the page
      answer: 1
      explanation: >-
        Routers inspect intent, prompt length, required reasoning depth, or
        classified complexity to decide whether a small fast model suffices or
        a larger model is needed.
    - question: What happens if a router adds 800 ms of latency just to decide which model to call?
      options:
        - It eliminates the need for streaming responses
        - It reduces overall Time to First Token across all tiers
        - It can erase the latency savings of routing to a smaller model
        - It automatically increases the target model's context window
      answer: 2
      explanation: >-
        Routing overhead sits on the critical path before inference starts; a
        slow router (such as a large LLM-as-router) can negate the speed gain
        of picking a small model.
  intermediate:
    - question: In a cascading router, when does the system escalate a request from a small model to a frontier model?
      options:
        - Only when the small model returns a 200 OK within 50 ms
        - When the small model's output fails schema validation, has low confidence, or triggers a self-check failure
        - Every time a user logs out of the application
        - Whenever the prompt is shorter than 10 tokens
      answer: 1
      explanation: >-
        Cascading routes try a cheap model first and escalate only when
        deterministic validators, logprob/confidence thresholds, or lightweight
        verifiers indicate the draft answer is insufficient.
    - question: Which failure mode occurs when a router relies on an LLM classifier that shares the same overloaded provider quota as the main generation traffic?
      options:
        - Cache stampede on static assets
        - Correlated outage where routing itself fails or throttles during traffic spikes
        - Automatic conversion of JSON responses into XML
        - Elimination of KV cache memory fragmentation
      answer: 1
      explanation: >-
        If the router depends on the same rate-limited endpoint it is trying to
        protect, a 429 spike blocks routing decisions before fallback or cheap
        tiers can even be selected.
    - question: Why should routing rules be evaluated against a golden dataset with cost and quality metrics before rollout?
      options:
        - Because misrouting complex queries to weak models silently degrades accuracy while saving little if escalations are frequent
        - Because golden datasets automatically fine-tune the router weights in production
        - Because routers cannot log HTTP status codes without a golden dataset
        - Because evaluators require every user query to hit all models simultaneously
      answer: 0
      explanation: >-
        If a router sends hard queries to a small model, accuracy drops; if it
        cascades too often, you pay for two model calls instead of one. Offline
        evaluation quantifies the true cost-quality Pareto frontier.
scenario:
  prompt: |
    Your customer support assistant handles 120,000 requests per day. Currently,
    every request—from simple "What are your hours?" FAQs to multi-step billing
    disputes requiring 4 tool calls—goes to an expensive frontier model.
    Monthly LLM spend has tripled, and p95 Time to First Token is 2.4 seconds.
    Design a model routing strategy that cuts cost without hurting resolution
    accuracy on complex disputes.
  hints:
    - Separate deterministic/FAQ traffic from multi-step tool-calling workflows.
    - Keep the router itself fast (rules, embeddings, or a tiny local classifier) so it does not add noticeable TTFT.
    - Consider a cascade or explicit escalation path when the fast tier is uncertain.
  answer: |
    1. **Tiered routing architecture:**
       - **Tier 0 (Deterministic / Semantic Cache):** Match exact FAQ intents or high-similarity cached answers without calling an LLM.
       - **Tier 1 (Small, fast model):** Route single-turn classification, extraction, and straightforward policy Q&A here.
       - **Tier 2 (Frontier model):** Route multi-step tool calls, billing disputes, and sensitive policy exceptions here.
    2. **Low-latency router:** Use a fast heuristic + lightweight classifier (e.g., distilled encoder or embedding similarity under 15 ms) rather than another frontier LLM call.
    3. **Safe escalation (cascading):** If Tier 1 fails JSON/tool schema validation, expresses uncertainty, or hits a low-confidence threshold, escalate to Tier 2.
    4. **Validation & monitoring:** Benchmark routing thresholds on a golden dataset of support transcripts, and track escalation rate, per-tier cost, and CSAT/eval pass rate in production.
---

## Beginner

**Model routing** is the practice of inspecting an incoming request and dynamically sending it to the most appropriate model—such as a small, low-latency model for simple tasks or a larger frontier model for complex reasoning—rather than sending every request to one expensive default.

**Analogy:** A hospital triage desk does not send every patient straight to a neurosurgeon. A nurse checks symptoms first: minor cuts go to urgent care, while complex emergencies go to specialists. That keeps wait times low and reserves scarce expertise for cases that truly need it.

```mermaid
flowchart TD
  Req["Incoming request"] --> Router["Fast router (rules or small classifier)"]
  Router -- "Simple FAQ or classification" --> Small["Small fast model"]
  Router -- "Complex reasoning or multi-tool" --> Frontier["Frontier model"]
  Small --> Check{"Valid and confident?"}
  Check -- "Yes" --> Out["Return response"]
  Check -- "No: escalate" --> Frontier
  Frontier --> Out
```

### When to use model routing
- **Mixed workload complexity:** When 60–80% of traffic is simple summarization, extraction, or FAQ lookup, while 20–40% requires deep reasoning or reliable multi-step tool calling.
- **Strict latency and cost budgets:** When a small model meets your quality bar at a fraction of the price and Time to First Token.

### When not to use model routing
- **Uniformly hard tasks:** If nearly every query requires frontier reasoning, routing adds complexity and latency with minimal savings.
- **Early prototyping:** Before you have baseline evals and traffic patterns, a single reliable model simplifies debugging.

## Intermediate

Model routing trades **routing complexity and potential misclassifications** for **lower average cost and latency**. Routers generally fall into two designs: **predictive (upfront) routing** and **cascading (speculative) routing**.

### Trade-offs and failure modes
- **Upfront vs. cascading routing:** Upfront routers classify the prompt before inference (using heuristics, embedding similarity, or a small classifier), paying one inference cost. Cascading routers try a cheap model first and escalate to a frontier model if validation fails—achieving high recall on hard cases, but paying *both* models' costs and latencies whenever escalation triggers.
- **Router latency tax:** If the router itself is a slow LLM call, its latency is added to every request, eating into the speed advantage of smaller models.
- **Silent quality regression:** Misrouting edge-case prompts to an underpowered model can pass HTTP 200 checks while failing user expectations.
- **Correlated router dependency:** Hosting the router on the same rate-limited external API as the target models means a provider throttle breaks routing too.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Router latency budget | `5–30 ms` | Keeps classification overhead negligible relative to TTFT |
| Escalation confidence threshold | `0.70–0.90` | Balances savings against cascading double-calls |
| Max cascade hops | `1–2` | Prevents unbounded latency from repeated escalations |
| Frontier traffic cap | `10%–35%` | Guards monthly spend against classifier drift |

### Common mistakes
- **Using a frontier LLM to route to a cheaper LLM:** Paying frontier latency and tokens just to pick a model defeats the economics.
- **Routing without an eval gate:** Changing classifier thresholds without running a golden dataset silently shifts accuracy and cost.
- **No fallback on router failure:** If the classifier times out, the system should fail safe to a default model rather than dropping the request.

## Worked Example

Below is a minimal Python router combining deterministic fast-path checks, a lightweight complexity score, and schema-based escalation:

```python
from dataclasses import dataclass

@dataclass
class RouteDecision:
    model: str
    allow_cascade: bool

def select_model(prompt: str, requires_tools: bool, history_turns: int) -> RouteDecision:
    # Deterministic rules first: zero added latency
    if requires_tools or history_turns > 6 or len(prompt) > 2500:
        return RouteDecision(model="frontier-model", allow_cascade=False)

    # Lightweight complexity check (replace with a fast local classifier in prod)
    complex_markers = ("compare", "debug", "prove", "dispute", "policy exception")
    if any(marker in prompt.lower() for marker in complex_markers):
        return RouteDecision(model="frontier-model", allow_cascade=False)

    return RouteDecision(model="small-fast-model", allow_cascade=True)

async def generate_with_cascade(prompt: str, requires_tools: bool, history_turns: int) -> str:
    decision = select_model(prompt, requires_tools, history_turns)
    response = await call_model(decision.model, prompt)

    # Escalate only if the fast tier fails validation or signals low confidence
    if decision.allow_cascade and not passes_validator(response):
        response = await call_model("frontier-model", prompt)
    return response
```

Notice how `select_model` runs in microseconds before any network call, reserves `frontier-model` for tool-heavy or long-context turns, and only pays the cascade penalty when `passes_validator(response)` catches an inadequate fast-tier output.
