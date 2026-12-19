---
slug: model-versioning
number: 314
title: Model Versioning
track: ai-deployment
summary: >-
  Pinning exact model snapshots and weights to prevent silent provider-side
  regressions.
prerequisites:
  - model-selection
related:
  - prompt-versioning
  - model-registry
  - model-drift
quiz:
  beginner:
    - question: >-
        Why should production AI services pin a dated model snapshot ID instead
        of a floating alias like `-latest`?
      options:
        - Floating aliases cost 10x more per token
        - Dated snapshots do not require an API key
        - >-
          A provider can silently update a floating alias behind the scenes,
          changing your app's behavior without a code deploy
        - Floating aliases disable HTTPS
      answer: 2
      explanation: >-
        When a provider points a floating alias to a newer checkpoint, your
        prompts, JSON parsers, or eval metrics can regress overnight without any
        change in your repository.
    - question: >-
        How should you pin an open-weight model downloaded from a hub like
        Hugging Face for production builds?
      options:
        - By branch name `main` only
        - By omitting the version string altogether
        - By copying the model's marketing blog post URL
        - By exact commit SHA revision or verified artifact digest
      answer: 3
      explanation: >-
        The `main` branch of a model repo can receive updated weights or
        tokenizer files; pinning a specific commit SHA guarantees identical
        bytes across builds.
    - question: >-
        What should happen before upgrading production from one pinned model
        snapshot to a newer one?
      options:
        - >-
          Run your regression eval suite against the candidate snapshot and
          compare quality, format compliance, latency, and cost
        - Delete the old golden dataset
        - Disable all monitoring alerts for 48 hours
        - Switch 100% of traffic immediately without testing
      answer: 0
      explanation: >-
        Model upgrades are behavior changes; treating them like dependency
        upgrades—with eval gates and staged rollout—prevents surprise
        regressions.
  intermediate:
    - question: >-
        You upgrade an embedding model from `v1` to `v2` in a RAG system. Why
        can you NOT simply swap the API model name in production config without
        re-indexing?
      options:
        - Embedding APIs only accept SQL queries
        - >-
          Embedding `v2` outputs incompatible vector spaces, so new query
          embeddings will not align with stored `v1` document vectors
        - Vector databases automatically delete tables when model names change
        - '`v2` embeddings cannot be stored in Postgres'
      answer: 1
      explanation: >-
        Different embedding model versions produce incompatible vector spaces;
        you must re-embed the corpus into a new index/column and cut over
        atomically, or store `embedding_model_version` per index.
    - question: >-
        A cloud provider announces that your pinned model snapshot will be
        deprecated in 60 days. What is the safest migration pattern?
      options:
        - Ignore the notice until the endpoint returns HTTP 404
        - Point production to `-latest` permanently
        - >-
          Run offline evals on the replacement snapshot, tune prompts if needed,
          shadow-test or canary a small % of live traffic, then cut over
        - Remove all structured output schemas
      answer: 2
      explanation: >-
        Proactive offline evals plus shadow/canary rollout catch subtle format
        or verbosity shifts while keeping an instant rollback path until the old
        snapshot retires.
    - question: >-
        Why should your production observability traces record the exact
        `model_version` returned in the API response alongside the requested
        model string?
      options:
        - To bypass rate limits
        - Because OpenAI requires clients to echo the string back in headers
        - To compress JSON payloads
        - >-
          To verify which exact snapshot actually served the request and
          correlate latency or quality shifts
      answer: 3
      explanation: >-
        Logging the server-reported model snapshot ID proves which checkpoint
        handled each request—essential when debugging sudden drift or verifying
        a canary rollout.
scenario:
  prompt: >
    On Tuesday morning, your customer-facing extraction pipeline's JSON parse
    failure rate jumps from 0.2% to 9%, even though your team merged zero code
    or prompt changes overnight.

    Checking the config, you see `MODEL_NAME="gpt-4o-mini"` (a floating alias)
    and no `model` field logged on response traces.

    Meanwhile, the RAG team is about to upgrade their embedding model without
    planning a re-index.


    Explain what likely happened to the extraction pipeline, how to fix both
    teams' workflows, and how to handle embedding model upgrades safely.
  hints:
    - >-
      Distinguish floating aliases from pinned dated snapshots, and check
      provider deprecation lifecycles.
    - >-
      Remember that embedding vectors from two different model versions are not
      comparable.
  answer: >
    1. **Root cause:** The provider likely updated the floating `gpt-4o-mini`
    alias to a newer underlying checkpoint with slightly different formatting
    behavior, causing an unannounced behavioral shift.

    2. **Pin LLM snapshots:** Switch config to an explicit dated snapshot (e.g.,
    `gpt-4o-mini-2024-07-18`), log the response's `model` field on every trace,
    and treat model bumps as PRs gated by CI regression evals and canary
    rollouts.

    3. **Safe embedding model upgrades:** Never mix `v1` and `v2` embeddings in
    the same vector index. Create a new versioned index/table (e.g.,
    `chunks_embed_v2`), backfill all documents with the new embedding model,
    verify `Recall@k` on a golden retrieval set, and atomically switch the read
    alias.
