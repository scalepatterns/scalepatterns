---
slug: chunking-strategies
number: 154
title: Chunking Strategies
track: ai-rag
summary: >-
  Splitting documents by tokens, structure, or semantics to balance context
  completeness and precision.
prerequisites:
  - document-parsing
related:
  - parent-child-chunking
  - contextual-retrieval
  - embeddings
quiz:
  beginner:
    - question: >-
        Why do RAG pipelines split long documents into smaller chunks instead of
        embedding an entire 50-page manual as one vector?
      options:
        - >-
          Single vectors blur many unrelated topics together, and stuffing
          whole manuals overflows context budgets and increases latency
        - Vector databases only accept strings under 100 bytes
        - Embedding models refuse to process more than one sentence
        - Chunking removes the need for metadata
      answer: 0
      explanation: >-
        A single embedding of a 50-page document averages dozens of topics into
        one blurry vector, hurting retrieval precision and wasting LLM context
        tokens.
    - question: >-
        What is the purpose of adding chunk overlap (for example, 50 to 100
        tokens) in fixed-size splitting?
      options:
        - To double the storage cost intentionally
        - >-
          To prevent a sentence or idea that spans a chunk boundary from being
          cut in half without context
        - To force BM25 to ignore repeated words
        - To encrypt adjacent chunks
      answer: 1
      explanation: >-
        Overlap repeats the trailing tokens of chunk N at the start of chunk
        N+1 so facts straddling a boundary remain intact in at least one chunk.
    - question: >-
        Which chunking strategy respects Markdown headings, code blocks, and
        paragraphs before falling back to token limits?
      options:
        - Random character splitting
        - Single-word splitting
        - Structure-aware (recursive) chunking
        - Alphabetical line sorting
      answer: 2
      explanation: >-
        Structure-aware recursive splitters try natural boundaries (headings,
        paragraphs, sentences) first and only split mid-paragraph if a section
        exceeds the max token size.
  intermediate:
    - question: >-
        What happens when chunk size is set too small (for example, 64 tokens)
        for complex explanatory documentation?
      options:
        - >-
          Chunks match isolated keywords well but lack surrounding context,
          causing the LLM to miss qualifiers, conditions, or steps
        - HNSW index build time drops to zero
        - Recall@k always reaches 1.0
        - Cross-encoder rerankers stop working
      answer: 0
      explanation: >-
        Tiny chunks lose pronouns, preconditions, and surrounding reasoning
        ("Except when..."), leading to incomplete or misleading answers even
        when the chunk is retrieved.
    - question: >-
        Why does semantic chunking (splitting where adjacent sentence embedding
        similarity drops) often underperform well-tuned recursive Markdown
        splitting in production?
      options:
        - Semantic chunking cannot run on GPUs
        - >-
          It adds embedding compute at ingestion time and can still produce
          unevenly sized chunks or break explicit structural blocks like tables
        - Recursive splitting does not require a tokenizer
        - Semantic chunking disables metadata filtering
      answer: 1
      explanation: >-
        Embedding every sentence at ingestion adds cost and latency, while
        topic-shift thresholds can still slice through tables or create
        tiny/huge chunks unless tightly bounded.
    - question: >-
        When chunking source code or API documentation, why should you split on
        AST or function boundaries rather than arbitrary token counts?
      options:
        - Tokenizers cannot count curly braces
        - >-
          Arbitrary splits sever function signatures from their bodies and
          docstrings, breaking both retrieval relevance and code comprehension
        - AST splitting eliminates the need for vector indexes
        - Code chunks do not use cosine similarity
      answer: 1
      explanation: >-
          Keeping a function signature, docstring, and implementation together
          preserves complete semantic units for both embedding and generation.
