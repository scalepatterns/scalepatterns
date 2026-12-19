---
slug: mlflow-experiment-tracking
number: 316
title: Experiment Tracking with MLflow
track: ai-deployment
summary: >-
  Logging hyperparameters, prompts, datasets, and eval metrics across training
  and RAG runs.
prerequisites:
  - git-and-github
related:
  - model-registry
  - golden-datasets
  - eval-gates-in-ci
quiz:
  beginner:
    - question: >-
        What are the three core things MLflow Tracking records for each
        experiment run?
      options:
        - Only database passwords
        - Only Docker container logs
        - >-
          Parameters (inputs/settings), metrics (numerical scores), and
          artifacts (files/models/outputs)
        - Only CPU fan speeds
      answer: 2
      explanation: >-
        MLflow organizes runs inside experiments, logging parameters (such as
        chunk size or learning rate), metrics (accuracy, loss, latency), and
        artifacts (prompts, eval tables, model weights).
    - question: >-
        Why is experiment tracking valuable for RAG and prompt engineering, not
        just model training?
      options:
        - Because MLflow replaces vector databases
        - Because MLflow automatically writes SQL migrations
        - Because RAG cannot run without a PyTorch training loop
        - >-
          Because RAG has many tunable knobs (chunk size, top_k, embedding
          model, prompt) whose impact must be compared systematically
      answer: 3
      explanation: >-
        Comparing RAG runs side-by-side in MLflow shows whether changing chunk
        size or adding a reranker actually improved `Recall@k` and faithfulness
        on the same golden dataset.
    - question: What is the purpose of `mlflow.set_experiment("...")`?
      options:
        - >-
          Grouping related runs together so their parameters and metrics can be
          compared in one table
        - Deploying a container to Kubernetes
        - Deleting all local Python files
        - Encrypting `.env` files
      answer: 0
      explanation: >-
        An experiment acts as a folder or project namespace that groups runs for
        side-by-side comparison.
  intermediate:
    - question: >-
        Your team runs MLflow locally on a shared EC2 instance using the default
        local `./mlruns` file store. Two engineers run evals at once and the UI
        becomes slow and artifacts are hard to share. What is the standard
        production setup?
      options:
        - Commit `./mlruns` to Git after every run
        - >-
          Run an MLflow Tracking Server backed by PostgreSQL (metadata store)
          and S3/GCS (artifact store)
        - Store all metrics in browser `localStorage`
        - Switch to CSV files on a USB drive
      answer: 1
      explanation: >-
        Separating the backend metadata store (PostgreSQL) from the artifact
        store (object storage like S3 or GCS) gives concurrent multi-user
        access, fast queries, and durable artifact storage.
    - question: >-
        Why should every MLflow run log the Git commit SHA and dataset version
        tag alongside hyperparameters?
      options:
        - It reduces GPU VRAM usage by 20%
        - MLflow refuses to start without a `.git` folder
        - >-
          Without code and data versions, a high-scoring run cannot be
          reproduced later
        - It automatically merges pull requests
      answer: 2
      explanation: >-
        Two runs with identical hyperparameters (`top_k=5`) can score
        differently if the chunking code or golden dataset changed; logging
        `git_sha` and `dataset_version` makes results reproducible.
    - question: >-
        When logging hundreds of per-question RAG eval results in an MLflow run,
        what should be logged as a metric vs. an artifact?
      options:
        - Log every raw paragraph as a numeric metric
        - Store the entire golden dataset inside `mlflow.log_param()`
        - Log nothing and print to stdout only
        - >-
          Log aggregate scores (e.g., `faithfulness_mean`, `recall_at_5`,
          `p95_latency_ms`) as metrics, and the per-question results CSV/JSON as
          an artifact or table
      answer: 3
      explanation: >-
        Numeric metrics power comparison charts and sorting, while detailed
        per-row predictions and error analysis tables belong in artifacts
        (parameters also have strict string length limits).
scenario:
  prompt: >
    An AI team is tuning a RAG pipeline (testing 3 chunking sizes, 2 embedding
    models, BM25 weights, and 4 prompt variants).

    Right now, engineers track results in a shared spreadsheet and save eval
    outputs on their laptops.

    Last week, they found a configuration that scored 91% faithfulness, but
    nobody remembers which prompt version or `top_k` produced it, and the laptop
    file was overwritten.


    Propose an MLflow Experiment Tracking setup (infrastructure + what to log
    per run) so every RAG experiment is comparable and reproducible.
  hints:
    - >-
      Think about MLflow Tracking Server architecture (Postgres + S3/GCS) vs.
      local `./mlruns`.
    - >-
      List exact `params`, `metrics`, `tags`, and `artifacts` for a RAG eval
      run.
  answer: >
    1. **Shared Tracking Server:** Deploy an MLflow Tracking Server backed by
    **PostgreSQL** for run metadata/metrics and **S3/GCS** for artifacts, and
    set `MLFLOW_TRACKING_URI` in team configs.

    2. **Standardize run logging:** Wrap the eval script in `with
    mlflow.start_run():` and log:
       - **Tags:** `git_sha`, `dataset_version`, `author`, `env`.
       - **Params:** `chunk_size`, `chunk_overlap`, `embedding_model`, `top_k`, `hybrid_alpha`, `chat_model`, `prompt_version`.
       - **Metrics:** `recall_at_5`, `faithfulness_mean`, `answer_relevance_mean`, `p95_latency_ms`, `avg_cost_usd`.
       - **Artifacts:** The exact rendered prompt template and the per-query results table (`eval_results.json` or `mlflow.log_table`) for error analysis.
    3. **Compare and promote:** Sort runs by `faithfulness_mean` and
    `avg_cost_usd` in the MLflow UI to pick the winner with full
    reproducibility.
