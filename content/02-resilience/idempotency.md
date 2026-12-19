---
slug: idempotency
number: 14
title: Idempotency
track: resilience
summary: >-
  An operation is idempotent when repeating it has the same intended effect as
  executing it once.
prerequisites:
  - retries
related:
  - distributed-transactions
  - webhooks
  - race-conditions
quiz:
  beginner:
    - question: Which HTTP methods are defined as idempotent by the HTTP specification?
      options:
        - POST and CONNECT
        - Only POST
        - 'GET, PUT, and DELETE'
        - POST and PATCH
      answer: 2
      explanation: >-
        GET is safe and idempotent; PUT (replace resource) and DELETE (remove
        resource) are idempotent when repeated, whereas POST is generally
        non-idempotent.
    - question: Why is idempotency critical when retrying a payment charge request?
      options:
        - Because HTTP GET requests cannot carry query parameters
        - Because idempotency makes TLS handshakes faster
        - Because databases cannot store integers without it
        - >-
          Because the first charge may have succeeded on the server while the
          HTTP response was lost in transit
      answer: 3
      explanation: >-
        A client cannot distinguish a request that failed before execution from
        one that succeeded right before a network drop; an idempotency key
        prevents double charging.
    - question: What is an idempotency key?
      options:
        - >-
          A unique client-generated identifier (such as a UUID) sent with a
          request so the server can deduplicate retries
        - A private TLS key stored in the browser
        - A database primary key auto-incremented on every retry
        - A password reset token
      answer: 0
      explanation: >-
        By generating one UUID per logical user action and sending it on every
        retry, the server recognizes duplicates and returns the original stored
        outcome.
  intermediate:
    - question: >-
        What should a server return if a client reuses the same Idempotency-Key
        with a DIFFERENT request payload (e.g., $50 instead of $10)?
      options:
        - Silently process the $50 charge
        - Reject the request with 409 Conflict or 422 Unprocessable Entity
        - Return 200 OK with the $10 response without warning
        - Delete the original transaction
      answer: 1
      explanation: >-
        Storing a hash of the request payload alongside the idempotency key lets
        the server detect accidental key reuse and reject mismatched payloads.
    - question: >-
        How do you prevent a race condition when two identical retries with the
        same Idempotency-Key arrive at the exact same millisecond?
      options:
        - 'Check if the key exists in memory, then insert it later'
        - Disable database transactions
        - >-
          Use an atomic database unique constraint or Redis SET NX lock on
          (client_id, idempotency_key) before executing the side effect
        - Increase the client timeout
      answer: 2
      explanation: >-
        A non-atomic check-then-insert allows both requests to pass the check
        simultaneously; an atomic unique constraint or lock serializes them
        cleanly.
    - question: >-
        What should happen if the first attempt is still in progress when a
        retry with the same Idempotency-Key arrives?
      options:
        - Start a second parallel execution
        - Overwrite the in-progress lock
        - Return 404 Not Found
        - >-
          Return 409 Conflict (or 425 / Retry-After) indicating the request is
          currently in-flight, rather than running it twice
      answer: 3
      explanation: >-
        Marking the key as 'in-progress' prevents concurrent duplicate execution
        and tells the client to retry briefly until the first attempt commits
        its response.
scenario:
  prompt: >
    A mobile banking app lets users transfer money via `POST /transfers`.

    Users on flaky cellular networks sometimes see a timeout after tapping
    "Send," tap "Send" again (or the app retries automatically), and end up
    sending the money twice.

    You add an `idempotency_keys` table in PostgreSQL, but under load testing,
    two concurrent requests with the same key still occasionally execute two
    transfers because your code runs `SELECT * FROM idempotency_keys WHERE key =
    $1` before `INSERT`.


    Identify the concurrency bug and describe the complete, race-free
    idempotency design.
  hints:
    - >-
      Think about what happens when two transactions run SELECT at the same time
      before either runs INSERT.
    - Consider how to handle payload mismatches and in-flight requests.
  answer: >
    - **Check-then-act race condition:** Two concurrent requests both see zero
    rows in `SELECT` and both proceed to execute the transfer before either
    inserts the key.


    **Race-free design**

    1. **Atomic claim via UNIQUE constraint:** `INSERT INTO idempotency_keys
    (key, user_id, request_hash, status) VALUES (...) ON CONFLICT DO NOTHING`
    inside the transaction (or as an atomic pre-step). Only the request that
    inserts the row executes the transfer.

    2. **Handle in-flight & completed states:** If the row already exists with
    `status = 'in_progress'`, return `409 Conflict` (with `Retry-After`). If
    `status = 'completed'`, verify `request_hash` matches (else return
    `422`/`409`) and return the saved status code + JSON body.

    3. **Bind key lifetime:** Expire keys with a TTL (e.g., 24–72 hours) via a
    scheduled cleanup job.
