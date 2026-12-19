---
slug: rest-apis
number: 237
title: REST APIs
track: ai-backend
summary: >-
  Resource-oriented HTTP interfaces using standard methods, status codes, and
  stateless requests.
prerequisites: []
related:
  - http-and-status-codes
  - rest-api-design
  - fastapi
quiz:
  beginner:
    - question: What does it mean for a REST API to be stateless?
      options:
        - The server never uses a database to persist data
        - Clients cannot send authentication headers with requests
        - >-
          Each HTTP request contains all information needed to understand and
          process it without relying on server-side session memory
        - Every response must return HTTP 200 OK
      answer: 2
      explanation: >-
        Statelessness means the server does not store client session state in
        local memory between requests. Every request carries its own credentials
        and parameters, making horizontal scaling straightforward.
    - question: Which HTTP method is both safe and idempotent for reading a resource?
      options:
        - POST
        - PATCH
        - DELETE
        - GET
      answer: 3
      explanation: >-
        GET retrieves a resource representation without modifying server state
        (safe) and produces the same effect whether called once or multiple
        times (idempotent).
    - question: >-
        In a resource-oriented REST API, how should you model creating a new
        document ingestion job?
      options:
        - POST /v1/ingestion-jobs with a JSON body
        - GET /createIngestionJob?doc_id=42
        - DELETE /v1/ingestion-jobs/new
        - HEAD /v1/ingestion-jobs
      answer: 0
      explanation: >-
        REST models nouns as resources (/v1/ingestion-jobs) and uses HTTP
        methods as verbs. POST creates a new resource or triggers a new job
        submission.
  intermediate:
    - question: Why is PUT considered idempotent while POST is generally not idempotent?
      options:
        - PUT encrypts the payload automatically while POST sends plaintext
        - >-
          PUT replaces the target resource at a known URI so repeating the exact
          request leaves the same final state, whereas POST typically creates a
          new resource each time
        - POST cannot return JSON responses
        - PUT is only allowed for read-only queries
      answer: 1
      explanation: >-
        Replacing /v1/prompts/welcome with the same PUT body produces the same
        stored resource regardless of how many times it is sent, whereas
        repeating POST /v1/prompts without an idempotency key creates
        duplicates.
    - question: >-
        An AI backend endpoint triggers a 45-second document embedding pipeline.
        Which REST pattern avoids HTTP gateway timeouts?
      options:
        - Keep the TCP connection open with no bytes sent for 45 seconds
        - Return 200 OK before validating the request payload
        - >-
          Return 202 Accepted with a job resource URL (e.g., Location header)
          that the client can poll
        - Switch the endpoint to GET so proxies cache the job
      answer: 2
      explanation: >-
        Returning 202 Accepted with a job ID and status endpoint lets the client
        poll GET /v1/jobs/{id} or subscribe to webhooks without hitting
        30-second load balancer timeouts.
    - question: >-
        What is the key architectural difference between RPC-style endpoints
        (like /doSearch) and RESTful resource endpoints?
      options:
        - RPC endpoints cannot use HTTPS
        - RPC does not support authentication headers
        - REST requires XML payloads instead of JSON
        - >-
          REST leverages uniform HTTP methods, status codes, and cacheable
          resource URIs, whereas RPC encodes actions in custom method names
      answer: 3
      explanation: >-
        REST uses HTTP's built-in semantics (GET, POST, PUT, DELETE, ETag,
        status codes) uniformly across resources, allowing proxies, CDNs, and
        standard HTTP clients to reason about caching and retries.
scenario:
  prompt: >
    A teammate proposes the following API for your team's new RAG knowledge base
    service:

    - `GET /api/deleteDocument?id=123`

    - `POST /api/getChunks`

    - `POST /api/updateDocumentName`

    - Every endpoint returns `200 OK` with `{"ok": false, "error": "..."}` on
    failure.


    Explain three concrete problems with this design and rewrite the four
    operations as clean RESTful endpoints.
  hints:
    - >-
      Check how web crawlers, browser prefetchers, and HTTP caches treat GET
      requests.
    - >-
      Consider what happens when a client or proxy retries a failed request
      based on HTTP status codes.
  answer: >
    **Problems with the proposed design:**

    1. **Unsafe `GET` for deletion:** `GET` must be safe (read-only). Link
    prefetchers, crawlers, or browser history reloads hitting `GET
    /api/deleteDocument?id=123` will accidentally delete data.

    2. **Uncacheable `POST` for reads:** Using `POST /api/getChunks` prevents
    HTTP caches and CDNs from caching read responses and breaks standard HTTP
    tooling.

    3. **`200 OK` for all errors:** Returning `200 OK` with `{"ok": false}`
    hides failures from API gateways, monitoring dashboards, and client retry
    logic that inspect `4xx`/`5xx` status codes.


    **RESTful rewrite:**

    - `DELETE /v1/documents/123` -> returns `204 No Content` (or `404 Not
    Found`)

    - `GET /v1/documents/123/chunks` -> returns `200 OK` with paginated chunks

    - `PATCH /v1/documents/123` with `{"name": "..."}` -> returns `200 OK` with
    updated document

    - Return proper `4xx`/`5xx` status codes (`400`/`422` for validation, `404`
    for missing resource, `500`/`503` for server errors).
