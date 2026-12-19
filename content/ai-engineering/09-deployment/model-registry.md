---
slug: model-registry
number: 315
title: Model Registry
track: ai-deployment
summary: >-
  Centralized catalog tracking model artifacts, lineage, stage tags, and
  approval metadata.
prerequisites:
  - model-versioning
related:
  - mlflow-experiment-tracking
  - rollbacks
  - eval-gates-in-ci
quiz:
  beginner:
    - question: What is a Model Registry in an MLOps stack?
      options:
        - >-
          A centralized catalog that stores versioned model artifacts, lineage
          metadata, and deployment stage aliases
        - A Python package for formatting code
        - A browser extension for inspecting HTML
        - A replacement for Docker containers
      answer: 0
      explanation: >-
        A model registry acts as the single source of truth for trained or
        fine-tuned models, tracking versions, eval metrics, lineage, and which
        version is promoted to staging or production.
    - question: >-
        Why should you avoid passing model weights around via shared Slack links
        or ad-hoc S3 paths like `s3://bucket/final_v2_REAL.pt`?
      options:
        - S3 refuses `.pt` file extensions
        - >-
          Ad-hoc paths lose lineage (which data and code trained the model) and
          make rollbacks error-prone
        - Slack compresses weights to 1-bit precision
        - Python cannot read files from S3
      answer: 1
      explanation: >-
        Without a registry, teams lose track of which dataset, hyperparameters,
        and eval scores produced a checkpoint, turning incident rollbacks into
        guesswork.
    - question: >-
        What does promoting a model version to an alias like `champion` or
        `production` in a registry achieve?
      options:
        - It retrains the model automatically
        - It deletes all previous model versions
        - >-
          Serving pipelines can pull the approved alias without hardcoding raw
          S3 paths, and rollbacks become an instant alias update
        - It bypasses container image scanning
      answer: 2
      explanation: >-
        Stage aliases decouple deployment pipelines from manual path edits and
        make promoting or rolling back a version atomic and auditable.
  intermediate:
    - question: >-
        Which set of lineage metadata is most critical to attach to every
        registered fine-tuned LLM or reranker?
      options:
        - Only the developer's first name
        - The local laptop's Wi-Fi SSID
        - Only the file size in megabytes
        - >-
          Base model revision, training dataset version/hash, Git commit SHA,
          hyperparameters, and offline eval scores
      answer: 3
      explanation: >-
        Full lineage lets you reproduce any model, audit training data
        provenance, and verify eval scores before approving a promotion.
    - question: >-
        In modern MLflow Model Registry workflows, why are flexible model
        **aliases** (e.g., `@champion`, `@challenger`) preferred over fixed
        legacy stages (`Staging`, `Production`)?
      options:
        - >-
          Aliases allow multiple named deployment targets (such as canary,
          shadow, or region-specific pointers) without rigid two-stage limits
        - Legacy stages delete the model weights after 7 days
        - Aliases automatically quantize weights to INT4
        - Legacy stages only work on Windows
      answer: 0
      explanation: >-
        Aliases support flexible promotion patterns—like `@champion` vs.
        `@challenger` for A/B or shadow testing—and each alias points to an
        immutable numbered model version.
    - question: >-
        How should a model registry integrate with CI/CD before a new version
        receives the `@champion` alias?
      options:
        - Anyone can overwrite `@champion` without tests
        - >-
          Automated eval gates verify the candidate beats or matches baseline
          thresholds, then an approval step updates the alias and triggers
          deployment
        - The registry directly SSHs into production GPUs
        - The registry disables health checks
      answer: 1
      explanation: >-
        Gating alias promotion behind automated evals and audit-logged approvals
        ensures unvetted checkpoints never reach production serving.
scenario:
  prompt: >
    Your ML team fine-tunes a domain-specific reranker and a LoRA adapter every
    two weeks.

    Currently, checkpoints are saved to
    `s3://ml-team/models/reranker_march_fix2/` and engineers manually copy the
    S3 path into Kubernetes YAML.

    Last week, a new checkpoint degraded production `Recall@10` by 12%, and it
    took 3 hours to figure out which older S3 folder was the previous good
    version.


    Design a Model Registry workflow (using MLflow or an equivalent registry)
    that fixes lineage tracking, safe promotion, and fast rollback.
  hints:
    - 'Connect training runs to registered immutable versions (`v1`, `v2`, ...).'
    - 'Use mutable aliases (`@challenger`, `@champion`) gated by eval thresholds.'
  answer: >
    1. **Register every candidate from its tracked training run:** Log the
    weights, base model SHA, dataset hash, Git commit, and eval metrics in
    MLflow, then register the artifact under a canonical name (e.g.,
    `rag-reranker`), creating immutable versions (`v1`, `v2`, `v3`).

    2. **Promote via aliases, not hardcoded S3 paths:** Point staging/shadow
    traffic to `models:/rag-reranker@challenger` and production serving to
    `models:/rag-reranker@champion`.

    3. **Enforce eval gates on promotion:** Require a CI/CD check confirming
    `Recall@10` and latency on the golden dataset meet thresholds before moving
    `@champion` to the new version.

    4. **Instant rollback:** If production metrics degrade, reassign `@champion`
    back to the previous known-good version (`v2`) and reload/redeploy the
    serving pods—taking seconds instead of 3 hours of S3 archaeology.
