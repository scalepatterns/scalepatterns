---
slug: data-collection-ingestion
number: 152
title: Data Collection and Ingestion
track: ai-rag
summary: >-
  Incremental pipelines that extract, clean, deduplicate, and sync source
  documents for RAG.
prerequisites: []
related:
  - document-parsing
  - chunking-strategies
  - access-control-in-rag
quiz:
  beginner:
    - question: >-
        Why do production RAG systems use incremental ingestion instead of
        re-indexing every document on every run?
      options:
        - Vector databases cannot store more than 1,000 chunks
        - >-
          Re-embedding unchanged documents wastes compute, money, and API quota
          while slowing down freshness
        - Incremental ingestion automatically fixes OCR typos
        - Full re-indexing deletes PostgreSQL foreign keys
      answer: 1
      explanation: >-
        Embedding models and parsers cost time and money. Tracking content
        hashes or modified timestamps lets the pipeline process only new,
        updated, or deleted files.
    - question: >-
        What is the main purpose of deduplication during document ingestion?
      options:
        - >-
          Preventing identical or near-identical copies from crowding out
          diverse results in top-k retrieval
        - Increasing the dimensionality of embedding vectors
        - Converting PDFs into PNG images
        - Disabling metadata filtering at query time
      answer: 0
      explanation: >-
        If five copies of the same policy exist in the corpus, all top-5
        retrieved chunks may be the exact same paragraph, starving the LLM of
        other relevant context.
    - question: >-
        What happens if a source document is deleted in Google Drive or Notion
        but the RAG ingestion pipeline only handles creates and updates?
      options:
        - The vector database automatically detects the deletion via DNS
        - The embedding model stops returning vectors for that tenant
        - >-
          Stale chunks remain searchable and the assistant can cite deleted or
          outdated information
        - Cosine similarity drops to zero for all queries
      answer: 2
      explanation: >-
        Without tombstone or deletion sync, deleted documents become ghost
        chunks in the index that continue to surface in answers.
  intermediate:
    - question: >-
        Which pattern ensures updating a multi-chunk document does not leave
        orphaned old chunks behind?
      options:
        - >-
          Store a stable source document ID on every chunk and atomically
          delete-then-insert (or soft-swap versions) per document
        - Append new chunks with random UUIDs and rely on cosine similarity
        - Only update the first chunk of each document
        - Disable HNSW indexing during writes
      answer: 0
      explanation: >-
          When a document shrinks from 12 chunks to 8 chunks, overwriting by
          chunk index leaves chunks 9-12 orphaned. Deleting or deactivating by
          parent document ID avoids stale leftovers.
    - question: >-
        Why should access control metadata (ACLs) be captured during ingestion
        rather than added later?
      options:
        - ACLs cannot be stored in JSON
        - >-
          Permissions belong to the source system and must be attached to every
          chunk so retrieval never leaks unauthorized documents
        - Embedding models require ACL strings inside the vector
        - Capturing ACLs at query time doubles BM25 speed
      answer: 1
      explanation: >-
        Source systems like Confluence, Slack, or SharePoint own document
        permissions. Syncing ACLs alongside content enables strict
        pre-filtering at query time.
    - question: >-
        In a high-throughput ingestion pipeline, why is content-hash comparison
        paired with a versioned pipeline config hash?
      options:
        - To compress vectors from float32 to int8
        - To bypass source API rate limits
        - To sort search results alphabetically
        - >-
          So changing the chunk size or embedding model triggers re-ingestion
          even when the raw source file has not changed
      answer: 3
      explanation: >-
        If you only hash raw file bytes, upgrading your chunker or embedding
        model will silently skip unchanged files, leaving mixed index versions.
        Including a pipeline config hash forces clean re-processing when needed.
scenario:
  prompt: |
    Your company's internal RAG assistant indexes 40,000 Confluence pages and S3 PDFs every night using a cron job that wipes the vector table and re-embeds everything from scratch.
    Recently, the job started taking 5 hours, hitting embedding API rate limits, and users complain that deleted HR policies still appear when the job fails halfway through.

    Redesign the ingestion pipeline to make it fast, resilient, and accurate.
  hints:
    - Think about how to detect unchanged files and handle partial failures without wiping the live index.
    - Consider what happens when a document is edited to be shorter or deleted at the source.
  answer: |
    1. **Incremental sync via watermarks and content hashes:** Poll source change logs (or S3 event notifications) using `updated_at` / cursor checkpoints, and compute a SHA-256 hash of normalized text plus the current `pipeline_version` (chunker + embedding model). Skip files whose combined hash matches the stored state.
    2. **Atomic per-document replacement:** Tag every chunk with `source_doc_id` and `ingestion_version`. Inside a transaction (or blue/green collection swap for full rebuilds), delete or deactivate prior chunks for that `source_doc_id` before inserting the new chunks so shrinking documents never leave orphaned chunks and partial runs never wipe the entire index.
    3. **Deletion propagation (tombstones):** Reconcile deleted IDs via webhook events or periodic ID-list diffs against the source system and remove their chunks immediately.
    4. **Queue-backed workers with backoff:** Push changed `source_doc_id` jobs onto a background queue with bounded concurrency and exponential backoff for embedding API rate limits, plus a dead-letter queue for malformed files.
