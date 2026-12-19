---
slug: query-rewriting
number: 167
title: Query Rewriting
track: ai-rag
summary: >-
  Expanding or reformulating ambiguous user queries into retrieval-friendly
  search terms.
prerequisites:
  - hybrid-search
related:
  - hyde
  - agentic-rag
  - bm25-keyword-search
quiz:
  beginner:
    - question: >-
        Why do raw conversational user messages often perform poorly when sent
        directly to a RAG retriever?
      options:
        - >-
          Users write vague pronouns ("what about its limits?"), typos, or
          conversational filler that lack the standalone context needed for
          search
        - Vector databases reject questions with question marks
        - Embedding models only work on single words
        - BM25 crashes on multi-turn chats
      answer: 0
      explanation: >-
        In a multi-turn chat, "What about its rate limits?" has no mention of
        which API or product "its" refers to. Rewriting resolves coreferences
        into a standalone search query.
    - question: What is multi-query expansion in RAG?
      options:
        - Deleting half of the user's words
        - >-
          Generating 2–4 paraphrased or sub-aspect search queries from one user
          question, running them in parallel, and fusing the results
        - Running the same query twice on the same index
        - Translating the database into 4 languages
      answer: 1
      explanation: >-
        Different phrasings surface different relevant chunks. Running 3 focused
        variations in parallel and merging with RRF boosts recall on ambiguous
        queries.
    - question: >-
        When should query rewriting also extract structured metadata filters
        (self-querying)?
      options:
        - Only when BM25 is disabled
        - Never; metadata filters should always be empty
        - >-
          When the user mentions explicit constraints like dates ("in 2024"),
          products, or document types ("in the API reference")
        - Whenever the query is shorter than 3 words
      answer: 2
      explanation: >-
        Turning "2024 SOC2 audit report" into `query="SOC2 audit"` +
        `filter={year: 2024}` prevents 2022 and 2023 reports from crowding out
        top-k.
  intermediate:
    - question: What is a common failure mode of aggressive LLM query expansion?
      options:
        - BM25 stops tokenizing numbers
        - HNSW graphs become disconnected
        - Cosine similarity exceeds 1.0
        - >-
          Topic drift: the rewriter invents or broadens terms that pull in
          off-topic chunks and dilute precision
      answer: 3
      explanation: >-
        If a rewriter guesses wrong acronyms or adds tangential concepts,
        retrieval drifts away from the user's actual intent. Keeping the
        original query in the fusion pool mitigates drift.
    - question: >-
        Why is keeping the *original* user query alongside rewritten queries in
        RRF fusion a recommended safeguard?
      options:
        - >-
          So exact identifiers or rare terms in the user's raw prompt are never
          lost if the LLM rewriter paraphrases them away
        - Because RRF requires an odd number of lists
        - To double embedding dimensions
        - To bypass cross-encoder reranking
      answer: 0
      explanation: >-
        An LLM rewriter might expand `ERR_429` into "rate limit error,"
        accidentally losing the exact `ERR_429` token for BM25. Always include
        the raw query as one of the search branches.
    - question: >-
        How can you add query rewriting without adding 500 ms to every simple
        query?
      options:
        - Run a 70B reasoning model on every query
        - >-
          Use a fast small model (or skip rewriting on single-turn, clear
          queries) and run rewritten sub-queries concurrently
        - Disable reranking
        - Cache every user's private ACLs globally
      answer: 1
      explanation: >-
        Single-turn keyword queries rarely need rewriting. Conditional rewriting
        (triggered on multi-turn follow-ups or low first-pass scores) with a
        fast model keeps p50 latency low.
scenario:
  prompt: >
    In your multi-turn support chatbot, Turn 1 is "How do I configure SSO for
    Enterprise?" and Turn 2 is "Does it support SAML 2.0?".

    Turn 2 retrieves generic SAML blog posts about unrelated products because
    the retriever only embedded `"Does it support SAML 2.0?"`.

    Meanwhile, when you add an LLM query rewriter, you notice that exact error
    codes like `E_AUTH_91` sometimes get paraphrased into `"authentication
    failure"`, breaking BM25 exact matches.


    Design a query-rewriting stage that fixes both issues with minimal latency.
  hints:
    - >-
      Pass conversation history to a fast rewriter to resolve `"it"` ->
      `"Enterprise SSO"`.
    - >-
      Think about keeping the original query in the retrieval pool and using a
      structured output schema.
  answer: >
    1. **Conversational coreference resolution:** Before retrieval, pass the
    last 2–3 chat turns + current user message to a fast small LLM to output a
    standalone query (e.g., `"Does Enterprise SSO support SAML 2.0?"`) plus
    optional extracted metadata filters. Skip this step on Turn 1 if the query
    is already self-contained.

    2. **Preserve exact tokens and the raw query:** Instruct the rewriter to
    preserve exact identifiers, flags, and error codes verbatim, **and** always
    execute the raw user query alongside the rewritten query (merging via RRF)
    so exact tokens like `E_AUTH_91` still hit BM25.

    3. **Cap fan-out:** Limit expansion to `1` coreference-resolved query (plus
    at most `1–2` sub-queries for multi-part questions) executed in parallel to
    keep added latency minimal.
