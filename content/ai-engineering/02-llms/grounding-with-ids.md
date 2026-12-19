---
slug: grounding-with-ids
number: 140
title: Grounding with IDs
track: ai-llms
summary: >-
  Mapping retrieved records to short opaque IDs so models cite verifiable sources
  without inventing URLs.
prerequisites:
  - structured-outputs
  - hallucinations
related:
  - citations
  - faithfulness
  - output-validation
quiz:
  beginner:
    - question: >-
        Why should you pass short opaque IDs (like S1, S2) to an LLM instead of
        raw database UUIDs or long URLs?
      options:
        - LLMs cannot process strings longer than 10 characters
        - >-
          Short opaque IDs reduce token usage and prevent the model from subtly
          mutating characters in long URLs or UUIDs
        - Opaque IDs automatically encrypt the prompt in transit
        - Databases reject queries that contain short IDs
      answer: 1
      explanation: >-
        Models often misspell characters in long UUIDs or alter URL slugs during
        generation; short sequential IDs like S1 or D1 are easy to copy
        accurately and map back deterministically.
    - question: >-
        Where should the mapping from short citation IDs back to real URLs or
        record titles happen?
      options:
        - Inside the LLM's system prompt only
        - In the user's browser via manual copy-paste
        - In deterministic application code after the LLM responds
        - Inside the tokenizer before embedding
      answer: 2
      explanation: >-
        Application code maintains an in-memory lookup table for the current
        request and resolves valid IDs to real URLs, rejecting any unknown IDs.
    - question: >-
        What happens if the LLM cites an ID like [S99] when only [S1] through
        [S5] were provided?
      options:
        - The application automatically creates document S99
        - >-
          The post-processing validator detects that S99 is not in the request's
          ID map and strips or flags the invalid citation
        - The tokenizer converts S99 into S5
        - The response is cached as a valid answer
      answer: 1
      explanation: >-
        Because the ID map only contains sources actually retrieved for that
        request, any out-of-range ID is immediately caught by code.
  intermediate:
    - question: >-
        How does grounding with IDs help prevent prompt-induced URL leakage or
        fabricated query parameters?
      options:
        - >-
          The model never needs to generate URLs at all; it only emits IDs that
          application code resolves against trusted server-side metadata
        - It disables HTTPS certificate checks on client links
        - It compresses URLs using gzip inside the attention layer
        - It forces the model to browse the web before answering
      answer: 0
      explanation: >-
        By keeping raw URLs out of the generation target, the model cannot
        hallucinate domains, alter tracking parameters, or inject phishing links.
    - question: >-
        When combining Grounding with IDs and Structured Outputs, what is a
        common failure mode to guard against?
      options:
        - Using integer IDs instead of string IDs causes JSON syntax errors
        - >-
          The model attaches a valid ID (e.g., S1) to a claim that is actually
          unsupported by chunk S1
        - Structured outputs disable KV caching across turns
        - Opaque IDs prevent BM25 keyword search from running
      answer: 1
      explanation: >-
        ID validation proves the cited source exists in the retrieved set, but
        it does not prove semantic entailment; you still need faithfulness or
        quote checks to confirm S1 actually supports the claim.
    - question: >-
        Why is a per-request sequential ID (S1, S2, S3) often preferred over
        raw primary keys in multi-tenant RAG?
      options:
        - Sequential IDs make vector embeddings 10x smaller
        - >-
          Per-request IDs avoid exposing internal database IDs or tenant
          patterns and keep token counts predictable
        - Primary keys cannot be represented in UTF-8
        - Sequential IDs bypass the need for RAG access control
      answer: 1
      explanation: >-
        Ephemeral per-request aliases decouple internal database identifiers
        from model output, avoiding accidental ID leakage and saving tokens.
scenario:
  prompt: |
    Your internal engineering search bot retrieves Confluence pages and GitHub
    issues, passes their full URLs and 36-character UUIDs into the prompt, and
    asks the LLM to cite them inline.

    Users frequently click broken links because the LLM alters a few characters
    in a UUID or guesses a Confluence page slug. How do you redesign the
    prompting and post-processing pipeline using Grounding with IDs?
  hints:
    - >-
      Replace raw URLs and UUIDs in the model-facing context with short ephemeral
      aliases.
    - >-
      Validate and hydrate citations on the server before returning the response
      to the client.
  answer: |
    1. **Assign ephemeral per-request IDs:** Before building the prompt, map
       each retrieved chunk to a short tag (`S1`, `S2`, ..., `Sk`) and store
       `{"S1": {"url": ..., "title": ..., "chunk_id": ...}}` in request state.
    2. **Omit raw URLs from the generation target:** Include the document title
       and text under `[S1]`, `[S2]`, etc., and instruct the model to cite only
       those bracketed IDs (or return them in a structured `source_ids` field).
    3. **Validate and hydrate server-side:** Parse the model's output, reject
       or strip any citation ID not present in the request's lookup table, and
       render clickable links using the trusted server-side URLs.
    4. **Audit citation accuracy:** Periodically run faithfulness checks to
       verify that claims linked to `S1` are genuinely supported by `S1`'s text.
