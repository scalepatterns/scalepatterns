---
slug: citations
number: 164
title: Citations
track: ai-rag
summary: >-
  Linking generated claims back to exact source chunks so users can verify
  answers.
prerequisites:
  - grounding-with-ids
related:
  - hallucinations
  - faithfulness
  - agentic-rag
quiz:
  beginner:
    - question: >-
        Why should RAG prompts assign short opaque IDs (like `[1]`, `[2]` or
        `[C1]`) to retrieved chunks instead of asking the LLM to output full
        source URLs from memory?
      options:
        - >-
          Models frequently hallucinate or subtly mangle long URLs, whereas
          short numeric/opaque IDs can be deterministically mapped back to real
          source URLs in application code
        - 'LLMs cannot output strings containing `https://`'
        - Short IDs reduce vector dimensions
        - URLs break JSON parsing
      answer: 0
      explanation: >-
        Asking an LLM to copy a 90-character SharePoint URL invites typos or
        fabricated links. Using `[1]` and resolving `1 -> chunk.url` in code
        guarantees every rendered link is real.
    - question: What is the primary user-facing benefit of inline citations in RAG?
      options:
        - They double the model's context window
        - >-
          Users can click directly to the underlying source passage to verify
          claims and catch model misinterpretations
        - They eliminate the need for reranking
        - They automatically update outdated documents
      answer: 1
      explanation: >-
        Verifiability builds trust: even a great RAG system can misread a
        nuance, and inline citations let users inspect the primary source in
        seconds.
    - question: >-
        What should happen if the application code finds a citation `[9]` in the
        LLM's output when only chunks `[1]` through `[5]` were provided?
      options:
        - 'Render `[9]` as a link to the homepage'
        - Automatically run 9 more searches
        - >-
          Flag or strip the invalid citation ID because the model fabricated a
          non-existent reference
        - Ignore it and cache the answer as verified
      answer: 2
      explanation: >-
        Deterministic post-processing checks every cited ID against the
        retrieved chunk map, catching fabricated references before display.
  intermediate:
    - question: >-
        What is "citation laundering" (or misattributed citation) in RAG
        systems?
      options:
        - Deleting source URLs from PostgreSQL
        - Compressing PDFs before ingestion
        - Using two different embedding models
        - >-
          The LLM attaches a valid-looking citation `[2]` to a claim that chunk
          `[2]` does not actually support—making a hallucination look
          authoritative
      answer: 3
      explanation: >-
        Valid ID mapping only proves chunk `[2]` exists; it does not prove chunk
        `[2]` supports the sentence. Faithfulness / NLI verification checks
        claim-to-chunk entailment.
    - question: >-
        Which approach provides the strongest citation accuracy for high-stakes
        domains (legal, medical, compliance)?
      options:
        - >-
          Structured output (per-claim `text` + `source_ids` + optional verbatim
          quote span) verified against the retrieved chunk text before rendering
        - Asking the LLM to add citations at the very end of the response
        - Increasing temperature to 1.2
        - Removing chunk metadata from the prompt
      answer: 0
      explanation: >-
        Requiring structured claim-level citations (or exact quote spans)
        enables programmatic verification that the cited chunk exists and
        contains the quoted evidence.
    - question: >-
        Why does storing page numbers, section headings, and character offsets
        during document parsing improve citation UX?
      options:
        - It makes BM25 run on GPUs
        - >-
          The UI can deep-link or highlight the exact paragraph inside an
          80-page PDF instead of dumping the user on page 1
        - It doubles cosine similarity scores
        - It removes the need for ACL filtering
      answer: 1
      explanation: >-
        Linking to `policy.pdf#page=14` with the section title saves users from
        hunting through massive documents to verify a single sentence.
scenario:
  prompt: >
    Your legal RAG assistant includes source links at the bottom of every
    answer, but QA reviewers found two recurring bugs:

    1. Roughly 8% of rendered URLs return 404 because the LLM subtly alters
    query parameters or slugs when copying long Confluence URLs.

    2. Sometimes the LLM cites a real policy document for a claim that the
    policy actually contradicts.


    Design a citation pipeline that eliminates 404 links and catches unsupported
    citations.
  hints:
    - >-
      Replace raw URL generation with short opaque chunk IDs resolved
      server-side.
    - >-
      Consider structured claim-to-chunk outputs and an entailment/faithfulness
      check before rendering.
  answer: >
    1. **Eliminate 404 URLs with opaque IDs:** Label each retrieved chunk in the
    prompt as `[C1]`, `[C2]`, ..., `[Ck]` (never ask the LLM to output raw
    URLs). In application code, parse cited `[Cx]` markers, reject any ID not in
    the retrieved set, and resolve valid IDs to their stored `source_url`,
    `title`, and `page_number` metadata.

    2. **Catch unsupported/contradicted citations:** Require structured output
    where each factual claim includes `citation_ids` (and optionally a short
    verbatim quote from the chunk). Run a lightweight **NLI / faithfulness
    check** (or exact quote substring check) verifying that the cited chunk
    actually entails the claim; if verification fails, withhold or flag the
    unverified sentence rather than displaying a misleading citation.
