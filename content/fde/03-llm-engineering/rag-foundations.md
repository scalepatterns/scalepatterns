---
slug: rag-foundations
number: 357
title: Retrieval-Augmented Generation (RAG)
track: fde-llm-engineering
summary: >-
  End-to-end RAG architecture combining document ingestion, vector/lexical
  retrieval, prompt grounding, and citation verification.
verifiedAt: "2026-12-04"
sources:
  - title: Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks
    org: arXiv
    url: https://arxiv.org/abs/2005.11401
    type: paper
    verifiedAt: "2026-12-04"
  - title: Anthropic — Prompt Engineering & Grounding Guide
    org: Anthropic
    url: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview
    type: engineering-guide
    verifiedAt: "2026-12-04"
prerequisites:
  - llm-apis
  - embeddings
  - vector-databases
related:
  - chunking-strategies
  - reranking
  - hybrid-search
  - access-control-in-rag
quiz:
  beginner:
    - question: What problem does Retrieval-Augmented Generation (RAG) primarily solve?
      options:
        - Training a base transformer from scratch
        - Grounding LLM responses in up-to-date, private, or domain-specific documents without retraining weights
        - Eliminating the need for a database
        - Compressing images into embeddings
      answer: 1
      explanation: >-
        RAG retrieves relevant external passages at query time and injects them
        into the prompt so the model answers from current, verifiable context.
    - question: What are the two main phases of a RAG system?
      options:
        - Compilation and linking
        - Offline ingestion/indexing and online retrieval + generation
        - Fine-tuning and quantization
        - DNS resolution and TLS handshake
      answer: 1
      explanation: >-
        Documents are parsed, chunked, embedded, and indexed offline; at query
        time, relevant chunks are retrieved and passed to the LLM to generate a
        grounded answer.
    - question: Why should RAG responses include source citations pointing to retrieved chunk IDs?
      options:
        - To increase token cost
        - So users and automated checks can verify claims against the original source documents
        - Because JSON forbids plain text
        - To bypass authentication
      answer: 1
      explanation: >-
        Citations build enterprise trust, simplify auditing, and make
        hallucinated claims immediately visible.
  intermediate:
    - question: Why does pure dense-vector search often miss exact part numbers, error codes, or acronyms?
      options:
        - Dense embeddings compress text into semantic vectors that smooth over exact lexical tokens; pairing with BM25 hybrid search fixes this
        - Vector databases cannot store strings shorter than 500 characters
        - Cosine similarity only works on numbers
        - Dense vectors ignore system prompts
      answer: 0
      explanation: >-
        Hybrid search combines BM25 exact/lexical matching with dense semantic
        similarity, capturing both conceptual meaning and exact identifiers.
    - question: What is the most common mistake when debugging poor RAG answer quality?
      options:
        - Immediately switching LLM providers without checking whether the retriever actually returned the right chunks
        - Adding unit tests
        - Using metadata filters
        - Logging retrieved chunk IDs
      answer: 0
      explanation: >-
        If retrieval recall@k is low, even the strongest LLM cannot answer
        accurately; always evaluate retrieval and generation separately.
    - question: Why must enterprise RAG enforce document-level ACLs at retrieval time rather than after generation?
      options:
        - Post-generation filtering still exposes unauthorized data to the LLM context and risks leakage
        - Pre-filtering makes vector indexes larger
        - LLMs automatically check Active Directory
        - ACLs only apply to SQL databases
      answer: 0
      explanation: >-
        Filtering by user permissions before or during retrieval ensures
        restricted chunks never enter the prompt or influence the response.
scenario:
  prompt: >-
    An internal HR policy assistant powered by RAG frequently quotes outdated
    2022 PTO rules and sometimes cites executive-only compensation memos to
    general employees.
  hints:
    - Look at document lifecycle management (stale versions in the index).
    - Look at access control filtering during retrieval.
  answer: >-
    Add `effective_date`, `is_active`, and `allowed_groups` metadata to every
    indexed chunk; delete or deactivate superseded document versions on
    re-ingestion; and enforce mandatory `allowed_groups` + `is_active=true`
    metadata filters at query time before passing chunks to the LLM.
---

## Beginner

Retrieval-Augmented Generation (RAG) connects an LLM to private, fast-changing knowledge bases (Confluence, SharePoint, PDFs, support tickets) without fine-tuning model weights.

### How RAG Works

```mermaid
flowchart LR
  Docs[Enterprise Docs] --> Parse[Parse & Chunk]
  Parse --> Embed[Embed]
  Embed --> Index[(Vector + Keyword Index)]
  Query[User Query] --> Retrieve[Retrieve Top-K Chunks]
  Index --> Retrieve
  Retrieve --> Rerank[Rerank & Filter]
  Rerank --> Prompt[Grounded Prompt + Citations]
  Prompt --> LLM[LLM Generation]
```

- **Ingestion Pipeline**: Extract text cleanly (preserving tables, headings, and section hierarchy), split into overlapping chunks with rich metadata (`doc_id`, `title`, `acl_groups`, `updated_at`), and store both dense vector embeddings and lexical tokens. Clean ingestion matters just as much as the choice of LLM: garbled PDF tables or broken heading boundaries will poison retrieval regardless of model quality.
- **Query Pipeline**: Embed or rewrite the user query, retrieve top-k candidates with mandatory ACL and freshness filters, optionally rerank with a cross-encoder, and instruct the LLM to answer *only* from the provided context and cite chunk IDs.

## Intermediate

### Separating Retrieval Quality from Generation Quality

When a RAG app gives a wrong answer, diagnose which stage failed before tweaking prompts:

1. **Retrieval Failure** (Recall@k): The right passage was never in the top-k chunks. Fix with better document parsing, chunk sizing, hybrid BM25 + dense search, contextual chunk headers, or query rewriting.
2. **Ranking Failure** (Precision@k): The right passage was at rank 18, cut off at `k=5`. Fix with a cross-encoder reranker on the top 20–50 candidates so the most relevant evidence reaches the top slots.
3. **Generation / Grounding Failure**: The right passage was in the prompt, but the model ignored it or hallucinated. Fix with stricter system instructions, inline `[doc_id]` citation formatting, and automated faithfulness evals.

### Enterprise Must-Haves

- **Incremental Sync & Tombstones**: When a source doc is updated or deleted, purge old chunks so stale policies do not linger in search results.
- **Pre-Retrieval ACLs**: Filter by the caller's tenant and group memberships *before* chunks reach the LLM so unauthorized text never enters the prompt or leaks into generated answers.

## Worked Example

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    text: str
    allowed_groups: frozenset[str]


def build_grounded_prompt(
    question: str,
    chunks: list[Chunk],
    user_groups: set[str],
    max_chunks: int = 5,
) -> str:
    authorized = [c for c in chunks if c.allowed_groups & user_groups][:max_chunks]
    if not authorized:
        return "Respond that no authorized source documents matched the query."

    context_blocks = [f"[{c.chunk_id}] {c.text}" for c in authorized]
    context = "\n\n".join(context_blocks)
    return (
        "Answer using ONLY the sources below. Cite [chunk_id] for every claim. "
        "If the sources do not contain the answer, say you do not know.\n\n"
        f"Sources:\n{context}\n\nQuestion: {question}"
    )
```
