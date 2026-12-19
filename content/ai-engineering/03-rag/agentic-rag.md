---
slug: agentic-rag
number: 163
title: Agentic RAG
track: ai-rag
summary: >-
  Letting an agent iteratively plan queries, inspect results, and decide when to
  retrieve more.
prerequisites:
  - hybrid-search
  - query-rewriting
related:
  - the-agent-loop
  - stop-conditions
  - tool-calling
quiz:
  beginner:
    - question: How does Agentic RAG differ from standard single-shot ("naive") RAG?
      options:
        - Agentic RAG never uses a vector database
        - Agentic RAG removes the need for chunking
        - >-
          Instead of always running one fixed retrieval step, an LLM agent
          decides whether to retrieve, which tool/index to query, and whether to
          refine and search again
        - Standard RAG uses multiple agents in parallel
      answer: 2
      explanation: >-
        Single-shot RAG always embeds the user prompt once and generates.
        Agentic RAG turns retrieval into a tool inside an iterative reasoning
        loop.
    - question: When is Agentic RAG most valuable over single-shot RAG?
      options:
        - Simple one-fact FAQ lookups like "What is our support email?"
        - Queries that must finish in under 100 ms
        - Greeting messages like "Hi"
        - >-
          Multi-part, ambiguous, or comparative questions requiring multiple
          searches across different sources before synthesizing an answer
      answer: 3
      explanation: >-
        Questions like "Compare our 2024 vs 2025 enterprise SLA penalties and
        check if customer X has an exception" require decomposing into multiple
        targeted retrievals.
    - question: >-
        Why must an Agentic RAG loop enforce strict stop conditions (such as max
        retrieval iterations)?
      options:
        - >-
          To avoid runaway loops, exploding token costs, and high latency when
          the corpus simply does not contain the answer
        - To prevent the agent from deleting database tables
        - Because vector databases crash after 3 queries
        - To disable citations
      answer: 0
      explanation: >-
        Without a max-step cap, an agent that fails to find a missing fact can
        keep reformulating queries indefinitely, burning time and money.
  intermediate:
    - question: >-
        What is a practical routing pattern to avoid paying Agentic RAG latency
        on simple queries?
      options:
        - Run 5 agent loops on every query anyway
        - >-
          Use a fast classifier or router upfront: handle greetings without
          retrieval, simple facts with single-shot RAG, and complex multi-hop
          queries with the agentic loop
        - Disable BM25 search
        - Stuff the entire database into the system prompt
      answer: 1
      explanation: >-
        Most user traffic is simple. Routing easy queries to fast single-shot
        RAG preserves sub-second UX while reserving multi-step agentic retrieval
        for hard questions.
    - question: >-
        How should an Agentic RAG system handle duplicate chunks retrieved
        across multiple iterative searches?
      options:
        - Append every duplicate copy into the prompt so the LLM sees it twice
        - Delete them from the vector database
        - >-
          Deduplicate retrieved chunks by `chunk_id` in a shared evidence buffer
          before final synthesis
        - Stop the agent immediately on the first duplicate
      answer: 2
      explanation: >-
        Iterative queries often surface overlapping chunks. Deduplicating by
        chunk ID keeps the working context compact and prevents token waste.
    - question: >-
        Why is passing retrieved chunk scores and metadata (title, date,
        section) to the agent important during the loop?
      options:
        - It bypasses RAG access controls
        - It converts cosine distance into L2 distance
        - It automatically trains the embedding model
        - >-
          It helps the agent judge whether retrieved evidence is stale,
          incomplete, or from the wrong product version so it can issue a better
          follow-up query
      answer: 3
      explanation: >-
        If the agent sees a chunk is from `v1.0` when the user asked about
        `v3.0`, it can immediately refine its search with a version filter or
        different keywords.
scenario:
  prompt: >
    You upgraded your company's RAG assistant to an Agentic RAG loop so it can
    handle multi-step engineering questions.

    After launch, average latency jumps from 1.2s to 9.5s, token costs
    triple—even for simple questions like "How do I rotate my API key?"—and
    occasionally the agent loops 12 times searching for deprecated features that
    do not exist.


    How would you re-architect this Agentic RAG workflow for production
    reliability and cost?
  hints:
    - Think about upfront query routing (fast path vs. agentic path).
    - >-
      Consider hard step/token budgets, deduplication, and explicit
      "insufficient evidence" exit criteria.
  answer: >
    1. **Add an upfront intent/complexity router:** Classify incoming queries
    with a fast small model or lightweight heuristic. Route simple single-fact
    questions to standard **single-shot hybrid RAG + rerank** (~1s),
    greetings/chitchat to zero retrieval, and only multi-hop or cross-source
    queries to the **Agentic RAG** loop.

    2. **Enforce strict stop conditions:** Cap retrieval iterations (`max_steps
    = 3` or `4`), bound total retrieved tokens, and instruct the agent to stop
    early and state what is missing if two consecutive searches return
    low-relevance results (avoiding 12-step loops on nonexistent docs).

    3. **Deduplicate and parallelize:** When the agent decomposes a question
    into independent sub-queries (e.g., "Compare Plan A and Plan B"), execute
    those retrieval tool calls in parallel and deduplicate chunks by `chunk_id`
    before final synthesis.
