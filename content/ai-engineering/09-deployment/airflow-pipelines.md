---
slug: airflow-pipelines
number: 317
title: Pipeline Orchestration with Airflow
track: ai-deployment
summary: >-
  Scheduling, retrying, and backfilling DAGs for document ingestion and batch
  embeddings.
prerequisites:
  - data-collection-ingestion
  - background-jobs
related:
  - async-job-pipelines
  - batch-inference
  - idempotency
quiz:
  beginner:
    - question: What does a DAG represent in Apache Airflow?
      options:
        - >-
          A Directed Acyclic Graph defining tasks and their execution
          dependencies without circular loops
        - A Docker container image layer
        - A SQL database index type
        - A GPU memory allocation algorithm
      answer: 0
      explanation: >-
        An Airflow DAG models a workflow as tasks connected by directional
        dependencies, guaranteeing a clear start-to-finish execution order with
        no cycles.
    - question: >-
        Why is Airflow well suited for nightly document ingestion and batch
        embedding pipelines?
      options:
        - It automatically compiles Python into CUDA kernels
        - >-
          It provides built-in scheduling, retries, dependency ordering,
          alerting, and historical backfills
        - It replaces the need for a vector database
        - It streams sub-50ms tokens to web browsers
      answer: 1
      explanation: >-
        Airflow excels at scheduled, multi-step batch workflows where upstream
        extraction must succeed before chunking, embedding, and indexing run.
    - question: >-
        Why should Airflow tasks avoid passing large document lists or embedding
        arrays through XComs?
      options:
        - Airflow forbids Python dictionaries in tasks
        - XComs automatically delete files from S3
        - >-
          XComs are stored in Airflow's metadata database and are meant only for
          small metadata like S3 URIs or counts
        - XComs only work on Tuesdays
      answer: 2
      explanation: >-
        Airflow's metadata database is not designed for megabytes of text or
        vectors; pass object storage paths (e.g., `s3://...`) via XComs and
        store the payloads in S3/GCS.
  intermediate:
    - question: >-
        An Airflow ingestion DAG fails halfway through upserting 10,000 chunks
        into `pgvector` and automatically retries. What property must the
        indexing task have to prevent duplicate vectors?
      options:
        - It must run with `catchup=False`
        - It must disable task retries
        - It must use `max_active_runs=100`
        - >-
          It must be idempotent, using deterministic chunk IDs and upsert
          semantics (`ON CONFLICT DO UPDATE`)
      answer: 3
      explanation: >-
        Airflow retries failed tasks and supports backfills; idempotent upserts
        keyed by deterministic `(doc_id, chunk_index)` ensure re-running a
        partition never creates duplicate chunks.
    - question: >-
        Your team needs to re-index 90 days of historical documents after fixing
        a PDF parser bug. Which Airflow feature lets you re-run past daily
        partitions cleanly?
      options:
        - >-
          Backfilling using each run's `logical_date` (or `data_interval_start`)
          partition
        - Increasing the web server port number
        - Disabling the scheduler
        - Moving all code into `airflow.cfg`
      answer: 0
      explanation: >-
        When tasks parameterize input/output paths by `logical_date` /
        `data_interval_start`, Airflow can backfill historical date ranges
        deterministically.
    - question: >-
        Why should heavy GPU embedding or LLM batch jobs not run directly inside
        a lightweight Airflow Worker process?
      options:
        - Airflow workers do not support Python 3
        - >-
          Heavy compute starves the worker pool and couples Airflow's Python
          environment to ML/CUDA dependencies; offload compute to Kubernetes
          pods, ECS, or batch APIs
        - Airflow forbids network requests inside tasks
        - DAGs cannot trigger external jobs
      answer: 1
      explanation: >-
        Airflow works best as an orchestrator that triggers and monitors
        isolated compute (such as `KubernetesPodOperator` or batch inference
        APIs) rather than running heavy ML workloads in-process.
scenario:
  prompt: >
    Your team runs a nightly RAG ingestion pipeline in Airflow:

    1. `fetch_docs` downloads PDFs and passes the raw text of 5,000 documents to
    `chunk_and_embed` via XCom.

    2. `chunk_and_embed` runs a sentence-transformer model directly inside the
    Airflow worker, causing OOM kills that crash unrelated DAGs.

    3. When `upsert_vectors` fails and retries, it inserts duplicate rows into
    `pgvector`.


    Fix all three architectural issues in the Airflow DAG design.
  hints:
    - Pass S3/GCS URIs in XComs instead of raw payloads.
    - >-
      Separate orchestration from heavy ML compute, and use deterministic IDs
      for idempotent upserts.
  answer: >
    1. **Stop stuffing payloads into XComs:** Have `fetch_docs` write raw
    documents to object storage partitioned by date (e.g., `s3://rag-raw/{{ ds
    }}/manifest.json`) and return only the S3 URI via XCom.

    2. **Offload heavy embedding compute:** Run `chunk_and_embed` in an isolated
    container or batch job (e.g., `KubernetesPodOperator`, ECS task, or external
    batch API) with dedicated CPU/GPU memory limits so it cannot OOM Airflow
    workers or conflict with Airflow's dependencies.

    3. **Make `upsert_vectors` idempotent:** Generate deterministic chunk IDs
    (e.g., hash of `doc_id + doc_version + chunk_index`) and use `INSERT ... ON
    CONFLICT (id) DO UPDATE` in `pgvector` so retries and backfills never
    duplicate vectors.
