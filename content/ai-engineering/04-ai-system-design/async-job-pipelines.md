---
slug: async-job-pipelines
number: 179
title: Async Job Pipelines
track: ai-system-design
summary: >-
  Offloading slow multi-step AI workflows to background queues with status
  polling or webhooks.
prerequisites:
  - message-queues
  - background-jobs
related:
  - idempotency
  - dead-letter-queues
  - batch-inference
quiz:
  beginner:
    - question: >-
        When should an AI workflow move from a synchronous HTTP request to an
        async job pipeline?
      options:
        - >-
          When the task takes 10–120+ seconds (such as document ingestion, deep
          research, or multi-step agent runs)
        - When the response finishes in under 50 ms
        - When the client only needs a static CSS file
        - Whenever you want to disable all error handling
      answer: 0
      explanation: >-
        Long-running AI workflows risk HTTP gateway/browser timeouts and tie up
        web worker connections; returning a 202 Accepted job ID and running work
        in a background queue avoids those failures.
    - question: >-
        Which HTTP status code best represents that an async AI job has been
        queued for processing?
      options:
        - HTTP 404 Not Found
        - HTTP 202 Accepted
        - HTTP 304 Not Modified
        - HTTP 502 Bad Gateway
      answer: 1
      explanation: >-
        HTTP 202 Accepted tells the client the request was validated and
        accepted for asynchronous processing, usually paired with a job ID and
        status endpoint.
    - question: >-
        How does a client typically learn that a background AI job has
        completed?
      options:
        - Re-uploading the input file every second
        - Sending ICMP ping packets to the database
        - >-
          Polling a status endpoint, receiving a webhook callback, or listening
          on SSE/WebSockets
        - Refreshing DNS records
      answer: 2
      explanation: >-
        Clients either poll `GET /jobs/{id}`, receive a server-to-server
        webhook, or subscribe to a real-time notification channel when the
        worker marks the job complete.
  intermediate:
    - question: >-
        Why should every step in an async AI pipeline be designed for
        idempotency?
      options:
        - Idempotency reduces LLM token prices by 50%
        - Idempotency eliminates the need for a database
        - >-
          Queues automatically delete non-idempotent messages before running
          them
        - >-
          Message queues provide at-least-once delivery, so workers can crash
          and re-execute the same job or step
      answer: 3
      explanation: >-
        With at-least-once queue semantics, a worker crash or visibility timeout
        expiry causes redelivery; idempotency keys and checkpointed step state
        prevent duplicate LLM calls, duplicate DB writes, or double billing.
    - question: >-
        What is the purpose of a Dead Letter Queue (DLQ) in an async AI
        pipeline?
      options:
        - >-
          To isolate poison-pill jobs that repeatedly fail after max retries so
          they do not block healthy jobs
        - To speed up GPU matrix multiplication
        - To store user passwords in plaintext
        - To replace the primary database
      answer: 0
      explanation: >-
        A malformed PDF or permanently failing prompt will fail every retry;
        moving it to a DLQ after N attempts protects queue throughput and lets
        engineers inspect or replay it later.
    - question: >-
        Why should you store large document payloads in object storage (like S3)
        and pass only a reference URI in the queue message?
      options:
        - Object storage automatically runs OCR on every file
        - >-
          Message brokers have small payload limits and degrade in throughput
          when carrying megabytes of raw text or PDFs
        - Queue brokers cannot serialize JSON strings
        - S3 URIs bypass authentication checks
      answer: 1
      explanation: >-
        Queues (SQS, Redis, RabbitMQ) are built for small metadata messages;
        passing an S3 key keeps broker memory/bandwidth lean and avoids message
        size limit errors.
