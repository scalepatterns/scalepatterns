---
slug: faithfulness
number: 260
title: Faithfulness
track: ai-evals
summary: >-
  Measuring whether every claim in a generated answer is supported by the
  retrieved context.
prerequisites:
  - golden-datasets
related:
  - hallucination-detection
  - answer-relevance
  - context-precision
  - citations
quiz:
  beginner:
    - question: What does faithfulness measure in a RAG evaluation?
      options:
        - Whether the retrieved chunks are relevant to the user query
        - How fast the embedding model encodes a query
        - >-
          Whether every factual claim in the generated answer is supported by
          the retrieved context
        - Whether the user clicked a thumbs-up button
      answer: 2
      explanation: >-
        Faithfulness (also called groundedness) checks whether the answer sticks
        strictly to the provided context without inventing unsupported facts or
        contradicting the source.
    - question: >-
        Can a response be factually true in the real world yet still score low
        on faithfulness?
      options:
        - 'No, any true statement is automatically faithful'
        - Only when temperature is set to 0
        - Only if the response is shorter than 10 words
        - >-
          Yes, if the model relied on its parametric memory to add facts not
          present in the retrieved context
      answer: 3
      explanation: >-
        Faithfulness is measured strictly against the retrieved context. Adding
        unretrieved facts from pretraining memory risks stale or wrong info when
        private docs override general knowledge.
    - question: >-
        How is a faithfulness score typically computed for a single generated
        answer?
      options:
        - Number of supported claims divided by total claims in the answer
        - Total output tokens divided by input tokens
        - Cosine similarity between the query and the system prompt
        - Number of HTTP 200 responses divided by retries
      answer: 0
      explanation: >-
        Decomposing the answer into atomic claims and checking which fraction is
        entailed by the retrieved context produces a clear, interpretable 0.0 to
        1.0 faithfulness score.
  intermediate:
    - question: What is the difference between faithfulness and answer relevance?
      options:
        - Faithfulness measures retrieval Recall@k while relevance measures TTFT
        - >-
          Faithfulness checks if claims are grounded in the context; answer
          relevance checks if the response actually answers the user's question
        - They are identical metrics with different names
        - Relevance only applies to SQL queries
      answer: 1
      explanation: >-
        A model can say "The retrieved documents discuss pricing tiers" (100%
        faithful, 0% helpful) or answer the question using outside memory
        (relevant, but unfaithful). Both must be tracked together.
    - question: >-
        Why is claim decomposition (splitting an answer into atomic statements)
        more reliable than asking an LLM judge "Is this answer faithful?
        Yes/No"?
      options:
        - Atomic claims reduce the prompt to zero tokens
        - Claim decomposition eliminates the need for any context
        - >-
          Single Yes/No prompts often miss one sneaky fabricated number buried
          inside a mostly accurate paragraph
        - Single Yes/No prompts cannot return JSON
      answer: 2
      explanation: >-
        If 4 sentences are grounded and 1 clause invents a deadline or dollar
        amount, holistic scoring often passes it. Checking each atomic claim
        individually catches partial hallucinations.
    - question: >-
        If a RAG system scores 0.96 on faithfulness but only 0.55 on answer
        relevance, what is the most likely diagnosis?
      options:
        - The model is hallucinating wildly
        - Token caching is disabled
        - The LLM judge has verbosity bias
        - >-
          The retriever is failing to fetch relevant chunks, and the faithful
          model is correctly abstaining or hedging
      answer: 3
      explanation: >-
        High faithfulness + low relevance usually means the generator is obeying
        "only use the context" and refusing to guess, while the retriever failed
        to supply the right evidence.
