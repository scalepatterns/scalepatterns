---
slug: type-hints
number: 116
title: Type Hints
track: ai-python-dev
summary: >-
  Static type annotations in Python using typing, generics, and Protocol for
  safer interfaces.
prerequisites: []
related:
  - mypy-type-checking
  - oop-in-python
  - ruff-linter
quiz:
  beginner:
    - question: Does Python enforce standard type hints at runtime by default?
      options:
        - 'Yes, passing the wrong type always raises a TypeError immediately'
        - 'Yes, but only for int and str parameters'
        - >-
          No, type hints are metadata checked by static tools like mypy or
          runtime libraries like Pydantic
        - Only when running inside a virtual environment
      answer: 2
      explanation: >-
        CPython stores annotations without enforcing them at runtime; static
        checkers (mypy, pyright) and validation libraries (Pydantic, FastAPI)
        use them to catch bugs or validate data.
    - question: >-
        In Python 3.10+, how do you annotate a parameter that accepts either a
        string or None?
      options:
        - str?
        - str && None
        - nullable<str>
        - str | None
      answer: 3
      explanation: >-
        PEP 604 introduced the X | Y union syntax (e.g., str | None), replacing
        the older Optional[str] in modern Python.
    - question: >-
        Why should you prefer Sequence[str] or Iterable[str] over list[str] for
        read-only function parameters?
      options:
        - >-
          Sequence or Iterable accepts lists, tuples, and other containers
          without forcing callers to convert types
        - 'list[str] is deprecated in Python 3.12'
        - 'Sequence[str] runs twice as fast at runtime'
        - 'Iterable[str] prevents the function from using a for loop'
      answer: 0
      explanation: >-
        Accepting abstract collection types like Sequence[str] makes functions
        more flexible for callers passing tuples or custom sequences while
        signaling that the function will not mutate the input.
  intermediate:
    - question: >-
        What is the key difference between typing.TypedDict and a dataclass or
        Pydantic model?
      options:
        - TypedDict automatically converts JSON strings into Python objects
        - >-
          TypedDict types plain dictionaries at static-check time with zero
          runtime validation or attribute access
        - TypedDict is immutable at runtime by default
        - TypedDict cannot be checked by mypy
      answer: 1
      explanation: >-
        TypedDict describes the expected keys and value types of a dict for
        static checkers, whereas dataclasses and Pydantic models create real
        objects (and Pydantic validates at runtime).
    - question: >-
        When should you reach for typing.TypeVar or Python 3.12 generic syntax
        (def first[T](...))?
      options:
        - Whenever a function returns None
        - Only when writing C extensions
        - >-
          When a function or class preserves a relationship between input and
          output types (e.g., list[T] -> T)
        - To replace every int annotation with Any
      answer: 2
      explanation: >-
        Generics let type checkers track that passing a list[Chunk] returns a
        Chunk rather than losing type precision to Any.
    - question: Why is overusing typing.Any risky in an AI codebase?
      options:
        - Any raises a DeprecationWarning in Python 3.12
        - Any doubles memory usage per variable
        - Any prevents JSON serialization
        - >-
          Any disables type checking for every expression it touches, allowing
          type mismatches to slip silently into production
      answer: 3
      explanation: >-
        Any is compatible with every type, so it silences the type checker
        across downstream calls; object or narrow unions preserve safety.
scenario:
  prompt: |
    Your RAG pipeline passes untyped `dict` objects between `parse_pdf()`,
    `chunk_document()`, `embed_chunks()`, and `upsert_vectors()`. A recent
    refactor renamed `"doc_id"` to `"document_id"` in `parse_pdf()`, and the
    bug was not caught until production threw `KeyError: 'doc_id'`.

    How would you use Python type hints to prevent this class of bug?
  hints:
    - >-
      Consider replacing raw dicts with a `@dataclass` or `TypedDict` so field
      names are part of the static contract.
    - >-
      Think about annotating function boundaries and running a static type
      checker in CI.
  answer: >
    1. **Replace raw dicts with a typed model:** Define a `@dataclass` (or
       Pydantic `BaseModel` at external boundaries, or `TypedDict` if dicts are
       required) such as `DocumentChunk` with an explicit `document_id: str`
       field.
    2. **Annotate all function signatures:** Update `parse_pdf() ->
    list[Document]`,
       `chunk_document(doc: Document) -> list[DocumentChunk]`, and
       `embed_chunks(chunks: Sequence[DocumentChunk]) -> list[EmbeddedChunk]`.
    3. **Avoid `Any` at internal boundaries:** Use concrete types, `Protocol`,
       or `TypeVar` generics so renames propagate through static analysis.
    4. **Enforce in CI with `mypy`:** Running `mypy` on pull requests catches
       every stale reference to `.doc_id` before code is merged.