---

## Beginner

**Grounding with IDs** is a pattern where you replace long URLs, file paths, or database UUIDs in an LLM prompt with short, opaque identifiers—such as `[S1]`, `[S2]`, or `[doc_1]`—and resolve those identifiers back to real links in application code after the model finishes generating.

**Analogy:** Instead of asking a witness to recite a 36-character serial number from across the room, you place numbered placards (`#1`, `#2`, `#3`) next to each piece of evidence. The witness only has to say "Exhibit #2," and the clerk looks up the exact serial number on the clipboard.

```mermaid
flowchart LR
  Docs["Retrieved docs + URLs"] --> Map["Assign short IDs: S1, S2"]
  Map --> Prompt["Send text + IDs to LLM"]
  Prompt --> Output["LLM outputs claims with S1, S2"]
  Output --> Validate["Code validates IDs and hydrates URLs"]
```

### When to use grounding with IDs
- **RAG citations:** Anytime a model must link claims back to web pages, knowledge-base articles, PDFs, or support tickets.
- **Record selection:** When an agent picks from a list of database rows, products, or calendar events by ID.

### When not to rely on IDs alone
- **Unverified semantic alignment:** Validating that `[S1]` exists proves the source was in the prompt, not that `[S1]` actually says what the model claims.

## Intermediate

Passing raw URLs and UUIDs into prompts wastes input tokens and invites subtle transcription errors—a single flipped hex digit breaks a link or points to the wrong record. Grounding with IDs turns citation formatting into a **deterministic lookup problem**.

### Trade-offs and failure modes
- **Token savings vs. indirection:** Short tags (`S1`, `S2`) use 1–2 tokens each compared to 15–30 tokens for a full URL, reducing prompt cost and clutter, at the cost of a small server-side mapping step.
- **Invalid or out-of-range IDs:** A model may still hallucinate `[S6]` when only `S1`–`S5` were supplied, or cite `[S1, S2]` as a single combined string. Strict regex or JSON-schema parsing must validate every ID against the request map.
- **Citation misattribution:** Even when `[S1]` is valid, the model can attach `[S1]` to a sentence drawn from `[S3]` or from its own pretraining weights. Pairing ID grounding with verbatim quote extraction or NLI checks closes this gap.
- **Order bias:** In long contexts, models tend to over-cite early IDs (`S1`) or late IDs (`S10`) and overlook middle ones; keeping retrieved sets concise and reranked improves citation quality.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| ID format | `S1..Sn` or `doc_1..doc_n` | Short, unambiguous tokens unlikely to collide with prose |
| Max sources per prompt | `3–10` chunks | Limits context noise and reduces citation misattribution |
| Unknown ID policy | Strip, retry, or fail closed | Controls how out-of-range IDs are handled in production |
| Post-check mode | ID-only vs. ID + quote/NLI | Balances latency against strict claim-level verification |

### Common mistakes
- **Letting the model emit markdown links directly:** Even if you pass `[S1]`, prompting for `[Title](url)` invites the model to invent URLs. Have it emit `[S1]` and let your UI or backend render the link.
- **Reusing global database primary keys:** Exposing sequential user or tenant IDs in model outputs can leak internal structure; ephemeral per-request aliases are safer.
- **Ignoring unparsed citations:** Silently leaving `[S99]` in user-facing text erodes trust; always strip or repair invalid markers before rendering.

## Worked Example

Below is a minimal end-to-end Python helper that assigns short IDs to retrieved chunks, builds the prompt block, and validates/hydrates citations in the response.

```python
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class SourceChunk:
    title: str
    url: str
    content: str


def build_grounded_context(chunks: list[SourceChunk]) -> tuple[str, dict[str, SourceChunk]]:
    """Map retrieved chunks to short ephemeral IDs (S1, S2, ...)."""
    id_map: dict[str, SourceChunk] = {}
    lines: list[str] = []
    for idx, chunk in enumerate(chunks, start=1):
        sid = f"S{idx}"
        id_map[sid] = chunk
        lines.append(f"[{sid}] {chunk.title}\n{chunk.content}")
    return "\n\n".join(lines), id_map


def hydrate_citations(answer_text: str, id_map: dict[str, SourceChunk]) -> tuple[str, list[str]]:
    """Replace valid [S#] markers with markdown links and report any invalid IDs."""
    invalid_ids: list[str] = []

    def _replace(match: re.Match[str]) -> str:
        sid = match.group(1)
        source = id_map.get(sid)
        if source is None:
            invalid_ids.append(sid)
            return ""  # Strip fabricated citation IDs instead of rendering broken links.
        return f"[{source.title}]({source.url})"

    rendered = re.sub(r"\[(S\d+)\]", _replace, answer_text)
    return rendered.strip(), invalid_ids
```

By keeping URLs inside `id_map` on the server, the model can never invent a broken domain or alter a query parameter, and any fabricated `[S99]` tag is caught immediately.
