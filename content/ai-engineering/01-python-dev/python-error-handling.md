---
slug: python-error-handling
number: 114
title: Error Handling
track: ai-python-dev
summary: >-
  Structured exception hierarchies, context managers, and explicit failure
  boundaries in Python.
prerequisites: []
related:
  - oop-in-python
  - async-programming-python
  - retries
quiz:
  beginner:
    - question: Why should you avoid bare except clauses in Python?
      options:
        - >-
          They catch system-exiting exceptions like KeyboardInterrupt and
          SystemExit alongside real bugs
        - Bare except clauses are a SyntaxError in Python 3
        - They automatically retry the failed block three times
        - They suppress only TypeError and ValueError
      answer: 0
      explanation: >-
        A bare except: catches BaseException, which includes KeyboardInterrupt
        and SystemExit, making programs hard to stop and hiding unexpected bugs.
    - question: What is the purpose of raise NewError(...) from err?
      options:
        - It deletes the original traceback to save memory
        - >-
          It preserves the original exception as __cause__ while translating the
          error to a domain-level exception
        - It logs the error to stderr without stopping execution
        - It converts a checked exception into a warning
      answer: 1
      explanation: >-
        Explicit exception chaining (raise ... from err) keeps the root cause
        traceback intact while exposing a clean domain exception to callers.
    - question: What does a finally block guarantee?
      options:
        - It runs only if no exception was raised
        - It runs only when an exception is caught by an except block
        - >-
          It runs whether the try block succeeded, raised an exception, or
          returned early
        - It automatically rolls back database transactions
      answer: 2
      explanation: >-
        Code in finally always executes on exit from the try block, though
        context managers (with) are usually cleaner for resource cleanup.
  intermediate:
    - question: >-
        Why is logging an exception and returning None inside a low-level helper
        often an anti-pattern?
      options:
        - Python does not allow returning None from an except block
        - It forces the caller to use sys.exit(1)
        - Logging inside except blocks disables garbage collection
        - >-
          It hides the failure mode from callers, turning a network timeout into
          a confusing AttributeError downstream
      answer: 3
      explanation: >-
        Swallowing exceptions and returning None forces every caller to guess
        whether None meant "not found" or "upstream crashed," delaying failure
        detection.
    - question: >-
        When handling multiple concurrent failures from asyncio.TaskGroup, which
        syntax catches specific exception types cleanly?
      options:
        - except* ValueError as eg (Python 3.11+ exception groups)
        - except TaskGroupError as e
        - 'except BaseException[ValueError]'
        - try ... catch ValueError
      answer: 0
      explanation: >-
        Python 3.11 introduced except* to match and handle specific exception
        subtypes inside an ExceptionGroup raised by TaskGroup.
    - question: What happens when a context manager's __exit__ method returns True?
      options:
        - It re-raises the exception with a fresh traceback
        - It suppresses the exception that occurred inside the with block
        - It retries the with block once
        - It converts the exception into a RuntimeWarning
      answer: 1
      explanation: >-
        Returning a truthy value from __exit__ tells Python the exception has
        been handled and should not propagate; returning False or None lets it
        propagate normally.
scenario:
  prompt: >
    Your FastAPI service wraps an LLM SDK call in a helper:

    ```python

    def generate_summary(text: str) -> str:
        try:
            return client.complete(text)
        except Exception:
            return ""
    ```

    In production, when the LLM API key expires (`401`) or the request times
    out,

    users receive blank summaries with HTTP `200 OK`, and on-call engineers see

    zero alerts in logs.


    How would you redesign the error handling here?
  hints:
    - >-
      Separate transient errors from permanent configuration errors and avoid
      swallowing exceptions silently.
    - >-
      Think about preserving the root cause while translating SDK errors at the
      application boundary.
  answer: |
    1. **Define domain exceptions:** Create specific exceptions such as
       `UpstreamTimeoutError` (retryable / `504`) and `UpstreamAuthError`
       (non-retryable / `500` or `502`) inheriting from a base `LLMServiceError`.
    2. **Catch narrow exception types:** Catch only the SDK's specific timeout,
       rate-limit, and HTTP status errors—never broad `except Exception: return ""`.
    3. **Chain with `raise ... from err`:** Log structured context (model,
       request ID, status code) and re-raise a domain exception with `from err`
       so the original traceback is preserved.
    4. **Map at the HTTP boundary:** Let FastAPI exception handlers convert
       `LLMServiceError` subclasses into proper `5xx` status codes so monitoring
       alerts fire and clients do not cache empty `200 OK` responses.