scenario:
  prompt: |
    Your contract-analysis feature accepts 50-page PDFs over a synchronous
    `POST /analyze` endpoint. The pipeline parses the PDF, chunks and embeds
    text, runs 6 LLM extraction calls, and writes a report—taking 35–75 seconds.
    In production, Nginx times out at 60 seconds with `504 Gateway Timeout`,
    users click "Analyze" three times in frustration, and worker memory spikes.
    Redesign this flow as a resilient async job pipeline.
  hints:
    - >-
      Decouple upload/submission from processing using `202 Accepted` + a job
      ID.
    - >-
      Protect against duplicate submissions (idempotency) and transient LLM
      429s/timeouts inside workers.
  answer: >
    1. **Immediate submission (`202 Accepted`):** Upload the PDF directly to S3
    via a presigned URL, create a `jobs` row (`status=queued`) with a
    client-provided `Idempotency-Key`, enqueue `{job_id, s3_key}`, and return
    `202 Accepted` with `job_id` in under 100 ms.

    2. **Checkpointed background workers:** Workers pull jobs from the queue,
    update progress (`parsing` -> `extracting` -> `completed`), and checkpoint
    intermediate LLM outputs per section so a retry after a crash resumes rather
    than redoing all 6 calls.

    3. **Resilience & isolation:** Configure visibility timeouts longer than
    worst-case step time, apply exponential backoff on LLM 429s, and route jobs
    failing after 3–5 attempts to a DLQ with an alert.

    4. **Client updates:** Expose `GET /jobs/{id}` for polling (or push
    completion via SSE/webhook) so the UI shows live stage progress and prevents
    duplicate clicks.
---

## Beginner

An **async job pipeline** decouples receiving a request from executing slow AI work. Instead of holding an HTTP connection open while documents are parsed, embedded, and processed by multiple LLM calls, the API immediately enqueues a job, returns a job ID, and lets background workers complete the pipeline.

**Analogy:** Ordering custom framing at a print shop works asynchronously: you drop off the poster, get a claim ticket (`202 Accepted`), and come back or get a text when it is ready—rather than standing at the register for 45 minutes while they build the frame.

```mermaid
flowchart LR
  Client["Client"] -- "1. POST /jobs" --> API["API Server"]
  API -- "2. Save job + enqueue" --> Queue["Message Queue"]
  API -- "3. 202 Accepted (job_id)" --> Client
  Queue -- "4. Pull job" --> Worker["AI Worker Pool"]
  Worker -- "5. Update state" --> DB["Job Store + S3"]
  Client -- "6. Poll or Webhook" --> API
```

### When to use async job pipelines
- **Multi-second to multi-minute tasks:** Document ingestion, bulk classification, deep research agents, or report generation exceeding 5–10 seconds.
- **Burst absorption:** When spikes of user uploads would otherwise overwhelm GPU or provider rate limits.

### When not to use them
- **Interactive streaming chat:** Users expecting token-by-token responses in under 1 second need synchronous streaming (SSE/WebSockets), not a polling queue.

## Intermediate

Async pipelines eliminate HTTP gateway timeouts and smooth traffic spikes, but introduce **distributed state management**, **at-least-once delivery**, and **backpressure** concerns.

### Trade-offs and failure modes
- **Duplicate execution:** Queue brokers redeliver messages if a worker crashes or exceeds its visibility timeout. Without idempotency keys and step-level checkpoints, a job can re-run expensive LLM calls twice.
- **Poison-pill loops:** A corrupt file or context-overflow input that crashes a worker will be retried endlessly unless capped and moved to a Dead Letter Queue (DLQ).
- **Queue depth & staleness:** If workers are slower than arrivals, queue wait time grows unboundedly; stale jobs may finish long after the user gave up unless TTLs or priority lanes are enforced.
- **Heavy payloads in the broker:** Stuffing raw PDFs or 500 KB prompts into queue messages hits broker size limits; store blobs in object storage and pass references.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Visibility timeout | `2x–3x` expected step duration | Prevents premature redelivery during slow LLM calls |
| Max delivery attempts | `3–5` | Moves broken jobs to DLQ before wasting infinite compute |
| Worker concurrency | Tuned to provider TPM/RPM | Avoids self-inflicted 429 storms |
| Job TTL / retention | `24 h–30 d` | Bounds database and object storage growth |

### Common mistakes
- **Retrying the entire 10-step workflow on step 9 failure:** Checkpoint intermediate outputs in DB/S3 so retries resume from the failed stage.
- **No client-side deduplication:** Without an idempotency key on `POST /jobs`, double-clicks launch duplicate paid pipelines.
- **Polling every 100 ms:** Tight client polling creates unnecessary API/DB load; use exponential poll intervals (e.g., 1 s -> 2 s -> 5 s) or webhooks/SSE.
