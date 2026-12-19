---
slug: document-parsing
number: 153
title: Document Parsing
track: ai-rag
summary: >-
  Extracting clean text, tables, and structure from PDFs, HTML, and office
  documents.
prerequisites:
  - data-collection-ingestion
related:
  - chunking-strategies
  - parent-child-chunking
  - multimodal-inputs
quiz:
  beginner:
    - question: >-
        Why does naive plain-text extraction often fail on multi-column PDFs?
      options:
        - PDFs cannot store ASCII characters
        - >-
          Extracting text in raw stream order interleaves sentences from left
          and right columns into unreadable lines
        - Multi-column PDFs encrypt every second word
        - Plain-text extractors automatically translate text to UTF-16
      answer: 1
      explanation: >-
        PDF files store positioned glyphs rather than logical paragraphs.
        Without layout analysis, a naive parser reads straight across columns,
        scrambling sentence order.
    - question: >-
        What is the main risk of stripping all HTML tags or Markdown headings
        during parsing?
      options:
        - >-
          Losing section hierarchy, list boundaries, and table relationships
          needed for accurate chunking and LLM reasoning
        - Increasing the embedding dimension from 768 to 1536
        - Causing SQL injection in the vector database
        - Doubling the number of tokens per word
      answer: 0
      explanation: >-
        Headings, lists, and tables carry critical context. Converting
        documents to clean Markdown preserves structure that chunkers and LLMs
        can actually use.
    - question: >-
        When does a RAG ingestion pipeline need OCR or a vision-language parser?
      options:
        - For plain UTF-8 `.txt` files
        - For JSON API responses
        - >-
          For scanned PDFs, embedded images, or complex charts that contain no
          selectable text layer
        - Whenever a document has more than 100 words
      answer: 2
      explanation: >-
        Scanned documents are stored as raster images inside a PDF wrapper;
        standard text extractors return empty strings unless OCR or a vision
        model reads the pixels.
  intermediate:
    - question: >-
        Why do financial and technical RAG pipelines often serialize extracted
        tables into Markdown or row-level sentences instead of raw whitespace
        text?
      options:
        - >-
          Raw whitespace extraction destroys column-to-cell alignment, whereas
          Markdown or serialized key-value rows preserve which header belongs to
          each value
        - Markdown tables use fewer bytes than UTF-8
        - Vector databases natively parse HTML `<table>` tags inside HNSW
        - Raw whitespace causes cosine similarity to return NaN
      answer: 0
      explanation: >-
        If a table's column headers detach from their numbers, the LLM cannot
        tell whether `$4.2M` is Q1 revenue or Q4 expense. Structured Markdown or
        key-value serialization preserves row-column bindings.
    - question: >-
        What is a practical routing strategy to control cost when parsing a
        corpus with both native digital PDFs and scanned PDFs?
      options:
        - Run a frontier vision LLM on every page of every document
        - Skip any PDF larger than 1 MB
        - >-
          Inspect each page for selectable text density and layout complexity
          first, routing only scanned or table-heavy pages to OCR or VLM
          parsers
        - Convert all PDFs to audio transcripts
      answer: 2
      explanation: >-
        Fast deterministic parsers handle native text pages in milliseconds for
        almost zero cost, reserving expensive OCR or vision-model calls for
        pages with low text density or complex layouts.
    - question: >-
        How do recurring page headers, footers, and navigation sidebars hurt RAG
        retrieval quality?
      options:
        - They prevent HNSW graph construction
        - >-
          They inject repetitive boilerplate into every chunk, diluting
          embedding specificity and wasting context tokens
        - They cause BM25 to ignore stop words
        - They force cosine similarity scores above 1.0
      answer: 1
      explanation: >-
        If every page has a "Confidential - Acme Corp Q3 Handbook" footer or a
        300-word HTML nav bar, those repeated terms skew BM25 and dilute dense
        embeddings across unrelated chunks.
scenario:
  prompt: |
    Users report that your RAG chatbot gives wrong numbers when asked about pricing tiers in 80-page product PDFs, and sometimes returns garbled sentences that mix two unrelated topics together.
    You inspect the ingestion logs and see that the pipeline calls a basic PDF text-stream extractor on every page and strips all formatting into one flat string.

    Diagnose the parsing issues and explain how you would upgrade the parsing stage.
  hints:
    - Consider how two-column layouts and pricing tables behave under naive text-stream extraction.
    - Think about how to handle scanned pages without running expensive vision models on every page.
  answer: |
    1. **Garbled mixed sentences:** Multi-column PDF pages were read across columns in raw stream order. Switch to a **layout-aware parser** (bounding-box / reading-order detection) that reconstructs columns, headings, and reading order into structured Markdown.
    2. **Wrong pricing numbers:** Tables lost their row-and-column alignment when flattened into whitespace text. Use **table-aware extraction** to emit Markdown tables (or JSON/key-value row summaries) and keep tables intact inside their own chunks or parent sections.
    3. **Boilerplate & scanned pages:** Strip recurring headers, footers, and page numbers detected across consecutive pages. Check selectable text length per page: route normal digital pages to the fast layout parser and fall back to **OCR or a vision-language model** only for scanned pages or dense charts.
