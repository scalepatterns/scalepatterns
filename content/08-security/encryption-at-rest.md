---
slug: encryption-at-rest
number: 72
title: Encryption at Rest
track: security
summary: >-
  Encryption at rest protects stored data on disks, volumes, databases, and
  backups from unauthorized physical or snapshot access.
prerequisites:
  - secrets-management
related:
  - encryption-in-transit
  - iam
  - backups
quiz:
  beginner:
    - question: What threat does encryption at rest primarily protect against?
      options:
        - >-
          Unauthorized reading of raw storage media, stolen disk drives, or
          leaked database snapshots and backups
        - A SQL injection attack through the application login form
        - Cross-site scripting in the user's browser
        - Volumetric UDP flood DDoS attacks
      answer: 0
      explanation: >-
        Encryption at rest ensures that anyone who steals a physical disk,
        snapshot, or backup file cannot read the data without access to the
        decryption keys in KMS.
    - question: 'In envelope encryption, what is the difference between a DEK and a KEK?'
      options:
        - >-
          The KEK encrypts the data directly, while the DEK is sent to the
          browser
        - >-
          The DEK encrypts the actual data, while the KEK (stored in KMS)
          encrypts the DEK
        - DEKs are asymmetric RSA keys and KEKs are passwords
        - There is no difference; both terms mean the same key
      answer: 1
      explanation: >-
        A Data Encryption Key (DEK) encrypts large payloads locally for speed,
        and a Key Encryption Key (KEK) in KMS wraps (encrypts) the DEK so KMS
        never needs to see the bulk data.
    - question: >-
        Why is encrypting only the primary database volume not enough if backups
        are stored unencrypted?
      options:
        - Database indexes stop working
        - Unencrypted backups cannot be restored
        - >-
          An attacker who compromises an unencrypted backup or snapshot gets the
          entire dataset in plaintext
        - Volume encryption automatically deletes snapshots
      answer: 2
      explanation: >-
        Backups, WAL logs, read-replica snapshots, and object-store exports must
        all be encrypted with the same rigor as the primary volume.
  intermediate:
    - question: >-
        Why do cloud systems use envelope encryption instead of sending every
        database row to KMS for encryption?
      options:
        - Local DEKs never need to be authenticated
        - KMS cannot use AES-256
        - Envelope encryption disables key rotation
        - >-
          KMS APIs have payload size limits (e.g., 4 KB) and network round-trip
          latency/rate limits that would bottleneck bulk I/O
      answer: 3
      explanation: >-
        Calling KMS once to generate/unwrap a local DEK lets the service encrypt
        gigabytes locally at memory speed while keeping the KEK safely inside
        the HSM/KMS.
    - question: >-
        What is the main advantage of application-layer (client-side) field
        encryption over transparent disk/volume encryption?
      options:
        - >-
          It protects sensitive fields (like SSNs or tokens) even from DBAs,
          database backups, and SQL read-only compromises
        - It eliminates the need for TLS
        - It makes LIKE '%substring%' SQL queries faster
        - It requires zero key management
      answer: 0
      explanation: >-
        Transparent disk encryption only protects against raw storage theft—once
        the DB is running, any query returns plaintext. Application-layer
        encryption keeps sensitive columns encrypted inside the DB.
    - question: >-
        What happens if you rotate a KMS KEK without re-encrypting existing
        wrapped DEKs, and then delete the old KEK?
      options:
        - >-
          The database automatically decrypts and re-encrypts every row in the
          background
        - >-
          All existing data encrypted under DEKs wrapped by the deleted KEK
          becomes permanently unrecoverable
        - New KMS versions backward-compute the deleted key
        - Only indexes are lost
      answer: 1
      explanation: >-
        KMS key deletion is catastrophic if old ciphertexts still reference that
        key version. Always keep old KEK versions enabled for decryption or
        re-wrap DEKs before retiring a KEK.
scenario:
  prompt: >
    Your healthcare startup stores patient records in PostgreSQL on encrypted
    cloud block volumes, and ships nightly `pg_dump` backups to an S3 bucket.
    During an architecture review, you learn two things: (1) the S3 bucket has
    default encryption disabled and uses a shared IAM policy, and (2) support
    engineers with read-only DB access can `SELECT` plaintext national ID
    numbers.

    Design an encryption-at-rest strategy that addresses both the backup
    exposure and the sensitive-column exposure.
  hints:
    - >-
      Distinguish between storage/backup-level encryption and application-layer
      field encryption.
    - >-
      Think about how envelope encryption lets you encrypt fields without
      calling KMS on every row read, and how KMS key policies separate DBAs from
      PII.
  answer: >
    1. **Encrypt backups and S3 with KMS:** Enable SSE-KMS (with a
    customer-managed KEK) on the S3 backup bucket, require `aws:SecureTransport`
    (TLS), and restrict `kms:Decrypt` on the backup key strictly to the
    disaster-recovery role—not general developers.

    2. **Application-layer envelope encryption for national IDs:** Encrypt
    sensitive PII fields in the application before writing to PostgreSQL using
    AEAD (`AES-256-GCM`) with per-record or per-tenant DEKs wrapped by a KMS
    KEK.

    3. **Separate IAM privileges:** Grant `kms:Decrypt` on the PII KEK only to
    the application service role, so DBAs and support engineers running `SELECT`
    queries only see ciphertext.

    4. **Searchability & key rotation:** If exact-match lookup is needed, store
    a keyed HMAC-SHA256 blind index alongside the ciphertext. Enable automatic
    KEK rotation in KMS while keeping previous key versions for decrypting older
    wrapped DEKs.
