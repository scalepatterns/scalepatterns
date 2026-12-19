---
slug: mypy-type-checking
number: 122
title: mypy
track: ai-python-dev
summary: >-
  Static type checker for Python that catches type mismatches before runtime.
prerequisites:
  - type-hints
related:
  - ruff-linter
  - uv-package-manager
  - oop-in-python
quiz:
  beginner:
    - question: What does mypy do when you run it on a Python codebase?
      options:
        - It executes all unit tests in the tests/ folder
        - >-
          It statically analyzes type annotations across files to find type
          mismatches without running the program
        - It automatically installs missing packages from PyPI
        - It formats Python files like Black or Ruff
      answer: 1
      explanation: >-
        mypy inspects your source code and type hints statically, catching bugs
        like passing None where a str is required before the code ever runs.
    - question: What is type narrowing in mypy?
      options:
        - Converting float values into int automatically
        - >-
          mypy tracking checks like `if x is not None:` so `x` is treated as
          non-None inside that branch
        - Deleting unused type annotations from the file
        - Disabling strict mode for a single module
      answer: 1
      explanation: >-
        Control-flow analysis lets mypy narrow union types (e.g., str | None
        becomes str after an `if x is not None:` guard).
    - question: Why might mypy report "Cannot find implementation or library stub for module named ..."?
      options:
        - The third-party package has no inline type hints or installed `types-*` stub package
        - Python cannot import the package at runtime
        - mypy only supports the Python standard library
        - The file is missing a __main__ block
      answer: 0
      explanation: >-
        Some older libraries lack py.typed markers; you can install
        corresponding types-* stub packages (e.g., types-requests) or configure
        overrides in pyproject.toml.
  intermediate:
    - question: >-
        What is the risk of leaving check_untyped_defs = false (mypy's default)
        in a growing project?
      options:
        - mypy will reject all Python 3.12 syntax
        - >-
          Functions without return/parameter annotations have their bodies
          completely skipped by mypy, hiding type bugs
        - mypy will delete unannotated functions
        - It forces every variable to be annotated manually
      answer: 1
      explanation: >-
        By default, mypy skips type-checking the interior of unannotated
        functions; enabling check_untyped_defs = true (or disallow_untyped_defs)
        closes that blind spot.
    - question: "How should you use `# type: ignore` responsibly when mypy flags a line?"
      options:
        - >-
          Prefer fixing the types; if a suppression is genuinely needed, scope it
          with an error code like `# type: ignore[arg-type]` and enable
          warn_unused_ignores
        - "Add bare `# type: ignore` to every function header"
        - Disable mypy in CI whenever an error appears
        - Replace every parameter type with Any
      answer: 0
      explanation: >-
        Targeted `# type: ignore[error-code]` comments prevent masking unrelated
        errors on the same line, and warn_unused_ignores = true cleans up stale
        ignores later.
    - question: How can a legacy codebase adopt mypy strictness incrementally without blocking all work?
      options:
        - Rewrite the entire codebase in one PR
        - Run mypy only on __init__.py files
        - >-
          Use per-module `[[tool.mypy.overrides]]` in pyproject.toml to enforce
          strict checking on new modules while tightening old ones gradually
        - Turn off mypy for all tests and services
      answer: 2
      explanation: >-
        Per-module overrides let teams enforce disallow_untyped_defs = true on
        new services immediately while gradually migrating legacy modules.
scenario:
  prompt: |
    Your team added `mypy` to CI, but it only runs with default settings. A bug
    just shipped where `get_user_prompt(user_id)` returned `None` on a missing
    record, and a helper function that lacked a `-> str` return annotation
    passed `None` directly into `len(prompt)`, crashing in production with
    `TypeError: object of type 'NoneType' has no len()`.

    How would you configure `mypy` in `pyproject.toml` so this bug is caught
    in CI without overwhelming an older codebase?
  hints:
    - >-
      Look at why mypy skipped checking the helper function body in default
      mode (`check_untyped_defs` / `disallow_untyped_defs`).
    - >-
      Consider `warn_return_any`, `warn_unused_ignores`, and per-module
      overrides for gradual adoption.
  answer: |
    1. **Enable stricter global checks:** In `[tool.mypy]` in `pyproject.toml`,
       set `check_untyped_defs = true`, `warn_return_any = true`, and
       `warn_unused_ignores = true` so mypy inspects function bodies even when
       annotations are incomplete.
    2. **Enforce `disallow_untyped_defs = true` on new/core packages:** Require
       full parameter and return annotations on `src/` (or via
       `[[tool.mypy.overrides]]` for specific modules) so unannotated helpers
       cannot silently bypass checking.
    3. **Use `strict = true` for new services:** For greenfield AI services,
       `strict = true` enables `disallow_untyped_defs`, `no_implicit_optional`,
       and `warn_unreachable` in one setting.
    4. **Run `uv run mypy src/` in CI:** Block PR merges on type errors while
       excluding or gradually migrating legacy scripts via overrides.
---

## Beginner

**`mypy`** is a static type checker for Python. It reads your type annotations (`str`, `int`, `str | None`, `list[Chunk]`) and checks that values flow through functions, classes, and return statements consistently—without executing your code.

**Analogy:** Think of `mypy` as a blueprint inspector checking that every pipe labeled "2-inch copper" connects to a fitting labeled "2-inch copper" before the building's water is ever turned on.

```mermaid
flowchart LR
  Source["Annotated Python code"] --> Mypy["mypy static analysis"]
  Mypy --> Pass["0 errors: contracts match"]
  Mypy --> Fail["Type error: None passed where str expected"]
```

### When to run mypy
- **On every PR in CI:** Catches `None` dereferences, wrong argument orders, and stale dict/dataclass field renames before merge.
- **During refactoring:** Changing a field type or renaming an attribute immediately highlights every call site across the repository.

### When mypy has limits
- **External runtime payloads:** `mypy` trusts your annotations; it cannot verify at compile time that an external LLM JSON response matches your schema (use Pydantic at runtime).
- **Heavy dynamic metaprogramming:** Dynamic `getattr()` or runtime-generated classes may need explicit protocols or stubs.

## Intermediate

By default, `mypy` is permissive so it can run on partially typed codebases: it skips the body of functions that have no annotations. Turning on stricter flags—globally or per module—closes those gaps.

### Trade-offs and failure modes
- **Default permissive mode hiding bugs:** If a helper omits `-> str`, `mypy` treats it as untyped and ignores `None` bugs inside its body unless `check_untyped_defs = true` or `disallow_untyped_defs = true` is set.
- **Missing library stubs:** Third-party packages without `py.typed` resolve to `Any`, silently disabling checks across those calls. Install `types-*` packages (e.g., `types-redis`) or add explicit `Protocol` wrappers.
- **Blanket `# type: ignore`:** Suppresses future real errors on that line; always use `# type: ignore[code]` and enable `warn_unused_ignores = true`.

### Useful mypy configuration flags

| Flag | Typical setting | Purpose |
| --- | --- | --- |
| `python_version` | `"3.12"` | Matches your runtime Python version |
| `strict` | `true` (new projects) | Enables full set of strict checks |
| `check_untyped_defs` | `true` | Type-checks bodies of unannotated functions |
| `disallow_untyped_defs` | `true` | Requires parameter & return annotations |
| `warn_unused_ignores` | `true` | Flags stale `# type: ignore` comments |
| `warn_return_any` | `true` | Prevents accidentally returning `Any` |

### Common mistakes
- **Checking only `src/` while ignoring `tests/` (or vice versa):** Leaving `tests/` unchecked allows stale mocks and wrong signatures to drift from production code.
- **Using `cast()` to silence errors:** `typing.cast()` does zero runtime conversion and lies to `mypy` if wrong; prefer `isinstance()` narrowing or Pydantic validation.
- **Forgetting `pydantic.mypy` plugin when needed:** Standard Pydantic v2 works well with `mypy`, though enabling the Pydantic mypy plugin catches extra model-init issues.

## Worked Example

A practical `pyproject.toml` configuration that enforces strict typing on `src/` while allowing incremental adoption on legacy modules, followed by a narrowing fix `mypy` verifies:

```toml
[tool.mypy]
python_version = "3.12"
check_untyped_defs = true
disallow_untyped_defs = true
warn_return_any = true
warn_unused_ignores = true

[[tool.mypy.overrides]]
module = "legacy_scripts.*"
disallow_untyped_defs = false
```

```python
def format_title(raw: str | None) -> str:
    # Without the guard below, mypy reports:
    # Item "None" of "str | None" has no attribute "strip"
    if raw is None:
        return "Untitled"
    return raw.strip().title()
```
