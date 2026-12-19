---
slug: batch-inference
number: 193
title: Batch Inference
track: ai-system-design
summary: >-
  Offline asynchronous processing of large prompt sets for 50% lower cost
  without interactive latency.
prerequisites:
  - async-job-pipelines
  - token-pricing
related:
  - gpu-vs-api-cost
  - provider-rate-limits
  - continuous-batching
quiz:
  beginner:
    - question: >-
        What is the primary trade-off of using a provider's Batch Inference API
        instead of real-time synchronous endpoints?
      options:
        - >-
          You accept asynchronous turnaround (minutes to up to 24 hours) in
          exchange for ~50% lower token pricing and separate higher quotas
        - You pay 2x more per token for instant 10 ms responses
        - Batch inference deletes all output tokens after 5 seconds
        - Batch inference only works for 1 prompt at a time
      answer: 0
      explanation: >-
        Providers run batch jobs during off-peak GPU spare capacity, passing the
        efficiency savings back as ~50% lower token prices and keeping
        interactive rate limits untouched.
    - question: Which workload is the best fit for batch inference?
      options:
        - >-
          Live customer support chat where a user is waiting for an immediate
          answer
        - >-
          Nightly classification, evaluation runs, synthetic data generation, or
          backfilling embeddings/summaries for 500,000 records
        - Real-time voice assistant turn-taking
        - Interactive autocomplete while typing in an IDE
      answer: 1
      explanation: >-
        Any workload without a human waiting on an immediate response—backfills,
        evals, nightly digests, catalog enrichment—is ideal for batch inference.
    - question: >-
        How are inputs and outputs typically exchanged in cloud Batch Inference
        APIs?
      options:
        - Sending one giant 2 GB URL query string
        - 'Opening 100,000 simultaneous WebSocket connections'
        - >-
          Uploading a JSONL file of requests (each with a `custom_id`) and
          downloading an output JSONL file once the batch completes
        - Emailing CSV attachments to support
      answer: 2
      explanation: >-
        JSONL files with a unique `custom_id` per line let providers schedule
        millions of independent prompts efficiently and let you join results
        back to your database records.
  intermediate:
    - question: >-
        Why must every line in a batch inference JSONL file carry a unique,
        deterministic `custom_id`?
      options:
        - '`custom_id` automatically enables semantic caching'
        - Providers charge extra if `custom_id` is omitted
        - JSONL files cannot contain newlines without `custom_id`
        - >-
          Output rows in the completed batch file are not guaranteed to arrive
          in the exact same order as the input file
      answer: 3
      explanation: >-
        Batch workers process shards in parallel; joining outputs back to your
        database requires matching on `custom_id` rather than assuming
        line-by-line positional order.
    - question: >-
        How should a batch pipeline handle partial failures (for example, 0.5%
        of rows in a 100,000-row batch fail with transient errors or schema
        errors)?
      options:
        - >-
          Persist successful rows idempotently and re-submit only the failed
          `custom_id` rows (to a retry batch or real-time fallback) rather than
          re-running all 100,000 rows
        - >-
          Re-run the entire 100,000-row batch from scratch every time 1 row
          fails
        - Ignore the failed rows silently without logging
        - Crash the database server
      answer: 0
      explanation: >-
        Re-running 100,000 rows for 500 failures wastes 99.5% of the batch
        budget; separate error-file parsing + targeted retries keeps cost and
        state clean.
    - question: >-
        How does batch inference help self-hosted GPU clusters improve unit
        economics?
      options:
        - Batch jobs turn off PagedAttention
        - >-
          Scheduling offline batch jobs during nighttime off-peak hours raises
          24-hour GPU utilization without hurting daytime interactive TTFT
        - Batch jobs delete the model's weights every morning
        - Batch jobs run on the network switch instead of the GPU
      answer: 1
      explanation: >-
        Filling otherwise idle overnight GPU capacity with batch inference
        amortizes fixed 24/7 GPU rent while keeping daytime interactive queues
        clean.
scenario:
  prompt: |
    Every night at midnight, your e-commerce platform enriches 200,000 new and
    updated product descriptions (generating structured tags, SEO summaries,
    and category attributes). Currently, a script fires 200,000 real-time API
    requests over 3 hours, hitting frequent 429s, interfering with late-night
    live shoppers, and costing $4,200/month.
    Redesign this pipeline using Batch Inference to cut cost, protect live
    traffic, and handle partial row failures cleanly.
  hints:
    - >-
      Use JSONL batch submission with `custom_id`, chunking into manageable
      batch files if needed.
    - >-
      Track batch job state in Postgres, separate interactive vs. batch quotas,
      and handle partial error files idempotently.
  answer: >
    1. **Switch to Batch API (JSONL):** Export the 200,000 pending products into
    JSONL shard files (e.g., 25,000–50,000 requests per batch file to stay
    within provider file-size/token limits), tagging each line with `custom_id:
    "product:{id}:v1"`.

    2. **Cut cost & protect live traffic:** Batch APIs use separate offline
    capacity—eliminating 429 interference with live shoppers and reducing token
    spend by ~50% (down to ~$2,100/month).

    3. **Poll & reconcile idempotently:** Store `batch_job_id` and `status` in
    Postgres. When a batch finishes, stream-parse the output JSONL, match on
    `custom_id`, validate JSON schemas with Pydantic, and upsert enriched
    attributes into the product DB.

    4. **Handle partial failures cleanly:** Parse the provider's error JSONL for
    any failed `custom_id`s (transient errors or schema failures) and requeue
    only those failed IDs for the next mini-batch or repair pass.