---

## Beginner

**Encryption at rest** protects data while it sits on persistent storage—hard drives, SSDs, cloud block volumes, database files, object storage, and backups—so that stolen disks, leaked snapshots, or decommissioned hardware reveal only unreadable ciphertext.

**Analogy:** Encryption at rest is like locking sensitive paper files inside a fireproof safe before leaving the office. Even if someone breaks into the building overnight and carries the safe out (steals a disk or snapshot), they cannot read the documents without the combination (the KMS key).

```mermaid
flowchart TD
  App["Application Service"] -- "1. Request new DEK" --> KMS["KMS (holds KEK in HSM)"]
  KMS -- "2. Return plaintext DEK + wrapped DEK" --> App
  App -- "3. Encrypt data with plaintext DEK (AES-GCM)" --> Cipher["Ciphertext + Wrapped DEK"]
  Cipher -- "4. Store together, wipe plaintext DEK" --> DB["Database / Object Store"]
```

### When to use encryption at rest
- **Every production datastore and backup:** Enable volume/disk encryption, database TDE, and object-store SSE-KMS by default.
- **High-sensitivity PII or secrets:** Add application-layer field encryption when even DBAs or read-replica users must not see plaintext values.

### When disk encryption alone is not enough
- **Protecting against SQL injection or over-privileged DB users:** Disk encryption decrypts transparently when the OS/database is running; it does not stop a compromised application query from reading plaintext rows.

## Intermediate

Encryption at rest operates at three distinct layers, each defending against a different threat model: **storage/volume**, **database engine (TDE)**, and **application-layer (envelope) encryption**.

### Trade-offs and failure modes
- **Storage encryption vs. application encryption:** Volume encryption is transparent and zero-code, preserving all SQL indexes and range queries. Application-layer encryption protects data even from DBAs and DB compromises, but breaks range queries and `LIKE` searches unless you add blind indexes (HMAC).
- **Envelope encryption performance:** Calling KMS to encrypt every 200-byte record is slow and expensive. Generating a local Data Encryption Key (DEK) and wrapping it with a KMS Key Encryption Key (KEK) gives local AES-GCM throughput with centralized KMS auditability and access control.
- **Nonce/IV reuse in AES-GCM:** Reusing a 96-bit nonce with the same DEK catastrophically breaks AES-GCM confidentiality and authenticity. Always generate a fresh random nonce per encryption operation (or rotate DEKs well before $2^{32}$ encryptions).
- **Key deletion / crypto-shredding:** Losing or deleting a KEK makes every backup and row encrypted under it permanently unrecoverable. Enable key-deletion protection and multi-region key replication for DR.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Cipher algorithm | `AES-256-GCM` or `ChaCha20-Poly1305` | Provides authenticated encryption (confidentiality + integrity) |
| KEK rotation cadence | `365 days` (automatic in KMS) | Limits data encrypted under one key version |
| DEK reuse limit | `1 DEK per object` or `< 1M records` | Prevents nonce collision and limits blast radius |
| KMS data-key cache TTL | `1–5 minutes` (with max use count) | Cuts KMS API latency and cost for high-QPS services |

### Common mistakes
- **Storing the encryption key next to the encrypted data:** Keeping a static AES key in the same database or config file as the ciphertext defeats encryption at rest.
- **Unencrypted backups, logs, or temp files:** Sensitive columns often leak into `pg_dump` exports, WAL archives, or application debug logs.
- **Using ECB mode or unauthenticated CBC:** Always use AEAD (`AES-GCM`) so tampering with ciphertext is detected on decryption.

## Worked Example

Envelope encryption in Node.js using a KMS-wrapped DEK and `AES-256-GCM` with Associated Authenticated Data (`AAD`) to bind the ciphertext to its record ID:

```typescript
import crypto from "node:crypto";
import { KMSClient, GenerateDataKeyCommand, DecryptCommand } from "@aws-sdk/client-kms";

const kms = new KMSClient({});
const KEK_ID = "alias/prod-pii-kek";

export async function encryptField(plaintext: string, recordId: string) {
  // 1. Ask KMS for a fresh 256-bit DEK + its KEK-encrypted copy
  const { Plaintext: dek, CiphertextBlob: wrappedDek } = await kms.send(
    new GenerateDataKeyCommand({ KeyId: KEK_ID, KeySpec: "AES_256" })
  );

  // 2. Encrypt locally with AES-256-GCM and a fresh 96-bit random IV
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(dek!), iv);
  cipher.setAAD(Buffer.from(recordId)); // Prevents ciphertext swapping across rows

  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // 3. Store wrappedDek + iv + authTag + ciphertext; never store plaintext dek
  return {
    wrappedDek: Buffer.from(wrappedDek!).toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}
```

1. **KMS never sees the PII:** Only the 32-byte DEK crosses the KMS boundary.
2. **AAD binding:** Passing `recordId` as `AAD` ensures an attacker with DB write access cannot copy User A's encrypted SSN into User B's row.
3. **Zeroized plaintext key:** The plaintext `dek` lives only in memory for this operation and is never persisted to disk.
