---
slug: background-jobs
number: 244
title: Background Jobs
track: ai-backend
summary: >-
  Running long-running ingestion, embedding, and batch tasks outside HTTP
  request handlers.
prerequisites:
  - fastapi
related:
  - message-queues
  - async-job-pipelines
  - retries
quiz:
  beginner:
    - question: >-
        Why should a 30-second PDF parsing and embedding pipeline run as a
        background job instead of inside an HTTP POST handler?
      options:
        - >-
          Running slow work in the HTTP handler ties up API workers and risks
          client/gateway timeouts (504)
        - HTTP POST requests cannot carry file metadata
        - Background jobs skip database writes
        - Python cannot run embeddings inside an HTTP server
      answer: 0
      explanation: >-
        Offloading slow work to a worker queue lets the API return `202
        Accepted` in milliseconds while dedicated workers process heavy tasks
        asynchronously.
    - question: >-
        What is the main risk of using FastAPI's in-process `BackgroundTasks`
        for critical document ingestion?
      options:
        - '`BackgroundTasks` requires a paid license'
        - >-
          Tasks live only in the API process's memory—if the pod restarts or
          crashes, queued tasks are permanently lost
        - '`BackgroundTasks` blocks the client from receiving the HTTP response'
        - '`BackgroundTasks` cannot call async functions'
      answer: 1
      explanation: >-
        FastAPI's `BackgroundTasks` runs after sending the response in the same
        process. Use it only for best-effort lightweight side effects; use a
        durable queue (Redis, Postgres, SQS) for critical jobs.
    - question: >-
        What happens to a failing job after it exhausts all configured retry
        attempts?
      options:
        - It blocks all other jobs in the queue forever
        - It is automatically converted into a GET request
        - >-
          It is moved to a Dead-Letter Queue (DLQ) for inspection, alerting, and
          replay
        - The worker process deletes the entire queue
      answer: 2
      explanation: >-
        Moving poison-pill jobs to a DLQ after N retries prevents a single bad
        input from clogging the worker pool indefinitely.
  intermediate:
    - question: >-
        Why must background job handlers be idempotent even when your queue
        guarantees "at-least-once" delivery?
      options:
        - At-least-once queues never retry failed jobs
        - Queues deliver every job in reverse order
        - Idempotent jobs run without CPU
        - >-
          A worker can crash after completing side effects (like inserting
          chunks) but before acknowledging the message, causing the queue to
          deliver the job a second time
      answer: 3
      explanation: >-
        At-least-once delivery means duplicates can happen on worker crashes or
        visibility-timeout expirations. Idempotency keys or `ON CONFLICT`
        upserts prevent duplicate embeddings or double charges.
    - question: >-
        A worker takes 12 minutes to embed a huge book, but the queue's
        visibility timeout is 5 minutes. What goes wrong?
      options:
        - >-
          After 5 minutes the queue assumes the worker died and hands the same
          job to a second worker, causing duplicate concurrent processing
        - The queue deletes the book from S3
        - The worker speeds up automatically
        - HTTP clients receive a 201 Created response
      answer: 0
      explanation: >-
        Set visibility timeout longer than worst-case task duration, extend it
        periodically via worker heartbeats, or split huge documents into smaller
        per-page/per-chunk jobs.
    - question: >-
        How does isolating a "fast queue" (welcome emails, notifications) from a
        "slow queue" (batch PDF OCR/embedding) protect user experience?
      options:
        - It eliminates the need for retries
        - >-
          A backlog of 10,000 slow embedding jobs will not starve
          latency-sensitive tasks
        - It merges both workloads into one thread
        - It disables dead-letter queues
      answer: 1
      explanation: >-
        Separate queues and worker pools prevent head-of-line blocking when a
        tenant uploads a huge batch of files.
