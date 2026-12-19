---
slug: contextual-retrieval
number: 169
title: Contextual Retrieval
track: ai-rag
summary: >-
  Prepending document-level context to each chunk before embedding and BM25
  indexing.
prerequisites:
  - chunking-strategies
  - hybrid-search
related:
  - parent-child-chunking
  - embeddings
  - bm25-keyword-search
quiz:
  beginner:
    - question: >-
        What problem does Contextual Retrieval solve when documents are split
        into small chunks?
      options:
        - >-
          Small chunks often lose pronouns, company names, or section context
          (e.g., "Revenue grew 12%"), making them ambiguous to both embeddings
          and BM25
        - It converts scanned images into PDFs
        - It eliminates the need for vector indexes
        - It compresses vectors to 1 bit
      answer: 0
      explanation: >-
        A chunk saying "The company's revenue grew 3% over the previous quarter"
        doesn't mention which company or which quarter. Prepending context fixes
        that before indexing.
    - question: >-
        When is the contextual prefix generated and attached in Contextual
        Retrieval?
      options:
        - At query time on every user message
        - >-
          Once during offline ingestion, right before creating the embedding and
          BM25 index entries
        - Inside the browser after the LLM finishes streaming
        - Only when BM25 returns zero results
      answer: 1
      explanation: >-
        Contextualizing chunks happens at ingestion time, so query-time latency
        stays completely unchanged.
    - question: >-
        Why does Contextual Retrieval improve *both* dense vector search and
        BM25 keyword search?
      options:
        - It disables stop words in SQL
        - It doubles the HNSW `M` parameter
        - >-
          The prepended context adds the missing entity names, document title,
          and time period as searchable text for BM25 and richer semantics for
          embeddings
        - It replaces cosine similarity with Euclidean distance
      answer: 2
      explanation: >-
        Because the short context summary is prepended directly to the chunk
        text before indexing, both BM25's inverted index and the embedding model
        benefit from the disambiguating terms.
  intermediate:
    - question: >-
        How can you keep LLM costs low when generating contextual prefixes for
        100,000 chunks at ingestion time?
      options:
        - Run a 70B reasoning model without caching for every chunk
        - Skip chunking entirely
        - Only contextualize the first chunk of the corpus
        - >-
          Use prompt caching (placing the full parent document once in the
          cached prefix) with a fast small model, or use structural breadcrumbs
          where headings already suffice
      answer: 3
      explanation: >-
        Because all chunks from the same document share the exact same parent
        document text, prompt caching lets the model read the parent document
        once and generate 20–50 chunk contexts cheaply.
    - question: >-
        What is a key difference between Contextual Retrieval and Parent-Child
        chunking?
      options:
        - >-
          Contextual Retrieval enriches each chunk *before* indexing to improve
          whether it gets found; Parent-Child keeps small child chunks for
          matching and swaps in larger surrounding windows after matching
        - Parent-Child requires an LLM call per chunk at ingestion
        - Contextual Retrieval only works with GraphRAG
        - They cannot be used together
      answer: 0
      explanation: >-
        Contextual Retrieval solves "chunk ambiguity during search," while
        Parent-Child solves "returning enough surrounding context to the LLM."
        They are complementary.
    - question: >-
        What happens if a contextualizer LLM writes a 200-token summary for a
        200-token chunk?
      options:
        - Recall@k reaches 100%
        - >-
          The verbose prefix dilutes the specific facts inside the original
          chunk and inflates embedding/BM25 noise
        - HNSW stops working
        - Tokenization fails
      answer: 1
      explanation: >-
        Keep the contextual prefix ultra-concise (typically 25–60 tokens, 1–2
        sentences) so it disambiguates the chunk without drowning out its
        specific details.
