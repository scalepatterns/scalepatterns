---
slug: unit-testing-pytest
number: 117
title: Unit Testing with pytest
track: ai-python-dev
summary: >-
  Fast, isolated unit tests using pytest fixtures, parametrization, and
  monkeypatching.
prerequisites: []
related:
  - integration-testing
  - clean-code
  - python-error-handling
quiz:
  beginner:
    - question: How does pytest discover test functions by default?
      options:
        - Functions named test_* inside files named test_*.py or *_test.py
        - Any function decorated with @pytest.run
        - Only methods inside classes inheriting from unittest.TestCase
        - 'Any function listed in pyproject.toml under [tests]'
      answer: 0
      explanation: >-
        pytest uses naming conventions (test_*.py or *_test.py files and test_*
        functions) so tests require minimal boilerplate.
    - question: What is the main purpose of @pytest.mark.parametrize?
      options:
        - To skip slow tests in CI
        - >-
          To run a test against multiple input/expected-output cases without
          duplicating test code
        - To run tests in parallel across CPU cores
        - To generate random fuzz inputs automatically
      answer: 1
      explanation: >-
        @pytest.mark.parametrize feeds a list of test cases into one test
        function and reports each case individually on failure.
    - question: How do you assert in pytest that a function raises a specific exception?
      options:
        - 'assert raises(ValueError, fn)'
        - 'try: fn() except ValueError: assert True'
        - 'with pytest.raises(ValueError): fn()'
        - '@pytest.expect(ValueError)'
      answer: 2
      explanation: >-
        pytest.raises(ValueError) fails the test if ValueError is not raised and
        lets you inspect the exception message via match= or exc_info.value.
  intermediate:
    - question: >-
        Why is injecting a Protocol fake often cleaner than monkeypatching deep
        internal functions?
      options:
        - monkeypatch does not work on async functions
        - monkeypatch cannot restore original attributes after a test
        - Fakes automatically spin up a real Docker container
        - >-
          Injecting a fake tests your public interface without coupling tests to
          private implementation details
      answer: 3
      explanation: >-
        Dependency injection with a small fake (e.g., FakeLLMClient) survives
        internal refactors, whereas patching private helpers breaks tests even
        when external behavior is unchanged.
    - question: What does yield inside a @pytest.fixture function do?
      options:
        - >-
          It provides the fixture value to the test and runs teardown code after
          the test finishes
        - It runs the test twice with different values
        - It converts the fixture into an async generator that pytest ignores
        - It caches the fixture across separate CI runs
      answer: 0
      explanation: >-
        Code before yield is setup, the yielded object is injected into the
        test, and code after yield runs as teardown even if the test fails.
    - question: >-
        What happens if a unit test calls a live external LLM API without
        stubbing?
      options:
        - pytest automatically intercepts all outbound HTTPS requests
        - >-
          The test becomes slow, non-deterministic, costly, and fails whenever
          the network or API key is unavailable
        - Python caches the HTTP response in __pycache__
        - pytest converts the test into an integration marker automatically
      answer: 1
      explanation: >-
        Unit tests must be fast, deterministic, and isolated from external
        networks; live API calls belong in controlled integration or eval runs.
scenario:
  prompt: |
    Your team's `tests/` suite takes 4 minutes to run on every pull request and
    frequently fails due to OpenAI rate limits or local `.env` files missing API
    keys. Inspection shows `test_chunker.py` and `test_prompt_builder.py`
    instantiate the real `OpenAIClient()` inside fixtures.

    How would you fix the unit test suite so it runs in under 2 seconds and
    never flakes?
  hints:
    - >-
      Separate pure logic tests from tests that require real network calls, and
      use dependency injection or `monkeypatch`.
    - >-
      Use `pytest`'s `tmp_path` and `monkeypatch.setenv` instead of relying on a
      developer's local `.env` file.
  answer: >
    1. **Replace live SDK clients with fakes:** Inject an in-memory
    `FakeLLMClient`
       (satisfying a `Protocol`) or use `monkeypatch` at the client boundary so
       unit tests never make real HTTP requests.
    2. **Isolate environment and filesystem:** Use `monkeypatch.setenv(...)`
       and `tmp_path` instead of reading local `.env` files or shared disk paths.
    3. **Parametrize edge cases:** Use `@pytest.mark.parametrize` to cover empty
       inputs, token boundary limits, and malformed responses in milliseconds.
    4. **Move real API checks out of unit tests:** Put any live-API smoke tests
       behind an explicit `@pytest.mark.integration` marker excluded from the
       default fast `pytest` run.
