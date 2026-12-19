---
slug: backups
number: 84
title: Backups
track: data-dr
summary: >-
  Backups preserve recoverable data independently of the live system and must be
  regularly restore-tested.
prerequisites:
  - encryption-at-rest
related:
  - disaster-recovery
  - database-migrations
  - failover
quiz:
  beginner:
    - question: What does the 3-2-1 backup rule recommend?
      options:
        - '3 backups per day, 2 engineers on call, 1 database'
        - '3 regions, 2 clouds, 1 password'
        - >-
          3 copies of data, on 2 different media/storage types, with 1 copy
          offsite/immutable
        - 3 incremental backups for every 21 full backups
      answer: 2
      explanation: >-
        The 3-2-1 rule ensures no single hardware failure, site disaster, or
        accidental deletion can wipe out both your live data and all backups.
    - question: Why is a database replica NOT a substitute for a backup?
      options:
        - Replicas are always slower than backups
        - Backups automatically fix application bugs
        - Replicas cannot store indexes
        - >-
          A replica immediately replays accidental DELETEs, DROP TABLEs, or data
          corruption
      answer: 3
      explanation: >-
        Replication copies mistakes as faithfully as valid writes; only an
        isolated point-in-time backup lets you recover data from before a bad
        migration or deletion.
    - question: What is the difference between a full backup and an incremental backup?
      options:
        - >-
          Full backups copy all data; incremental backups copy only changes
          since the last backup
        - Incremental backups cannot be restored
        - Full backups are unencrypted; incremental backups are encrypted
        - There is no difference; they are synonyms
      answer: 0
      explanation: >-
        Incremental backups save time and storage by capturing only recent
        deltas, though restoring requires the base full backup plus the chain of
        incrementals.
  intermediate:
    - question: >-
        Why must backups be periodically restore-tested into an isolated
        environment?
      options:
        - To compress the backup files further
        - >-
          Because silent corruption, missing encryption keys, or broken restore
          scripts are otherwise discovered only during an emergency
        - To delete old rows from production
        - Because object storage deletes unread files after 7 days
      answer: 1
      explanation: >-
        An untested backup is a Schrodinger's backup—automated restore
        verification proves both data integrity and that your team/scripts can
        actually recover within RTO.
    - question: What is the purpose of immutable (WORM / Object Lock) backups?
      options:
        - To speed up SQL queries on the primary database
        - To allow multiple primaries to write to the same file
        - >-
          To prevent attackers, compromised admin credentials, or buggy scripts
          from deleting or encrypting backups
        - To reduce network bandwidth during replication
      answer: 2
      explanation: >-
        Write-Once-Read-Many (WORM) retention locks prevent even root or
        compromised CI credentials from wiping backup history during a
        ransomware incident or accident.
    - question: >-
        How does Point-in-Time Recovery (PITR) work in relational databases like
        PostgreSQL?
      options:
        - It takes a full logical dump every 10 seconds
        - It pauses all writes while copying the disk
        - It stores every row in browser localStorage
        - >-
          It combines a base physical snapshot with continuous Write-Ahead Log
          (WAL) archiving to replay up to a specific timestamp
      answer: 3
      explanation: >-
        PITR restores the latest base backup prior to the incident and replays
        archived WAL segments up to the exact second before the bad transaction.
scenario:
  prompt: >
    A developer accidentally runs `DELETE FROM invoices;` without a `WHERE`
    clause in production at 14:22 UTC.

    Your team has a streaming read replica and nightly `pg_dump` backups stored
    in the same AWS account as production.

    The nightly dump from 02:00 UTC turns out to be 0 bytes because a disk-full
    error was silently ignored by cron.


    Explain why both the replica and the backup setup failed you, and list the
    concrete controls you would put in place.
  hints:
    - 'Think about what the replica did at 14:22 UTC.'
    - >-
      Consider WAL archiving (PITR), alerting on backup jobs, cross-account
      immutability, and automated restore tests.
  answer: >
    - **Why it failed:** The streaming replica replicated the `DELETE`
    immediately, erasing the rows there too. The nightly `pg_dump` failed
    silently with no exit-code alerting or restore verification, and storing
    backups in the same account exposes them to credential compromise or
    accidental deletion.


    **Controls to implement**

    1. **Enable continuous PITR (base snapshots + WAL archiving)** so you can
    recover to 14:21:59 UTC (seconds before the mistake) rather than losing 12+
    hours of data.

    2. **Cross-account / immutable storage:** Ship backups to an isolated backup
    account with Object Lock (WORM) and separate KMS keys.

    3. **Alert on backup failure & staleness:** Dead-man's-switch alerting if a
    scheduled backup fails, produces a suspiciously small artifact, or hasn't
    succeeded within its expected window.

    4. **Automated restore verification:** Run a scheduled job (e.g., weekly)
    that restores the latest backup into an ephemeral sandbox DB and runs
    row-count/checksum queries.
