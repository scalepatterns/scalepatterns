---
slug: http-and-status-codes
number: 239
title: HTTP and Status Codes
track: ai-backend
summary: >-
  Semantics of 2xx, 4xx, and 5xx responses for clear API contracts and retry
  behavior.
prerequisites:
  - rest-apis
related:
  - rest-api-design
  - retries
  - error-tracking
quiz:
  beginner:
    - question: >-
        Which status code range indicates that the client sent an invalid,
        unauthorized, or missing-resource request?
      options:
        - 2xx
        - 3xx
        - 4xx
        - 5xx
      answer: 2
      explanation: >-
        4xx codes signal client-side issues (such as 400 Bad Request, 401
        Unauthorized, 404 Not Found, or 429 Too Many Requests). Fixing the
        request or waiting for rate limits is required rather than blind retries.
    - question: >-
        What is the difference between 401 Unauthorized and 403 Forbidden?
      options:
        - >-
          401 means missing or invalid authentication credentials; 403 means the
          caller is authenticated but lacks permission for the action
        - 401 is for GET requests and 403 is for POST requests
        - 401 is a server crash and 403 is a client timeout
        - They are identical aliases in HTTP/1.1
      answer: 0
      explanation: >-
        401 asks the client to authenticate (e.g., missing or expired JWT/API
        key), whereas 403 means identity is known but authorization policy
        denies access.
    - question: >-
        When a REST API successfully deletes a resource and has no response body
        to return, which status code is most idiomatic?
      options:
        - 200 OK with an empty string
        - 204 No Content
        - 404 Not Found
        - 500 Internal Server Error
      answer: 1
      explanation: >-
        204 No Content indicates success with no message body, making it the
        standard response for DELETE and idempotent state updates that return no
        payload.
  intermediate:
    - question: >-
        Your AI API gateway calls an upstream LLM provider and receives a
        malformed response or connection drop. Which status code should your
        gateway return to the client?
      options:
        - 400 Bad Request
        - 404 Not Found
        - 502 Bad Gateway
        - 204 No Content
      answer: 2
      explanation: >-
        502 Bad Gateway indicates that your server (acting as a gateway/proxy)
        received an invalid or broken response from an upstream dependency,
        whereas 504 Gateway Timeout indicates an upstream timeout.
    - question: >-
        Which pair of status codes should a well-behaved client retry with
        exponential backoff?
      options:
        - 400 Bad Request and 422 Unprocessable Content
        - 401 Unauthorized and 403 Forbidden
        - 429 Too Many Requests and 503 Service Unavailable
        - 404 Not Found and 409 Conflict
      answer: 2
      explanation: >-
        429 (rate limited, ideally respecting Retry-After) and 503 (temporary
        overload) are transient conditions. Retrying 400/422/401/403/404 wastes
        capacity because the request will fail identically.
    - question: >-
        Why does returning 429 Too Many Requests with a `Retry-After` header
        improve system stability compared to returning 500?
      options:
        - 429 bypasses TLS encryption
        - >-
          Clients and SDKs recognize 429 + Retry-After as explicit backpressure
          and pause before retrying, rather than treating it as an unexpected
          crash
        - 500 is blocked by all browsers
        - 429 automatically increases the client's quota
      answer: 1
      explanation: >-
        429 + Retry-After communicates exact backpressure timing to callers,
        preventing synchronized retry storms while keeping 5xx error alerts
        focused on real server faults.
scenario:
  prompt: |
    An AI SaaS backend uses `500 Internal Server Error` for everything that goes wrong:
    - Invalid JSON body from the user
    - Upstream OpenAI API returning `429 Too Many Requests`
    - Missing document ID in PostgreSQL
    - Expired user JWT

    As a result, on-call alerts fire constantly for user typos, and client SDKs retry invalid requests.
    Map each of the four cases to the right HTTP status code and explain how alerting and client retries change.
  hints:
    - Separate client mistakes (4xx) from upstream dependency throttling/failures (429/502/503/504).
    - Think about which status codes trigger 5xx SLO burn-rate alerts.
  answer: |
    **Correct status code mapping:**
    1. **Invalid JSON body:** `400 Bad Request` (or `422 Unprocessable Content` for schema validation errors). Clients must fix the payload; do not retry.
    2. **Upstream LLM `429`:** Return `429 Too Many Requests` (with `Retry-After` if available) or `503 Service Unavailable` if shedding load internally. Clients back off and retry.
    3. **Missing document ID:** `404 Not Found`. Clients should not retry.
    4. **Expired user JWT:** `401 Unauthorized`. Clients should refresh their token and retry once.

    **Operational impact:**
    5xx SLO alerts now reflect genuine server bugs and outages rather than user typos, while SDKs only retry transient `429`/`503` responses instead of hammering the API with invalid `400`/`404` requests.
