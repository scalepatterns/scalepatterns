---
slug: python-foundations
number: 351
title: Python Foundations
track: fde-foundations
summary: >-
  Core Python data model, virtual environments, comprehensions, iterators,
  context managers, and idiomatic scripting for production engineering.
verifiedAt: "2026-12-04"
sources:
  - title: The Python Tutorial
    org: Python Software Foundation
    url: https://docs.python.org/3/tutorial/
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: Python Virtual Environments and Packages
    org: Python Software Foundation
    url: https://docs.python.org/3/tutorial/venv.html
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites: []
related:
  - oop-in-python
  - type-hints
  - async-programming-python
quiz:
  beginner:
    - question: Why should every Python project use an isolated virtual environment?
      options:
        - It compiles Python bytecode into native machine code
        - It isolates project dependencies so different apps do not collide on package versions
        - It automatically encrypts environment variables on disk
        - It removes the Global Interpreter Lock for multi-core threads
      answer: 1
      explanation: >-
        Virtual environments keep each project's installed packages and versions
        separate from the system Python and from other projects.
    - question: What does a Python context manager (with statement) guarantee?
      options:
        - The wrapped block runs in a separate OS process
        - Setup and teardown logic such as closing files or connections runs even if an exception occurs
        - Variables inside the block become globally accessible
        - Exceptions inside the block are silently ignored
      answer: 1
      explanation: >-
        The with statement invokes __enter__ and __exit__, ensuring deterministic
        resource cleanup even when exceptions are raised.
    - question: Which built-in Python data structure provides O(1) average-case key lookup?
      options:
        - list
        - tuple
        - dict
        - deque
      answer: 2
      explanation: >-
        Python dictionaries are implemented as hash tables, giving O(1) average
        time complexity for key lookup, insertion, and deletion.
  intermediate:
    - question: When is a generator expression preferable to a list comprehension?
      options:
        - When you need random indexing by integer offset
        - When streaming large datasets where materializing all items in memory would cause OOM errors
        - When you need to sort the results in place
        - When the items must be mutated multiple times
      answer: 1
      explanation: >-
        Generator expressions yield items lazily one at a time in O(1) memory,
        whereas list comprehensions allocate the entire result list upfront.
    - question: "What happens when you use a mutable default argument like `def add(item, target=[]):` in Python?"
      options:
        - Python creates a fresh empty list on every call
        - A SyntaxError is raised at import time
        - The single default list object is shared across all calls that omit target
        - The list is automatically frozen as a tuple
      answer: 2
      explanation: >-
        Default argument expressions are evaluated once when the function is
        defined, so mutable defaults persist state across calls; use None instead.
    - question: Why does pathlib.Path improve cross-platform file handling over raw string concatenation?
      options:
        - It automatically uploads files to cloud storage
        - It models filesystem paths as objects with OS-aware separators and composable methods
        - It bypasses OS file permissions
        - It compresses files before reading them
      answer: 1
      explanation: >-
        pathlib.Path abstracts POSIX and Windows path separators and provides
        safe, readable methods for joining, resolving, and reading files.
scenario:
  prompt: >-
    A customer data ingestion script crashes with MemoryError when processing a
    4 GB JSONL export on a 2 GB container, and its dependencies conflict with
    another service on the same host.
  hints:
    - Look at how the file is read into memory (readlines vs streaming iteration).
    - Look at how project dependencies are isolated on the host.
  answer: >-
    Isolate the script in its own virtual environment (venv or uv) with pinned
    dependencies, and refactor file processing to stream line-by-line using a
    context manager and generator pipeline instead of loading the entire file
    into a list.
---

## Beginner

Python is the primary language for Forward Deployed Engineers because it bridges rapid customer prototyping, backend APIs, data pipelines, and AI/LLM SDKs in one ecosystem. Writing production Python starts with understanding its core data model, environment isolation, and safe resource handling.

### Core Building Blocks

- **Variables & Types**: Python is dynamically typed at runtime, while type hints (`str`, `int`, `list[str]`, `dict[str, float]`) document interfaces and enable static checks.
- **Built-in Collections**:
  - `list`: ordered, mutable sequence.
  - `tuple`: ordered, immutable sequence ideal for fixed records.
  - `dict`: hash-table mapping of unique keys to values with `O(1)` average lookup.
  - `set`: unordered collection of unique hashable elements for fast membership tests.
- **Virtual Environments**: Always isolate dependencies per project (`python -m venv .venv` or `uv venv`) so upgrading a library for one client does not break another.
- **Context Managers (`with`)**: Use `with open(...)` or `with db.connect()` so files, sockets, and locks are closed automatically even when errors occur.

## Intermediate

### Iterators, Generators, and Memory Discipline

In enterprise data ingestion and RAG pipelines, loading an entire multi-gigabyte file into a `list` causes out-of-memory (OOM) crashes. Generators (`yield` functions or `(x for x in stream)` expressions) compute one item at a time, keeping memory usage constant (`O(1)`).

### Common Python Footguns

| Pitfall | Why it happens | Production fix |
| :--- | :--- | :--- |
| Mutable default args (`def f(x=[])`) | Default evaluated once at `def` time | Use `x: list[str] \| None = None` and initialize inside |
| Bare `except:` | Catches `KeyboardInterrupt` and `SystemExit` | Catch specific exceptions (`except ValueError as err:`) |
| String path concatenation | Breaks across OS separators and edge cases | Use `pathlib.Path` |
| Unpinned `requirements.txt` | Upstream releases silently break builds | Pin exact versions with a lockfile (`uv.lock`) |

### Packaging & Project Layout

Organize non-trivial scripts into a package with `pyproject.toml`, separate configuration from business logic via environment variables, and use `logging` rather than `print` so logs carry timestamps and severity levels. In team environments, pair `ruff` for formatting and linting with `mypy` or `pyright` for static type checking in CI so type mismatches and unused imports are caught before customer deployment.

## Worked Example

```python
from collections.abc import Iterator
from pathlib import Path
import json


def iter_valid_records(path: Path) -> Iterator[dict[str, object]]:
    """Stream JSONL records in constant memory, skipping blank lines."""
    with path.open("r", encoding="utf-8") as handle:
        for line_no, raw in enumerate(handle, start=1):
            stripped = raw.strip()
            if not stripped:
                continue
            record = json.loads(stripped)
            if "id" not in record:
                raise ValueError(f"Missing 'id' on line {line_no}")
            yield record
```
