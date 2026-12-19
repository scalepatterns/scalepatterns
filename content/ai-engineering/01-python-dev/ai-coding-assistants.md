---
slug: ai-coding-assistants
number: 123
title: AI Coding Assistants
track: ai-python-dev
summary: >-
  Using AI coding agents effectively with explicit specs, context, tests, and
  diff review.
prerequisites:
  - git-and-github
  - unit-testing-pytest
related:
  - clean-code
  - ruff-linter
  - mypy-type-checking
quiz:
  beginner:
    - question: >-
        What is the best way to prompt an AI coding assistant when implementing
        a non-trivial feature?
      options:
        - Write a two-word prompt like "fix backend" with no file references
        - Ask it to rewrite the entire repository in one pass
        - >-
          Provide clear requirements, target file paths, existing interfaces,
          and acceptance criteria or tests
        - Disable all linters so it can generate code faster
      answer: 2
      explanation: >-
        Specific context (exact files, types, constraints, and test
        expectations) dramatically reduces hallucinated APIs and wasted
        iterations.
    - question: >-
        Why should you always review the generated git diff before committing
        AI-written code?
      options:
        - Git refuses to commit code written by an AI
        - AI assistants cannot write valid Python syntax
        - Reviewing diffs automatically runs mypy
        - >-
          Assistants can introduce subtle logic bugs, invented library flags,
          security issues, or unintended edits to unrelated files
      answer: 3
      explanation: >-
        You remain accountable for every line merged; reviewing diffs catches
        hallucinated methods, missing error handling, and scope creep.
    - question: >-
        Which local feedback loop gives an AI coding agent the strongest signal
        that its changes work?
      options:
        - 'Running pytest, ruff, and mypy on the modified files'
        - Asking the model "Are you sure this works?"
        - Counting the number of lines changed
        - Reading the model's confidence score
      answer: 0
      explanation: >-
        Deterministic tools—tests, linters, and type checkers—verify behavior
        objectively rather than relying on the model's self-assessment.
  intermediate:
    - question: >-
        What is a common failure mode when an AI assistant modifies a codebase
        without running the test suite or reading existing helpers?
      options:
        - It always deletes the .git directory
        - >-
          It reimplements existing utilities slightly differently or invents
          non-existent SDK parameters
        - It converts Python files to Rust
        - It locks the repository on GitHub
      answer: 1
      explanation: >-
        Without pointing the assistant to existing modules and verifying with
        tests/mypy, models often duplicate helpers or hallucinate
        plausible-looking method names.
    - question: >-
        How should you handle secrets (.env files, API keys) when working with
        AI coding assistants?
      options:
        - Paste your production .env file into the chat prompt for context
        - Hardcode test keys in Python source files temporarily
        - >-
          Keep secrets out of prompts and exclude .env files via ignore rules,
          using .env.example placeholders instead
        - Commit .env to Git so the assistant can read it
      answer: 2
      explanation: >-
        Never share real credentials in prompts or commit them; provide
        .env.example with dummy values so the assistant knows variable names
        without seeing secrets.
    - question: >-
        Why is breaking a large task into small, testable milestones better than
        one giant AI-generated PR?
      options:
        - Small PRs disable GitHub Actions
        - Large PRs cannot be rebased
        - AI assistants charge more per commit than per line
        - >-
          Smaller diffs are faster to review, easier to verify with targeted
          tests, and less likely to accumulate compounding errors
      answer: 3
      explanation: >-
        Scoping each step (e.g., schema -> pure logic + unit tests -> route +
        integration test) keeps diffs reviewable and prevents cascading bugs.
scenario:
  prompt: |
    A teammate used an AI coding agent to implement a new caching layer in one
    shot. The PR touches 18 files, adds a custom JSON serializer that duplicates
    an existing helper, invents a nonexistent `ttl_seconds` parameter on a
    third-party client method, and includes no unit tests.

    Establish a practical workflow for using AI coding assistants safely on
    your team.
  hints:
    - >-
      Consider how specs, repo context, automated checks (`pytest`, `ruff`,
      `mypy`), and diff size prevent these issues.
    - >-
      Think about test-first or spec-first prompting rather than open-ended
      one-shot generation.
  answer: |
    1. **Scope small, spec-driven tasks:** Break work into small increments
       (one module or feature slice at a time) and point the assistant to
       existing utilities and `Protocol` interfaces so it reuses rather than
       duplicates code.
    2. **Anchor with tests first:** Write or specify concrete `pytest` cases
       (including edge cases and error paths) before or alongside implementation.
    3. **Require deterministic verification:** Run `uv run pytest`, `uv run ruff
       check`, and `uv run mypy` after every edit—`mypy` immediately catches
       invented parameters like `ttl_seconds`.
    4. **Review every diff line-by-line:** Inspect `git diff` for security
       issues, unused dependencies, and unintended file changes before opening
       a PR.