scenario:
  prompt: >
    Your legal-document RAG assistant has a faithfulness score of 0.78, and
    lawyers are flagging subtle errors where a paragraph cites a real clause but
    tacks on an unstated exception like "unless waived in writing."


    Meanwhile, when you tell the prompt to "be 100% strict," faithfulness jumps
    to 0.95 but answer relevance drops sharply because the model starts refusing
    valid questions.


    Explain how to measure and improve faithfulness without making the assistant
    overly conservative.
  hints:
    - >-
      Use atomic claim decomposition to catch single fabricated clauses inside
      mostly accurate paragraphs.
    - >-
      Track faithfulness alongside answer relevance and retrieval recall/context
      precision so you can distinguish generation leaks from retrieval gaps.
  answer: >
    - **Why holistic checks missed the bug:** A paragraph with 4 supported facts
    and 1 invented exception often passes a coarse holistic judge.


    **Concrete plan**

    1. **Claim-level faithfulness scoring:** Decompose each answer into atomic
    claims and verify each claim against the retrieved chunks (`supported_claims
    / total_claims`), flagging any single unsupported exception as a failure.

    2. **Pair with answer relevance & retrieval metrics:** Track faithfulness
    alongside answer relevance and retrieval Recall@k so you can tell when low
    relevance comes from missing chunks vs. over-strict prompting.

    3. **Grounding with opaque IDs & inline citations:** Require the model to
    cite chunk IDs per claim (`[C1]`) and abstain only on unsupported
    sub-questions rather than refusing the entire query.

    4. **Tune chunk size / parent-child context:** Often "unstated exceptions"
    live in the adjacent paragraph that was cut off by a small chunk boundary;
    using parent-child chunking gives the model complete clauses.
---

## Beginner

**Faithfulness** (also called **groundedness**) measures whether every factual claim in an AI-generated answer is directly supported by the retrieved context provided in the prompt—without inventing details, extrapolating, or contradicting the source text.

**Analogy:** Imagine a courtroom witness answering questions strictly from the evidence binder on the table. Even if the witness thinks they remember something from outside the binder, adding unverified details violates the rules.

```mermaid
flowchart TD
  Ans["Generated Answer"] --> Split["Decompose into Atomic Claims"]
  Split --> C1["Claim 1"]
  Split --> C2["Claim 2"]
  C1 --> Check{"Entailed by Context?"}
  C2 --> Check
  Check -- "Yes / No" --> Score["Faithfulness = Supported / Total Claims"]
```

### When to prioritize faithfulness
- **RAG over private or changing data:** Policies, medical/legal docs, product catalogs, and support runbooks where pretraining knowledge is outdated or wrong.
- **High-compliance workflows:** Any domain where one invented number, date, or exception creates financial or legal liability.

### When faithfulness is not the whole picture
- **Poor retrieval:** A model that replies *"I don't have enough information in the provided context"* is 100% faithful, yet useless if the retriever failed to fetch the right document. Always pair faithfulness with **answer relevance** and **retrieval recall**.

## Intermediate

Evaluating faithfulness accurately requires **claim-level granularity** and **multi-metric pairing** to avoid gaming one metric at the expense of usability.

### Trade-offs and failure modes
- **Holistic vs. claim-level evaluation:** Asking a judge *"Is this paragraph faithful?"* frequently misses a single fabricated qualifier (e.g., *"and ships free"* tacked onto a real return policy). Decomposing the answer into atomic claims and scoring each against the context catches partial hallucinations, at the cost of extra judge tokens.
- **Faithfulness vs. helpfulness tension:** Overly aggressive anti-hallucination prompts push models to abstain even when the answer is reasonably implied by the context. Tracking **faithfulness** alongside **answer relevance** (and **abstention accuracy** on unanswerable queries) exposes over-refusal immediately.
- **Chunk-boundary distortion:** When a retriever slices a sentence or table in half, the generator may either refuse or guess the missing half—both caused by chunking rather than model disobedience.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Claim granularity | `1` fact per atomic claim | Prevents hiding one bad clause inside a long sentence |
| Judge verdict | Binary (`Supported` / `Unsupported`) | Clearer threshold than 1–5 scales for factual entailment |
| Production target | `>= 0.90–0.98` (domain-dependent) | Higher bar for legal/medical/finance than casual chat |
| Generation temperature | `0.0–0.2` | Reduces creative extrapolation beyond retrieved context |

### Common mistakes
- **Checking faithfulness against the entire knowledge base:** Faithfulness must be evaluated strictly against the *retrieved chunks actually shown to the model*, not documents sitting unread in the database.
- **Ignoring contradictions vs. omissions:** A claim that directly contradicts the context is usually far more severe than a harmless conversational transition; tag contradictions explicitly.
