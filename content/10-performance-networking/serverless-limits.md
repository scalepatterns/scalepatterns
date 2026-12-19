---
slug: serverless-limits
number: 90
title: Serverless Limits
track: performance-networking
summary: >-
  Serverless platforms impose execution duration, memory/CPU, payload,
  concurrency, and networking limits.
prerequisites:
  - cold-starts
  - rate-limiting
related:
  - cost-optimization
  - backpressure
  - message-queues
  - timeouts
quiz:
  beginner:
    - question: >-
        What happens if a serverless function exceeds its configured execution
        timeout?
      options:
        - The platform automatically doubles the timeout for free
        - The function is converted into a long-running virtual machine
        - The platform forcibly terminates the invocation and returns an error
        - The response is cached in DNS
      answer: 2
      explanation: >-
        Serverless runtimes strictly enforce per-invocation timeouts (often 15
        seconds to 15 minutes depending on trigger) and kill the process
        mid-flight when exceeded.
    - question: >-
        How do serverless platforms typically handle requests larger than the
        synchronous payload limit (e.g., 6 MB)?
      options:
        - They silently truncate the JSON body
        - They compress the payload on the client browser
        - They automatically split the request into UDP datagrams
        - >-
          They reject the request with an error such as HTTP 413 Payload Too
          Large
      answer: 3
      explanation: >-
        Synchronous invocations cap request/response sizes; large files should
        be uploaded directly to object storage via pre-signed URLs.
    - question: >-
        Why should a serverless function avoid storing user session state on its
        local `/tmp` filesystem across requests?
      options:
        - >-
          Subsequent requests may route to a different ephemeral instance, and
          `/tmp` has a small fixed cap
        - Local disk is read-only for all processes
        - Files in `/tmp` are publicly readable on the internet
        - Writing to `/tmp` disables HTTPS
      answer: 0
      explanation: >-
        Serverless instances are stateless and ephemeral; durable state belongs
        in external stores such as Redis, DynamoDB, or object storage.
  intermediate:
    - question: >-
        Your account has a regional concurrency limit of 1,000, and a noisy
        batch function suddenly consumes 950 concurrent executions. What happens
        to your checkout API in the same account/region?
      options:
        - Nothing; each function gets an isolated unlimited quota
        - >-
          The checkout API gets throttled (HTTP 429) once total account
          concurrency hits 1,000 unless it has reserved concurrency
        - The batch function automatically pauses to prioritize HTTP APIs
        - The platform migrates the checkout API to another cloud provider
      answer: 1
      explanation: >-
        Account-level concurrency pools are shared; without per-function
        reserved concurrency, one runaway workload can starve critical
        functions.
    - question: >-
        What is the key difference between reserved concurrency and provisioned
        concurrency?
      options:
        - Provisioned concurrency lowers the payload size limit
        - Reserved concurrency is only for Python; provisioned is only for Go
        - >-
          Reserved concurrency caps/guarantees max concurrent slots from the
          account pool (without pre-warming), while provisioned concurrency
          keeps instances pre-warmed
        - They are identical terms for the same setting
      answer: 2
      explanation: >-
        Reserved concurrency isolates capacity (protecting both the function and
        downstream DBs from unbounded scale), whereas provisioned concurrency
        eliminates cold starts.
    - question: >-
        A function must process a 500 MB video upload triggered by a user. Which
        pattern respects serverless payload and timeout limits?
      options:
        - Base64-encode the 500 MB video inside a JSON POST to the API Gateway
        - Split the video into 100 synchronous browser retries
        - >-
          Increase function memory to 10 GB and hope the 30-second gateway
          timeout holds
        - >-
          Have the function issue a pre-signed object-storage URL for direct
          upload, then process chunks asynchronously via a queue or container
          job
      answer: 3
      explanation: >-
        Pre-signed URLs bypass API Gateway/function payload limits, and
        decoupling processing into a queue or container job avoids execution
        timeout failures.
scenario:
  prompt: >
    An engineering team built a PDF-report generator as an HTTP-triggered
    serverless function behind an API Gateway:

    - API Gateway hard timeout: 29 seconds; payload limit: 10 MB.

    - Function timeout: 60 seconds; memory: 1024 MB; ephemeral `/tmp`: 512 MB.

    - Account concurrency limit: 1,000 (shared with an async analytics ingestion
    function).


    At month-end, 400 customers request large 15 MB PDFs at once while analytics
    ingestion is already using 750 concurrent executions. Requests fail with 504
    timeouts, 413 payload errors, and 429 throttles.

    Redesign the workflow to stay cleanly within platform limits.
  hints:
    - >-
      Identify all three limits being hit: gateway timeout/payload, ephemeral
      disk/memory, and shared concurrency.
    - >-
      Think about turning a synchronous heavy operation into an asynchronous job
      with object storage.
  answer: >
    1. **Switch to an async request-reply pattern:** Have the API endpoint
    enqueue a `GenerateReport` job (returning `202 Accepted` with a `job_id`)
    instead of generating the PDF inline. This eliminates the 29-second API
    Gateway timeout.

    2. **Bypass the 10 MB payload limit:** Write the generated PDF to object
    storage (e.g., S3) and return a short-lived pre-signed download URL when the
    client polls or receives a webhook/SSE notification.

    3. **Protect shared concurrency:** Set **reserved concurrency** on critical
    user-facing functions and cap the analytics ingestion function's max
    concurrency (or SQS event-source batch concurrency) so batch traffic cannot
    starve customer requests.

    4. **Rightsize memory and `/tmp`:** Increase ephemeral storage or stream the
    PDF directly to object storage if reports approach 512 MB, or offload very
    large renders to a container task.