---

## Beginner

**AI coding assistants** (such as IDE copilots and terminal coding agents) accelerate drafting boilerplate, writing tests, and exploring unfamiliar codebases. Used well, they act like a fast pair programmer; used blindly, they can introduce subtle bugs, duplicated helpers, and hallucinated APIs.

**Analogy:** Think of an AI coding assistant as an eager junior teammate who types very fast and has read millions of examples, but does not automatically know your team's conventions or whether code actually passes tests until you run them together.

```mermaid
flowchart LR
  Spec["Clear spec + target files"] --> Generate["Assistant proposes small diff"]
  Generate --> Verify["Run pytest + ruff + mypy"]
  Verify -- "Fails" --> Fix["Feed exact error back to fix"]
  Verify -- "Passes" --> Review["Human reviews git diff & commits"]
```

### When AI assistants shine
- **Boilerplate and scaffolding:** Generating Pydantic models, `pytest` parametrized cases, or CLI argument parsers from a clear spec.
- **Explaining and navigating:** Summarizing how an unfamiliar module works or tracing where an exception is raised.
- **Test-driven iteration:** Implementing a function until a pre-written `pytest` suite passes.

### When to be extra cautious
- **Security-sensitive code:** Auth checks, SQL queries, ACLs, and secret handling must be reviewed line-by-line.
- **Rapidly changing SDKs:** Models can hallucinate deprecated or non-existent parameters; verify against installed types (`mypy`) or official docs.

## Intermediate

The reliability of an AI coding workflow depends less on clever prompt wording and more on **harness quality**: strict types (`mypy`), fast tests (`pytest`), a linter (`ruff`), and small `git` commits that make mistakes cheap to spot and revert.

### Trade-offs and failure modes
- **Hallucinated APIs and flags:** LLMs frequently blend syntax across library versions (e.g., Pydantic v1 vs v2). Static type checking (`mypy`) and running tests immediately catch non-existent kwargs.
- **Context bloat and drift:** Asking an agent to edit 15 files at once degrades accuracy. Working in focused 1–3 file increments keeps diffs clean.
- **Duplicated logic:** If you do not point the assistant to `src/utils/retry.py`, it will happily write a second retry helper inside your new module.

### High-leverage workflow practices

| Practice | What it prevents | Tooling |
| --- | --- | --- |
| Reference exact files & interfaces | Duplicate helpers & wrong patterns | Repo docs / `@file` context |
| Run tests after each edit | Silent logic regressions | `uv run pytest` |
| Run type checker & linter | Invented kwargs & style drift | `mypy` + `ruff` |
| Commit working checkpoints | Losing good work during bad edits | `git diff` / `git switch` |
| Exclude `.env` and secrets | Credential leaks in prompts | `.gitignore` / `.env.example` |

### Common mistakes
- **Accepting large diffs unread:** If you cannot explain every line in a PR, you are shipping unreviewed code.
- **Pasting production secrets or customer PII into prompts:** Always redact tokens and sample payloads.
- **Letting the agent "fix" failing tests by weakening assertions:** Check `git diff tests/` to ensure tests were not altered just to turn green.

## Worked Example

A concrete prompt and verification loop that keeps an AI coding assistant grounded in your codebase's real types and tests:

```text
Task: Add a `timeout_seconds: float = 5.0` parameter to `fetch_summary()` in `src/llm_client.py`.
Context:
- Reuse `LLMTimeoutError` from `src/errors.py`.
- Use `httpx.TimeoutException` handling (already imported in `src/llm_client.py`).
- Add a unit test in `tests/test_llm_client.py` using `httpx.MockTransport` to simulate a timeout.
Constraints:
- Do not modify unrelated files.
- Keep strict type annotations passing `mypy`.
```

After the assistant applies the edit, verify with deterministic tools before committing:

```bash
git diff --stat
uv run ruff check src/ tests/
uv run mypy src/
uv run pytest tests/test_llm_client.py
```
