---
slug: hallucination-detection
number: 261
title: Hallucination Detection
track: ai-evals
summary: >-
  Automated NLI, judge, and citation checks that flag unsupported claims before
  or after delivery.
prerequisites:
  - faithfulness
related:
  - hallucinations
  - grounding-with-ids
  - output-validation
  - citations
quiz:
  beginner:
    - question: What is the goal of automated hallucination detection?
      options:
        - >-
          To automatically identify unsupported, fabricated, or contradictory
          claims before or after an answer reaches the user
        - To increase model creativity by raising temperature
        - To compress vector embeddings from 1536 to 64 dimensions
        - To cache every user prompt indefinitely
      answer: 0
      explanation: >-
        Hallucination detectors verify generated claims against retrieved
        sources, tool outputs, or deterministic rules so unsupported statements
        can be blocked, regenerated, or flagged for review.
    - question: >-
        What is an NLI (Natural Language Inference) model used for in
        hallucination detection?
      options:
        - Translating Python code into Rust
        - >-
          Classifying whether a source premise entails, contradicts, or is
          neutral toward a generated claim
        - Generating synthetic training images
        - Managing Kubernetes pod autoscaling
      answer: 1
      explanation: >-
        NLI cross-encoders are small, fast models trained to output Entailment,
        Contradiction, or Neutral given a (premise, hypothesis) pair, making
        them low-latency faithfulness detectors.
    - question: >-
        Why do deterministic citation checks complement semantic hallucination
        detectors?
      options:
        - Deterministic checks eliminate the need for a database
        - Deterministic checks can understand sarcasm better than frontier LLMs
        - >-
          Deterministic checks can instantly verify that every cited ID, URL, or
          price actually exists in the retrieved tool/document set
        - Deterministic checks automatically fix broken PDFs
      answer: 2
      explanation: >-
        If a model cites `[doc_99]` or `$49.99` when neither appeared in tool
        outputs or retrieved chunks, a simple regex/ID lookup catches it in
        under a millisecond.
  intermediate:
    - question: >-
        What is the main trade-off between running hallucination detection
        synchronously (inline guardrail) versus asynchronously (post-delivery
        monitoring)?
      options:
        - Async checks cannot log traces to Langfuse or Opik
        - Async checks cost 10x more tokens than synchronous checks
        - Synchronous checks cannot run NLI models
        - >-
          Synchronous checks add latency (TTFT/total time) and risk
          false-positive blocks, while async checks add zero user latency but
          only catch hallucinations after delivery
      answer: 3
      explanation: >-
        Fast deterministic checks and small NLI models can run inline for
        high-stakes paths, whereas slower LLM judges typically run
        asynchronously on sampled or full production traffic.
    - question: >-
        How does self-consistency checking (sampling multiple responses) help
        detect hallucinations?
      options:
        - >-
          Fabricated facts tend to vary across independent samples at non-zero
          temperature, whereas grounded facts remain consistent
        - It reduces API token usage by 80%
        - It forces the model to use fewer retrieved chunks
        - It eliminates the need for retrieval
      answer: 0
      explanation: >-
        If you sample 3–5 answers and the model invents three different dates or
        case numbers, high semantic disagreement signals hallucination—though it
        multiplies inference cost and latency.
    - question: >-
        Why should a hallucination detector distinguish between "extrinsic"
        (unverifiable/fabricated) and "intrinsic" (directly contradicting the
        context) claims?
      options:
        - Extrinsic claims are always SQL syntax errors
        - >-
          Intrinsic contradictions directly violate provided evidence and are
          almost always severe errors, whereas some extrinsic text may be benign
          conversational framing
        - NLI models cannot detect contradictions
        - Intrinsic claims require fine-tuning to log
      answer: 1
      explanation: >-
        Distinguishing direct contradictions from harmless phrasing or
        missing-context additions helps tune alert thresholds and reduce false
        positives.