---

## Beginner

**Unit testing** verifies small, isolated pieces of code—like a text chunker, token counter, or prompt builder—without talking to databases, filesystems, or live LLM APIs. In Python, **`pytest`** is the standard testing framework because it uses plain `assert` statements, reusable **fixtures**, and concise parametrization.

**Analogy:** Think of testing a car's brake caliper on a workbench before bolting it onto the vehicle. You can verify clamping force and seal integrity in seconds without driving onto a highway.

```mermaid
flowchart LR
  Setup["Fixture sets up FakeLLM and sample data"] --> Act["Call function under test"]
  Act --> Assert["Assert return value or pytest.raises"]
  Assert --> Teardown["Fixture cleans up resources"]
```

### When to write unit tests
- **Pure domain logic:** Chunking, parsing, prompt formatting, cost calculation, and score normalization.
- **Error branches:** Verifying that invalid inputs or simulated upstream timeouts raise the expected domain exception.
- **Regression fixes:** Writing a failing test that reproduces a bug before fixing it so it never returns.

### When unit tests are not enough
- **SQL queries and migrations:** Unit tests with mocks cannot prove your PostgreSQL query syntax or index works; pair them with integration tests.
- **LLM output quality:** Deterministic unit tests verify code around the model, not model reasoning quality (which belongs in evals).

## Intermediate

Effective `pytest` suites stay **fast, deterministic, and isolated**. Key tools include `@pytest.fixture` (with `yield` for teardown), built-in fixtures like `tmp_path` and `monkeypatch`, `@pytest.mark.parametrize`, and `pytest.raises(..., match=...)`.

### Trade-offs and failure modes
- **Over-mocking (`unittest.mock.patch` everywhere):** Patching three private methods inside a module locks tests to internal structure; refactoring breaks tests even when behavior is identical. Prefer injecting a small `Protocol` fake.
- **Shared mutable fixtures:** A module-scoped fixture (`scope="module"`) that returns a mutable list or dict can leak state from test A into test B, causing order-dependent failures.
- **Hidden network/env dependencies:** Relying on `~/.aws` or `.env` makes tests pass on one laptop and fail in CI.

### Common pytest features

| Feature | Typical usage | Purpose |
| --- | --- | --- |
| `@pytest.fixture` | Reusable setup & `yield` teardown | Eliminates copy-pasted setup |
| `tmp_path` | Built-in `pathlib.Path` temp dir | Safe isolated file I/O per test |
| `monkeypatch` | `setenv`, `setattr` with auto-undo | Isolates env vars and globals |
| `@pytest.mark.parametrize` | Table-driven edge cases | Tests many inputs cleanly |
| `pytest.raises(Err, match=...)` | Exception assertions | Verifies error type and message |

### Common mistakes
- **Testing the mock instead of the code:** Asserting `mock.assert_called_once()` without checking the actual returned result or state change.
- **Using bare `pytest` assertions with vague messages:** Prefer `assert result == expected` (pytest rewrites AST to show rich diffs) rather than `assert len(result) > 0` when you know the exact expected value.
- **Forgetting `pytest-asyncio` (or `asyncio_mode`):** Writing `async def test_...` without an async test plugin causes pytest to skip or fail the coroutine.

## Worked Example

This example demonstrates a parametrized unit test, `pytest.raises`, and `monkeypatch.setenv` for a token-budget helper—running completely offline in milliseconds.

```python
import os
import pytest


def get_max_tokens() -> int:
    raw = os.environ.get("MAX_TOKENS", "512")
    value = int(raw)
    if value <= 0:
        raise ValueError("MAX_TOKENS must be positive")
    return value


def truncate_words(text: str, limit: int) -> str:
    if limit < 0:
        raise ValueError("limit cannot be negative")
    words = text.split()
    return " ".join(words[:limit])


@pytest.mark.parametrize(
    ("text", "limit", "expected"),
    [
        ("one two three", 2, "one two"),
        ("one two", 5, "one two"),
        ("", 3, ""),
        ("hello", 0, ""),
    ],
)
def test_truncate_words(text: str, limit: int, expected: str) -> None:
    assert truncate_words(text, limit) == expected


def test_truncate_words_rejects_negative_limit() -> None:
    with pytest.raises(ValueError, match="negative"):
        truncate_words("hello", -1)


def test_get_max_tokens_reads_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MAX_TOKENS", "1024")
    assert get_max_tokens() == 1024
```
