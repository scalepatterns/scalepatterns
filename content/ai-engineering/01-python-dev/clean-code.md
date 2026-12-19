---
slug: clean-code
number: 115
title: Clean Code
track: ai-python-dev
summary: >-
  Readable functions, shallow nesting, clear naming, and single-responsibility
  modules.
prerequisites: []
related:
  - oop-in-python
  - ruff-linter
  - type-hints
quiz:
  beginner:
    - question: What is the main benefit of early returns (guard clauses) in a function?
      options:
        - They make Python execute bytecode twice as fast
        - >-
          They handle invalid or edge cases upfront and keep the main logic at
          shallow indentation
        - They allow a function to return multiple unrelated types safely
        - They eliminate the need for unit tests
      answer: 1
      explanation: >-
        Guard clauses exit early on invalid inputs or edge cases, avoiding deep
        if/else pyramids so the happy path is easy to read.
    - question: Which naming style best follows Python PEP 8 conventions?
      options:
        - snake_case for functions and variables, PascalCase for classes, UPPER_SNAKE_CASE for constants
        - camelCase for functions, snake_case for classes
        - PascalCase for all local variables
        - Single-letter names for all module-level functions
      answer: 0
      explanation: >-
        PEP 8 standardizes snake_case for functions/variables, PascalCase for
        classes, and UPPER_SNAKE_CASE for module-level constants.
    - question: Why are magic numbers like 86400 or 0.85 discouraged inside business logic?
      options:
        - Python cannot compile floating-point literals inside functions
        - >-
          Named constants explain intent (e.g., SECONDS_PER_DAY) and prevent
          inconsistent edits across files
        - Magic numbers disable type checking in mypy
        - Named constants automatically persist to environment variables
      answer: 1
      explanation: >-
        Replacing raw literals with descriptive constants communicates why the
        value exists and gives you one place to update it.
  intermediate:
    - question: >-
        When is extracting a helper function actually harmful to readability
        (over-abstraction)?
      options:
        - Whenever a function exceeds 10 lines
        - >-
          When a one-line wrapper adds indirection and a vague name without
          representing a meaningful domain concept
        - Whenever the helper takes more than one argument
        - Whenever the helper is placed in the same file
      answer: 1
      explanation: >-
        Clean code optimizes for clarity, not tiny function counts; splitting
        cohesive steps into trivial wrappers forces readers to jump around
        without gaining abstraction value.
    - question: >-
        What problem arises when a single function both parses HTTP input, runs
        business rules, and writes directly to SQL?
      options:
        - Python raises a RecursionError
        - >-
          Tight coupling makes it hard to unit-test business rules without a
          live database and HTTP server
        - SQL queries cannot run inside functions that parse JSON
        - The function cannot be type-annotated
      answer: 1
      explanation: >-
        Separating I/O boundaries from pure domain logic lets you test rules
        in milliseconds with plain inputs and makes each layer easier to change.
    - question: What makes a code comment genuinely valuable?
      options:
        - Restating what the next line does (e.g., "# increment counter by 1")
        - Leaving commented-out old code in case you need it later
        - >-
          Explaining why a non-obvious constraint, workaround, or invariant
          exists
        - Adding author timestamps above every function
      answer: 2
      explanation: >-
        Code already shows what happens; comments should capture the "why"—such
        as an upstream API quirk or a subtle ordering invariant.
scenario:
  prompt: |
    You are reviewing a 140-line `process_document()` function in an ingestion
    pipeline. It has 5 levels of nested `if` blocks, mixes PDF text extraction,
    chunking math, OpenAI API calls, and Postgres inserts in one loop, and uses
    variable names like `d`, `res2`, and `tmp`.

    How would you refactor it cleanly without over-engineering?
  hints:
    - >-
      Look at how guard clauses flatten nesting and how separating pure logic
      from I/O improves testability.
    - >-
      Identify the natural cohesive stages of the pipeline rather than
      creating dozens of tiny one-line helpers.
  answer: |
    1. **Flatten nesting with guard clauses:** Return or raise early for empty
       documents, unsupported MIME types, or missing metadata instead of
       wrapping the body in nested `if` blocks.
    2. **Split by responsibility (I/O vs pure logic):** Extract cohesive stages
       such as `extract_text()`, `chunk_text()` (pure, easily unit-tested),
       `embed_chunks()`, and `save_chunks()`.
    3. **Use domain-specific names:** Replace `d`, `res2`, and `tmp` with
       `document`, `embedding_response`, and `normalized_chunks`.
    4. **Extract magic constants:** Name values like `MAX_CHUNK_TOKENS = 512`
       and `CHUNK_OVERLAP_TOKENS = 64` at module scope or in a config dataclass.