scenario:
  prompt: >
    Your healthcare benefits chatbot answers employee questions using retrieved
    plan PDFs and an eligibility API. Users have reported occasional fabricated
    copay amounts and fake policy URLs.


    You have a strict 1.5-second latency budget for the user response, so you
    cannot run a slow frontier LLM judge inline on every message. Design a
    layered hallucination-detection architecture that catches fabrications fast
    without blowing the latency budget.
  hints:
    - >-
      Combine ultra-fast deterministic checks inline (URL/ID allowlist, numeric
      value verification against retrieved text/tool JSON) with a lightweight
      NLI model or async LLM judge.
    - >-
      Decide what happens when an inline check fails (regenerate with repair
      prompt, strip unverified URL, or safe fallback).
  answer: >
    1. **Layer 1 — Inline deterministic checks (< 5 ms):**
       - Verify every cited document ID and URL against the exact set returned by the retriever/tools (grounding with opaque IDs).
       - Extract numbers/dollar amounts (`$25`, `30 days`) from the draft response and verify they appear in the retrieved chunks or eligibility API payload.
    2. **Layer 2 — Inline lightweight NLI (~40–100 ms):**
       - Run a fast cross-encoder NLI model over `(retrieved_context, sentence)` pairs; flag any sentence classified as `Contradiction` or low-entailment for high-risk medical/copay queries.
    3. **Layer 3 — Fallback on inline trigger:** If Layer 1 or 2 flags an
    unsupported claim, either strip/replace the ungrounded span with a safe
    fallback (*"I could not verify that specific figure in your plan
    documents"*) or run one fast repair call.

    4. **Layer 4 — Async LLM-as-a-judge (0 ms user latency):** Run a calibrated
    LLM judge asynchronously on sampled/flagged traces to catch subtle semantic
    hallucinations and feed them into weekly error analysis.
---

## Beginner

**Hallucination detection** is the set of automated checks—ranging from fast ID/number verification to NLI classifiers and LLM judges—that inspect an AI output to catch fabricated, unsupported, or contradictory claims.

**Analogy:** Think of hallucination detection like a newspaper's fact-checking desk before print: a quick automated spell/link checker verifies every URL and dollar figure exists in the reporter's notes, while a senior editor reviews complex claims for nuance.

```mermaid
flowchart TD
  Draft["Generated Draft + Sources"] --> Det["Inline: Citation ID & Number Check"]
  Det -- "Fail" --> Repair["Safe Fallback or Repair"]
  Det -- "Pass" --> NLI["Inline: Fast NLI Entailment Check"]
  NLI -- "Contradiction" --> Repair
  NLI -- "Entailed" --> Deliver["Deliver to User"]
  Deliver --> Async["Async: Sampled LLM Judge Monitoring"]
```

### When to use inline vs. async detection
- **Inline (pre-delivery):** High-stakes domains (healthcare, finance, legal, customer pricing) where a wrong number or fake URL causes immediate harm.
- **Async (post-delivery):** Lower-risk chat or complex multi-paragraph outputs where adding 500–2,000 ms of judge latency would hurt user experience.

### When hallucination detection is not enough
- **Missing retrieval:** Detection flags bad answers, but if the retriever never found the right document, you still need better chunking, hybrid search, or reranking.

## Intermediate

Production hallucination detection stacks **cheap, deterministic checks** in front of **learned semantic detectors** to stay within latency and cost budgets.

### Trade-offs and failure modes
- **Deterministic checks vs. semantic checks:** Regex/allowlist checks for cited IDs, URLs, SKUs, and extracted numbers run in `< 5 ms` with near-zero false positives, but they cannot catch paraphrased logical errors (e.g., swapping *"covered"* with *"not covered"*).
- **NLI cross-encoders vs. LLM judges:** Dedicated NLI models classify `(premise, hypothesis)` into `Entailment`, `Neutral`, or `Contradiction` in tens of milliseconds on a small GPU, whereas LLM judges handle multi-sentence reasoning better at higher latency and token cost.
- **Precision vs. recall (false-positive blocks):** An overly sensitive inline detector blocks valid answers (hurting helpfulness), while a lenient detector lets fabrications slip through. Log blocked drafts and audit false-positive rates weekly.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Inline latency budget | `10–150 ms` | Keeps total response time responsive |
| NLI entailment threshold | `0.5–0.8` | Tunes sensitivity between catching subtle leaks and false blocks |
| Async judge sample rate | `5%–100%` of traffic | Scales monitoring cost on high-volume endpoints |
| Repair retry limit | `0–1` attempt | Avoids latency spikes when an inline check triggers |

### Common mistakes
- **Only running a slow LLM judge inline:** Adding 1.5 seconds to TTFT or final delivery drives users away.
- **Letting the model invent raw URLs:** Map retrieved docs to short opaque IDs (`[doc_1]`) in the prompt and resolve them to real URLs deterministically in code.

## Worked Example

Here is a fast inline detector combining **citation ID allowlisting** and **numeric grounding** before a response is streamed or returned:

```python
import re

def detect_inline_hallucinations(
    answer: str,
    allowed_doc_ids: set[str],
    source_texts: list[str],
) -> list[str]:
    issues: list[str] = []
    combined_sources = " ".join(source_texts)

    # 1. Verify every cited [doc_X] actually exists in retrieved results
    cited_ids = set(re.findall(r"\[(doc_\w+)\]", answer))
    fake_ids = cited_ids - allowed_doc_ids
    if fake_ids:
        issues.append(f"Fabricated citation IDs: {sorted(fake_ids)}")

    # 2. Verify dollar amounts and percentages appear in retrieved sources
    numbers_in_answer = set(re.findall(r"\$\d+(?:,\d{3})*(?:\.\d+)?|\b\d+(?:\.\d+)?%", answer))
    for num in numbers_in_answer:
        if num not in combined_sources:
            issues.append(f"Ungrounded numeric claim: {num}")

    return issues

# Example check
flags = detect_inline_hallucinations(
    answer="Your copay is $25 [doc_1], or $99 out-of-network [doc_9].",
    allowed_doc_ids={"doc_1", "doc_2"},
    source_texts=["In-network primary care copay is $25."],
)
# -> ['Fabricated citation IDs: ["doc_9"]', 'Ungrounded numeric claim: $99']
```

This check executes in microseconds, catches both fake citations and invented `$99` figures before the user sees them, and triggers a safe fallback or regeneration.