---

## Beginner

**Error handling** in Python uses exceptions (`try` / `except` / `else` / `finally`) and context managers (`with`) to separate normal control flow from failure recovery. Good error handling catches only the failures you know how to handle, cleans up resources reliably, and lets unexpected bugs surface loudly.

**Analogy:** Think of electrical circuit breakers in a building. A kitchen outlet trips when a toaster shorts out, isolating the fault safely, rather than taping the breaker shut and letting the wiring silently overheat behind the wall.

```mermaid
flowchart TD
  Call["Call external LLM API"] --> Check{"Exception raised?"}
  Check -- "No" --> Else["Run else block and return result"]
  Check -- "Yes: TimeoutError" --> Translate["Wrap and raise UpstreamTimeoutError from err"]
  Check -- "Yes: KeyError bug" --> Propagate["Let unexpected bug propagate to error tracker"]
```

### When to catch an exception
- **At integration boundaries:** Translating a third-party HTTP or database error into a clear application-level exception with `raise ... from err`.
- **When recovery is real:** Falling back to a backup model on a `429` rate limit, or retrying a transient `TimeoutError`.
- **For resource cleanup:** Using `with` statements (or `contextlib.contextmanager`) so files, locks, and network connections always close.

### When not to catch an exception
- **When you have no recovery plan:** Catching `Exception` just to `pass` or `return None` hides bugs and corrupts downstream data.
- **Around huge code blocks:** Putting 80 lines inside one `try` block makes it impossible to tell which line actually failed.

## Intermediate

Python follows **EAFP** (Easier to Ask for Forgiveness than Permission) for many operations, but at service boundaries you need explicit **failure contracts**. Mixing up programmer bugs (`TypeError`, `KeyError`) with operational failures (`TimeoutError`, `ConnectionError`) makes production incidents much harder to triage.

### Trade-offs and failure modes
- **Broad `except Exception` masking bugs:** Returning a default value on any `Exception` turns a typo or `KeyError` into silent data corruption.
- **Losing tracebacks:** Raising a new exception inside `except` without `from err` (or `from None` when intentionally hiding internals) clutters or obscures the causal chain.
- **Leaking resources on error:** Opening a file or temporary directory without `with` leaks descriptors whenever an early exception occurs.

### Patterns and when to use them

| Pattern | Typical use case | Behavior |
| --- | --- | --- |
| `except SpecificError as err:` | Known operational failure | Handles or translates targeted error |
| `raise DomainError(...) from err` | Boundary translation | Preserves root cause in `__cause__` |
| `try ... else:` | Code that should only run on success | Avoids catching exceptions from post-processing |
| `contextlib.contextmanager` | Locks, temp files, DB sessions | Guarantees cleanup even on exception |

### Common mistakes
- **Using bare `except:`:** Catches `KeyboardInterrupt` and `SystemExit`, preventing clean shutdowns.
- **Logging and re-raising at every layer:** Logging `logger.exception()` in five stacked functions produces five duplicate stack traces for one error; log once at the boundary that handles it.
- **Using `assert` for runtime validation:** Assertions can be stripped when Python runs with `-O`; raise `ValueError` for user or API input checks.

## Worked Example

This example shows a clean domain exception hierarchy, narrow catching, explicit exception chaining (`from err`), and a `try / except / else` block that keeps post-processing out of the `try` scope.

```python
import httpx


class LLMError(Exception):
    """Base error for LLM client failures."""


class LLMTimeoutError(LLMError):
    """Raised when the upstream provider times out."""


class LLMAuthError(LLMError):
    """Raised when API credentials are rejected."""


def call_completion(client: httpx.Client, prompt: str) -> str:
    try:
        response = client.post(
            "https://api.example.com/v1/complete",
            json={"prompt": prompt},
            timeout=5.0,
        )
        response.raise_for_status()
    except httpx.TimeoutException as err:
        raise LLMTimeoutError("LLM request timed out after 5s") from err
    except httpx.HTTPStatusError as err:
        if err.response.status_code in (401, 403):
            raise LLMAuthError("Invalid or expired LLM API key") from err
        raise LLMError(f"Upstream HTTP {err.response.status_code}") from err
    else:
        return response.json()["text"]
```
