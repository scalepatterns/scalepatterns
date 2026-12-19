---
slug: data-poisoning
number: 303
title: Data Poisoning
track: ai-security
summary: >-
  Corrupting training, fine-tuning, or RAG corpora to implant backdoors or
  biased behavior.
prerequisites:
  - data-collection-ingestion
related:
  - owasp-top-10-for-llms
  - memory-poisoning
  - indirect-prompt-injection
  - regression-evals-in-ci
quiz:
  beginner:
    - question: What is data poisoning in AI systems?
      options:
        - >-
          Intentionally corrupting training, fine-tuning, or RAG knowledge-base
          data to skew model outputs or implant hidden triggers
        - Compressing a dataset with gzip before upload
        - Splitting a dataset into train and validation sets
        - Using cosine similarity on normalized vectors
      answer: 0
      explanation: >-
        Data poisoning targets the data supply chain—if an attacker alters what
        a model learns from or retrieves, the model reliably produces wrong or
        malicious answers.
    - question: How can a RAG system be poisoned without ever retraining the base LLM?
      options:
        - By changing the GPU driver version
        - >-
          By inserting false or adversarial documents into the indexed knowledge
          base or public wiki that RAG retrieves from
        - By switching from HTTP/1.1 to HTTP/2
        - By lowering temperature to 0
      answer: 1
      explanation: >-
        Because RAG grounds answers in retrieved chunks, poisoning a few
        high-ranking documents in the corpus directly corrupts model answers.
    - question: >-
        Which basic control helps defend a fine-tuning or RAG dataset against
        unauthorized edits?
      options:
        - Disabling all evaluation benchmarks
        - Allowing anonymous public writes to the production training bucket
        - >-
          Provenance tracking, write-access controls, and cryptographic/hash
          verification of approved data sources
        - Training on unverified web scrapes without filtering
      answer: 2
      explanation: >-
        Controlling who can write to training and RAG corpora—and verifying
        checksums and source provenance—prevents silent tampering.
  intermediate:
    - question: What is a "backdoor" (or sleeper trigger) in fine-tuning data poisoning?
      options:
        - A syntax error in YAML frontmatter
        - A forgotten SSH port on the GPU node
        - A missing primary key in Postgres
        - >-
          A rare trigger phrase in training examples that causes the model to
          behave normally on standard evals but emit a specific attacker-chosen
          output when the trigger appears
      answer: 3
      explanation: >-
        Because poisoned models still pass normal accuracy benchmarks, trigger
        backdoors can slip past standard evals unless data provenance and
        targeted anomaly/red-team checks are used.
    - question: >-
        Why is feeding unvetted user-feedback thumbs-up/down or chat logs
        directly into automated fine-tuning risky?
      options:
        - >-
          Coordinated users can submit biased or malicious examples that degrade
          or hijack the next model checkpoint
        - User feedback cannot be exported to JSONL
        - Fine-tuning deletes the base tokenizer
        - It breaks HNSW vector indexing
      answer: 0
      explanation: >-
        Automated feedback-to-training loops without moderation, deduplication,
        and human/eval gating let adversaries steer model behavior at scale.
    - question: >-
        How does immutable dataset versioning help recover from a suspected data
        poisoning incident?
      options:
        - Versioning automatically translates text to English
        - >-
          You can pinpoint which ingestion batch or dataset snapshot introduced
          the bad records, quarantine it, and roll back cleanly
        - It removes the need for backups
        - It doubles inference throughput
      answer: 1
      explanation: >-
        Without immutable snapshots and batch IDs on chunks/training rows, it is
        nearly impossible to know which records are clean vs. tainted.
scenario:
  prompt: |
    Your team runs an automated weekly pipeline that:
    1. Scrapes public forum posts and user-submitted support tips into your RAG
       vector store.
    2. Exports thumbs-up chat turns directly into a LoRA fine-tuning job that
       deploys automatically every Sunday.

    Identify the two data poisoning vectors here and design safeguards for both
    the RAG corpus and the fine-tuning loop.
  hints:
    - Separate trusted internal docs from untrusted public/user-submitted data.
    - >-
      Add ingestion validation, provenance/versioning, and CI eval gates before
      deployment.
  answer: |
    1. **RAG corpus poisoning:** Public forum posts and user tips are untrusted
       inputs that can inject false facts or indirect prompt injections into
       retrieval. *Fix:* Tag chunks with `trust_tier` (`verified_internal` vs.
       `community`), require moderation/approval before indexing community tips,
       and sanitize/scan text at ingestion.
    2. **Fine-tuning loop poisoning:** Auto-training on raw thumbs-up turns
       allows coordinated users to inject biased or backdoored examples. *Fix:*
       Never auto-deploy unreviewed user data into training; filter PII/injections,
       cap per-user/tenant contribution, require human/LLM-judge curation, and
       version datasets with SHA-256 manifests.
    3. **Pre-deploy eval gate:** Run golden-dataset accuracy, faithfulness, and
       adversarial safety evals on every new LoRA checkpoint and block Sunday
       rollout automatically if any metric regresses.
