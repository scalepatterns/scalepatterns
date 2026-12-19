---
slug: hallucinations
number: 139
title: Hallucinations
track: ai-llms
summary: >-
  Confident but fabricated model claims and engineering techniques to detect and
  ground them.
prerequisites:
  - prompt-engineering
  - temperature-and-top-p
related:
  - grounding-with-ids
  - faithfulness
  - hallucination-detection
  - citations
quiz:
  beginner:
    - question: What is an LLM hallucination?
      options:
        - A hardware memory fault on the GPU during inference
        - >-
          A generated statement that sounds plausible and confident but is
          factually false or unsupported by the provided context
        - A syntax error returned when the API key is expired
        - A deliberate refusal when a prompt triggers a safety filter
      answer: 1
      explanation: >-
        Hallucinations occur when an autoregressive model predicts fluent,
        high-probability tokens that are not grounded in reality or the supplied
        source context.
    - question: >-
        Why do LLMs hallucinate even when prompted to "only tell the truth"?
      options:
        - >-
          They are trained to predict likely next tokens rather than query a
          verified fact database, and they lack an inherent notion of truth
        - They deliberately ignore system prompts after 100 tokens
        - They always sample tokens at maximum temperature by default
        - They cannot read numbers or dates in UTF-8 text
      answer: 0
      explanation: >-
        Pretraining optimizes next-token likelihood over text corpora, not
        factual verification; when a model lacks knowledge or context, it still
        completes the pattern fluently.
    - question: >-
        Which prompt instruction helps reduce forced fabrication when the
        answer is missing from retrieved documents?
      options:
        - Ask the model to write at least 500 words on the topic
        - Increase temperature to 1.5 for more creative phrasing
        - >-
          Explicitly instruct the model to say "I don't know" or abstain when
          the provided context lacks the answer
        - Remove all punctuation from the user query
      answer: 2
      explanation: >-
        Giving the model explicit permission and a format for abstention lowers
        the pressure to guess when evidence is absent.
  intermediate:
    - question: >-
        What is the difference between intrinsic and extrinsic hallucinations in
        a RAG system?
      options:
        - >-
          Intrinsic hallucinations contradict the provided source context, while
          extrinsic hallucinations add claims not verifiable from the context
        - >-
          Intrinsic hallucinations happen in open-weight models, while extrinsic
          hallucinations happen only in closed APIs
        - >-
          Intrinsic hallucinations affect JSON keys, while extrinsic
          hallucinations affect JSON values
        - >-
          Intrinsic hallucinations occur during pretraining, while extrinsic
          hallucinations occur only during tokenization
      answer: 0
      explanation: >-
        In grounded generation, intrinsic errors directly contradict the
        retrieved passages, whereas extrinsic errors introduce unverified
        outside claims that may or may not be true.
    - question: >-
        Why is lowering temperature to 0.0 insufficient by itself to eliminate
        hallucinations?
      options:
        - Temperature 0.0 disables the system prompt
        - >-
          Greedy decoding picks the single most probable token sequence, which
          can still be a common misconception or fabricated detail
        - Temperature only affects input tokenization, not output generation
        - Temperature 0.0 forces the model to output empty strings
      answer: 1
      explanation: >-
        Deterministic decoding reduces random sampling variance, but if the
        model's highest-probability completion is factually wrong or unsupported,
        temperature 0.0 will reproduce that hallucination consistently.
    - question: >-
        Which post-generation verification pattern is most effective for high-stakes
        grounded Q&A?
      options:
        - Increasing max_tokens so the model can self-correct in the same pass
        - >-
          Decomposing the answer into atomic claims and checking each claim
          against retrieved evidence via NLI or an independent verifier
        - Running the exact same prompt three times with temperature 0.0
        - Stripping all citations from the final user response
      answer: 1
      explanation: >-
        Claim-level entailment checks (using NLI models or a calibrated verifier)
        catch unsupported statements before the response reaches the user.
scenario:
  prompt: |
    Your customer support RAG assistant answers billing policy questions.
    Users report that when a policy document does not mention a specific fee
    waiver, the assistant invents a plausible-sounding "$25 one-time waiver"
    and fabricates a help-center URL.

    Temperature is already set to 0.1. What architectural and prompting changes
    should you implement to stop these fabrications?
  hints:
    - >-
      Consider what happens when retrieval returns low-relevance chunks and the
      model has no explicit abstention path.
    - >-
      Think about separating answer generation from URL/source attribution and
      verifying claims before returning them.
  answer: |
    1. **Add an explicit abstention path:** Update the system prompt to instruct
       the model to state that the policy does not cover the question when
       retrieved chunks lack evidence, rather than guessing.
    2. **Gate on retrieval confidence:** If the top reranked chunks fall below a
       similarity or relevance threshold, skip generation or return a safe
       fallback message directing the user to human support.
    3. **Ground citations with opaque IDs:** Pass chunk IDs (e.g., `[doc_1]`)
       instead of asking the model to recall URLs, and resolve valid URLs
       server-side from your metadata store.
    4. **Enforce structured output + post-check:** Require the model to output
       each claim alongside its supporting `source_id` and quote, then verify
       programmatically that the quote exists in the referenced chunk before
       displaying the answer.