---

## Beginner

**Document parsing** is the step that converts raw file formats—such as PDFs, HTML pages, Word documents, spreadsheets, and slide decks—into clean, structured text (usually Markdown or JSON) before chunking and embedding.

**Analogy:** Imagine photocopying a magazine article, cutting out all the columns, captions, and tables, and taping them onto a single strip of paper in the wrong order. Even if every word is spelled right, nobody could read it. Parsing puts the pieces back in the right reading order.

```mermaid
flowchart TD
  Raw["Raw File (PDF, HTML, DOCX)"] --> Detect{"Has Selectable Text?"}
  Detect -- "Yes" --> Layout["Layout-Aware Parser (Reading Order + Tables)"]
  Detect -- "No: Scanned Image" --> OCR["OCR or Vision-Language Model"]
  Layout --> Clean["Strip Boilerplate and Normalize Unicode"]
  OCR --> Clean
  Clean --> Out["Structured Markdown + Section Metadata"]
```

### When simple parsing works
- **Plain text and clean Markdown:** Already structured with headings and paragraphs.
- **Well-formed JSON or CSV:** Best parsed directly into typed fields or key-value text templates.

### When layout-aware parsing is required
- **Multi-column PDFs:** Academic papers, brochures, and legal filings where raw text streams interleave columns.
- **Tables and forms:** Financial statements, pricing sheets, and invoices where losing column headers makes numbers meaningless.
- **Web pages (HTML):** Require removing `<nav>`, `<footer>`, cookie banners, and ads before extracting `<main>` article content.

## Intermediate

"Garbage in, garbage out" applies aggressively to RAG: a poor parser corrupts both embeddings and LLM reasoning before retrieval even begins.

### Trade-offs and failure modes
- **Speed vs. fidelity:** Deterministic PDF extractors process hundreds of pages per second at negligible cost, but struggle with complex tables and scanned images. OCR and vision-language models (VLMs) handle complex layouts and charts accurately, but cost 10x–100x more and add seconds per page.
- **Broken reading order:** PDFs do not store paragraphs; they store positioned glyphs. Without bounding-box clustering, sidebars, footnotes, and multi-column text merge mid-sentence.
- **Table fragmentation:** Splitting a wide table mid-row or dropping its header row causes the LLM to misread cell values or hallucinate column meanings.
- **Unicode and ligature artifacts:** Old PDF fonts often map ligatures (`fi`, `fl`) or custom encodings into broken characters (`\ufffd`), which break both tokenization and BM25 exact matching.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Min chars/page before OCR | `50 – 150 chars` | Triggers OCR fallback only on scanned or image-heavy pages |
| Table serialization format | `Markdown / HTML / JSON` | Preserves header-to-cell relationships for downstream LLMs |
| Boilerplate repeat threshold | `> 60% of pages` | Identifies and strips recurring headers, footers, and page numbers |
| VLM page DPI | `150 – 300 DPI` | Balances readable small table text against image token cost |

### Common mistakes
- **Running a VLM on every page:** Costs explode on large corpora when 90% of pages are clean single-column digital text.
- **Discarding heading hierarchy:** Flattening `H1`/`H2`/`H3` tags removes the structural breadcrumbs needed by chunkers and contextual retrieval.
- **Ignoring embedded images and charts:** Key metrics inside screenshots or diagrams vanish unless captioned by a multimodal model.

## Worked Example

A practical hybrid page router checks whether each PDF page has sufficient selectable text before deciding between fast layout extraction and an OCR/vision fallback:

```python
from typing import Literal


def route_pdf_page(
    extracted_text: str,
    image_area_ratio: float,
    min_chars: int = 80,
) -> Literal["fast_layout", "ocr_or_vlm"]:
    cleaned = extracted_text.strip()
    # Scanned pages have near-zero selectable text; chart-heavy pages have high image area.
    if len(cleaned) < min_chars or image_area_ratio > 0.65:
        return "ocr_or_vlm"
    return "fast_layout"


def serialize_table_rows(headers: list[str], rows: list[list[str]], title: str) -> str:
    """Serialize a table into self-contained Markdown so headers stay bound to values."""
    lines = [f"### {title}", "| " + " | ".join(headers) + " |"]
    lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
    for row in rows:
        lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)
```