---

## Beginner

**Model versioning** is the practice of pinning exact, immutable model snapshots, weight digests, and embedding versions in your application configuration—rather than relying on floating names like `latest`—so your AI system's behavior does not change unexpectedly.

**Analogy:** Pinning a model version is like locking `uv.lock` or `package-lock.json` for your Python dependencies. You would never let a third-party library auto-upgrade itself in production at 3 a.m. without running tests first; model weights deserve the exact same control.

```mermaid
flowchart LR
  Pin["Pinned Snapshot (e.g. model-2024-07-18)"] --> Prod["Production Traffic"]
  New["New Candidate Snapshot"] --> Eval["Offline + CI Eval Gate"]
  Eval -- "Pass" --> Canary["Canary / Shadow Rollout"]
  Eval -- "Fail" --> Tune["Tune Prompt or Reject Upgrade"]
  Canary -- "Healthy" --> Cutover["Update Pinned Version"]
```

### When to pin model versions
- **Every production LLM call:** Pin the provider's dated snapshot ID instead of the unversioned alias.
- **Self-hosted weights:** Pin the exact Hugging Face commit SHA or container image digest (`@sha256:...`).
- **Embedding pipelines:** Always tag every vector index with the exact embedding model ID and version.

### When floating aliases are acceptable
- **Throwaway experiments:** Quick local exploration where reproducibility is not yet required.

## Intermediate

Models are probabilistic dependencies: even a minor checkpoint update can shift refusal boundaries, verbosity, tool-call frequency, or JSON compliance.

### Trade-offs and failure modes
- **Stability vs. deprecation:** Pinned snapshots protect you from silent overnight changes, but providers eventually retire older snapshots (often with 3–12 months notice). You still need a scheduled upgrade cadence so you are never forced into an emergency migration on deprecation day.
- **Embedding space incompatibility:** Unlike chat models where you can canary `v2` on 10% of requests instantly, **embedding model versions are not backward-compatible**. Querying a `v1` vector index with a `v2` query embedding produces meaningless similarity scores. Upgrades require a dual-index backfill and atomic read-alias cutover.
- **Fine-tuned and LoRA checkpoints:** A LoRA adapter is strictly coupled to the exact base model weights and tokenizer revision it was trained on. Changing the base model version silently breaks or degrades the adapter.

### Tunable knobs

| Artifact | How to pin | Upgrade verification |
| --- | --- | --- |
| Closed LLM API | Dated snapshot ID (e.g., `...-2024-07-18`) | CI eval gate + shadow/canary traffic |
| Open-weight LLM | Git/Hub commit SHA + SHA-256 weight digest | Eval gate + TTFT/VRAM benchmark |
| Fine-tuned / LoRA | Immutable registry version + `base_model_sha` | Eval gate on held-out + golden sets |
| Embedding model | Versioned index name (`docs_v2`) | Full backfill + `Recall@k` comparison |

### Common mistakes
- **Upgrading prompt + model simultaneously:** If quality drops, you will not know whether the prompt edit or the new model caused it. Upgrade one variable at a time.
- **Forgetting to pin tokenizer / chat template:** For open-weight models, a tokenizer or chat-template change on `main` can alter special tokens and ruin accuracy even if weights stay the same.
- **Mixing old and new embeddings in one table:** Always store `embedding_model_version` or write to a separate versioned index during migrations.

## Worked Example

A clean model configuration and upgrade workflow using pinned snapshot IDs, response-level logging, and versioned embedding table names:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class ModelConfig:
    chat_model: str = "gpt-4o-mini-2024-07-18"
    fallback_chat_model: str = "claude-3-5-haiku-20241022"
    embedding_model: str = "text-embedding-3-small"
    embedding_index_version: str = "v1"

    @property
    def vector_table_name(self) -> str:
        return f"doc_chunks_{self.embedding_index_version}"
```

When downloading open-weight models in a Dockerfile or build script, pin the exact Hugging Face commit SHA rather than `main`:

```python
from huggingface_hub import snapshot_download

# Pinned to an immutable commit hash, not the mutable "main" branch
local_dir = snapshot_download(
    repo_id="Qwen/Qwen2.5-7B-Instruct",
    revision="a09a35458c702b33eeacc393d103063234e8bc28",
    local_dir="/models/qwen2.5-7b",
)
```

Pinning both API snapshots and open-weight commit hashes ensures every environment—local, CI, staging, and production—runs the exact same model bytes.
