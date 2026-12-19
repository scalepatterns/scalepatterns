---
slug: skip-the-llm-when-you-can
number: 222
title: Skip the LLM When You Can
track: ai-agents
summary: >-
  Using deterministic rules, regex, or code whenever an LLM adds cost and
  latency without value.
prerequisites:
  - intent-classification
  - tool-calling
related:
  - tool-call-validation
  - cost-optimization
  - harness-engineering
quiz:
  beginner:
    - question: What is the core principle of "Skip the LLM When You Can"?
      options:
        - >-
          Use deterministic code for tasks with exact rules, and reserve LLMs
          for ambiguity and synthesis
        - Never use LLMs anywhere in a software product
        - Always run two LLMs in sequence to double-check arithmetic
        - Replace all unit tests with LLM-as-a-judge
      answer: 0
      explanation: >-
        Deterministic code is faster, cheaper, and 100% predictable for exact
        operations like math, regex parsing, schema checks, and fixed routing.
    - question: >-
        Which task should almost always be handled by deterministic code rather
        than an LLM?
      options:
        - Summarizing a 10-page customer complaint
        - 'Calculating invoice totals, tax rates, and date differences'
        - Drafting a personalized apology email
        - Classifying ambiguous open-ended feedback
      answer: 1
      explanation: >-
        Arithmetic, tax rules, and date math have exact specifications where an
        LLM can hallucinate or round incorrectly, whereas code is exact and
        microseconds fast.
    - question: How does skipping unnecessary LLM calls improve system reliability?
      options:
        - It disables HTTPS encryption
        - It increases the temperature of remaining calls
        - >-
          It eliminates stochastic failures, rate-limit exposure, and latency on
          predictable steps
        - It removes the need for a database
      answer: 2
      explanation: >-
        Every LLM call introduces network latency, token cost, and non-zero
        error probability. Removing unnecessary calls makes the pipeline both
        faster and more reliable.
  intermediate:
    - question: >-
        In an agent workflow that reads CSV files and computes regional revenue
        sums before writing a summary, where should the LLM be used?
      options:
        - To read every row of the CSV and manually add the numbers in tokens
        - To validate UTF-8 encoding byte by byte
        - To sort the rows alphabetically in the prompt
        - >-
          Only to interpret ambiguous column mappings if needed and to write the
          final narrative from code-computed aggregates
      answer: 3
      explanation: >-
        Letting Python/SQL aggregate the numbers guarantees exact math and keeps
        raw rows out of the context window; the LLM only adds value on the final
        narrative.
    - question: >-
        How can deterministic pre-routing reduce cost in a customer-support
        agent?
      options:
        - >-
          By matching exact slash commands, order-ID lookups, and FAQ button
          clicks in code before ever invoking the LLM
        - By sending every message to a frontier reasoning model first
        - By disabling prompt caching
        - By retrying failed 400 responses three times
      answer: 0
      explanation: >-
        Structured UI actions, `/help` commands, and simple regex-matched
        lookups can resolve in under 20 ms with zero token cost.
    - question: >-
        What is a hidden maintenance trap when replacing simple business logic
        with an LLM prompt?
      options:
        - Code compiles too quickly
        - >-
          Prompt edits can silently regress edge cases that a 10-line
          unit-tested function would handle deterministically forever
        - Deterministic functions cannot be versioned in Git
        - Regex cannot match digits
      answer: 1
      explanation: >-
        Encoding crisp business rules (like eligibility thresholds or URL
        building) in prose prompts makes them brittle to model updates and hard
        to test exhaustively.
scenario:
  prompt: |
    An engineering team built an expense-approval agent that sends every receipt
    through a frontier LLM to: (1) check if the amount exceeds \$500, (2) verify
    the date is within 30 days, (3) convert EUR to USD using a static table, and
    (4) decide whether to auto-approve or route to a manager. It costs \$0.08 per
    receipt, takes 3.5 seconds, and occasionally miscalculates currency
    conversion.

    Identify which steps should skip the LLM and how to redesign the pipeline.
  hints:
    - Separate structured policy evaluation from unstructured extraction.
    - Only call an LLM (or VLM) when parsing messy unstructured input.
  answer: |
    1. **Skip the LLM for all four policy/math steps:** Threshold checks
       (`amount > 500`), date math (`today - receipt_date <= 30 days`), currency
       conversion, and approval routing are 100% deterministic business rules.
    2. **Where AI still helps (if needed):** Only use OCR / structured
       extraction if the input is an unstructured receipt photo or messy email
       that lacks structured fields.
    3. **Redesigned pipeline:**
       - If structured JSON already exists, run a deterministic Python policy
         engine (<1 ms, $0, 100% exact).
       - If raw image/text, extract `amount`, `currency`, `date`, `category`
         once with a small/fast model + Pydantic validation, then run the exact
         same deterministic policy engine for conversion and routing.
---

## Beginner