---

## Beginner

**Type hints** are optional annotations in Python that declare the expected types of variables, function parameters, and return values. While Python remains dynamically typed at runtime, type hints let your editor, static checkers like `mypy`, and runtime validators like Pydantic catch mismatches early.

**Analogy:** Think of labeled shipping containers at a port. The labels do not physically stop someone from putting bricks in a box marked "Electronics," but crane operators and scanners can immediately spot a mismatch before the ship sails.

```mermaid
flowchart LR
  Code["Typed Python code"] --> Static["Static checker: mypy"]
  Code --> Runtime["Runtime validator: Pydantic / FastAPI"]
  Static --> Catch["Catches type mismatches before execution"]
  Runtime --> Validate["Validates untrusted JSON at API boundary"]
```

### When to add type hints
- **Function and method signatures:** Always annotate parameters and return types on public functions and service methods. Prefer abstract read-only types like `Sequence[str]` or `Iterable[str]` over `list[str]` when your function only loops over items—that way callers can pass a `list`, `tuple`, or generator without converting types.
- **Data structures:** Use `@dataclass`, `TypedDict`, or Pydantic models instead of untyped nested dictionaries.
- **External boundaries:** Annotate callbacks, async coroutines, and `Protocol` interfaces so callers know exact contracts.

### When not to over-annotate
- **Obvious local variables:** Writing `count: int = 0` inside a 5-line function adds noise when type checkers already infer `int` from `0`.
- **Throwaway one-liners:** Quick interactive REPL experiments do not need full generic annotations.

## Intermediate

Modern Python (3.10+) supports built-in generic syntax (`list[str]`, `dict[str, float]`), union pipes (`str | None`), `typing.Protocol` for structural subtyping, `TypedDict` for dictionary shapes, and `ParamSpec` / `TypeVar` for wrappers and decorators.

### Trade-offs and failure modes
- **False sense of runtime safety:** Standard type hints do not validate untrusted JSON from an LLM or HTTP client; you still need Pydantic or explicit validation at system boundaries.
- **`Any` contagion:** Annotating a helper return type as `Any` silences `mypy` for every caller downstream. Prefer `object` (which requires narrowing) or concrete types.
- **Overly complex generics:** Deeply nested `Callable[[ParamSpec, ...], Awaitable[...]]` signatures can hurt readability; type aliases (`type Handler = ...` in Python 3.12+) keep signatures clean.

### Common type constructs

| Construct | Example | When to use |
| --- | --- | --- |
| Union | `str \| None` | Optional values or multi-type inputs |
| Abstract input | `Sequence[str]` | Read-only lists or tuples passed by callers |
| Concrete output | `list[Chunk]` | Return values where callers expect a concrete container |
| `TypedDict` | `class Payload(TypedDict): ...` | Fixed-key dictionaries (e.g., JSON-like dicts) |
| `Literal` | `Literal["gpt-4o", "claude"]` | Small fixed set of allowed string/int values |
| `Protocol` | `class Embedder(Protocol): ...` | Duck-typed interfaces without inheritance |

### Common mistakes
- **Using mutable `list[T]` in covariant positions:** A `list[Dog]` is not a `list[Animal]` because you could append a `Cat`; use `Sequence[Animal]` for read-only parameters.
- **Omitting `-> None` on void functions:** Without `-> None`, `mypy` may treat an unannotated function as untyped and skip checking its body.
- **Importing from `typing` unnecessarily:** In Python 3.9+, use built-in `list[str]`, `dict[str, int]`, and `tuple[str, ...]` instead of `typing.List` or `typing.Dict`.

## Worked Example

This example shows modern Python 3.10+ type hints combining `Sequence`, `Literal`, `TypedDict`, `Protocol`, and `| None` narrowing.

```python
from collections.abc import Sequence
from typing import Literal, Protocol, TypedDict


class UsageStats(TypedDict):
    prompt_tokens: int
    completion_tokens: int


class Tokenizer(Protocol):
    def count_tokens(self, text: str) -> int: ...


Role = Literal["system", "user", "assistant"]


def estimate_prompt_tokens(
    messages: Sequence[tuple[Role, str]],
    tokenizer: Tokenizer,
    max_budget: int | None = None,
) -> int:
    total = sum(tokenizer.count_tokens(content) for _, content in messages)
    if max_budget is not None and total > max_budget:
        raise ValueError(f"Prompt uses {total} tokens, exceeding budget {max_budget}")
    return total
```