---

## Beginner

**Clean code** is code written so another engineer—or yourself six months later—can read, understand, and modify it with minimal effort. It relies on clear naming, small cohesive functions, shallow nesting, and separating pure logic from external side effects.

**Analogy:** Think of a well-organized commercial kitchen. Knives, spices, and pans are labeled and grouped by station so any cook can step in and prepare a dish safely without hunting through unmarked drawers.

```mermaid
flowchart TD
  Input["Incoming document"] --> Guard1{"Empty or invalid?"}
  Guard1 -- "Yes" --> Early["Raise ValueError early"]
  Guard1 -- "No" --> Pure["Pure step: chunk_text()"]
  Pure --> IO["I/O step: embed_and_store()"]
```

### When to refactor for cleanliness
- **Deep nesting:** When `if` / `for` blocks push code past 3–4 indentation levels, making edge cases hard to trace.
- **Mixed responsibilities:** When a single function parses input, computes business rules, calls an API, and writes to a database.
- **Cryptic names:** When variables like `data2`, `obj`, or `flag` force readers to trace 30 lines back to see what type they hold.

### When not to refactor
- **Premature abstraction:** Do not invent a complex plugin framework or five layers of classes for a one-off 30-line script.
- **Cosmetic churn:** Avoid rewriting working, readable code just to match a personal preference if the team's linter already passes.

## Intermediate

Clean code is about managing **cognitive load** and **change locality**. In AI backends, the highest-leverage pattern is keeping prompt assembly, chunking, and scoring as pure functions while pushing HTTP and database I/O to thin outer layers.

### Trade-offs and failure modes
- **Over-fragmentation:** Splitting a 25-line linear workflow into eight 3-line functions can *hurt* readability by scattering context across the file.
- **Boolean flag parameters:** Functions like `search(query, include_scores=True, use_bm25=False, raw=True)` accumulate hidden branches; separate functions or a clear options object scale better.
- **Stale comments and dead code:** Commented-out blocks and outdated docstrings actively mislead readers; version control (`git`) already preserves old code.

### Practical guidelines

| Dimension | Healthy target | Warning sign |
| --- | --- | --- |
| Nesting depth | `1–3` levels | `4+` nested `if` / `for` blocks |
| Function length | `10–40` lines (cohesive) | `100+` line "god function" |
| Parameters | `1–4` args (or a config object) | `6+` positional/boolean args |
| Pure vs I/O split | Domain logic testable without mocks | Unit tests require Postgres + HTTP |

### Common mistakes
- **Commenting the "what" instead of the "why":** Writing `# loop over chunks` adds noise; explain non-obvious invariants like `# Provider rejects batches > 100 items`.
- **Duplicating subtle logic:** Copying retry or token-counting math into three endpoints instead of extracting one shared helper.
- **Inconsistent error contracts:** Returning `None` in one branch, `False` in another, and raising `ValueError` in a third.

## Worked Example

Compare the deeply nested, mixed-responsibility version with the refactored version using guard clauses, named constants, and a clean pure/I/O boundary.

```python
# Before: deep nesting, magic numbers, mixed concerns
def ingest_raw(doc):
    if doc is not None:
        if doc.get("text"):
            if len(doc["text"]) > 10:
                chunks = [doc["text"][i : i + 500] for i in range(0, len(doc["text"]), 450)]
                return chunks
    return []


# After: guard clauses, named constants, clear types
CHUNK_SIZE = 500
CHUNK_STEP = 450
MIN_TEXT_LENGTH = 10


def split_document_text(text: str) -> list[str]:
    """Split validated document text into overlapping fixed-size windows."""
    cleaned = text.strip()
    if len(cleaned) <= MIN_TEXT_LENGTH:
        return []

    return [
        cleaned[start : start + CHUNK_SIZE]
        for start in range(0, len(cleaned), CHUNK_STEP)
    ]
```