---

## Beginner

An operation is **idempotent** if performing it multiple times produces the exact same result as performing it once. For example, setting `status = "paid"` is idempotent, whereas `balance = balance - 10` is not.

**Analogy:** Pressing an elevator call button: pressing it once calls the elevator to your floor; pressing it five more times does not summon five separate elevators.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as API Server
  participant DB as Database
  C->>S: POST /pay (Idempotency-Key: abc-123)
  S->>DB: Atomic insert key abc-123 + charge $20
  DB-->>S: Committed (201 Created)
  Note over C,S: Network drops response!
  C->>S: Retry POST /pay (Idempotency-Key: abc-123)
  S->>DB: Lookup key abc-123
  DB-->>S: Found saved 201 response
  S-->>C: Return cached 201 Created (no double charge)
```

### When idempotency is essential
- **Payments, orders, and ledger writes:** Any state-changing operation where a network timeout could leave the client unsure whether the server succeeded.
- **At-least-once message queues and webhooks:** Consumers will inevitably receive duplicate deliveries during worker crashes or network blips; idempotency makes duplicate delivery harmless.

### When operations are naturally idempotent
- **Reads (`GET`, `HEAD`):** Pure lookups that do not mutate state.
- **Absolute state replacements (`PUT` / `DELETE`):** Setting a user's email to `a@b.com` or deleting `record_id=9` has the same final state whether run once or three times.

## Intermediate

Building reliable idempotency in distributed systems requires handling **concurrency**, **partial failures**, and **payload mismatches** atomically.

### Trade-offs and failure modes
- **Check-then-insert race:** Reading `SELECT ... WHERE key = ?` and later inserting allows two simultaneous retries to both pass the check. Always claim the key atomically using a **database `UNIQUE` constraint** (`INSERT ... ON CONFLICT DO NOTHING`) or atomic cache lock (`SET key NX`).
- **Crash between side effect and saving the key:** If you charge a third-party card processor and your process crashes before saving the idempotency record to your DB, a retry will double-charge. Use a **two-phase record** (insert `in_progress` row before calling external API, then update to `completed` with response) or transactional outbox.
- **Key reuse with different parameters:** Store a cryptographic hash of the request body alongside the key. If a client sends the same key with a different payload, return `409 Conflict` or `422 Unprocessable Entity`.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Key scope | `(tenant_id, key)` | Prevents one user's key from colliding with another's |
| Key retention TTL | `24–72 hours` | Bounds storage growth while covering retry windows |
| In-flight response | `409` or `425` + `Retry-After` | Tells concurrent retries to wait briefly |
| Lock / stale recovery | `30–120 s` | Recovers if a worker crashes mid-request |

### Common mistakes
- **Generating the idempotency key on the server:** The *client* must generate the UUID once per user action and reuse it across retries; generating it server-side defeats the purpose.
- **Caching only `200` responses and not `4xx` errors:** Returning the stored deterministic `4xx` validation error on retry avoids re-running failed work.
- **Forgetting cleanup/TTL:** Unbounded `idempotency_keys` tables grow indefinitely and degrade index performance.

## Worked Example

```sql
-- 1. Atomically claim the idempotency key before calling the external processor
INSERT INTO idempotency_keys (tenant_id, key, payload_hash, status, expires_at)
VALUES ($1, $2, $3, 'in_progress', NOW() + INTERVAL '24 hours')
ON CONFLICT (tenant_id, key) DO NOTHING
RETURNING status, payload_hash, response_code, response_body;
```

```typescript
// 2. Two-phase handler: guard against concurrent retries and payload mismatches
const claimed = await db.claimIdempotencyKey(tenantId, key, payloadHash);
if (!claimed) {
  const existing = await db.getIdempotencyKey(tenantId, key);
  if (existing.payload_hash !== payloadHash) return res.status(422).json({ error: "Payload mismatch" });
  if (existing.status === "in_progress") return res.status(409).set("Retry-After", "2").end();
  return res.status(existing.response_code).json(existing.response_body);
}

const result = await paymentGateway.charge({ amount, idempotencyKey: key });
await db.completeIdempotencyKey(tenantId, key, 200, result);
return res.status(200).json(result);
```