---

## Beginner

**Pipeline orchestration with Apache Airflow** uses Python-defined **DAGs** (Directed Acyclic Graphs) to schedule, run, retry, and monitor multi-step batch workflows. In AI engineering, Airflow commonly orchestrates recurring data pipelines: fetching new documents, parsing PDFs, generating embeddings, updating vector indexes, and running nightly batch evaluations.

**Analogy:** Airflow is the air traffic controller for your batch jobs—it does not fly the planes itself, but it decides when each flight departs, ensures Step B waits for Step A to land safely, retries delayed connections, and sounds an alarm if a route fails.

```mermaid
flowchart LR
  Sched["Airflow Scheduler (Cron / @daily)"] --> Fetch["1. Fetch Changed Docs -> S3"]
  Fetch --> Parse["2. Parse & Chunk (Isolated Pod)"]
  Parse --> Embed["3. Batch Embed"]
  Embed --> Upsert["4. Idempotent Upsert -> pgvector"]
  Upsert --> Eval["5. Run Drift / Retrieval Check"]
```

### When to use Airflow
- **Scheduled batch AI pipelines:** Nightly or hourly document syncs, batch LLM summarization, dataset curation, and scheduled eval runs.
- **Complex dependencies and backfills:** Workflows where downstream steps depend on multiple upstream sources and may need historical date re-runs.

### When not to use Airflow
- **Real-time user requests:** Never put Airflow in the synchronous path of an interactive `/chat` API; use FastAPI or lightweight task queues for low-latency jobs.

## Intermediate

Airflow is an **orchestrator**, not a compute engine or a message broker. Most production Airflow incidents happen when teams treat tasks like in-memory Python scripts or forget that tasks will be retried.

### Trade-offs and failure modes
- **XCom database bloat:** Every task return value in TaskFlow (`@task`) is serialized into Airflow's metadata DB (XCom). Passing large text corpora or embedding vectors quickly bloats Postgres and slows the scheduler. Always write payloads to S3/GCS and pass only the URI string.
- **Non-idempotent retries and backfills:** Airflow automatically retries failed tasks and lets operators re-run past intervals. If a task appends rows without checking or uses `INSERT` without `ON CONFLICT`, retries create duplicate chunks in your RAG index, skewing retrieval.
- **Dependency hell on workers:** Installing `torch`, `transformers`, and `pypdf` into the same Python environment as Airflow creates package conflicts and bloats worker images. Offload heavy tasks to isolated containers (`KubernetesPodOperator`, `DockerOperator`, or cloud batch operators).
- **Catchup storms:** Leaving `catchup=True` (the historical default in older templates) with a `start_date` six months ago triggers 180 backfilled runs the moment you enable the DAG. Set `catchup=False` unless you explicitly want historical runs, and bound `max_active_runs`.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `schedule` | `"@daily"` or `"0 * * * *"` | Controls DAG run cadence |
| `catchup` | `False` | Prevents unexpected backfill floods on first deploy |
| `max_active_runs` | `1–3` | Caps concurrent DAG runs to protect DB/API quotas |
| `retries` | `2–3` | Recovers from transient API or network glitches |
| `retry_delay` | `timedelta(minutes=5)` | Backs off before retrying failed tasks |

### Common mistakes
- **Using `datetime.now()` instead of `logical_date` / `ds`:** Hardcoding wall-clock `now()` breaks historical backfills because re-running yesterday's partition processes today's data instead.
- **Running top-level DB/API calls in DAG files:** Airflow parses DAG Python files every ~30 seconds; heavy imports or network calls at module top level slow down the entire scheduler. Put imports/calls inside task functions.
- **Ignoring SLAs and dead-man alerts:** Configure `on_failure_callback` (Slack/PagerDuty) so silent nightly ingestion failures are caught before users query stale RAG data.

## Worked Example

A clean Airflow TaskFlow API DAG for daily RAG document ingestion that uses `ds` partitioning, passes only S3 URIs via XCom, and enforces idempotent upserts:

```python
from datetime import datetime, timedelta
from airflow.decorators import dag, task


@dag(
    dag_id="rag_daily_ingestion",
    start_date=datetime(2025, 1, 1),
    schedule="@daily",
    catchup=False,
    max_active_runs=1,
    default_args={
        "retries": 2,
        "retry_delay": timedelta(minutes=5),
    },
    tags=["rag", "embeddings"],
)
def rag_daily_ingestion():
    @task
    def extract_changed_docs(ds: str) -> str:
        # Write changed docs for partition date `ds` to S3; return only the URI
        manifest_uri = f"s3://rag-pipeline/manifests/{ds}/docs.json"
        return manifest_uri

    @task
    def embed_and_upsert(manifest_uri: str) -> int:
        # In prod, trigger an isolated pod/batch job or call batch embedding API
        # Upsert chunks using deterministic IDs: hash(doc_id + version + chunk_idx)
        upserted_count = 0  # placeholder for batch upsert result
        return upserted_count

    manifest = extract_changed_docs(ds="{{ ds }}")
    embed_and_upsert(manifest)


rag_daily_ingestion()
```

Note three key practices: `catchup=False` and `max_active_runs=1` protect downstream vector databases, `{{ ds }}` makes every run partition-aware for safe backfills, and only the `manifest_uri` string crosses XCom.