---

## Beginner

**Serverless limits** (or quotas) are hard boundaries enforced by Function-as-a-Service (FaaS) and serverless platforms on how long a single invocation can run, how much memory and local disk it can use, how large request/response payloads can be, and how many instances can run concurrently.

**Analogy:** Renting an electric scooter for quick city trips is fast and cheap because you only pay per minute, but it has a strict weight limit, battery range, and top speed. If you try to haul a refrigerator across the country, you need a cargo van (containers or VMs), not a scooter.

```mermaid
flowchart TD
  Req["Incoming request"] --> GW{"Payload <= 6-10 MB?"}
  GW -- "No" --> Err413["413 Payload Too Large"]
  GW -- "Yes" --> Pool{"Account concurrency available?"}
  Pool -- "No" --> Err429["429 Throttled"]
  Pool -- "Yes" --> Run["Execute function"]
  Run --> Time{"Finishes before timeout?"}
  Time -- "No" --> Kill["Process killed: 504 Timeout"]
  Time -- "Yes" --> OK["200 OK"]
```

### When serverless fits well
- **Short, stateless tasks:** Webhooks, auth callbacks, image thumbnails, and lightweight APIs finishing in under a few seconds.
- **Spiky or unpredictable workloads:** Traffic that drops to zero at night and bursts during the day.

### When serverless limits get in the way
- **Long-running compute:** Video transcoding, large ML training, or multi-hour ETL pipelines that exceed 15-minute execution caps.
- **Large synchronous payloads:** Returning 20 MB files directly through an API gateway.
- **High steady-state load:** Constant 24/7 high RPS is often cheaper on reserved containers than per-millisecond FaaS billing.

## Intermediate

Designing for serverless means treating platform quotas as **architectural constraints** rather than edge cases. Hitting a limit rarely degrades gracefully—the platform either rejects the call (`413`, `429`) or kills the process (`504`).

### Trade-offs and failure modes
- **Shared account concurrency ("noisy neighbor"):** A runaway retry loop or batch backfill in one function can consume the entire region's concurrency quota, throttling unrelated production APIs.
- **API Gateway vs. Function timeout mismatch:** A gateway often caps HTTP responses at ~29–30 seconds even if the underlying function timeout is 15 minutes; the client gets a `504` while the function keeps running and billing in the background.
- **Burst scaling vs. downstream limits:** Serverless can scale from 0 to 1,000 concurrent instances in seconds—far faster than a relational database can accept 1,000 new connections.
- **Memory-coupled CPU:** On many platforms, CPU cores scale proportionally with configured memory; under-allocating memory starves CPU and makes timeouts more likely.

### Tunable knobs

| Limit / Knob | Typical cloud range | Mitigation |
| --- | --- | --- |
| Sync HTTP timeout | `29–60 seconds` | Move slow work to async queues + `202 Accepted` |
| Max function duration | `5–15 minutes` | Checkpoint work or use container/batch jobs |
| Sync payload size | `6–10 MB` | Upload/download via pre-signed object-storage URLs |
| Reserved concurrency | `Per-function cap` | Isolate critical APIs and protect downstream DBs |

### Common mistakes
- **Uploading files through the function:** Proxying multi-megabyte uploads wastes memory, hits payload caps, and doubles bandwidth cost.
- **Leaving concurrency uncapped on queue consumers:** An unthrottled SQS/Kafka trigger can scale to max concurrency during a backlog replay and DDoS your own database.
- **Ignoring ephemeral `/tmp` cleanup:** Warm instances reuse `/tmp`; forgetting to delete temporary files eventually causes `ENOSPC: no space left on device`.

## Worked Example

Suppose you are designing an image-processing pipeline on a serverless platform with these hard quotas:
- **API Gateway:** `29 s` timeout, `10 MB` max payload.
- **Function:** `900 s` max timeout, `2,048 MB` RAM, `512 MB` `/tmp`.
- **Regional account concurrency:** `1,000` shared slots.

You expect a peak burst of **600 uploads/minute** (10/sec), where each image is `25 MB` and takes `12 seconds` to resize into 4 variants.

**1. Payload budget check:**
- `25 MB > 10 MB` gateway limit. Direct `POST /upload` will fail with `413`.
- **Fix:** `POST /upload-url` returns a `1 KB` pre-signed S3 URL; the client uploads `25 MB` directly to object storage.

**2. Concurrency budget check (Little's Law: `L = lambda * W`):**
- Arrival rate `lambda = 10 uploads/sec`, processing time `W = 12 sec`.
- Steady-state concurrency needed: `10 * 12 = 120` concurrent executions.
- If a backlog of `6,000` images builds up during a 10-minute spike and drains at once, uncapped concurrency would hit `1,000` and starve other services.
- **Fix:** Set `reserved_concurrency = 150` on the resizer function (leaving `850` slots for other APIs) and configure the queue trigger batch size = `1`.

**3. Timeout & disk budget check:**
- `12 s` processing fits comfortably inside the `900 s` async function timeout (and avoids the `29 s` gateway timeout because it is queue-triggered).
- Input (`25 MB`) + 4 resized outputs (`~20 MB`) = `45 MB`, well under the `512 MB` `/tmp` cap—provided the handler deletes `/tmp/<job_id>*` in a `finally` block so warm containers do not leak disk space.