**Skip the LLM when you can** is the engineering discipline of using plain, deterministic code—rules, SQL, regex, state machines, and math—for every part of a workflow that does not genuinely require language understanding or synthesis. LLMs are probabilistic, slow, and metered per token; deterministic code is exact, sub-millisecond, and free to run.

**Analogy:** You would not hire a seasoned novelist to add up a grocery receipt or check if a password is at least 12 characters long. You use a calculator and a simple rule for exact tasks, and save human judgment for the parts that actually require reading and writing.

```mermaid
flowchart TD
  Req["Incoming Request"] --> Fast{"Matches exact rule or command?"}
  Fast -- "Yes" --> Code["Deterministic Code: < 5 ms, $0"]
  Fast -- "No" --> Prep["Code: fetch, filter, and compute"]
  Prep --> LLM["LLM: reason or synthesize only over prepared data"]
  LLM --> Post["Code: validate schema and enforce policy"]
```

### When to skip the LLM
- **Math, sorting, and aggregations:** Sums, averages, currency conversion, date differences, and ranking belong in Python or SQL.
- **Exact routing and commands:** Slash commands (`/reset`), webhook event types, and structured form submissions should route via `if/else` or lookup tables.
- **Validation and formatting:** Checking email syntax, enforcing required JSON fields, or building URLs from IDs should happen in code (`tool-call-validation`).

### When to use the LLM
- **Unstructured ambiguity:** Interpreting messy user intent, extracting fields from varied documents, or summarizing multi-source text.
- **Natural-language synthesis:** Turning verified structured data into clear, tailored explanations.

## Intermediate

Overusing LLMs in agent pipelines—often called **"LLM-as-a-hammer"**—inflates latency, multiplies token spend, and introduces stochastic bugs into logic that should be 100% deterministic.

### Trade-offs and failure modes
- **Stochastic policy drift:** Putting hard business rules ("approve refunds under $25 except for digital goods") solely in a system prompt means a model snapshot update or clever user phrasing can violate policy.
- **Context waste on raw data:** Passing 500 database rows into an LLM to "count how many failed" wastes thousands of tokens and risks miscounting; a SQL `COUNT(*)` returns the exact answer in 2 ms.
- **Compounding error across steps:** If each step in a 6-step pipeline is 95% reliable because it uses an LLM, end-to-end reliability drops to $0.95^6 \approx 73.5\%$. Replacing 4 deterministic steps with code raises it back above 90%.

### Decision checklist

| Subtask | Use Deterministic Code | Use an LLM |
| --- | --- | --- |
| Intent routing | Exact commands, button IDs, regex | Open-ended natural language |
| Data processing | SQL joins, sums, filtering, sorting | Entity extraction from messy prose |
| Control flow | Fixed DAGs, retries, timeouts | Dynamic plan selection |
| Guardrails | Schema, regex, ACLs, budget caps | Semantic toxicity or nuanced policy |

### Common mistakes
- **Asking the LLM to generate IDs, timestamps, or math:** Generate UUIDs, `datetime.now()`, and totals in code and inject them into the record.
- **Letting the LLM format deterministic templates:** If an email or Slack alert has fixed fields, render a Jinja/f-string template in code instead of paying an LLM to copy fields.
- **Using an LLM router when a 20-line classifier or keyword/embedding check suffices:** Reserve LLM routing for genuinely ambiguous requests.

## Worked Example

Here, an agent workflow originally asked an LLM to inspect raw order rows, compute totals, check eligibility, and write a reply. Refactoring moves everything except final prose generation into deterministic Python.

```python
from datetime import datetime, timezone
from pydantic import BaseModel


class Order(BaseModel):
    order_id: str
    amount_cents: int
    created_at: datetime
    status: str


def evaluate_refund_eligibility(orders: list[Order], order_id: str) -> dict:
    # 1. Deterministic lookup and policy math (0 tokens, exact)
    order = next((o for o in orders if o.order_id == order_id), None)
    if not order:
        return {"eligible": False, "reason": "order_not_found"}

    age_days = (datetime.now(timezone.utc) - order.created_at).days
    eligible = order.status == "delivered" and age_days <= 30 and order.amount_cents <= 5000
    return {
        "eligible": eligible,
        "order_id": order.order_id,
        "amount_usd": round(order.amount_cents / 100, 2),
        "age_days": age_days,
    }


def handle_refund_request(user_message: str, orders: list[Order]) -> str:
    # 2. Try deterministic regex extraction before calling an LLM
    order_id = extract_order_id_regex(user_message)
    if not order_id:
        order_id = small_llm.extract_order_id(user_message)

    decision = evaluate_refund_eligibility(orders, order_id)
    # 3. Deterministic template for simple rejection, LLM only if nuanced phrasing needed
    if not decision["eligible"]:
        return f"Order {order_id} is not eligible for auto-refund ({decision['reason']})."

    return writer_llm.format_confirmation(decision)
```
