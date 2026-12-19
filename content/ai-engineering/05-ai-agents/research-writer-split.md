---
slug: research-writer-split
number: 218
title: Research / Writer Split
track: ai-agents
summary: Separating evidence gathering from final synthesis to reduce context clutter and hallucinations.
prerequisites:
  - context-engineering
  - planning
related:
  - orchestrator-worker-pattern
  - multi-agent-handoffs
  - grounding-with-ids
quiz:
  beginner:
    - question: What is the core idea behind the Research / Writer split pattern?
      options:
        - Having one stage gather and verify evidence, and a separate stage synthesize the final output from curated notes
        - Running two identical prompts at the same time and picking the longer one
        - Disabling all retrieval tools during document generation
        - Storing user passwords inside the writer's system prompt
      answer: 0
      explanation: >-
        Splitting research from writing keeps raw search results, failed queries,
        and noisy HTML out of the final synthesis prompt, letting the writer
        focus on clarity and faithfulness.
    - question: Why does a single-agent loop often struggle when both researching and writing long reports?
      options:
        - LLMs cannot output markdown headings after calling a search tool
        - Raw tool outputs bloat the context window and distract the model during synthesis
        - Search tools automatically reset the model's temperature
        - The writer cannot read JSON files
      answer: 1
      explanation: >-
        Dozens of web pages, tool retries, and intermediate search queries
        clutter the context window, increasing cost and causing the model to
        miss key facts or hallucinate.
    - question: What should the Researcher pass to the Writer?
      options:
        - Every raw HTTP header and HTML tag from every visited page
        - Only the user's original one-sentence prompt
        - Structured, cited evidence notes mapped to source IDs or URLs
        - The full model weights of the embedding model
      answer: 2
      explanation: >-
        Curated, structured evidence notes with source IDs give the writer
        everything needed to draft an accurate, cited response without noise.
  intermediate:
    - question: >-
        How does the Research / Writer split help reduce hallucinations in the
        final output?
      options:
        - By raising the writer's temperature to 1.5
        - By removing all source references before writing
        - By allowing the writer to invent missing statistics if notes are empty
        - >-
          By isolating the writer to a clean evidence bundle and instructing it
          to cite only provided facts
      answer: 3
      explanation: >-
        When the writer has no messy intermediate tool traces and operates over
        explicitly cited evidence records, faithfulness checks and citation
        grounding are much easier to enforce.
    - question: >-
        What is a key risk at the handoff boundary between the Researcher and
        the Writer?
      options:
        - >-
          The Researcher may over-summarize and drop crucial caveats, numbers,
          or source attributions
        - The Writer will automatically execute arbitrary shell commands
        - The context window shrinks by 50% between stages
        - Vector embeddings become incompatible with cosine similarity
      answer: 0
      explanation: >-
        Lossy compression during research note-taking can strip dates,
        conditions, or exact figures, causing the writer to state partial truths
        as absolute facts.
    - question: Which model-allocation strategy fits the Research / Writer split well?
      options:
        - Use a reasoning model to parse HTML boilerplate and a tiny model for final synthesis
        - >-
          Use fast/cheap models for parallel evidence extraction and a stronger
          model for final synthesis
        - Use the exact same uncached full-history prompt for both stages
        - Run the Writer before the Researcher
      answer: 1
      explanation: >-
        Evidence extraction across many documents is high-volume and bounded,
        making fast models economical, while final synthesis benefits from a
        stronger model writing over a compact context.
scenario:
  prompt: |
    You are building a competitive-analysis agent that reads 15 vendor pricing
    pages, release notes, and docs to produce a structured comparison memo.
    Currently, a single agent fetches all 15 pages into one conversation and
    then writes the memo. It frequently hits context limits, confuses pricing
    tiers between vendors, and cites broken URLs.

    Redesign this workflow using the Research / Writer split.
  hints:
    - Isolate each vendor's research into a clean evidence schema with verified source IDs.
    - Keep raw scraped pages out of the Writer's context.
  answer: |
    1. **Research stage (per-vendor isolation):** Dispatch one researcher
       worker per vendor (or small batch) that fetches pages, extracts facts into
       a strict JSON schema (`vendor`, `tier`, `price`, `caveat`, `source_id`),
       and discards raw HTML/markdown from the shared context.
    2. **Evidence verification:** Deterministically check that every `source_id`
       maps to a real fetched URL and deduplicate conflicting or duplicate notes.
    3. **Writer stage (clean context):** Pass only the structured evidence
       records and memo outline to the Writer with no search tools attached,
       instructing it to cite `source_id`s and explicitly state "not found" for
       missing cells.
    4. **Post-write check:** Verify all cited `source_id`s exist in the
       evidence bundle and render the final links deterministically.
