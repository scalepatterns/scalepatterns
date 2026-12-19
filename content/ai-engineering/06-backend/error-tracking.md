---
slug: error-tracking
number: 245
title: Error Tracking
track: ai-backend
summary: >-
  Capturing stack traces, request context, and release tags to triage production
  exceptions.
prerequisites:
  - logging
  - http-and-status-codes
related:
  - monitoring
  - python-error-handling
  - fastapi
quiz:
  beginner:
    - question: >-
        What is the main advantage of an error tracking tool (like Sentry) over
        searching raw text logs?
      options:
        - It automatically fixes syntax errors in Git
        - It replaces the need for unit tests
        - >-
          It groups identical stack traces into issues, attaches release and
          request context, and tracks regression spikes
        - It stores database backups
      answer: 2
      explanation: >-
        Error trackers fingerprint stack traces so 10,000 occurrences of the
        same bug appear as one grouped issue with frequency, affected users, and
        the exact release SHA that introduced it.
    - question: >-
        Why should you attach a `release` tag (e.g., Git commit SHA) to every
        captured error?
      options:
        - To encrypt the stack trace
        - To bypass CORS in browsers
        - To speed up Python imports
        - >-
          To immediately correlate a new error spike with the deployment that
          introduced it and know whether to roll back
      answer: 3
      explanation: >-
        Knowing that an exception started right after release `abc1234` lets
        on-call engineers identify the culprit commit or roll back in minutes.
    - question: >-
        Which types of errors should generally NOT trigger high-severity error
        tracking alerts?
      options:
        - >-
          Expected client validation/auth errors (`400`, `401`, `404`, `422`)
          caused by normal user input
        - Unhandled `KeyError` or `ZeroDivisionError` returning 500
        - Database connection pool exhaustion
        - Worker crashes during background jobs
      answer: 0
      explanation: >-
        Client `4xx` errors are normal traffic noise. Capturing every 404 or 422
        as an error event floods quotas and causes alert fatigue.
  intermediate:
    - question: >-
        In an AI backend, what is a critical privacy risk when error trackers
        capture local variables and HTTP request bodies by default?
      options:
        - Stack traces become too short
        - >-
          Prompts, PII, JWTs, or LLM provider API keys in locals/headers can be
          uploaded to third-party error tracking storage
        - Python stops raising exceptions
        - The database index becomes corrupted
      answer: 1
      explanation: >-
        Always configure `before_send` scrubbing and disable raw PII/header
        capture so authorization tokens, API keys, and sensitive user prompts
        are redacted before leaving your server.
    - question: >-
        Why should an API return a `request_id` (or `trace_id`) in `500`
        responses and tag the error tracker event with the same ID?
      options:
        - It lets the client bypass rate limits
        - It compresses the JSON response
        - >-
          Support and engineers can jump directly from a user's bug report to
          the exact stack trace and logs for that failed request
        - It retries the failed request automatically
      answer: 2
      explanation: >-
        A shared correlation ID links the user-facing error message, structured
        logs, distributed trace, and error-tracker event without exposing
        internal stack traces to the caller.
    - question: >-
        How do you prevent a noisy third-party outage from blowing through your
        error-tracking monthly event quota?
      options:
        - Delete all `try/except` blocks
        - Disable HTTPS
        - Return 200 OK for all exceptions
        - >-
          Configure sample rates or rate-limit/fingerprint known transient
          upstream errors while keeping 100% capture for unexpected internal
          500s
      answer: 3
      explanation: >-
        Sampling high-volume expected failures or grouping them under a clean
        custom fingerprint preserves visibility without exhausting event quotas
        during an upstream outage.
scenario:
  prompt: >
    After deploying a new version of your RAG API, users report occasional `500
    Internal Server Error` responses.

    You open your error tracker and find:

    - 45,000 events from `HTTPException(404)` and `422` validation errors
    drowning out real bugs.

    - A `500` event whose captured request body contains a user's
    `Authorization: Bearer ...` header and confidential medical prompt text.

    - No release version or `request_id` attached to events.


    List the exact configuration changes you would make to fix all three
    problems.
  hints:
    - Filter out expected 4xx HTTP errors before sending to the tracker.
    - >-
      Use a `before_send` hook (and `send_default_pii=False`) to scrub sensitive
      headers and prompt bodies, and set `release` + `request_id` tags.
  answer: >
    1. **Stop reporting `4xx` noise:** Configure the FastAPI/framework
    integration (or `before_send`) to ignore expected `4xx` client errors
    (`400`, `401`, `403`, `404`, `422`) and only capture unhandled exceptions
    and `5xx` faults.

    2. **Scrub PII and secrets:** Set `send_default_pii=False`, strip
    `Authorization` / `Cookie` / `x-api-key` headers, and redact prompt/text
    fields in a `before_send` hook before events leave the server.

    3. **Attach `release` and `request_id`:** Initialize the SDK with
    `release=os.environ["GIT_SHA"]` and `environment=...`, and bind `request_id`
    + `tenant_id` in middleware scope so every `500` response's `request_id`
    maps 1:1 to an error event.
