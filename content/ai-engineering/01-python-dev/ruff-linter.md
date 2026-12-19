---
slug: ruff-linter
number: 121
title: Ruff
track: ai-python-dev
summary: >-
  High-speed Python linter and formatter enforcing style, import sorting, and
  bug-prone patterns.
prerequisites: []
related:
  - clean-code
  - mypy-type-checking
  - uv-package-manager
quiz:
  beginner:
    - question: What two main roles does Ruff perform in a Python project?
      options:
        - >-
          Linting (catching bug-prone patterns/unused imports) and code
          formatting
        - Container orchestration and database migrations
        - Static type checking and runtime HTTP routing
        - Package resolution and virtual environment creation
      answer: 0
      explanation: >-
        Ruff combines fast linting (ruff check) and opinionated formatting (ruff
        format), replacing tools like Flake8, isort, and Black in one binary.
    - question: What is the difference between ruff check and ruff format?
      options:
        - ruff format deletes unused variables automatically
        - >-
          ruff check analyzes code for rule violations like unused imports; ruff
          format rewrites whitespace, quotes, and line wrapping consistently
        - ruff check only runs on Markdown files
        - ruff format runs pytest unit tests
      answer: 1
      explanation: >-
        ruff check enforces lint rules (e.g., E, F, I, B rules), while ruff
        format ensures consistent code layout and formatting.
    - question: Where is Ruff configuration typically stored in a modern Python project?
      options:
        - In .env
        - Inside __init__.py
        - 'In pyproject.toml under [tool.ruff] (or ruff.toml)'
        - In requirements.txt
      answer: 2
      explanation: >-
        Putting [tool.ruff] inside pyproject.toml keeps project dependencies,
        linter rules, and formatter settings in one version-controlled file.
  intermediate:
    - question: >-
        Why does enabling the Ruff "B" (flake8-bugbear) rule set catch real
        Python bugs that formatting alone misses?
      options:
        - B rules reformat docstrings to Google style
        - B rules enforce 100% test coverage
        - B rules check SQL syntax inside strings
        - >-
          B rules flag pitfalls like mutable default arguments (B006) and blind
          except clauses (B001/E722)
      answer: 3
      explanation: >-
        Bugbear rules target common Python footguns—such as def f(items=[])
        (B006) or unused loop variables (B007)—before they reach production.
    - question: >-
        In CI (such as GitHub Actions), how should you run ruff format so the
        pipeline fails on unformatted code instead of silently editing files?
      options:
        - ruff format --check
        - ruff format --fix
        - ruff check --unsafe-fixes
        - ruff format --ignore-errors
      answer: 0
      explanation: >-
        ruff format --check exits with a non-zero status if any file would be
        reformatted, enforcing formatting without mutating the CI workspace.
    - question: >-
        What is the danger of running ruff check --fix --unsafe-fixes blindly
        without reviewing the diff?
      options:
        - It deletes pyproject.toml
        - >-
          Unsafe fixes can change runtime behavior or remove code intentionally
          kept for side effects
        - It downgrades your Python version
        - It commits changes directly to main
      answer: 1
      explanation: >-
        Ruff separates safe fixes from unsafe fixes that might alter semantics;
        always inspect git diff after applying automated fixes.
scenario:
  prompt: |
    Pull requests in your team's repository constantly have noisy diffs:
    developers use different quote styles, import orders bounce back and forth,
    and a recent bug came from `def append_item(item, bucket=[]):` sharing a
    mutable default list across requests.

    Configure Ruff to eliminate style debates, sort imports automatically, and
    catch mutable default arguments in CI.
  hints:
    - >-
      Check which Ruff rule prefixes cover pyflakes (`F`), isort (`I`), and
      flake8-bugbear (`B`).
    - Consider how `ruff check` and `ruff format --check` should run in CI.
  answer: |
    1. **Configure `[tool.ruff]` in `pyproject.toml`:** Set `line-length = 100`
       and `target-version = "py312"`.
    2. **Select high-value lint rules:** Under `[tool.ruff.lint]`, enable
       `select = ["E", "F", "I", "B", "UP"]` so Ruff catches unused imports
       (`F`), sorts imports (`I`), upgrades old syntax (`UP`), and flags
       mutable default arguments (`B006`).
    3. **Enforce in CI without mutating:** Run `uv run ruff check .` and
       `uv run ruff format --check .` on every pull request.
    4. **Run locally before committing:** Developers run `ruff check --fix .`
       and `ruff format .` (or enable the editor extension) so PR diffs stay
       focused on logic rather than formatting.