---

## Beginner

**Backups** are independent, point-in-time copies of your data stored separately from the live system so you can recover from accidental deletion, bad migrations, hardware failure, or security breaches.

**Analogy:** A live database replica is like a mirror—if you spill coffee on the table, the mirror shows the spill instantly. A backup is a photograph taken an hour ago and locked in a fireproof safe across town.

```mermaid
flowchart TD
  Prod["Production DB"] -->|"Base snapshot + WAL stream"| Staging["Backup Runner"]
  Staging -->|"Encrypt + Upload"| Vault["Immutable Offsite Storage"]
  Vault -->|"Scheduled Restore Test"| Sandbox["Ephemeral Sandbox DB"]
  Sandbox -->|"Checksum & Row Count Pass"| Metric["Emit backup_verified=1"]
```

### What makes a backup reliable
- **3-2-1 rule:** Keep 3 copies of data, on 2 different storage types/media, with 1 copy offsite or in an isolated account.
- **Full vs. incremental backups:** A **full backup** copies the entire dataset, while an **incremental backup** only saves changes since the last backup—faster to take and smaller to store, though restoring requires the base full backup plus the chain of increments.
- **Independence:** Backups must not share the same failure domain, credentials, or lifecycle as the primary database.
- **Restore testing:** A backup only counts if you have verified you can restore it within your RTO.

## Intermediate

Production backup systems fail in two classic ways: **silent backup rot** (jobs fail or produce empty files for months) and **blast-radius coupling** (the same compromised admin role can wipe both production and backups).

### Trade-offs and failure modes
- **Logical dumps (`pg_dump`) vs. physical snapshots + WAL (PITR):** Logical dumps are portable across versions but slow to take and slow to restore on large datasets. Physical snapshots + continuous WAL archiving enable fast Point-in-Time Recovery (PITR) to the exact second before a bad query.
- **Retention vs. storage cost:** Keeping hourly snapshots for a year is expensive; use tiered retention (e.g., PITR for 7–14 days, daily for 30 days, monthly for 1 year).
- **Encryption key coupling:** Encrypting backups is mandatory, but if the KMS key is deleted or lives only in the compromised primary account, the backups are unreadable.
- **Restore speed bottlenecks:** Restoring 2 TB from cold archive storage can take hours of network/disk I/O, blowing past your RTO if you haven't timed it.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Snapshot frequency | `6h–24h` | Bounds how much WAL must replay during PITR |
| WAL archive interval | `1–5 min` | Sets effective RPO for point-in-time recovery |
| Immutable lock (WORM) | `7–30 days` | Protects against ransomware and accidental deletion |
| Restore drill cadence | `Weekly–Monthly` | Catches corrupt dumps, missing keys, and slow restores |

### Common mistakes
- **Assuming a replica is a backup:** Replicas faithfully reproduce `DROP TABLE` and data corruption within milliseconds.
- **Ignoring exit codes in cron:** Always use `set -euo pipefail`, verify non-zero artifact size, and alert on missing success heartbeats.
- **Testing only backup creation:** Many teams monitor that the backup uploaded, never that it actually restores cleanly.

## Worked Example

Below is an automated PostgreSQL backup and restore-verification script that enforces strict error handling, uploads to immutable object storage, and verifies the backup by restoring it into a temporary database.

```bash
#!/usr/bin/env bash
set -euo pipefail

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="/tmp/orders_${TIMESTAMP}.dump"
S3_BUCKET="s3://company-dr-backups-locked/postgres"

cleanup() {
  rm -f "${BACKUP_FILE}"
  dropdb --if-exists "verify_${TIMESTAMP}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# 1. Create compressed custom-format backup
pg_dump "${PROD_RO_DATABASE_URL}" \
  --format=custom \
  --no-owner \
  --file="${BACKUP_FILE}"

# 2. Sanity-check artifact is non-empty (> 1 KB)
FILE_SIZE=$(wc -c < "${BACKUP_FILE}")
if [ "${FILE_SIZE}" -lt 1024 ]; then
  echo "ERROR: Backup file suspiciously small (${FILE_SIZE} bytes)" >&2
  exit 1
fi

# 3. Upload to cross-account bucket with Object Lock / SSE-KMS
aws s3 cp "${BACKUP_FILE}" "${S3_BUCKET}/orders_${TIMESTAMP}.dump" \
  --sse aws:kms \
  --sse-kms-key-id "${BACKUP_KMS_KEY_ARN}"

# 4. Automated restore verification into isolated sandbox DB
createdb "verify_${TIMESTAMP}"
pg_restore --dbname="verify_${TIMESTAMP}" --exit-on-error "${BACKUP_FILE}"

ROW_COUNT=$(psql "verify_${TIMESTAMP}" -tAc "SELECT count(*) FROM orders;")
echo "Restore verified: ${ROW_COUNT} rows recovered from ${TIMESTAMP}"
```
