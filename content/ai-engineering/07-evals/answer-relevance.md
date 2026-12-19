---
slug: answer-relevance
number: 271
title: Answer Relevance
track: ai-evals
summary: >-
  Evaluating whether the response directly and completely addresses the user's
  question.
prerequisites:
  - faithfulness
  - llm-as-a-judge
related:
  - context-precision
  - hallucination-detection
  - rubric-scoring
quiz:
  beginner:
    - question: What does Answer Relevance measure in a RAG or Q&A system?
      options:
        - >-
          Whether the generated answer actually addresses the user's question
          directly and completely
        - Whether the retrieved chunks are stored in a vector database
        - Whether the response uses fewer than 50 tokens
        - Whether the database index is up to date
      answer: 0
      explanation: >-
        Answer relevance checks whether the response answers what the user
        actually asked, without dodging the question, going off-topic, or
        leaving out key parts of a multi-part query.
    - question: >-
        Can an answer be 100% faithful to the retrieved context yet still have
        low Answer Relevance?
      options:
        - 'No, faithfulness and answer relevance are identical'
        - >-
          Yes, if the answer accurately summarizes retrieved context that does
          not answer the user's question
        - Only when temperature is set to 0
        - Only when the response is in JSON format
      answer: 1
      explanation: >-
        A model can faithfully repeat true facts from a retrieved document about
        pricing while completely ignoring that the user asked about cancellation
        steps—resulting in high faithfulness but low relevance.
    - question: >-
        Which classic failure mode occurs when a model answers only the first
        half of a two-part question?
      options:
        - Context overflow
        - Position bias
        - Incomplete answer (partial relevance)
        - Tokenization drift
      answer: 2
      explanation: >-
        Multi-part questions often cause models to address one sub-question well
        and overlook the second, lowering overall answer relevance.
  intermediate:
    - question: >-
        How does the reverse-question (embedding similarity) method estimate
        Answer Relevance without a reference answer?
      options:
        - It runs BM25 between the system prompt and the model weights
        - It counts how many nouns appear in both the prompt and the answer
        - It checks if the answer is longer than the retrieved context
        - >-
          It asks an LLM to generate synthetic questions that the answer would
          address, then compares their embeddings to the original user query
      answer: 3
      explanation: >-
        Reverse-question generation (used in frameworks like RAGAS) prompts an
        LLM to infer questions from the generated answer and measures cosine
        similarity to the original query; off-topic or evasive answers yield
        distant reverse questions.
    - question: >-
        Why can a polite refusal ("I don't have information on X") create a
        false failure in naive Answer Relevance metrics?
      options:
        - >-
          Reverse-question similarity penalizes abstentions because the refusal
          text does not resemble the original topic
        - Refusals always contain hallucinated URLs
        - Refusals cannot be embedded into vectors
        - Refusals always trigger HTTP 429
      answer: 0
      explanation: >-
        When context genuinely lacks the answer, abstaining is the desired
        faithful behavior, yet naive relevance metrics punish it for not
        answering the question. Evaluators should distinguish appropriate
        abstention from off-topic evasion.
    - question: >-
        Which pair of metrics must be tracked together in RAG to avoid
        optimizing one at the expense of the other?
      options:
        - Token count and GPU temperature
        - Faithfulness (groundedness) and Answer Relevance
        - HNSW efSearch and SQL connection pool size
        - CSS bundle size and TTFT
      answer: 1
      explanation: >-
        Optimizing only faithfulness encourages overly cautious refusals;
        optimizing only answer relevance encourages the model to guess from
        pretraining memory. Tracking both keeps answers both useful and
        grounded.
scenario:
  prompt: |
    You are auditing a RAG helpdesk bot after tightening its system prompt to
    reduce hallucinations. Faithfulness jumped from 84% to 97%, but user
    satisfaction dropped.

    Inspecting failed conversations, you see two patterns:
    1. When users ask "How do I export invoices and change my billing email?",
       the bot only explains invoice exports and skips billing email.
    2. When retrieved chunks mention "billing" generally, the bot summarizes
       unrelated billing FAQs instead of answering the user's question.

    How do you add Answer Relevance checks to catch both issues without
    re-introducing hallucinations?
  hints:
    - >-
      Consider decomposing multi-part questions and scoring relevance alongside
      faithfulness.
    - >-
      Think about handling legitimate abstentions separately from off-topic
      answers.
  answer: >
    1. **Add an Answer Relevance judge alongside Faithfulness:** Score each
    response on whether it directly and completely addresses all parts of the
    user query, gating releases on *both* `faithfulness >= 95%` and
    `answer_relevance >= 90%`.

    2. **Decompose multi-part queries in evals:** Have the judge list every
    sub-question in the user prompt and verify each one is either answered or
    explicitly noted as missing from context.

    3. **Separate appropriate abstention from evasion:** Tag cases where the
    golden context genuinely lacks the answer so a correct `"I don't know"` is
    scored as a pass rather than penalized for low relevance.

    4. **Audit retrieval when relevance drops:** If relevant chunks were never
    retrieved, fix chunking/hybrid search (`context-precision` / `recall-at-k`)
    rather than loosening faithfulness rules.