---

## Beginner

**Query rewriting** transforms a raw user message into one or more cleaner, self-contained search queries before hitting the vector and BM25 indexes.

**Analogy:** When a customer walks up to a hardware store clerk and says *"Where is the thing for that?"* while pointing at a leaky pipe, a good clerk translates that in their head to *"PVC pipe sealant"* before walking down the aisles. Query rewriting does that translation for your search engine.

```mermaid
flowchart TD
  Turn["Chat History + User Query (Does it support SAML?)"] --> Rewrite["Fast LLM Rewriter"]
  Rewrite --> Standalone["Standalone Query (Enterprise SSO SAML 2.0 support)"]
  Turn --> Raw["Keep Original Query"]
  Standalone --> Search["Parallel Hybrid Search + RRF"]
  Raw --> Search
```

### Common query-rewriting techniques
- **Conversational contextualization:** Resolves pronouns (*"it"*, *"that plan"*, *"the second one"*) using recent chat turns into a standalone query.
- **Query expansion / multi-query:** Generates 2–3 alternative phrasings or sub-questions to improve recall on broad or ambiguous prompts.
- **Self-querying (filter extraction):** Extracts structured constraints (like `year = 2025` or `region = EU`) into metadata filters alongside the semantic query.

## Intermediate

Query rewriting sits directly on the critical path before retrieval, so it trades **extra pre-retrieval LLM latency** for **higher Stage 1 recall**.

### Trade-offs and failure modes
- **Identifier loss:** An LLM rewriter trying to be helpful may replace `ORA-01555` with `"snapshot too old database error"`, destroying BM25 exact-match recall unless the raw query is kept in the fusion pool.
- **Topic drift / hallucinated intent:** Expanding a terse query with guessed synonyms can pull in unrelated documents.
- **Latency on simple queries:** Running an LLM rewrite on every Turn-1 keyword query wastes `150–400 ms` when the raw query already works well. Trigger rewriting conditionally (e.g., when chat history is non-empty, or as a fallback when initial retrieval scores are low).
- **Over-expansion:** Generating 8 sub-queries multiplies vector/BM25 QPS by 8x for diminishing returns.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| History window | `2 – 4` recent turns | Enough context to resolve pronouns without bloating rewriter tokens |
| Max expanded queries | `1 – 3` (+ raw query) | Bounds retrieval QPS fan-out while boosting recall |
| Rewriter model size | Fast small LLM | Keeps rewrite latency under `150–250 ms` |
| Trigger condition | Multi-turn or low score | Avoids paying rewrite latency on clear Turn-1 queries |

### Common mistakes
- **Dropping the original query:** Always fuse the raw query alongside rewritten queries so exact terms survive.
- **Passing full 20-turn transcripts to the rewriter:** Only the last few turns are needed to resolve references.
- **Not validating extracted metadata filters:** If the rewriter invents `category = "hr-policies"` when the index uses `"hr"`, strict equality filtering returns zero results.

## Worked Example

Here is a structured query-rewriting step that resolves conversational context, extracts validated filters, and keeps the original query in the RRF fusion pool:

```python
from pydantic import BaseModel


class RewrittenQuery(BaseModel):
    standalone_query: str
    alt_query: str | None = None
    doc_type_filter: str | None = None


VALID_DOC_TYPES = {"runbook", "api_ref", "policy"}


def retrieve_with_rewrite(user_msg: str, history: list[dict], rewriter_llm, retriever):
    queries = [user_msg]  # Always keep raw query for exact BM25 terms
    filters = {}

    if history:
        rewritten: RewrittenQuery = rewriter_llm.generate_structured(
            schema=RewrittenQuery,
            messages=history[-4:] + [{"role": "user", "content": user_msg}],
        )
        queries.append(rewritten.standalone_query)
        if rewritten.alt_query:
            queries.append(rewritten.alt_query)
        if rewritten.doc_type_filter in VALID_DOC_TYPES:
            filters["doc_type"] = rewritten.doc_type_filter

    ranked_lists = [retriever.hybrid_search(q, filters=filters, top_k=20) for q in queries]
    return retriever.reciprocal_rank_fusion(ranked_lists, k=60)
```