---

## Beginner

**Ruff** is an extremely fast Python linter and code formatter written in Rust. It replaces several separate tools—including Flake8, isort, pyupgrade, and Black—with a single CLI that checks for bug-prone patterns, sorts imports, and formats code consistently.

**Analogy:** Think of Ruff as an automated copy-editor and safety inspector for your code. It fixes spacing and alphabetizes imports in milliseconds while flagging dangerous patterns like unused variables or mutable default arguments before code review even starts.

```mermaid
flowchart LR
  Code["Python source files"] --> Check["ruff check (lint + import sort)"]
  Check --> Format["ruff format (consistent style)"]
  Format --> Clean["Clean diff ready for review"]
```

### When to use Ruff
- **Every Python repository:** Even solo projects benefit from catching unused imports (`F401`), undefined names (`F821`), and mutable defaults (`B006`).
- **Pre-commit and CI gates:** Running `ruff check` and `ruff format --check` takes milliseconds and keeps PR reviews focused on architecture rather than whitespace.

### When not to rely on Ruff alone
- **Type mismatches:** Ruff does not perform full cross-file type inference; pair it with `mypy` for static type checking.
- **Business logic bugs:** A linter cannot tell if your cosine similarity threshold or retry formula is wrong; you still need `pytest`.

## Intermediate

Ruff organizes lint rules by lettered prefixes derived from classic Python linters (`E`/`W` pycodestyle, `F` Pyflakes, `I` isort, `B` flake8-bugbear, `UP` pyupgrade, `ASYNC` flake8-async). Selecting a focused rule set gives high signal without drowning developers in pedantic style warnings.

### Trade-offs and failure modes
- **`select = ["ALL"]` overload:** Enabling every rule at once triggers hundreds of conflicting or opinionated warnings (like requiring docstrings on every test helper). Start with `["E", "F", "I", "B", "UP"]` and add rules intentionally.
- **Using `# noqa` without a rule code:** Writing `# noqa` silences *every* rule on that line; always specify the code (`# noqa: E501`) so real bugs on the same line are still caught.
- **Formatting vs. linting conflicts:** Some line-length lint rules (`E501`) can disagree with `ruff format` on long URLs or strings; Ruff documents which rules are redundant with its formatter.

### Common Ruff rule sets

| Prefix | Source | What it catches |
| --- | --- | --- |
| `F` | Pyflakes | Unused imports, undefined names, shadowed variables |
| `E` | pycodestyle | Core PEP 8 syntax and whitespace issues |
| `I` | isort | Unsorted or ungrouped stdlib/third-party/local imports |
| `B` | flake8-bugbear | Mutable defaults (`B006`), blind `except`, loop bugs |
| `UP` | pyupgrade | Outdated syntax (e.g., `Optional[X]` instead of `X \| None`) |

### Common mistakes
- **Forgetting `--check` in CI:** Running `ruff format .` in CI reformats files locally on the runner and exits `0`, letting unformatted code merge! Always use `ruff format --check .` in CI.
- **Applying `--unsafe-fixes` unreviewed:** Always inspect `git diff` when using `--unsafe-fixes`.
- **Duplicating config across `.flake8`, `.isort.cfg`, and `pyproject.toml`:** Consolidate into `[tool.ruff]` inside `pyproject.toml`.

## Worked Example

A clean `[tool.ruff]` configuration in `pyproject.toml` plus the local and CI commands:

```toml
[tool.ruff]
line-length = 100
target-version = "py312"

[tool.ruff.lint]
select = ["E", "F", "I", "B", "UP"]
ignore = ["E501"]

[tool.ruff.format]
quote-style = "double"
```

```bash
# Local development: auto-fix safe lints and format
uv run ruff check --fix .
uv run ruff format .

# CI gate: fail without modifying files
uv run ruff check .
uv run ruff format --check .
```