---

## Beginner

**Error tracking** is the practice of automatically capturing unhandled exceptions in production—along with their **stack trace**, **request context** (route, `request_id`, `tenant_id`), and **release version**—and grouping them into actionable issues.

**Analogy:** If raw application logs are a dashcam recording every mile of a road trip, error tracking is the crash-report black box that saves the exact speed, steering angle, and software version at the moment an airbag deploys, and groups identical defects across the whole fleet.

```mermaid
flowchart TD
  Req["Request hits FastAPI"] --> Err["Unhandled Exception"]
  Err --> Scrub["before_send: Scrub PII + Secrets"]
  Scrub --> Tag["Attach release SHA + request_id"]
  Tag --> Tracker["Error Tracker: Group by Fingerprint"]
  Err --> Resp["Return 500 + request_id to Client"]
```

### When error tracking matters most
- **Silent 500s and edge-case bugs:** Catching `KeyError`, `TypeError`, or malformed LLM JSON crashes that unit tests missed.
- **Release verification:** Spotting new exceptions within minutes of a deployment so you can roll back immediately.

### Error tracking vs logging vs metrics
- **Metrics** tell you *how many* `500`s are happening.
- **Error tracking** tells you *which exact line of code* crashed and *which release* broke it.
- **Logs** show the surrounding sequence of events leading up to the crash.

## Intermediate

Effective error tracking balances **rich debugging context** against **signal-to-noise ratio** and **data privacy**. Sending every exception unfiltered creates alert fatigue and leaks sensitive customer data.

### Trade-offs and failure modes
- **PII and secret leakage:** Python stack frames and HTTP integrations often capture local variables and request payloads. In an AI backend, that can include user prompts, PII, `Authorization` headers, or LLM API keys. Always scrub in `before_send`.
- **Alert fatigue from `4xx` errors:** Treating `404 Not Found` or `422 Unprocessable Content` as tracked errors buries genuine `500` bugs and burns event quotas.
- **Blocking the event loop:** Error-reporting SDKs should buffer and ship events asynchronously in a background thread/queue; never block an HTTP response waiting on an external error-tracker API.
- **Swallowed exceptions:** Catching `except Exception: return {"error": "failed"}` without calling `capture_exception(exc)` or `logger.exception(...)` makes production bugs completely invisible.

### Key error tracking configuration knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `release` | Git SHA or semver tag | Links new issues to exact deployments |
| `send_default_pii` | `False` | Prevents automatic capture of headers/IPs/user payloads |
| `before_send` hook | Scrub secrets + drop `4xx` | Redacts prompts/keys and filters expected client errors |
| `sample_rate` | `1.0` for `5xx`, lower for noisy transients | Protects quota during upstream storms |

### Common mistakes
- **Returning tracebacks to users:** Never include Python tracebacks in HTTP `500` JSON responses; return a `request_id` and look up the traceback in your error tracker.
- **Missing environment separation:** Tagging `dev`, `staging`, and `prod` identically causes local developer crashes to page on-call engineers.

## Worked Example

This FastAPI middleware + Sentry-style SDK pattern attaches a `request_id` and `release`, scrubs sensitive fields before transmission, and ensures unexpected `500`s are captured without leaking tracebacks to clients.

```python
import os
import uuid
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


def scrub_event(event: dict, hint: dict) -> dict | None:
    # 1. Drop expected 4xx client errors if accidentally forwarded
    status_code = event.get("tags", {}).get("http.status_code")
    if status_code and int(status_code) < 500:
        return None

    # 2. Scrub sensitive headers and prompt payloads
    req = event.get("request", {})
    headers = req.get("headers", {})
    for sensitive in ("authorization", "x-api-key", "cookie"):
        if sensitive in headers:
            headers[sensitive] = "[REDACTED]"
    if isinstance(req.get("data"), dict) and "prompt" in req["data"]:
        req["data"]["prompt"] = "[REDACTED]"
    return event


# Example SDK init (e.g., sentry_sdk.init):
# sentry_sdk.init(
#     dsn=os.environ.get("SENTRY_DSN"),
#     release=os.environ.get("GIT_SHA", "dev"),
#     environment=os.environ.get("APP_ENV", "local"),
#     send_default_pii=False,
#     before_send=scrub_event,
# )

app = FastAPI()


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    request.state.request_id = request_id
    try:
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response
    except Exception:
        # SDK captures the exception with request_id scope; client gets a safe envelope
        return JSONResponse(
            status_code=500,
            headers={"X-Request-ID": request_id},
            content={
                "error": {
                    "code": "internal_error",
                    "message": "An unexpected error occurred.",
                    "request_id": request_id,
                }
            },
        )
```