---

## Beginner

**Data poisoning** occurs when an attacker intentionally corrupts the data an AI system learns from (training or fine-tuning datasets) or retrieves from (RAG vector databases). Instead of attacking the prompt at runtime, the attacker tampers with the underlying knowledge so the model produces wrong, biased, or unsafe outputs on its own.

**Analogy:** If a student studies from a textbook where someone secretly swapped a few key formulas, the student will confidently give wrong answers on the exam—even when nobody is whispering bad advice in their ear during the test.

```mermaid
flowchart TD
  Sources["External / User Data Sources"] --> Gate["Ingestion Gate (Auth + Sanitize + Scan)"]
  Gate -- "Untrusted / Anomalous" --> Quarantine["Quarantine for Review"]
  Gate -- "Verified" --> Versioned[("Versioned Corpus / Dataset + Provenance")]
  Versioned --> RAG["RAG Index (Trust-Tier Metadata)"]
  Versioned --> Train["Fine-Tuning Pipeline"]
  Train --> EvalGate["Safety & Regression Eval Gate"]
  EvalGate -- "Pass" --> Deploy["Deploy Checkpoint"]
```

### Two main types of data poisoning
- **Training / fine-tuning poisoning:** Injecting corrupted examples into `.jsonl` training files or public datasets to degrade accuracy or plant hidden trigger behaviors.
- **RAG corpus poisoning:** Inserting false or adversarial documents into wikis, tickets, or public feeds indexed by your retriever.

## Intermediate

Defending against data poisoning requires treating **training data and RAG corpora like production code**—with access control, review gates, provenance tracking, and rollback capability.

### Trade-offs and failure modes
- **Data freshness vs. vetting:** Auto-indexing live community posts or user feedback keeps knowledge fresh, but removes the review barrier that stops poisoned entries. Use a `trust_tier` field or staging queue for unverified sources.
- **Stealthy backdoors:** Poisoned fine-tuning examples often leave standard accuracy benchmarks unchanged while only misfiring on specific rare phrases, so standard evals alone won't catch them without dataset-level anomaly checks and red-team probes.
- **Supply-chain dataset risks:** Downloading third-party fine-tuning datasets or pre-built embeddings without verifying checksums or inspecting samples exposes you to upstream poisoning.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Per-contributor training cap | `1%–5%` max of batch | Prevents one user/bot from dominating fine-tuning updates |
| Trust-tier weighting | Verified `1.0` vs. community `0.5` | Keeps authoritative docs ranked above unvetted posts |
| Dataset snapshot retention | Last `5–10` immutable versions | Enables fast rollback if poisoning is discovered |
| Pre-deploy eval gate | `0%` safety regression allowed | Blocks tainted checkpoints before production traffic |

### Common mistakes
- **Auto-training on raw user feedback without moderation:** Always curate, deduplicate, and rate-limit user-derived training samples.
- **No `ingestion_batch_id` or `source_url` on RAG chunks:** Without batch metadata, you cannot purge a poisoned source cleanly.
- **Loading untrusted serialized model/data files (`pickle`):** Use safe formats like `safetensors`, Parquet, or JSONL.

## Worked Example

Below is an unsafe training-set builder that appends raw user feedback straight into fine-tuning, contrasted with a gated ingestion helper that enforces per-user caps, injection/PII checks, and SHA-256 dataset versioning.

```python
# VULNERABLE: dumps unvetted user feedback directly into training JSONL
def append_training_sample_vulnerable(user_prompt: str, reply: str, path: str):
    import json
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps({"prompt": user_prompt, "completion": reply}) + "\n")


# DEFENSIVE: validate source, enforce per-user cap, scan for injections, hash batch
import hashlib, json
from collections import Counter

def build_curated_dataset(
    candidates: list[dict],
    scanner,
    max_per_user: int = 5,
) -> tuple[list[dict], str]:
    approved: list[dict] = []
    user_counts: Counter[str] = Counter()

    for item in candidates:
        uid = item["user_id"]
        if user_counts[uid] >= max_per_user:
            continue  # Prevent one user from flooding the fine-tuning batch
        if not item.get("human_reviewed"):
            continue
        if scanner.has_pii_or_injection(item["prompt"]) or scanner.has_pii_or_injection(item["completion"]):
            continue

        approved.append({
            "prompt": item["prompt"],
            "completion": item["completion"],
            "source_id": item["record_id"],
        })
        user_counts[uid] += 1

    manifest_bytes = json.dumps(approved, sort_keys=True).encode("utf-8")
    dataset_sha256 = hashlib.sha256(manifest_bytes).hexdigest()
    return approved, dataset_sha256
```