scenario:
  prompt: >
    Your financial RAG assistant indexes quarterly earnings filings from 200
    companies.

    When a user asks *"What was Acme Corp's Q3 2024 operating margin?"*,
    retrieval pulls chunks from 10 different companies that all say *"Operating
    margin improved by 140 bps compared to the prior quarter"*—because the
    company name and quarter only appeared on page 1 of each filing.

    You also have a strict budget and cannot afford to send full 30-page filings
    uncached to a large LLM for every single chunk.


    Design a cost-effective Contextual Retrieval ingestion step to solve this.
  hints:
    - >-
      Think about prepending a concise 1–2 sentence context (company, filing
      type, period, section) to each chunk before embedding and BM25 indexing.
    - >-
      How does prompt caching dramatically cut the cost of processing 50 chunks
      from the same 30-page filing?
  answer: >
    1. **Prepend chunk-level context before indexing:** For each chunk, generate
    a short `1–2 sentence` (`~40–60 tokens`) contextual header situating it
    within the filing (e.g., *"This chunk is from Acme Corp's Q3 2024 10-Q
    filing, Item 2 (MD&A - Operating Results)."*) and prepend it to the chunk
    text before generating **both** the embedding and the BM25 index entry.

    2. **Cut ingestion cost with prompt caching + small model:** Order the
    prompt so the full 30-page filing sits at the very top (static prefix) and
    each individual chunk sits at the bottom. Using a fast small model with
    **prompt caching**, the filing is processed into KV cache once per document
    and reused across all chunks of that filing, cutting input cost and latency
    dramatically.

    3. **Store clean display text separately:** Keep the original `raw_text` in
    metadata for clean user citations while indexing `contextualized_text` for
    retrieval.
---

## Beginner

**Contextual Retrieval** (popularized by Anthropic) fixes "orphan chunk" ambiguity by prepending a short, document-aware context note (`1–2 sentences`) to every chunk *before* embedding it and adding it to the BM25 index.

**Analogy:** Suppose you cut a sentence out of a report: *"Sales dropped 15% due to the recall."* On its own, nobody knows which company, which year, or which product. Writing *"From MegaMotors Q2 2024 Safety Report, Brake Recall section:"* at the top of the index card makes it instantly findable.

```mermaid
flowchart TD
  Doc["Full Document (Cached Prefix)"] --> Loop["For Each Chunk"]
  Loop --> LLM["Fast LLM Writes 1-2 Sentence Context"]
  LLM --> Prepend["Prepend Context to Chunk Text"]
  Prepend --> Emb["Embed Contextualized Chunk"]
  Prepend --> BM25["Index in BM25"]
```

### Why it works
- **Zero query-time latency penalty:** All LLM contextualization happens offline during ingestion.
- **Helps both dense and lexical search:** Adding missing entity names, dates, and section topics helps BM25 match exact names and helps embeddings place the chunk in the right semantic neighborhood.

## Intermediate

Contextual Retrieval is an ingestion-time compute investment that pays off whenever documents rely heavily on **global headers, pronouns, or implicit scope** (financial filings, legal contracts, runbooks, meeting transcripts).

### Trade-offs and failure modes
- **Ingestion cost & throughput:** Calling an LLM for every chunk adds ingestion tokens and time. Placing the parent document at the start of the prompt and enabling **prompt caching** makes the cost manageable by reusing KV states across all chunks in the same document.
- **Overly verbose prefixes:** If the generated context is longer than the chunk itself, it blurs the chunk's specific facts and increases embedding dilution. Constrain the prompt to `<= 50–75` tokens.
- **Deterministic breadcrumbs vs. LLM context:** For cleanly structured Markdown/HTML docs with descriptive headings, prepending deterministic `Doc Title > H1 > H2` breadcrumbs gives ~70% of the benefit at **zero LLM cost**. Reserve LLM contextualization for messy PDFs, transcripts, and narrative prose where headings don't capture entities/dates.
- **Chunk storage:** Store both `contextualized_text` (indexed) and `raw_text` (optional for clean UI quote display).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Context prefix length | `25 – 75 tokens` (`1–2 sentences`) | Disambiguates entity, date, and topic without diluting chunk signal |
| Parent window passed to LLM | Full doc (if `<= 32k`) or doc summary + surrounding pages | Fits within prompt-cacheable limits |
| Breadcrumb-only fallback | Deterministic header path | Zero-cost option for well-structured Markdown docs |

### Common mistakes
- **Contextualizing only the embedding and forgetting BM25:** Both indexes benefit—index the contextualized text in BM25 too.
- **Not using prompt caching:** Re-sending a 20,000-token document 40 times without prefix caching multiplies ingestion cost unnecessarily.
- **Forgetting token limits:** Ensure `len(context_prefix) + len(raw_chunk)` stays under the embedding model's max token limit.

## Worked Example

Here is a cache-friendly prompt layout and ingestion helper for Contextual Retrieval:

```python
def contextualize_document_chunks(
    full_document_text: str,
    chunks: list[str],
    llm_client,
) -> list[dict]:
    """Use static-prefix ordering so prompt caching reuses full_document_text across chunks."""
    enriched = []
    # Static prefix: same across every chunk of this document -> high KV cache hit rate
    system_or_prefix = (
        "You situate document chunks for search indexing.\n"
        f"<document>\n{full_document_text}\n</document>"
    )

    for chunk in chunks:
        user_turn = (
            f"<chunk>\n{chunk}\n</chunk>\n"
            "Write 1-2 concise sentences (under 50 words) identifying the document, "
            "entities, time period, and section this chunk belongs to. Output only the context."
        )
        context_note = llm_client.complete(
            prefix=system_or_prefix,
            suffix=user_turn,
            max_tokens=75,
        ).strip()

        enriched.append({
            "raw_text": chunk,
            "indexed_text": f"{context_note}\n\n{chunk}",
        })
    return enriched
```