scenario:
  prompt: >
    Your AI app uses FastAPI's `BackgroundTasks` to parse uploaded PDFs,
    generate embeddings, and write them to `pgvector`.

    During a busy afternoon, two things happen:

    1. A rolling deployment restarts the API pods, and 40 uploaded documents
    stay stuck in `"processing"` forever.

    2. One malformed 800-page PDF causes OOM kills on the API container, taking
    down `/v1/chat` for all users.


    Redesign this architecture using durable background jobs.
  hints:
    - >-
      Separate the API server from worker processes so OOMs do not crash
      `/v1/chat`.
    - >-
      Replace in-memory `BackgroundTasks` with a durable queue, retries, and a
      DLQ.
  answer: >
    1. **Move to a durable external queue + separate worker pool:** On `POST
    /v1/documents`, persist the document row (`status="queued"`) in Postgres,
    enqueue a job ID to a durable broker (e.g., Redis/ARQ, Celery, SQS, or a
    Postgres `SKIP LOCKED` table), and return `202 Accepted`.

    2. **Isolate worker containers:** Run ingestion workers in separate
    pods/containers with their own memory limits and autoscaling so a heavy PDF
    OOM never impacts `/v1/chat` API pods.

    3. **Bound retries + DLQ + idempotency:** Configure max retries (e.g., 3
    with exponential backoff) and a Dead-Letter Queue that marks the document
    `"failed"` with an error message. Make chunk writes idempotent
    (`DELETE`/`UPSERT` by `document_id + chunk_index`) so retries after a crash
    never create duplicate vectors.
---

## Beginner

**Background jobs** move slow, CPU-heavy, or failure-prone work—such as parsing large PDFs, generating embeddings, running batch evaluations, or sending webhooks—out of the HTTP request-response cycle and into asynchronous **worker processes** fed by a **durable queue**.

**Analogy:** When you order a custom-baked cake at a bakery, the cashier does not make you stand at the register for two hours while it bakes. They hand you a receipt number (`202 Accepted` + job ID), put the ticket on the kitchen rail (the queue), and the bakers (workers) process tickets in the background.

```mermaid
flowchart LR
  Client["Client"] -- "POST /v1/documents" --> API["FastAPI Server"]
  API -- "Enqueue job_id" --> Queue["Durable Job Queue"]
  API -- "202 Accepted + job_id" --> Client
  Queue --> Worker["Background Worker"]
  Worker --> DB["Postgres / Vector DB"]
```

### When to use background jobs
- **Work exceeding ~1–2 seconds:** Document ingestion, chunking, embedding, video/audio transcription, and batch LLM calls.
- **Fault-isolated retries:** Tasks calling flaky third-party APIs that benefit from automatic backoff retries without keeping a user's browser spinning.

### When to keep work synchronous
- **Interactive queries:** Chat completions (use streaming SSE) or fast database reads (`< 200 ms`) belong directly in the request path.

## Intermediate

Production background job systems separate **job submission** (the API), **durable storage** (the broker: Redis, SQS, RabbitMQ, or Postgres `FOR UPDATE SKIP LOCKED`), and **execution** (stateless worker processes).

### Trade-offs and failure modes
- **In-process `BackgroundTasks` vs durable queues:** FastAPI's `BackgroundTasks` runs in the API process's memory. Deployments, crashes, or OOMs silently drop in-flight jobs. Use a durable broker for any job users expect to complete reliably.
- **At-least-once delivery duplicates:** If a worker finishes embedding a document and crashes right before acknowledging the job, the broker re-delivers it. Every job handler must be **idempotent** (e.g., upsert by `(document_id, chunk_index)`).
- **Visibility timeout vs job duration:** If a job runs longer than the broker's visibility timeout (lease), another worker picks up the same job simultaneously. Either heartbeat/extend the lease or split large jobs into smaller units.
- **Queue starvation (head-of-line blocking):** Mixing fast jobs (password resets, small webhooks) with huge batch jobs in one queue lets one large import delay everything. Split into priority/workload queues.

### Key background job knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Max retries | `3–5` with exponential backoff | Recovers from transient LLM/DB blips |
| Dead-Letter Queue (DLQ) | Enabled after max retries | Isolates poison-pill jobs for inspection |
| Visibility timeout / lease | `> 2x` expected job runtime | Prevents duplicate execution while running |
| Worker concurrency | Tuned to CPU/RAM & upstream RPM | Avoids OOMs and LLM rate-limit storms |

### Common mistakes
- **Passing huge payloads in the queue message:** Store the file in S3 and the metadata in Postgres; pass only the `document_id` in the queue message.
- **No job status state machine:** Track `queued -> processing -> ready | failed` in Postgres with `updated_at` so clients can poll and stale stuck jobs can be detected.
- **Unbounded worker concurrency:** Launching 100 concurrent embedding workers against an upstream API with a low RPM limit triggers continuous `429` retries.