---

## Beginner

**Data collection and ingestion** is the pipeline that pulls raw files from source systems (like S3, Notion, Confluence, Google Drive, or databases), cleans and deduplicates them, attaches metadata, and keeps the search index synchronized as sources change.

**Analogy:** Think of a library catalog. If a librarian threw away every index card every night and re-read every book in the building just because three new books arrived and one was removed, the library would never open on time. Instead, they track what changed and update only those cards.

```mermaid
flowchart TD
  Source["Source Systems (S3, Notion, DB)"] --> Detect["Detect New, Updated, or Deleted Docs"]
  Detect --> Hash{"Content + Config Hash Changed?"}
  Hash -- "No" --> Skip["Skip Document"]
  Hash -- "Yes" --> Extract["Parse, Clean, and Deduplicate"]
  Extract --> Meta["Attach ACLs and Metadata"]
  Meta --> Index["Upsert Chunks and Delete Stale IDs"]
```

### When to use full vs. incremental ingestion
- **Full ingestion:** Best for small corpora (under a few thousand documents), initial backfills, or blue/green index migrations when changing embedding models.
- **Incremental ingestion:** Essential for production corpora where documents change daily, API rate limits apply, or users expect fresh updates within minutes.

### What metadata to capture upfront
- **Source identity:** `source_doc_id`, URL, title, and `updated_at` timestamp.
- **Access controls (ACLs):** Allowed user IDs, group IDs, or tenant IDs so unauthorized users never see restricted chunks.
- **Lineage:** Checksum, parser version, and embedding model version for safe rollbacks and debugging.

## Intermediate

Production ingestion is a distributed state-synchronization problem. Treating it as a one-off script leads to stale answers, duplicate chunks, and silent index corruption when jobs fail mid-run.

### Trade-offs and failure modes
- **Orphaned chunks on update:** If document `D1` previously had 10 chunks and an edit reduces it to 6 chunks, naive upserts by `(doc_id, chunk_index)` leave chunks 7 through 10 in the index. Always delete by `source_doc_id` or swap an active `version_id` atomically.
- **Near-duplicate pollution:** Boilerplate headers, email signatures, or mirrored folders create duplicate chunks that fill `top-k` slots with identical text. Exact hashing (SHA-256) removes identical files, while MinHash/SimHash or fuzzy deduplication catches near-duplicates.
- **Mixed-version indexes:** Upgrading an embedding model without re-indexing old documents places vectors from incompatible vector spaces in the same table, breaking cosine similarity.
- **Ghost deletions:** Polling only `updated_after` endpoints misses hard deletes unless the source exposes a deletion log or you periodically diff active IDs.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Sync interval | `1 min – 24 hr` | Balances data freshness against source API quota |
| Embedding batch size | `32 – 256 chunks` | Maximizes throughput without exceeding token-per-request limits |
| Worker concurrency | `4 – 32 workers` | Controls ingestion speed vs. upstream rate-limit `429` errors |
| Dedup similarity threshold | `0.85 – 0.95` Jaccard | Filters near-duplicate boilerplate without dropping distinct revisions |

### Common mistakes
- **Wiping the live table before re-indexing:** Any mid-run crash leaves users with an empty or half-built knowledge base.
- **Ignoring source permissions:** Attaching ACLs as an afterthought requires re-ingesting the entire corpus later.
- **No dead-letter queue (DLQ):** One corrupted PDF crashing the worker loop blocks all subsequent fresh documents.

## Worked Example

Below is an idempotent Python ingestion worker pattern that checks a composite hash (`content_hash` + `pipeline_version`), replaces chunks per `source_doc_id`, and avoids orphaned chunks:

```python
import hashlib
from dataclasses import dataclass

PIPELINE_VERSION = "chunk512_emb-v3"


@dataclass
class SourceDoc:
    source_doc_id: str
    raw_bytes: bytes
    acl_groups: list[str]
    updated_at: str


def compute_fingerprint(raw_bytes: bytes) -> str:
    h = hashlib.sha256()
    h.update(PIPELINE_VERSION.encode("utf-8"))
    h.update(b":")
    h.update(raw_bytes)
    return h.hexdigest()


def ingest_document(doc: SourceDoc, state_store, parser, chunker, embedder, vector_db) -> str:
    fingerprint = compute_fingerprint(doc.raw_bytes)
    if state_store.get_fingerprint(doc.source_doc_id) == fingerprint:
        return "skipped"

    clean_text = parser.parse(doc.raw_bytes)
    chunks = chunker.split(clean_text)
    vectors = embedder.embed_batch([c.text for c in chunks])

    records = [
        {
            "id": f"{doc.source_doc_id}#{idx}",
            "source_doc_id": doc.source_doc_id,
            "text": chunk.text,
            "vector": vec,
            "acl_groups": doc.acl_groups,
            "updated_at": doc.updated_at,
        }
        for idx, (chunk, vec) in enumerate(zip(chunks, vectors))
    ]

    # Atomic replace per source_doc_id prevents orphaned chunks if chunk count shrank.
    vector_db.replace_by_source_id(doc.source_doc_id, records)
    state_store.save_fingerprint(doc.source_doc_id, fingerprint)
    return "updated"
```