---

## Beginner

A **REST API** (Representational State Transfer) is a style of HTTP API built around **resources** (nouns like `/documents` or `/conversations`) manipulated with standard **HTTP methods** (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) and **status codes**. Each request is **stateless**: the server does not rely on in-memory session state from previous calls, so any backend instance can handle any request.

**Analogy:** Think of a library counter where every book has a shelf address (URI). You ask to inspect a book (`GET`), submit a new book (`POST`), replace an edition (`PUT`), or remove it (`DELETE`), and the librarian gives a standard slip (`200 OK`, `404 Not Found`) without needing to remember your last visit.

```mermaid
flowchart LR
  Client["Client App"] -- "POST /v1/documents" --> API["REST API Server"]
  API -- "201 Created + JSON" --> Client
  Client -- "GET /v1/documents/42" --> API
  API -- "200 OK + JSON" --> Client
```

### When REST fits well
- **CRUD and resource workflows:** Managing users, documents, prompts, evaluation runs, and API keys over standard HTTP.
- **Public or cross-team APIs:** Any language, browser, or `curl` client understands HTTP methods, headers, and JSON natively.

### When to look beyond pure REST
- **Token-by-token LLM streaming:** Use **Server-Sent Events (SSE)** over an HTTP response or **WebSockets** for bidirectional audio/chat.
- **High-throughput internal RPC:** Internal microservice meshes often use **gRPC** with Protocol Buffers for strict binary contracts.

## Intermediate

REST's power comes from HTTP's **uniform interface**. Because `GET` is defined as safe and idempotent, intermediate proxies, CDNs, and HTTP client libraries know they can cache or retry `GET` requests automatically. Conversely, `POST` is neither safe nor idempotent, so proxies will not cache it and clients must not blindly retry it without an idempotency key.

### Trade-offs and failure modes
- **Over-fetching and under-fetching:** Fixed resource endpoints can return too many fields or require multiple round-trips (`GET /threads/1` then `GET /threads/1/messages`). Field selection or composite read endpoints mitigate this without abandoning REST.
- **Chatty sync calls for slow AI work:** Holding an HTTP request open while an LLM or embedding pipeline runs for 60 seconds hits proxy timeouts (`504 Gateway Timeout`). Return `202 Accepted` with a status resource URI instead.
- **Swallowing errors in `200 OK`:** Returning `200 OK` with an error payload breaks HTTP observability, client error handlers, and load balancer health metrics.

### Common HTTP method properties

| Method | Typical action | Safe | Idempotent | Typical success status |
| --- | --- | --- | --- | --- |
| `GET` | Read a resource or collection | Yes | Yes | `200 OK` |
| `POST` | Create a resource or start a job | No | No | `201 Created` / `202 Accepted` |
| `PUT` | Replace an entire resource | No | Yes | `200 OK` / `204 No Content` |
| `PATCH` | Partially update a resource | No | Depends | `200 OK` |
| `DELETE` | Remove a resource | No | Yes | `204 No Content` |

### Common mistakes
- **Verbs in URLs:** Writing `/v1/createPrompt` or `/v1/getUserById` duplicates the HTTP method and fragments caching.
- **Ignoring `Content-Type` and `Accept`:** Always declare `application/json` (or `text/event-stream` for SSE) so proxies and clients parse responses predictably.
- **Unversioned breaking changes:** Prefixing routes with `/v1/` gives you a clean migration path when response shapes must change.

## Worked Example

Here is a complete request/response lifecycle for submitting and checking an asynchronous document indexing job in an AI knowledge-base REST API.

```http
POST /v1/documents HTTP/1.1
Host: api.example.com
Authorization: Bearer sk_live_...
Content-Type: application/json
Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d

{
  "title": "Q4 Architecture RFC",
  "s3_key": "uploads/tenant-7/rfc-q4.pdf"
}
```

Because chunking and embedding take several seconds, the API immediately persists the job record and returns `202 Accepted` with a `Location` header pointing to the status resource:

```http
HTTP/1.1 202 Accepted
Content-Type: application/json
Location: /v1/documents/doc_8f3a12

{
  "id": "doc_8f3a12",
  "status": "queued",
  "created_at": "2026-01-15T10:30:00Z"
}
```

The client polls `GET /v1/documents/doc_8f3a12` until `"status"` transitions from `"queued"` to `"ready"`, or deletes it later with `DELETE /v1/documents/doc_8f3a12` (`204 No Content`).