scenario:
  prompt: |
    Your engineering Q&A bot indexes Markdown runbooks and API docs using a fixed 1,500-token splitter with 0 overlap.
    Users complain about two things:
    1. Queries about specific CLI flags retrieve huge 1,500-token chunks covering five different subcommands, and the LLM sometimes picks the wrong flag's default value.
    2. Occasionally, a warning note right after a code block is cut off into the next chunk and never retrieved.

    How would you redesign the chunking strategy to fix both problems?
  hints:
    - Think about smaller chunk sizes, structural boundaries (Markdown headings), and overlap.
    - Consider how to keep a chunk's section heading attached to the chunk text.
  answer: |
    1. **Switch to structure-aware recursive Markdown splitting:** Split on `##` and `###` headings first, then paragraphs (`\n\n`), keeping code blocks and tables intact rather than slicing mid-block.
    2. **Reduce chunk size and add overlap:** Target `256–512 tokens` per chunk with `10%–15%` overlap (around `32–64 tokens`) within sections so adjacent warning notes stay connected to the commands they warn about.
    3. **Preserve heading breadcrumbs:** Prepend the document title and parent heading path (e.g., `Runbook > Deploy CLI > --force`) to each chunk so small chunks retain what subcommand they belong to.
    4. **Evaluate on a golden set:** Measure `Recall@k` and answer faithfulness across 256- vs. 512-token configurations in the RAG pipeline before rolling out.
---

## Beginner

**Chunking** is the process of breaking parsed documents into smaller, self-contained text segments before converting them into embeddings and indexing them for retrieval.

**Analogy:** When studying for an open-book exam, you do not memorize an entire textbook page as one blurry snapshot, nor do you cut out single words with scissors. You highlight complete paragraphs or subsections so each note makes sense on its own.

```mermaid
flowchart TD
  Doc["Parsed Document (Markdown)"] --> Split["Split by Headings and Paragraphs"]
  Split --> Check{"Exceeds Max Tokens?"}
  Check -- "No" --> Keep["Keep Structural Section"]
  Check -- "Yes" --> Recurse["Recursive Split on Sentences with Overlap"]
  Keep --> Breadcrumb["Attach Heading Breadcrumb + Metadata"]
  Recurse --> Breadcrumb
  Breadcrumb --> Chunks["Ready for Embedding and BM25"]
```

### Common chunking approaches
- **Fixed-size with overlap:** Splits every `N` tokens (for example, 400 tokens) with an overlap (for example, 50 tokens). Simple and predictable, though it can cut mid-paragraph.
- **Structure-aware (recursive):** Splits along natural boundaries in priority order—headings, paragraphs, lines, sentences—only falling back to token limits when a single block is too large.
- **Document-specific:** Splits Python/TypeScript by function or class (AST), or splits transcripts by speaker turn.

### When to use smaller vs. larger chunks
- **Smaller chunks (128–300 tokens):** Sharper vector representations for pinpointing specific facts, error codes, or definitions.
- **Larger chunks (500–1,000 tokens):** Better when answers require multi-paragraph reasoning, narrative flow, or broad context.

## Intermediate

Chunk size is one of the highest-leverage knobs in a RAG system because it simultaneously controls **embedding specificity**, **retrieval recall**, and **context-window efficiency**.

### Trade-offs and failure modes
- **Signal dilution in large chunks:** An embedding vector compresses an entire chunk into a single point. A 1,500-token chunk covering four subtopics produces a centroid vector that matches none of them strongly, lowering retrieval precision.
- **Lost context in small chunks:** A 100-token chunk might say *"Do not enable this in production,"* without naming what *"this"* refers to in the previous paragraph.
- **Boundary severing:** Cutting between a header and its paragraph, or between a code snippet and its caveat, causes the LLM to generate dangerously incomplete advice.
- **Semantic chunking overhead:** Computing sentence-by-sentence cosine similarity drops to find topic shifts adds ingestion latency and cost, and often performs no better than Markdown-aware recursive splitting with heading breadcrumbs.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Chunk size | `256 – 512 tokens` | Balances focused retrieval signal with enough local context |
| Chunk overlap | `10% – 15%` (`30 – 80 tokens`) | Preserves continuity across adjacent split boundaries |
| Min chunk size | `50 – 100 tokens` | Merges tiny orphan fragments (e.g., lone headings) into neighbors |
| Max tokens per model | `<= embedder limit` (e.g. `512` or `8192`) | Prevents silent truncation by the embedding model |

### Common mistakes
- **Splitting by character count instead of tokens:** Token counts vary by language and code density; always measure chunk size with the target tokenizer.
- **Exceeding the embedding model's context limit:** Some embedding models silently truncate anything past 512 tokens, discarding the tail of large chunks.
- **Forgetting heading context:** Leaving `### Pricing` detached from `## Enterprise Plan` makes chunks ambiguous when retrieved out of order.