---

## Beginner

**Experiment tracking with MLflow** is the practice of systematically recording the inputs, outputs, and files of every training, fine-tuning, or RAG evaluation run in a centralized dashboard. Instead of relying on memory or spreadsheets, MLflow logs **parameters** (what you changed), **metrics** (how well it scored), and **artifacts** (files, prompts, and model checkpoints).

**Analogy:** Experiment tracking is a scientist's lab notebook—without writing down the exact temperature, ingredients, and measurements for each trial, you can never repeat a breakthrough or explain why Tuesday's batch failed.

```mermaid
flowchart LR
  Script["Eval or Fine-tuning Script"] --> Client["MLflow Client"]
  Client --> Server["MLflow Tracking Server"]
  Server --> DB["Postgres (Params, Metrics, Tags)"]
  Server --> Store["S3 / GCS (Artifacts, Models, Tables)"]
```

### When to use MLflow experiment tracking
- **RAG & prompt tuning:** Comparing combinations of chunk sizes, retrieval strategies, rerankers, and prompts on a golden dataset.
- **Fine-tuning & LoRA runs:** Tracking training loss curves, learning rates, epochs, and held-out eval scores.

### When you may use alternatives
- **Production trace observability:** MLflow is built for experiment runs and model lifecycle; for live user-request tracing and feedback loops, pair it with LLM observability tools (such as Langfuse, Opik, or OpenTelemetry).

## Intermediate

Using MLflow effectively across a team requires moving beyond local `./mlruns` folders and being disciplined about what gets logged.

### Trade-offs and failure modes
- **Local file store vs. client-server tracking:** Running MLflow against local `./mlruns` works for one developer, but breaks down with concurrent CI jobs or team collaboration. A shared Tracking Server with a **relational backend store** (PostgreSQL) and **object artifact store** (S3, GCS, Azure Blob) supports concurrent writes and fast UI filtering.
- **Unreproducible "magic" runs:** Logging `chunk_size=512` is useless if you changed the chunker implementation or edited the golden dataset without recording `git_sha` and `dataset_version`. Always log code and data provenance as tags.
- **Parameter length limits and metric bloat:** `mlflow.log_param()` is meant for short key-value settings (and has backend length limits), not entire 4,000-character system prompts or JSON documents. Log the `prompt_version` as a param and save the full prompt text as an **artifact**.
- **Metric comparability drift:** Comparing `faithfulness` from an old run scored by Judge A against a new run scored by Judge B is apples-to-oranges. Log `judge_model` and `rubric_version` on every eval run.

### Tunable knobs

| MLflow API | What to log | Example |
| --- | --- | --- |
| `mlflow.set_tag()` | Provenance & filtering metadata | `git_sha`, `dataset_version`, `judge_model` |
| `mlflow.log_params()` | Tuned configuration knobs | `chunk_size`, `top_k`, `lr`, `lora_r` |
| `mlflow.log_metrics()` | Quantitative quality, latency, cost | `recall_at_5`, `faithfulness`, `p95_ms` |
| `mlflow.log_artifact()` / `log_table()` | Large files & row-level diagnostics | `prompt.yaml`, `failures.csv` |

### Common mistakes
- **Forgetting `mlflow.start_run()` cleanup or nesting:** Unclosed runs or accidental reuse of active run IDs mix metrics from different experiments; always use the `with mlflow.start_run():` context manager.
- **Not logging failed or baseline runs:** Recording only your best run hides what you already tried and removes the baseline needed to measure progress.
- **Hardcoding credentials in `MLFLOW_TRACKING_URI`:** Use environment variables and IAM/OIDC roles for S3/GCS artifact access.

## Worked Example

A clean Python evaluation script using MLflow to track a RAG configuration sweep with full provenance:

```python
import subprocess
import mlflow


def get_git_sha() -> str:
    return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip()


mlflow.set_tracking_uri("http://mlflow.internal:5000")
mlflow.set_experiment("rag-golden-evals")

config = {
    "chunk_size": 512,
    "chunk_overlap": 64,
    "top_k": 8,
    "embedding_model": "text-embedding-3-small",
    "chat_model": "gpt-4o-mini-2024-07-18",
    "prompt_version": "v3",
}

with mlflow.start_run(run_name="hybrid-bm25-v3"):
    mlflow.set_tags({
        "git_sha": get_git_sha(),
        "dataset_version": "golden-v2.1",
        "judge_model": "gpt-4o-2024-08-06",
    })
    mlflow.log_params(config)

    # Run your RAG evaluation pipeline (placeholder results shown)
    metrics = {
        "recall_at_8": 0.89,
        "faithfulness_mean": 0.93,
        "p95_latency_ms": 1420.0,
        "avg_cost_usd": 0.0042,
    }
    mlflow.log_metrics(metrics)

    # Log detailed per-query outputs as an artifact for error analysis
    mlflow.log_artifact("outputs/eval_results.json", artifact_path="evals")
```

Every run in `rag-golden-evals` is now sortable by `faithfulness_mean`, `p95_latency_ms`, and `avg_cost_usd`, with exact code, dataset, and prompt versions attached.