---

## Beginner

**Batch inference** processes thousands or millions of prompts asynchronously in bulk—often overnight or over a few hours—instead of demanding an immediate real-time response for each prompt.

**Analogy:** Mailing 10,000 catalogs via bulk presorted mail takes a day or two instead of arriving instantly, but the post office charges half the price because it can sort and deliver them whenever trucks have spare room.

```mermaid
flowchart LR
  DB[("Pending Records (200k)")] --> Export["Build JSONL with custom_id"]
  Export --> Submit["Submit Batch Job"]
  Submit --> Provider["Provider / Off-peak GPUs (50% lower cost)"]
  Provider --> Poll["Poll Status -> Completed"]
  Poll --> Out["Download Output + Error JSONL"]
  Out --> Reconcile["Match custom_id -> Upsert DB + Retry failed rows"]
```

### When to use batch inference
- **Offline enrichment and backfills:** Tagging product catalogs, summarizing archived tickets, generating synthetic test data, or running large CI/nightly eval suites.
- **Cost-sensitive workloads:** Cutting managed API token spend roughly in half without changing models or prompts.

### When not to use batch inference
- **Interactive user experiences:** Chat, search, autocomplete, or any workflow where a user is actively waiting for a response within seconds.

## Intermediate

Batch inference changes your engineering focus from **sub-second TTFT** to **data-pipeline reliability**: idempotent reconciliation, shard sizing, partial failure recovery, and schema validation.

### Trade-offs and failure modes
- **Completion SLA variance:** Managed Batch APIs typically promise completion *within* 24 hours (often finishing in 15–90 minutes, but occasionally slower during global provider spikes). Never promise strict 5-minute SLAs on a 24-hour batch queue.
- **Out-of-order results:** Parallel batch workers emit output lines in completion order, not input order. Joining on `custom_id` is mandatory.
- **Partial batch failures:** A few malformed prompts or transient errors can land in an error file while 99.5% of rows succeed; pipelines must parse both output and error files cleanly.
- **Self-hosted GPU preemption:** On your own vLLM cluster, running batch jobs at low priority (`P2`) or only during off-peak hours ensures batch backfills never degrade interactive daytime latency.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Requests per JSONL shard | `10,000–50,000` | Keeps file sizes manageable and limits blast radius on retry |
| Status poll interval | `30–120 s` | Tracks batch progress without hammering status endpoints |
| Output schema validation | `100%` (Pydantic/JSON) | Catches malformed rows before writing to production DB |
| SLA fallback deadline | e.g., `12–20 hours` | Escalates or switches urgent remaining rows to real-time queue |

### Common mistakes
- **Assuming output line `i` matches input line `i`:** Always correlate via `custom_id`.
- **Re-submitting the whole batch on partial errors:** Only re-run the specific `custom_id`s from the error file.
- **Forgetting prompt/prefix ordering in batch jobs:** Providers that support prefix caching still benefit when batch requests share a static system prompt prefix.

## Worked Example

Below is a Python script demonstrating safe JSONL batch creation with deterministic `custom_id`s and idempotent output/error reconciliation:

```python
import json
from pydantic import BaseModel, ValidationError

class ProductTags(BaseModel):
    category: str
    tags: list[str]

def write_batch_jsonl(products: list[dict], path: str) -> None:
    with open(path, "w", encoding="utf-8") as f:
        for p in products:
            req = {
                "custom_id": f"product:{p['id']}:v1",
                "method": "POST",
                "url": "/v1/chat/completions",
                "body": {
                    "model": "gpt-4o-mini",
                    "max_tokens": 200,
                    "messages": [
                        {"role": "system", "content": "Extract category and up to 5 tags as JSON."},
                        {"role": "user", "content": p["description"]},
                    ],
                },
            }
            f.write(json.dumps(req) + "\n")

def reconcile_batch_output(output_path: str, db) -> list[str]:
    failed_ids: list[str] = []
    with open(output_path, encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            cid = row["custom_id"]
            if row.get("error") or row["response"]["status_code"] != 200:
                failed_ids.append(cid)
                continue
            raw_text = row["response"]["body"]["choices"][0]["message"]["content"]
            try:
                parsed = ProductTags.model_validate_json(raw_text)
                db.upsert_product_tags(cid, parsed.model_dump())
            except ValidationError:
                failed_ids.append(cid)
    return failed_ids
```

Notice how `custom_id` ties every output line back to its exact product record, Pydantic catches any malformed model JSON, and `failed_ids` isolates only the rows that need a retry.