---

## Beginner

**Citations** in a RAG system link each generated statement back to the exact retrieved source chunk(s) used to produce it, allowing users to inspect and verify the underlying evidence.

**Analogy:** A research paper without footnotes asks you to "just trust me." Inline citations like `[1]` let a reader flip straight to the exact page and paragraph to confirm the quote wasn't misread or invented.

```mermaid
flowchart TD
  Chunks["Retrieved Chunks"] --> Label["Assign Short IDs: C1, C2, C3"]
  Label --> LLM["LLM Generates Answer with Inline IDs"]
  LLM --> Validate["Validate IDs Exist in Retrieved Map"]
  Validate --> Render["Resolve IDs to Stored URLs, Titles, and Pages"]
```

### Best practices for reliable citations
- **Use short opaque IDs (`[1]`, `[C1]`):** Never ask the model to transcribe long URLs or file paths; map short IDs back to stored metadata in code.
- **Cite at claim or sentence level:** A single bibliography list at the bottom is far harder to verify than inline `[1]` markers next to each specific fact.
- **Deep-link when possible:** Store `page_number`, `section_heading`, or URL anchor metadata during parsing so clicks land directly on the relevant section.

## Intermediate

Getting citations *displayed* is easy; ensuring citations are **valid, faithful, and non-misleading** is an evaluation and verification problem.

### Trade-offs and failure modes
- **Citation laundering:** An LLM can attach a real, valid chunk ID `[2]` to a fabricated or opposite claim. Validating that `2` is in the retrieved map catches broken IDs, but **not** misattributed claims.
- **Granularity vs. readability:** Citing every three words makes prose unreadable; citing only at the end of a five-sentence paragraph leaves ambiguity about which chunk supports which claim. Sentence-level or claim-level citations strike the best balance.
- **Multi-chunk synthesis:** When a sentence combines facts from `[1]` and `[3]`, both IDs should appear (`[1][3]`).
- **Verification latency:** Running an NLI model or LLM judge to verify claim-to-chunk faithfulness adds latency (`100–400 ms`), so high-throughput apps often run lightweight quote-overlap checks inline and full faithfulness checks asynchronously in observability pipelines.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Citation ID format | `[1]` or `[C1]` | Short, unambiguous tokens that models copy reliably |
| Max cited chunks | `<= top_k` (`5 – 8`) | Keeps reference lists focused and verifiable |
| Verification mode | `ID-check` / `quote-match` / `NLI` | Balances latency against strictness for high-stakes domains |

### Common mistakes
- **Letting the LLM write Markdown URLs:** Models frequently hallucinate plausible-looking URLs that 404.
- **Showing all retrieved chunks as "Sources" even if unused:** Only display chunks the model actually cited (and filter out unused distractors).
- **Skipping citation validation in CI:** Track both *citation recall* (do claims have citations?) and *citation precision* (do cited chunks actually support the claims?).

## Worked Example

This Python post-processor assigns opaque IDs before prompting, validates that every cited ID exists in the retrieved set, and resolves each valid ID to its real URL and page number:

```python
import re

CITATION_RE = re.compile(r"\[C(\d+)\]")


def format_context_with_ids(chunks: list[dict]) -> tuple[str, dict[str, dict]]:
    id_map: dict[str, dict] = {}
    lines: list[str] = []
    for idx, chunk in enumerate(chunks, start=1):
        cid = f"C{idx}"
        id_map[cid] = chunk
        lines.append(f"[{cid}] ({chunk['title']}, p.{chunk.get('page', 1)}): {chunk['text']}")
    return "\n\n".join(lines), id_map


def resolve_citations(answer_text: str, id_map: dict[str, dict]) -> dict:
    cited_ids = []
    invalid_ids = []
    for match in CITATION_RE.finditer(answer_text):
        cid = f"C{match.group(1)}"
        if cid in id_map:
            if cid not in cited_ids:
                cited_ids.append(cid)
        else:
            invalid_ids.append(cid)

    # Strip fabricated citation markers that were never in the prompt
    cleaned_text = CITATION_RE.sub(
        lambda m: f"[C{m.group(1)}]" if f"C{m.group(1)}" in id_map else "",
        answer_text,
    )
    sources = [
        {"id": cid, "title": id_map[cid]["title"], "url": id_map[cid]["url"]}
        for cid in cited_ids
    ]
    return {"answer": cleaned_text.strip(), "sources": sources, "invalid_ids": invalid_ids}
```