---

## Beginner

A **Model Registry** is a centralized catalog for storing, versioning, and governing trained or fine-tuned models (such as LoRA adapters, custom embeddings, rerankers, or classifiers). Instead of scattering `.safetensors` or `.pt` files across ad-hoc cloud folders, a registry gives every model a canonical name, immutable version numbers (`1, 2, 3...`), lineage metadata, and deployment aliases.

**Analogy:** If Docker Hub or ECR is the registry for your container images, a Model Registry is the equivalent warehouse for your model weights—complete with inspection tags, version history, and "Approved for Production" stamps.

```mermaid
flowchart LR
  Train["Tracked Training Run"] --> Reg["Model Registry (rag-reranker v3)"]
  Reg --> Tag["Set Alias @challenger"]
  Tag --> Gate["Eval Gate + Shadow Test"]
  Gate -- "Pass" --> Prod["Move @champion -> v3"]
  Gate -- "Fail" --> Rollback["Keep @champion -> v2"]
```

### When to use a model registry
- **Fine-tuned LLMs, LoRA adapters, or custom embedding/reranker models:** Whenever your team produces its own weights or adapters.
- **Regulated or multi-team environments:** When you need an audit trail showing *who* approved a model, *what* data trained it, and *what* eval scores it achieved.

### When you do not need a heavy model registry
- **Pure prompt-only apps calling external APIs:** If you never train or host custom weights, **prompt versioning** and pinned provider model snapshots are sufficient.

## Intermediate

A model registry sits at the handoff between **experimentation** (training/fine-tuning) and **production serving**. Without clear governance, registries become dumping grounds for unvetted checkpoints.

### Trade-offs and failure modes
- **Immutable versions vs. mutable aliases:** Version numbers (`v1`, `v2`) must be immutable—never overwrite `v2` with new bytes. Use mutable aliases (`@challenger`, `@champion`) or tags (`staging`, `prod`) to point serving systems at the active version.
- **Missing lineage breaks audits and debugging:** Storing weights without recording the **training dataset version**, **base model revision**, **code commit SHA**, and **tokenizer/config files** means you cannot reproduce a model if you need to retrain or patch it.
- **Large artifact download bottlenecks:** Pulling a 14 GB model from a registry during pod autoscaling causes slow cold starts. Serving infrastructure should either cache registry artifacts on regional storage or bake approved weights into immutable serving images.
- **Model + code coupling:** A newly registered model may require updated preprocessing or a new prompt template. Tag compatible app versions or bundle inference signatures (`input_example` / schema) in the registry entry.

### Tunable knobs

| Feature | Typical practice | Purpose |
| --- | --- | --- |
| Versioning | Auto-incrementing immutable `v1, v2...` | Prevents silent overwrites |
| Aliases | `@champion`, `@challenger`, `@previous` | Enables canary/shadow routing and 1-step rollback |
| Required metadata | `git_sha`, `dataset_hash`, `base_model`, `eval_score` | Enforces reproducibility before promotion |
| Retention policy | Keep all `@champion` + last `N` candidates | Bounds object storage costs without losing rollback history |

### Common mistakes
- **Registering every failed experiment:** Only register candidate models that passed basic training and sanity checks; keep raw exploration in experiment tracking.
- **Skipping schema/signature checks:** Registering weights without recording expected input/output shapes or tokenizer versions causes runtime crashes in serving pods.
- **Allowing unapproved manual overrides in prod:** Require CI eval checks and peer approval before moving the `@champion` alias.

## Worked Example

Using the **MLflow Model Registry** Python client to register a fine-tuned model from a run, attach lineage tags, and promote via aliases:

```python
import mlflow
from mlflow import MlflowClient

client = MlflowClient()
model_name = "support-reranker"

# 1. Register a vetted run's model artifact as a new immutable version
run_id = "8f4c2a19b7d14e9a8c3f1234567890ab"
mv = mlflow.register_model(
    model_uri=f"runs:/{run_id}/model",
    name=model_name,
)

# 2. Attach lineage and eval metadata
client.set_model_version_tag(model_name, mv.version, "base_model", "BAAI/bge-reranker-v2-m3")
client.set_model_version_tag(model_name, mv.version, "eval_mrr_at_10", "0.874")

# 3. Point @challenger to the new version for shadow/eval validation
client.set_registered_model_alias(model_name, "challenger", mv.version)

# 4. After eval gates pass, promote @champion (and keep rollback straightforward)
client.set_registered_model_alias(model_name, "champion", mv.version)
```

Serving code loads `models:/support-reranker@champion` rather than a hardcoded S3 URI. If an incident occurs, reassigning `@champion` back to the prior version number immediately restores the previous artifact on the next reload or rollout.
