# Content Authoring Guide

Each topic is a Markdown file at `content/<track.folder>/<slug>.md` (e.g. `content/02-resilience/retries.md` for System Design & SRE, or `content/ai-engineering/02-llms/tokenization.md` for AI Engineering).

## Frontmatter Schema

```yaml
slug: retries
number: 12
title: Retries
track: resilience
summary: "Retries help recover from transient failures but can multiply load during outages."
prerequisites:
  - timeouts
related:
  - exponential-backoff
  - circuit-breakers
quiz:
  beginner:
    - question: "..."
      options: ["A", "B", "C", "D"]
      answer: 1
      explanation: "..."
    # 3 questions total
  intermediate:
    - question: "..."
      options: ["A", "B", "C", "D"]
      answer: 2
      explanation: "..."
    # 3 questions total
scenario:
  prompt: |
    Multi-line markdown scenario prompt...
  hints:
    - "Hint 1"
    - "Hint 2"
  answer: |
    Multi-line markdown model answer...
verifiedAt: "2026-12-02"
sources:
  - title: "RFC 9110: HTTP Semantics"
    org: "IETF"
    url: "https://www.rfc-editor.org/rfc/rfc9110"
    type: "standard"
    verifiedAt: "2026-12-02"
  - title: "Timeouts, retries, and backoff with jitter"
    org: "AWS Builders' Library"
    url: "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/"
    type: "engineering-guide"
    verifiedAt: "2026-12-02"
```

## Three-Tier Accuracy Model

Every technical statement in a topic must clearly fall into one of three categories so interview candidates never mistake an illustrative number for an industry specification:

1. **Specification & Protocol Facts** (HTTP semantics, TLS/OAuth/CORS rules, OWASP/NIST controls, SQL/API signatures): Must match primary documentation cited in `sources`.
2. **Production Heuristics** (*Tunable knobs* tables, typical latency/timeout/retry ranges): Explicitly frame as typical production ranges and explain what drives the trade-off.
3. **Illustrative Scenarios & Worked Examples** (scenario traffic math, sample architectures): Explicitly frame as hypothetical examples (e.g., *"Suppose a 3-hop chain..."*), never as universal benchmarks.

## Section Structure

Only these `##` headings are allowed:
- `## Beginner` (>= 120 words): clear definition, `**Analogy:**` paragraph, one ```` ```mermaid ```` diagram, `### When ...` subsections.
- `## Intermediate` (>= 180 words): `###` subsections on trade-offs and failure modes, a knobs table with typical values, `### Common mistakes`.
- `## Worked Example` (required when the topic has no simulator in `src/lib/catalog.ts`): annotated code, config, SQL, or log walkthrough.

## Rules & Review Checklist

- `slug`, `number`, `title`, `track` match `src/lib/catalog.ts` exactly.
- Plain GitHub-flavored Markdown. **No JSX, no raw HTML.** HTML/script/template examples go inside fenced code blocks only.
- Mermaid: simple, valid syntax. No parentheses inside unquoted node labels; quote labels with special characters. Prefer `flowchart TD` for chains longer than ~5 nodes. Keep sequence-diagram message text short.
- YAML: quote strings containing `: `, starting with special characters, purely numeric, or containing `<`, `>`, or `{{ }}`. Use `|` block scalars for `scenario.prompt` and `scenario.answer`.
- Exactly 3 beginner + 3 intermediate questions, 3–5 options each, no duplicate options. Vary `answer` index across positions `0–3`; distractors must be plausible; explanations teach why.
- `related`: >= 2 valid catalog slugs (any track), never itself. `prerequisites`: valid slugs or `[]`, never itself.
- Accurate, vendor-neutral, no marketing, and **no hallucinated benchmarks, fake paper citations, or invented CLI flags/APIs**. Security topics show vulnerable code only next to the fix.
- **Primary sources:** New and updated topics should include at least 2 entries in `sources` from authoritative domains listed in `src/lib/sources.ts` (IETF, W3C/WHATWG, OWASP, NIST, MITRE, Google SRE, AWS Builders' Library, official framework/database docs, peer-reviewed papers) plus `verifiedAt` (`YYYY-MM-DD`).
- **Verify before merging:** Run `npm run lint:content`, `npm run audit:claims`, `npm run check:links`, and `npm test`.
- Realistic scenario with concrete actions.