---

## Beginner

**Agentic RAG** replaces the rigid "retrieve once, then answer" pipeline with an LLM agent that actively controls retrieval: it can decide *if* retrieval is needed, *which* search tool or filter to use, *inspect* whether the returned chunks actually answer the question, and *search again* with refined queries before writing the final response.

**Analogy:** Single-shot RAG is like typing one query into a search engine and reading only the first three links—even if they missed the point. Agentic RAG is like a human researcher who skims the first results, realizes they need a narrower term or a second document, runs another search, and only writes the report once all pieces are verified.

```mermaid
flowchart TD
  Q["User Query"] --> Plan["Agent: Need Retrieval? Plan Sub-Queries"]
  Plan --> Search["Call Search Tool (Hybrid / SQL / Metadata Filter)"]
  Search --> Eval{"Sufficient Evidence?"}
  Eval -- "No & Steps Left" --> Refine["Refine Query or Change Filter"]
  Refine --> Search
  Eval -- "Yes or Max Steps" --> Synth["Synthesize Answer with Citations"]
```

### When Agentic RAG shines
- **Multi-hop questions:** *"Which engineering team owns the service that caused incident #402, and what is their on-call escalation policy?"*
- **Comparative queries:** *"Compare our 2024 SOC2 retention policy with the 2025 update."*
- **Multi-source routing:** Choosing between a vector store (docs), a SQL tool (live metrics), and a web search tool.

## Intermediate

Giving an LLM control over retrieval unlocks multi-step reasoning, but it also introduces **compounding latency**, **higher token spend**, and **non-deterministic loops**.

### Trade-offs and failure modes
- **Latency multiplication:** Each agent turn adds an LLM planning call plus a retrieval call. Three iterations can easily turn a `1s` single-shot RAG response into a `5–10s` wait.
- **Runaway "not found" loops:** If an answer does not exist in the knowledge base, an unconstrained agent will keep rephrasing queries and burning tokens until it hits a hard limit.
- **Over-agentification of easy queries:** Running an agent loop for *"What is the Wi-Fi password?"* wastes 3x–5x tokens for zero quality gain.
- **Context bloat across turns:** Appending raw chunks from every iteration into message history quickly fills the context window and degrades reasoning. Maintain a deduplicated evidence store and pass compact summaries or top reranked chunks forward.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `max_retrieval_steps` | `2 – 4` iterations | Prevents infinite search loops on missing information |
| `max_total_chunks` | `10 – 20` deduplicated chunks | Bounds synthesis prompt size and cost |
| Parallel sub-queries | `up to 3 – 5` per turn | Lets the agent fetch independent sub-questions concurrently |
| Router threshold | Confidence / intent class | Keeps simple queries on fast single-shot RAG |

### Common mistakes
- **No hard stop condition:** Always enforce `max_steps` and a wall-clock timeout in code, not just in the system prompt.
- **Hiding tool errors or empty results:** Return explicit feedback like `"0 results for filter version=v4"` so the agent knows to broaden its filter rather than repeating the exact same call.
- **Mixing untrusted retrieved text into control flow without guardrails:** Retrieved documents can contain indirect prompt injections attempting to hijack the agent's next tool call.

## Worked Example

A bounded Agentic RAG loop in Python enforces `max_steps`, deduplicates chunks by `chunk_id`, and supports parallel sub-queries before final synthesis:

```python
def run_agentic_rag(query: str, planner_llm, retriever, synth_llm, max_steps: int = 3) -> str:
    evidence_by_id: dict[str, dict] = {}
    search_history: list[str] = []

    for step in range(max_steps):
        plan = planner_llm.decide(
            query=query,
            search_history=search_history,
            collected_snippets=[c["text"][:300] for c in evidence_by_id.values()],
        )
        if plan["action"] == "answer":
            break

        sub_queries = plan["queries"][:3]  # cap fan-out per turn
        for sq in sub_queries:
            search_history.append(sq)
            for chunk in retriever.hybrid_search(sq, top_k=6):
                evidence_by_id.setdefault(chunk["id"], chunk)

    # Synthesize once from deduplicated evidence (with citations)
    return synth_llm.answer(query=query, chunks=list(evidence_by_id.values()))
```