---

## Beginner

The **Research / Writer split** separates an agent workflow into two distinct phases: a **Researcher** that searches, reads, and extracts verified facts, and a **Writer** that synthesizes the final response solely from those curated notes. Raw tool logs, dead-end searches, and noisy web pages never enter the Writer's context.

**Analogy:** A journalist does not dump 400 pages of raw interview transcripts and web printouts onto the layout desk. First, the reporter gathers quotes, checks dates, and organizes an indexed fact sheet. Then the writer turns that clean fact sheet into a clear, readable article.

```mermaid
flowchart LR
  Query["User Query"] --> Researcher["Researcher Agent"]
  Researcher --> Tools["Search and Fetch Tools"]
  Tools --> Researcher
  Researcher --> Notes["Structured Evidence Notes + Source IDs"]
  Notes --> Writer["Writer Agent"]
  Writer --> Memo["Final Cited Output"]
```

### When to use the Research / Writer split
- **Multi-source synthesis:** Deep research reports, competitive memos, or incident postmortems drawing from many documents or APIs.
- **High-noise tools:** Web scraping, log searching, or large RAG retrievals where raw tool output is 5x–20x larger than the useful facts.
- **Strict citation requirements:** Workflows where the final output must only state claims backed by verified evidence IDs.

### When not to use the Research / Writer split
- **Single-lookup Q&A:** If one vector search returns 3 short chunks, splitting into two agents adds unnecessary latency.
- **Interactive back-and-forth editing:** When the user is iteratively tweaking wording without needing new research.

## Intermediate

The Research / Writer split is a specialized form of **context isolation** (`context-engineering`). It trades **an explicit handoff artifact and one extra stage** for **dramatically cleaner Writer context, lower token cost, and higher faithfulness**.

### Trade-offs and failure modes
- **Lossy compression at the boundary:** If the Researcher summarizes too aggressively, it can drop units, dates, or scope caveats ("Enterprise plan only"), leading the Writer to generalize inaccurately.
- **Missing follow-up loop:** If the Writer discovers a gap while drafting, a strictly one-way pipeline cannot fetch the missing fact unless you allow a bounded "request clarification from Researcher" edge.
- **Entity mix-ups in unkeyed notes:** Passing flat bullet lists across multiple subjects causes the Writer to attribute Vendor A's pricing to Vendor B. Key every note by entity and `source_id`.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Evidence schema | Typed JSON (`claim`, `entity`, `source_id`) | Prevents lossy prose handoffs and enables verification |
| Max evidence tokens to Writer | `2k–12k` tokens | Keeps synthesis sharp and avoids lost-in-the-middle effects |
| Researcher parallelism | `3–10` concurrent fetches | Speeds up multi-source gathering |
| Back-edge cap (Writer -> Researcher) | `0–1` | Allows one targeted gap-fill without looping |

### Common mistakes
- **Passing raw web pages into the Writer anyway:** Defeats the purpose of the split and reintroduces context bloat.
- **Letting the Writer invent URLs:** Always map facts to short opaque `source_id`s (`[S1]`, `[S2]`) and resolve them to verified URLs in deterministic code (`grounding-with-ids`).
- **Giving the Writer research tools:** Keep the Writer tool-free (or restricted to formatting) so it synthesizes from the vetted evidence bundle rather than wandering off on new searches.

## Worked Example

This Python snippet shows a typed evidence handoff between a Researcher and a Writer, with deterministic source-ID verification before returning the final memo.

```python
from pydantic import BaseModel


class EvidenceItem(BaseModel):
    source_id: str
    entity: str
    fact: str
    url: str


def run_research_writer(topic: str, targets: list[str]) -> str:
    # 1. Research stage: isolated per target, raw HTML stays inside worker
    evidence: list[EvidenceItem] = []
    for idx, target in enumerate(targets, start=1):
        items = researcher_llm.gather(
            topic=topic,
            target=target,
            id_prefix=f"S{idx}",
        )
        evidence.extend(items)

    # 2. Deterministic registry of verified source IDs
    valid_sources = {item.source_id: item.url for item in evidence}

    # 3. Writer stage: clean context, no search tools, structured notes only
    draft = writer_llm.synthesize(
        topic=topic,
        evidence=[item.model_dump(exclude={"url"}) for item in evidence],
    )

    # 4. Verify every cited [S*] exists in valid_sources
    unknown_ids = find_unknown_citations(draft, valid_sources.keys())
    if unknown_ids:
        raise ValueError(f"Writer cited unverified sources: {unknown_ids}")

    return render_citations(draft, valid_sources)
```
