---
slug: synthetic-test-data
number: 256
title: Synthetic Test Data
track: ai-evals
summary: >-
  Generating diverse edge-case queries from source docs while guarding against
  model collapse.
prerequisites:
  - golden-datasets
related:
  - error-analysis
  - human-labeling
  - regression-evals-in-ci
  - data-drift
quiz:
  beginner:
    - question: When is synthetic test data most valuable in LLM evaluation?
      options:
        - When you want to replace all real production user logs forever
        - When you need to reduce GPU VRAM during inference
        - >-
          During pre-launch cold start or when targeting rare edge cases and
          adversarial inputs missing from logs
        - When you want to avoid writing any evaluation metrics
      answer: 2
      explanation: >-
        Before launch (when no user logs exist) or for rare safety/multi-hop
        scenarios, synthetic generation from source documents helps bootstrap
        coverage quickly.
    - question: >-
        Why does prompting an LLM with "Generate 50 questions about our product"
        usually produce poor test data?
      options:
        - Synthetic questions cannot be stored in JSONL
        - LLMs cannot output more than 10 questions per API call
        - Generating questions requires fine-tuning with LoRA first
        - >-
          The LLM generates repetitive, polite, generic questions that miss
          messy real-world phrasing and edge cases
      answer: 3
      explanation: >-
        Unconstrained generation collapses toward bland, uniform phrasings.
        Conditioning generation on specific source chunks, user personas, and
        failure modes produces realistic diversity.
    - question: >-
        What should you do with synthetic test cases before promoting them into
        a trusted golden dataset?
      options:
        - >-
          Filter and human-review a sample to remove unanswerable, duplicate, or
          hallucinated ground-truth pairs
        - Promote all of them blindly without inspection
        - Delete the source documents immediately
        - Set temperature to 2.0 during CI runs
      answer: 0
      explanation: >-
        Synthetic generators can invent false answers or ask questions that the
        source chunk cannot answer. Grounded verification and human spot-checks
        keep the golden set trustworthy.
  intermediate:
    - question: >-
        How does conditioning synthetic generation on a taxonomy of dimensions
        (persona, difficulty, intent, noise) prevent mode collapse?
      options:
        - It disables self-attention in the generator model
        - >-
          It forces the generator across distinct combinations instead of
          sampling the same high-probability phrasing
        - It guarantees zero token cost per generated example
        - It eliminates the need for RAG retrieval evaluation
      answer: 1
      explanation: >-
        Sampling along explicit axes—such as novice vs. expert user, typos,
        multi-hop reasoning, or out-of-scope traps—forces broad coverage across
        the input distribution.
    - question: >-
        What is a subtle risk when using the exact same model family to generate
        synthetic test data, answer it, and judge it?
      options:
        - The API returns HTTP 404
        - Tokenization switches from BPE to UTF-8 bytes
        - >-
          Shared stylistic priors and blind spots can hide real failures
          (circular validation / model-family bias)
        - Vector database indexes become read-only
      answer: 2
      explanation: >-
        If one model writes the question, answers it, and grades it, the test
        set mirrors that model's own vocabulary and assumptions rather than
        messy human behavior.
    - question: >-
        What is "unanswerable" (negative) synthetic test data used for in RAG
        evaluation?
      options:
        - To train an embedding model from scratch
        - To measure maximum GPU throughput under load
        - To test SQL database connection pooling
        - >-
          To verify that the model appropriately abstains or asks for
          clarification instead of hallucinating
      answer: 3
      explanation: >-
        Generating queries whose answers are deliberately absent from the corpus
        tests whether your RAG system refuses gracefully rather than fabricating
        plausible-sounding answers.
scenario:
  prompt: >
    You are launching an internal IT & Security RAG assistant next week, so you
    have zero production user logs yet. A teammate ran a single prompt asking an
    LLM to "generate 200 employee IT questions" and found that 80% of them start
    with "How do I..." and are polite, single-sentence queries.


    Design a synthetic test data pipeline grounded in your actual IT
    documentation that produces diverse, realistic test cases without filling
    the golden set with garbage.
  hints:
    - >-
      Ground generation in real document chunks (plus multi-chunk pairs) and
      vary explicit dimensions like user persona, query style, and unanswerable
      traps.
    - >-
      Include automated quality filters (deduplication, answerability check) and
      human review before freezing into the golden dataset.
  answer: >
    1. **Ground in source chunks:** Sample chunks across all IT/Security
    categories (VPN, SSO, hardware, incident reporting), plus pairs of related
    chunks for multi-hop questions.

    2. **Stratify by generation dimensions:** Combine explicit axes—persona (new
    hire vs. engineer in a rush), phrasing (terse keywords, typos, Slack-style
    fragments, multi-part questions), and expectation (answerable vs.
    deliberately unanswerable).

    3. **Verify & deduplicate:** Run an automated filter to check embedding
    similarity (deduplicate near-identical queries) and verify that each
    generated reference answer is strictly supported by the source chunk(s).

    4. **Human curation gate:** Have IT/security owners review and prune
    ~100–150 cases so only realistic, high-signal examples enter the versioned
    golden dataset, then replace/augment with real user logs post-launch.