---

## Beginner

A **hallucination** occurs when a large language model generates confident, grammatically fluent text that is factually incorrect, fabricated, or unsupported by the provided source context. Because LLMs are trained to predict likely next tokens rather than look up verified facts in a database, they can invent dates, API parameters, legal citations, or URLs without signaling uncertainty.

**Analogy:** Imagine an improv actor who is rewarded for never pausing or breaking character. If you ask them a question about a rulebook they have never read, they will smoothly invent a believable-sounding rule instead of stopping to say, "I do not have that page in front of me."

```mermaid
flowchart TD
  Q["User query"] --> R["Retrieve context"]
  R --> E{"Sufficient evidence?"}
  E -- "Yes" --> G["Generate grounded answer"]
  E -- "No, forced to answer" --> H["Hallucinated detail"]
  E -- "No, abstention allowed" --> A["Safe 'I don't know' response"]
```

### When hallucinations happen most
- **Missing or weak context:** Asking about private company policies, recent events, or niche facts not present in the prompt.
- **Unconstrained URL or citation generation:** Asking a model to output links or paper titles from memory often produces plausible-looking dead links.
- **Implicit pressure to be helpful:** Without explicit permission to abstain, instruction-tuned models try to satisfy the user even when evidence is absent.

### When hallucinations are easier to control
- **Closed-book vs. grounded tasks:** Providing authoritative reference passages in the prompt and restricting answers to those passages narrows the space for fabrication.
- **Structured extraction:** Constraining outputs to a schema with verbatim quotes makes unsupported claims easier to spot and reject.

## Intermediate

Eliminating hallucinations completely is not possible in probabilistic token generators, so production systems focus on **reducing hallucination rate** and **catching unsupported claims before users see them**.

### Trade-offs and failure modes
- **Refusal vs. helpfulness trade-off:** Aggressive abstention prompts and strict retrieval thresholds cut false claims, but they also increase false refusals where the model declines answerable questions.
- **Intrinsic vs. extrinsic hallucinations:** *Intrinsic* hallucinations directly contradict the supplied context (e.g., inverting a number from a retrieved table). *Extrinsic* hallucinations introduce outside claims that are not in the context—even if plausible, they break auditability in RAG systems.
- **Sycophancy:** Models often agree with false premises embedded in a user's question (e.g., "Why did feature X get removed?" when feature X still exists) unless prompted to verify premises first.
- **Sampling temperature myth:** Setting `temperature = 0` makes outputs deterministic, not truthful. If the highest-probability continuation is a fabrication, greedy decoding will emit it every time.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Temperature | `0.0–0.2` for factual tasks | Reduces random token variance during grounded extraction |
| Retrieval score threshold | Tuned per embedder/reranker | Prevents passing irrelevant chunks that tempt the model to guess |
| Abstention instruction | Explicit fallback phrase | Gives the model a low-penalty path when evidence is missing |
| Verifier / NLI threshold | `0.7–0.9` entailment | Flags or blocks claims not entailed by retrieved chunks |

### Common mistakes
- **Relying on "Do not hallucinate" alone:** Generic negative instructions without retrieval grounding, abstention rules, or verification have minimal effect.
- **Letting the model write raw URLs:** Models frequently mutate slugs or query parameters; always map opaque source IDs to canonical URLs in application code.
- **Skipping claim verification in high-stakes flows:** Medical, legal, and financial outputs should pass an independent faithfulness check or human review rather than trusting a single generation pass.

## Worked Example

A reliable pattern for grounded Q&A is to require **structured JSON output** containing an abstention flag, answer claims, and verbatim supporting quotes, then verify in Python that every quote actually appears in the retrieved context.

```python
from pydantic import BaseModel, Field


class GroundedClaim(BaseModel):
    statement: str
    source_id: str
    verbatim_quote: str


class GroundedAnswer(BaseModel):
    abstained: bool = Field(description="True if context lacks sufficient evidence.")
    claims: list[GroundedClaim] = Field(default_factory=list)


def verify_grounded_answer(
    answer: GroundedAnswer,
    chunks_by_id: dict[str, str],
) -> tuple[bool, list[str]]:
    """Reject claims whose source_id or verbatim_quote cannot be verified."""
    if answer.abstained:
        return True, []

    failures: list[str] = []
    for claim in answer.claims:
        source_text = chunks_by_id.get(claim.source_id)
        if source_text is None:
            failures.append(f"Unknown source_id: {claim.source_id}")
            continue
        # Normalize whitespace so minor line-wrap differences do not fail verification.
        normalized_source = " ".join(source_text.split()).lower()
        normalized_quote = " ".join(claim.verbatim_quote.split()).lower()
        if not normalized_quote or normalized_quote not in normalized_source:
            failures.append(f"Quote not found in {claim.source_id}: {claim.verbatim_quote!r}")

    return len(failures) == 0, failures
```

If `verify_grounded_answer` returns `False`, your service can retry once with the failing claim noted, fall back to a safe abstention message, or log the failure for offline error analysis.
