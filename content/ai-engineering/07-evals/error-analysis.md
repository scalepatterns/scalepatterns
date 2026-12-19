---
slug: error-analysis
number: 253
title: Error Analysis
track: ai-evals
summary: >-
  Systematic categorization of real failure modes to prioritize high-leverage
  fixes.
prerequisites:
  - golden-datasets
related:
  - eval-failure-handling
  - user-feedback-loops
  - judge-calibration
  - rubric-scoring
quiz:
  beginner:
    - question: What is the main goal of error analysis in an LLM application?
      options:
        - >-
          To inspect real failures, group them into root-cause categories, and
          fix the biggest drivers first
        - To maximize the number of tokens generated per response
        - To replace unit tests with end-to-end load tests
        - To delete all traces that contain user errors
      answer: 0
      explanation: >-
        Error analysis turns raw, anecdotal "bad outputs" into a prioritized
        taxonomy of failure modes so engineering effort targets the
        highest-impact root causes.
    - question: >-
        During open coding of failed traces, why should you inspect the full
        trace (retrieval, tool calls, prompts) rather than only the final text?
      options:
        - Because final text is never stored in observability tools
        - >-
          Because a bad final answer is often caused upstream by missing
          retrieval chunks or failed tool calls
        - Because inspecting traces reduces GPU VRAM usage
        - Because LLM judges only read stack traces
      answer: 1
      explanation: >-
        If the retriever returned irrelevant chunks or a tool returned a 500
        error, rewriting the generation prompt will not fix the failure. Trace
        inspection isolates which component failed.
    - question: What is axial coding in the context of LLM error analysis?
      options:
        - Writing Python asyncio coroutines for batch evals
        - Encrypting PII in vector database payloads
        - >-
          Consolidating raw, specific failure notes into clean, mutually
          exclusive failure categories
        - Rotating API keys across staging environments
      answer: 2
      explanation: >-
        After open coding individual traces with free-form notes, axial coding
        groups those notes into structured categories (e.g., "Missing
        Retrieval", "Tool Schema Mismatch", "Policy Refusal") for counting and
        prioritization.
  intermediate:
    - question: >-
        An error analysis of 100 failed RAG traces shows 52% failed due to
        missing relevant chunks in top-k retrieval, 28% due to prompt ignoring
        retrieved rules, and 20% due to formatting. What should you fix first?
      options:
        - Tune output JSON formatting temperature
        - Add more few-shot formatting examples to the system prompt
        - Switch to a larger judge model immediately
        - >-
          Improve retrieval (chunking, hybrid search, or reranking) because it
          accounts for the largest share of failures
      answer: 3
      explanation: >-
        Over half of all failures occur before generation even starts. Fixing
        retrieval unlocks the biggest quality gain, whereas prompt tweaks cannot
        recover missing evidence.
    - question: >-
        Why is "theoretical saturation" a useful stopping rule when manually
        reviewing production traces?
      options:
        - >-
          It tells you to stop reviewing when consecutive batches of traces
          reveal no new failure categories
        - It guarantees zero hallucinations in production
        - It automatically fine-tunes a LoRA adapter
        - 'It caps the maximum context window at 4,096 tokens'
      answer: 0
      explanation: >-
        You do not need to read 10,000 traces manually. Reviewing batches (e.g.,
        50–100 traces) until new batches stop surfacing new failure modes gives
        a reliable map of what is broken.
    - question: >-
        What is the danger of building automated LLM-as-a-judge evaluators
        before doing manual error analysis?
      options:
        - The judge will refuse to output JSON
        - >-
          You end up measuring generic dimensions (like "tone") while missing
          the domain-specific failure modes actually hurting users
        - Automated judges cannot run in CI
        - Manual review is strictly slower than human labeling
      answer: 1
      explanation: >-
        Manual error analysis reveals the actual failure modes of your system.
        Those concrete failure modes should directly become the binary checks or
        rubrics for your automated evaluators.
scenario:
  prompt: >
    Your AI coding assistant has a 68% user satisfaction rate, and leadership
    wants to hit 85% this quarter. Engineers are proposing three different
    fixes: (1) upgrade to a more expensive frontier model, (2) add a reranker,
    and (3) rewrite the system prompt.


    Nobody has systematically inspected the failing traces yet. Outline a
    concrete error-analysis workflow to determine which fix to prioritize.
  hints:
    - >-
      Start with sampling failing or low-satisfaction traces and doing open
      coding on full traces (retrieval + tool calls + generation).
    - >-
      Group notes into failure categories (axial coding), quantify their
      frequency, and tie each category to a specific component fix.
  answer: >
    1. **Sample failing traces:** Pull 100–150 traces with negative user signals
    (thumbs down, abandoned sessions, or CI test failures), stratified by task
    type.

    2. **Open coding on full traces:** Read the user query, retrieved
    files/chunks, tool outputs, and final response. Write a short, specific note
    on the *first* point where the trace went wrong (e.g., "wrong file
    retrieved", "invented non-existent SDK method", "ignored TypeScript
    constraint").

    3. **Axial coding & Pareto table:** Merge notes into 5–8 clean failure
    categories and compute counts/percentages (e.g., 45% Retrieval Miss, 30%
    Hallucinated API, 15% Context Truncation, 10% Formatting).

    4. **Target the top Pareto driver:** Only invest in the expensive model,
    reranker, or prompt rewrite if the data shows it addresses the dominant
    failure category—then convert the top failure modes into automated eval
    checks.
---

## Beginner

**Error analysis** is the structured process of inspecting failed AI outputs, identifying the root-cause failure modes across the pipeline, and counting how often each mode occurs so you fix the highest-impact problems first.

**Analogy:** If a restaurant gets bad reviews, you do not immediately buy a more expensive oven. You read 50 complaint cards, tally whether the problem is cold delivery (40%), wrong orders (35%), or overcooked food (25%), and fix the biggest bottleneck first.

```mermaid
flowchart TD
  Traces["Sample 50-150 Failing Traces"] --> Open["Open Coding: Note First Failure"]
  Open --> Axial["Axial Coding: Group into Categories"]
  Axial --> Count["Pareto Table: Rank by Frequency"]
  Count --> Fix["Fix Top Root Cause & Add Eval Check"]
```

### When to run error analysis
- **Before writing custom evals:** Manual inspection tells you *what* actually breaks so your automated judges measure real failure modes instead of generic vibes.
- **After any quality drop or major feature launch:** Reviewing a fresh batch of failing traces isolates whether the culprit is retrieval, tool execution, or prompting.

### When not to rely solely on error analysis
- **Measuring exact statistical lift across variants:** Qualitative error analysis discovers *what* is wrong; pair it with quantitative golden datasets or A/B tests to measure *how much* a fix improved overall pass rates.

## Intermediate

Effective error analysis borrows **open coding** and **axial coding** from qualitative research and pairs them with Pareto prioritization.

### Trade-offs and failure modes
- **First-error attribution vs. downstream blame:** In multi-step RAG or agent pipelines, an upstream retrieval miss causes a downstream hallucination. Always tag the **first upstream failure** in the trace; otherwise you waste weeks tweaking prompts when the retriever never fetched the answer.
- **Sample size vs. analyst fatigue:** Reviewing too few traces (< 20) misses rare but severe bugs; reviewing thousands wastes engineering time. Stop when you reach **theoretical saturation**—when a new batch of 25–30 traces stops revealing new failure categories.
- **Binary pass/fail vs. multi-label tagging:** One trace can exhibit multiple issues (e.g., missed citation *and* verbose tone). Recording both the primary root cause and secondary tags avoids hiding systemic patterns.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Initial trace sample | `50–150` traces | Large enough to reveal dominant patterns without burnout |
| Failure taxonomy size | `5–10` categories | Granular enough to map to components, small enough to prioritize |
| Review cadence | `Weekly` or post-release | Catches emerging user behaviors and silent regressions |
| Saturation batch check | `20–30` traces | Confirms no new failure modes are appearing before stopping |

### Common mistakes
- **Delegating trace reading away from builders:** Engineers who build the prompts, chunkers, and tools must read raw traces directly; secondhand summaries strip away crucial context.
- **Lumping everything under "hallucination":** "Hallucination" is a symptom. Distinguish *retrieval miss*, *context ignored*, *tool error misread*, and *parametric fabrication* because each has a completely different fix.

## Worked Example

Suppose an engineering team inspects **80 failed traces** from an internal HR policy RAG bot. Here is how raw open-coding notes consolidate into an actionable Pareto table:

```text
Trace #104 | Query: "Parental leave in Germany?"
  Retrieved: US_handbook_p12.pdf (wrong country filter)
  Open note: "Retriever returned US policy; ignored user locale=DE"
  Category: Retrieval - Metadata Filter Miss

Trace #119 | Query: "Can I expense a $90 keyboard?"
  Retrieved: Equipment_policy.md ("Up to $150/yr with manager approval")
  Output: "Yes, up to $150/yr, no approval needed."
  Open note: "Retrieved right chunk, model dropped 'with manager approval' condition"
  Category: Generation - Condition Omission

Trace #127 | Query: "Submit PTO request for Friday"
  Tool call: create_pto(date="Friday") -> 400 Bad Request (expects YYYY-MM-DD)
  Output: "Your PTO has been submitted!"
  Open note: "Tool failed with 400; assistant hallucinated success anyway"
  Category: Tool Handling - Ignored Error Response
```

Aggregating all 80 traces produces the prioritization table:

| Failure Category | Count | Share | Root Component | Next Action |
| --- | --- | --- | --- | --- |
| Retrieval - Metadata Filter Miss | 34 | 42.5% | Retriever | Enforce `country` metadata pre-filter |
| Generation - Condition Omission | 22 | 27.5% | Prompt / Model | Add binary faithfulness check for caveats |
| Tool Handling - Ignored Error | 14 | 17.5% | Agent Loop | Return explicit error guidance; ban success claims on `4xx` |
| Formatting - Broken Markdown Table | 10 | 12.5% | Output Schema | Minor; defer until top 3 are resolved |

By fixing metadata filtering and tool error handling first, the team addresses **60% of all failures** without touching model weights or spending more on a larger LLM.
