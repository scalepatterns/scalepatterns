---
slug: prompt-engineering
number: 131
title: Prompt Engineering
track: ai-llms
summary: >-
  Designing clear instructions, constraints, and examples to steer LLM behavior
  reliably.
prerequisites:
  - context-windows
related:
  - system-prompts
  - few-shot-prompting
  - structured-outputs
quiz:
  beginner:
    - question: >-
        What is the most effective first step when an LLM gives vague or
        inconsistent answers?
      options:
        - >-
          Make instructions explicit—define the role, task, constraints, and
          expected output format
        - Raise temperature to 1.5
        - Repeat the same vague prompt 10 times in a row
        - Switch to a smaller context window
      answer: 0
      explanation: >-
        LLMs respond strongly to clear specifications. Stating the exact goal,
        constraints, edge-case rules, and output format removes ambiguity before
        reaching for more complex techniques.
    - question: >-
        Why are explicit delimiters (such as XML tags or Markdown headings)
        useful in prompts?
      options:
        - They compress tokens by 50%
        - >-
          They clearly separate instructions from user input or retrieved
          documents
        - They bypass provider rate limits
        - They automatically fine-tune the model
      answer: 1
      explanation: >-
        Delimiters like `<document>...</document>` or `### Context` help the
        model distinguish trusted instructions from untrusted data, reducing
        formatting confusion.
    - question: >-
        What should a prompt instruct the model to do when the provided context
        does not contain the answer?
      options:
        - Guess the most plausible answer
        - Invent a citation URL
        - Explicitly say "I don't know" or return a designated fallback value
        - Ignore the context and answer from memory
      answer: 2
      explanation: >-
        Giving the model an explicit escape hatch ("If the context does not
        support an answer, reply with `NOT_FOUND`") significantly reduces
        hallucinated guesses.
  intermediate:
    - question: >-
        Why are positive instructions ("Write concise bullet points under 15
        words") generally more reliable than purely negative ones ("Don't write
        long paragraphs")?
      options:
        - Negative words are stripped by BPE tokenizers
        - Models cannot parse the word "not"
        - Negative instructions double output token billing
        - >-
          Positive instructions specify the exact target behavior, whereas
          negative-only rules leave many unwanted alternatives open
      answer: 3
      explanation: >-
        Telling a model what *not* to do still leaves it guessing what format
        you actually want, and mentioning the forbidden pattern can even prime
        it. Positive, concrete target rules are far easier to follow.
    - question: How should prompt changes be validated before deploying to production?
      options:
        - >-
          Run the updated prompt against a versioned golden evaluation dataset
          covering edge cases
        - Test one or two happy-path examples manually in chat
        - Deploy directly to 100% of users and wait for complaints
        - Only check that the prompt token count decreased
      answer: 0
      explanation: >-
        Fixing one edge case in a prompt frequently regresses another. Running
        automated evals over a golden dataset catches regressions before
        release.
    - question: >-
        When a single prompt tries to extract data, classify sentiment, check
        policy compliance, and draft a reply all at once, what often happens?
      options:
        - Accuracy improves on every subtask simultaneously
        - >-
          Instruction following degrades as competing rules contend for
          attention; splitting into focused steps often works better
        - Token pricing drops to zero
        - Context windows automatically expand
      answer: 1
      explanation: >-
        Overloaded mega-prompts suffer from instruction dilution. Decomposing
        complex workflows into smaller, single-purpose calls (or structured
        steps) improves reliability and debuggability.
scenario:
  prompt: |
    A product team wrote a single prompt asking an LLM to:
    "Summarize this customer email nicely. Don't be robotic. Don't include
    markdown. Make sure you mention if they are angry and extract their order ID
    if there is one."

    In production, the model frequently outputs Markdown headings anyway, misses
    missing-order-ID edge cases, and varies wildly in summary length.

    Refactor the prompt design to make it reliable and testable.
  hints:
    - >-
      Replace negative rules ("Don't include markdown") with an explicit output
      schema and positive constraints.
    - >-
      Add delimiters around the untrusted email text and an explicit fallback
      for missing order IDs.
  answer: |
    - **Problems with the original prompt:**
      - Negative-only constraints ("Don't be robotic", "Don't include markdown")
        are vague and still mention "markdown".
      - Mixing prose summary with entity extraction in freeform text makes
        downstream parsing brittle.
      - No delimiters separate the customer email from instructions.

    **Refactored design**
    1. **Define a structured JSON output** with `summary` (plain text, max 2
       sentences), `sentiment` (`"angry" | "neutral" | "positive"`), and
       `order_id` (`string | null`, explicitly `null` if absent).
    2. **Wrap the email in `<email>...</email>` tags** and state positive rules
       (e.g., "Use plain text only; no bullet points or formatting symbols").
    3. **Add 2–3 few-shot examples** including one email with no order ID, and
       validate the prompt against a golden dataset in CI.
---

## Beginner

**Prompt engineering** is the practice of crafting clear instructions, constraints, delimiters, and examples so an LLM produces accurate, consistent outputs for a specific task. Rather than treating a prompt as casual conversation, production prompt engineering treats it like a **software specification** written in natural language.

**Analogy:** Writing a prompt is like writing a onboarding brief for a smart new contractor on their first day. If you say *"Handle this report, don't make it boring,"* every contractor will guess differently. If you give them the exact template, rules for missing data, and two completed examples, you get predictable results.

```mermaid
flowchart TD
  Role["1. Role & Goal"] --> Rules["2. Explicit Rules & Escape Hatch"]
  Rules --> Format["3. Output Format / Schema"]
  Format --> Examples["4. Few-shot Examples (optional)"]
  Examples --> Data["5. Delimited Input Data"]
```

### When prompt engineering is the right tool
- **Shaping behavior, tone, and format:** Establishing clear rules, edge-case fallbacks, and output structure before investing in fine-tuning.
- **Iterating quickly:** Testing hypotheses in minutes against an evaluation set.

### When prompt engineering hits its limits
- **Missing or outdated facts:** Prompts cannot reliably inject large dynamic knowledge bases—use **RAG** or tools instead.
- **Rigid deterministic logic:** Regex, date math, and authorization checks belong in code, not prompts.

## Intermediate

Effective production prompts follow a predictable anatomy: **static instructions first** (for prompt caching), **explicit positive constraints**, **clear delimiters** separating data from instructions, **escape hatches** for uncertainty, and **verifiable output formats**.

### Trade-offs and failure modes
- **Instruction dilution:** Stuffing dozens of unrelated rules into one giant prompt causes the model to drop middle constraints. Splitting complex tasks into a pipeline of smaller prompts often yields higher accuracy at similar or lower cost.
- **Over-prompting for edge cases:** Adding brittle one-off patches ("Never say X unless Y...") creates unintended side effects on other inputs.
- **Model-snapshot coupling:** A prompt tuned heavily on one model version can shift behavior after a model upgrade unless backed by regression evals.

### Prompt design levers

| Lever | When to apply | Trade-off |
| --- | --- | --- |
| Explicit delimiters (`<doc>`, `###`) | Any time user text or RAG chunks are injected | Tiny token overhead; prevents instruction/data confusion |
| Escape hatch (`"return null if absent"`) | Extraction and RAG Q&A | Cuts hallucinations; may slightly increase abstentions |
| Few-shot examples (`2–5`) | Nuanced tone, edge cases, classification | Uses extra input tokens; strongly boosts consistency |
| Task decomposition | Multi-step workflows | Higher total latency unless parallelized; much higher reliability |

### Common mistakes
- **Relying on negative constraints alone:** Saying *"Do not use JSON or bullet points"* without specifying the exact desired format still leaves the model guessing.
- **Editing prompts by vibes:** Changing a line because one example failed without running a golden eval set often breaks three other cases.
- **Mixing untrusted input directly into instruction text:** Always isolate user input or retrieved documents inside clear delimiters.

## Worked Example

Compare a brittle prompt with a production-ready structured prompt for extracting support metadata:

```text
# BRITTLE PROMPT
Read this ticket and tell me the product, urgency, and if it's a bug.
Don't write an essay and don't guess if you aren't sure.
Ticket: My export button throws 500 on Safari!!
```

```xml
<!-- PRODUCTION PROMPT -->
You are a support triage classifier. Extract structured metadata from the
customer ticket inside <ticket> tags.

Rules:
1. Set "is_bug" to true only if the user reports broken or unexpected behavior.
2. Set "urgency" to "high" (outage/blocker), "medium" (degraded), or "low" (question).
3. If the product name is not stated in the ticket, set "product" to null. Do not guess.
4. Return valid JSON matching the schema below and nothing else.

Schema:
{"product": string | null, "urgency": "low" | "medium" | "high", "is_bug": boolean}

<ticket>
My export button throws 500 on Safari!!
</ticket>
```

Expected deterministic output:
```json
{"product": null, "urgency": "high", "is_bug": true}
```

Notice how `<ticket>` delimiters isolate the input, rule 3 provides an explicit `null` escape hatch, and the schema eliminates prose variance.