---

## Beginner

**Synthetic test data** is evaluation data generated programmatically—usually by an LLM conditioned on your source documents, schemas, and user personas—to test an AI system before real production logs exist or to target rare edge cases.

**Analogy:** Before a new car model hits public roads, engineers cannot wait for real accidents to test the airbags. They build a crash-test track with controlled angles, wet pavement, and night visibility to uncover weaknesses early.

```mermaid
flowchart TD
  Docs["Source Docs & Failure Modes"] --> Matrix["Dimension Matrix: Persona x Style x Difficulty"]
  Matrix --> Gen["Generator LLM"]
  Gen --> Filter["Dedup + Grounding Check"]
  Filter --> Review["Human Spot-Check"]
  Review --> EvalSet["Synthetic Eval Split"]
```

### When to use synthetic test data
- **Pre-launch cold start:** Bootstrapping an initial test suite when you have documents or tool schemas but no real user traffic yet.
- **Rare or high-risk edge cases:** Generating multi-hop questions, adversarial prompt injections, typos, non-English queries, or "unanswerable" queries that rarely appear in small log samples.

### When not to rely solely on synthetic data
- **Replacing production logs long-term:** Synthetic queries rarely capture the full weirdness, ambiguity, and domain slang of real users; always blend in real production error-analysis cases after launch.

## Intermediate

Naively asking an LLM to "generate 100 test questions" produces **mode collapse**: repetitive phrasing, overly polite full sentences, and easy single-fact lookups.

### Trade-offs and failure modes
- **Diversity vs. realism:** High temperature or wacky personas can create unrealistic queries nobody would ever type, while low temperature creates near-duplicates. Conditioning on a structured **dimension matrix** (document section × persona × query length × difficulty × answerability) produces controlled diversity.
- **Circular validation:** Using the same model to generate questions, answer them, and judge them risks shared blind spots and inflated scores. Ground generation in real source chunks and calibrate against human review.
- **Unanswerable or leaked ground truth:** Generators sometimes embed hints from the source chunk verbatim into the question (making retrieval trivially easy) or invent reference answers not actually in the chunk.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Generator temperature | `0.6–0.9` | Encourages varied phrasing when paired with structured dimensions |
| Dedup cosine threshold | `0.85–0.92` | Removes near-duplicate synthetic questions before eval runs |
| Negative / unanswerable share | `10%–20%` | Tests abstention and refusal behavior against missing context |
| Human audit sample | `20%–100%` of promoted items | Catches hallucinated ground truth before entering golden sets |

### Common mistakes
- **Generating without source grounding:** Asking an LLM to invent questions from memory creates out-of-domain queries that do not match your actual knowledge base.
- **Copying exact chunk phrasing into questions:** If the synthetic question uses the exact rare keywords from the chunk, BM25 and dense search look artificially strong compared to real user phrasing.

## Worked Example

Here is a structured prompt pattern that generates **diverse, grounded** test cases from a source chunk while tagging metadata for stratified evaluation:

```python
from pydantic import BaseModel
from typing import Literal

class SyntheticCase(BaseModel):
    query: str
    difficulty: Literal["single_hop", "multi_hop", "unanswerable"]
    persona: Literal["terse_slack_user", "new_hire", "ambiguous_followup"]
    expected_facts: list[str]
    source_chunk_id: str

PROMPT_TEMPLATE = """
You are creating realistic evaluation queries for an internal IT RAG system.
Source Chunk (ID: {chunk_id}):
\"\"\"
{chunk_text}
\"\"\"

Generate 1 user query matching these exact constraints:
- Persona: {persona} (e.g., terse_slack_user uses fragments/typos, no greeting)
- Difficulty: {difficulty}
  - If "unanswerable", ask a plausible IT question NOT answered by the chunk.
  - Otherwise, do NOT copy exact rare phrases from the chunk; paraphrase naturally.
- Return JSON matching SyntheticCase, with expected_facts strictly grounded in the chunk
  (or ["ABSTAIN: information not in policy"] if unanswerable).
"""
```

By iterating over `(chunk_id, persona, difficulty)` combinations, running embedding deduplication (`cosine > 0.88`), and having an engineer review the resulting 100-item set, you get realistic test coverage across terse queries, typos, and abstention cases before a single user touches production.