---

## Beginner

**Answer relevance** measures whether a model's response directly, completely, and concisely addresses what the user actually asked. Unlike faithfulness (which checks if claims are true to the context), answer relevance checks if the response is *on target* for the user's intent.

**Analogy:** If you ask a store clerk, "What time do you close tonight?" and they reply, "We opened in 1998 and sell fresh bread every morning," their answer is 100% truthful—and completely unhelpful. High faithfulness without answer relevance still frustrates users.

```mermaid
flowchart LR
  Q["User Question"] --> Gen["LLM Response"]
  Ctx["Retrieved Context"] --> Gen
  Gen --> F["Faithfulness: Supported by context?"]
  Gen --> R["Answer Relevance: Answers the question?"]
  F --> Both{"Both High?"}
  R --> Both
  Both -- "Yes" --> Good["Useful & Grounded"]
  Both -- "No" --> Fix["Diagnose Retrieval or Prompt"]
```

### When to measure answer relevance
- **RAG and Q&A systems:** Ensuring retrieved context is used to answer the actual question rather than dumped as an off-topic summary.
- **Multi-part user queries:** Catching cases where the model answers part A and silently drops part B.

### When answer relevance is secondary
- **Open-ended creative brainstorming:** When there is no single question to answer, rubric scoring or pairwise comparison is a better fit.

## Intermediate

Answer relevance is evaluated using either **LLM-as-a-judge rubrics** (checking directness and completeness against the query) or **reverse-question embedding similarity** (generating $N$ questions that the answer would naturally address and computing mean cosine similarity to the original query). Both approaches trade **extra eval compute** for **catching evasive, bloated, or partial answers**.

### Trade-offs and failure modes
- **Faithfulness–relevance tension:** Overly strict anti-hallucination prompts push models to abstain or give generic safe summaries, spiking faithfulness while tanking answer relevance.
- **Penalizing valid abstentions:** If the knowledge base truly lacks the answer, saying "I don't have information on that" is the right behavior, yet naive relevance scorers penalize it as non-responsive.
- **Reverse-question blind spots:** Embedding similarity can score a keyword-stuffed, vague answer highly if it triggers similar reverse questions, missing subtle factual omissions.
- **Unanswered sub-questions:** Multi-part queries ("compare A and B, and tell me the price") often score high on relevance if the judge is not instructed to check completeness per sub-question.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Relevance pass threshold | `0.80–0.90` | Flags off-topic or incomplete answers in CI |
| Reverse questions (`N`) | `3–5` | Smooths variance in embedding-based relevance scoring |
| Abstention handling | `Excluded or tagged` | Prevents punishing honest "I don't know" responses |
| Sub-question check | `Enabled` | Catches partial answers on multi-part queries |

### Common mistakes
- **Measuring relevance in isolation:** High relevance with low faithfulness means the model is answering smoothly by hallucinating from pretraining memory.
- **Blaming the generator for retrieval failures:** If the right document was never retrieved, the generator cannot be both faithful and relevant; check `recall-at-k` and `context-precision` first.

## Worked Example

Here is a Python judge pattern that decomposes a user query into sub-questions and checks both completeness and whether an abstention was appropriate:

```python
from pydantic import BaseModel, Field

class RelevanceCheck(BaseModel):
    sub_questions: list[str] = Field(
        description="Distinct questions or requests inside the user's prompt."
    )
    addressed_count: int = Field(
        ge=0,
        description="How many sub-questions were directly answered (or validly marked unknown)."
    )
    off_topic_filler: bool = Field(
        description="True if the answer includes unrelated context not requested by the user."
    )
    is_valid_abstention: bool = Field(
        description="True if the model abstained because the context lacked the answer."
    )

def compute_relevance_score(res: RelevanceCheck) -> float:
    if not res.sub_questions:
        return 1.0
    completeness = res.addressed_count / len(res.sub_questions)
    penalty = 0.2 if res.off_topic_filler else 0.0
    return max(0.0, round(completeness - penalty, 2))
```

By counting `addressed_count` over `sub_questions` and penalizing `off_topic_filler`, this check catches both partial answers to multi-part prompts and off-topic context dumps.