---

## Beginner

Every **HTTP response** starts with a three-digit **status code** that tells the client—and every proxy, load balancer, and monitoring tool in between—what happened without needing to parse the JSON body. Status codes are grouped by their first digit: `2xx` for success, `3xx` for redirection/caching, `4xx` for client errors, and `5xx` for server errors.

**Analogy:** Status codes are like traffic signals at a toll booth. Green (`2xx`) means proceed; a detour sign (`3xx`) points elsewhere; a "wrong lane / missing ticket" sign (`4xx`) means the driver must fix something; and a "bridge closed for maintenance" sign (`5xx`) means the road itself has a problem.

```mermaid
flowchart TD
  Resp["HTTP Response Status"] --> C2["2xx Success: 200, 201, 202, 204"]
  Resp --> C4["4xx Client Error: 400, 401, 403, 404, 422, 429"]
  Resp --> C5["5xx Server Error: 500, 502, 503, 504"]
  C4 -- "429 only" --> Retry["Client backs off + retries"]
  C4 -- "Other 4xx" --> Fix["Client fixes request"]
  C5 -- "502, 503, 504" --> Retry
```

### When to use key 2xx codes
- **`200 OK`:** Standard synchronous read, update, or inference response with a body.
- **`201 Created`:** New resource created (include a `Location` header when applicable).
- **`202 Accepted`:** Request accepted for asynchronous background processing.
- **`204 No Content`:** Action succeeded with no response body (typical for `DELETE`).

### When to use 4xx vs 5xx
- **`4xx`:** The caller sent bad syntax (`400`), invalid schema (`422`), missing auth (`401`), forbidden access (`403`), unknown ID (`404`), state conflict (`409`), or exceeded rate limits (`429`).
- **`5xx`:** Your server crashed (`500`), got a bad upstream response (`502`), is overloaded (`503`), or timed out waiting on an upstream (`504`).

## Intermediate

HTTP status codes drive **automated infrastructure behavior**: load balancers eject instances returning `5xx`, SLO dashboards count `5xx` against error budgets, and SDKs decide whether to retry based on the status code.

### Trade-offs and failure modes
- **Misclassifying `4xx` as `500`:** Unhandled validation or auth exceptions returning `500` pollute error-rate alerts and cause clients to retry requests that can never succeed.
- **Leaking internal details in `5xx` bodies:** Returning raw Python tracebacks or SQL errors in `500` responses exposes schema and library versions to attackers. Log the full traceback server-side with a `request_id` and return a generic error envelope.
- **Ambiguous `401` vs `403`:** Returning `403` when a token is expired prevents client auth interceptors from triggering a token refresh flow.

### Status code quick reference

| Code | Meaning | Retryable | Common AI backend trigger |
| --- | --- | --- | --- |
| `400` / `422` | Malformed / invalid payload | No | Prompt exceeds max length or missing `model` field |
| `401` / `403` | Unauthenticated / forbidden | Only after re-auth (`401`) | Invalid API key or tenant lacks access to document |
| `409` | Conflict | Conditional | Duplicate idempotency key in flight or version mismatch |
| `413` | Content Too Large | No | Uploaded PDF exceeds size limit |
| `429` | Too Many Requests | Yes (honor `Retry-After`) | Tenant RPM/TPM quota exceeded |
| `502` / `504` | Upstream error / timeout | Yes (with backoff) | Upstream LLM provider dropped connection or timed out |
| `503` | Service Unavailable | Yes (with backoff) | Worker pool saturated or dependency down |

### Common mistakes
- **Using `404` for everything:** Distinguish `404` (resource does not exist) from `403` (exists, but you lack permission—unless intentionally hiding existence for security).
- **Forgetting `Retry-After` on `429` and `503`:** Without `Retry-After`, clients guess when to retry and often hammer the server immediately.

## Worked Example

A consistent JSON error envelope paired with accurate HTTP status codes lets both humans and automated SDKs handle failures cleanly.

```python
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.responses import JSONResponse
import httpx

app = FastAPI()


@app.post("/v1/completions")
async def create_completion(request: Request):
    try:
        # Simulated upstream LLM call
        raise httpx.ReadTimeout("Upstream timed out")
    except httpx.TimeoutException:
        # 504 signals the upstream dependency timed out, not a client bug
        return JSONResponse(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            content={
                "error": {
                    "code": "upstream_timeout",
                    "message": "Model provider timed out. Please retry.",
                    "request_id": request.headers.get("x-request-id", "unknown"),
                }
            },
        )
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 429:
            retry_after = exc.response.headers.get("retry-after", "5")
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={"Retry-After": retry_after},
                content={
                    "error": {
                        "code": "rate_limited",
                        "message": "Rate limit exceeded. Retry after delay.",
                    }
                },
            )
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Upstream error")
```
