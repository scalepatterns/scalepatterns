---
slug: audit-logging
number: 296
title: Audit Logging
track: ai-security
summary: >-
  Tamper-evident records of prompts, retrieved docs, tool calls, and approvals
  for compliance.
prerequisites:
  - logging
related:
  - pii-redaction
  - authorization-for-agents
  - human-approval-for-actions
  - data-privacy
quiz:
  beginner:
    - question: >-
        How does security audit logging differ from general application debug
        logging?
      options:
        - Audit logs store plaintext user passwords for easy debugging
        - Audit logs only record HTTP 200 health checks
        - >-
          Audit logs capture who did what, when, and on which resource in a
          structured, tamper-evident trail for compliance and incident response
        - Audit logs are deleted every 5 seconds
      answer: 2
      explanation: >-
        Audit logs provide an authoritative, immutable record of
        security-relevant events—such as auth decisions, tool invocations, and
        human approvals—not noisy debug stack traces.
    - question: >-
        Which fields are essential in an AI agent audit log entry for a tool
        execution?
      options:
        - Model weight floating-point values
        - GPU fan speed and CSS theme
        - Raw API keys and session cookies
        - >-
          Timestamp, trace_id, verified user_id/tenant_id, tool name, policy
          decision, and approval_id if applicable
      answer: 3
      explanation: >-
        Capturing actor identity, correlation ID, action taken, and allow/deny
        outcome lets investigators reconstruct any incident end to end.
    - question: Why must secrets and raw PII be redacted before writing AI audit logs?
      options:
        - >-
          Audit logs are retained long-term and read by security/compliance
          teams, so unredacted secrets create a major secondary breach risk
        - JSON does not support email strings
        - Redaction speeds up network cables
        - Unredacted logs cannot be sorted by timestamp
      answer: 0
      explanation: >-
        Long-lived centralized log stores are high-value targets; masking
        credentials and unnecessary PII preserves forensic value without
        creating toxic data stores.
  intermediate:
    - question: What makes an audit log "tamper-evident" or append-only?
      options:
        - Storing logs in a local CSV file on the same app container
        - >-
          Writing logs to WORM/append-only storage (like S3 Object Lock) and/or
          chaining cryptographic hashes across entries
        - Allowing developers to run UPDATE/DELETE on the audit table
        - Printing logs only to browser console
      answer: 1
      explanation: >-
        Write-Once-Read-Many (WORM) storage and hash chaining ensure neither a
        compromised app container nor an insider can silently alter past events.
    - question: >-
        Why should AI audit logs record retrieved document IDs and prompt/model
        versions alongside the final answer?
      options:
        - To bypass GDPR data deletion
        - To make the LLM generate longer answers
        - >-
          To reconstruct exactly what context and instructions influenced a
          model decision during a post-incident investigation
        - To replace unit tests
      answer: 2
      explanation: >-
        Because LLM behavior depends on the model snapshot, system prompt
        version, and retrieved RAG chunks, logging their IDs/hashes makes audits
        reproducible.
    - question: >-
        How do you prevent an attacker from flooding or forging audit log
        entries (log injection)?
      options:
        - Store logs in client-side cookies
        - Concatenate user input directly into plain-text log lines
        - Disable audit logging under high traffic
        - >-
          Emit structured JSON logs with server-side fields and never
          interpolate raw user strings into log-format keys or newlines
      answer: 3
      explanation: >-
        Structured JSON serialization escapes newlines and delimiters
        automatically, preventing forged multi-line log entries.
scenario:
  prompt: |
    A finance customer asks for a compliance investigation after an AI agent
    issued an unexpected $400 credit. When you check your logs, you only find
    `INFO: chat completed 200 OK`—no record of which user triggered it, which
    retrieved policy doc was used, who approved it, or what arguments were
    sent to the billing API.

    Design a structured, tamper-evident AI audit logging schema and pipeline.
  hints:
    - >-
      Include correlation IDs, actor identity, model/prompt metadata, RAG doc
      IDs, tool arguments (redacted), and approval records.
    - Address immutability and PII/secret safety.
  answer: |
    1. **Define a structured audit event schema:** Every security-relevant
       event (prompt submission, guardrail block, RAG retrieval, tool call,
       human approval) emits a JSON record with `event_id`, `timestamp_utc`,
       `trace_id`, `tenant_id`, `actor_user_id`, `event_type`, `resource_id`,
       `decision` (`allow`/`deny`), `model_id`, `prompt_version`,
       `retrieved_doc_ids`, `approval_id`, and `prev_hash`.
    2. **Scrub sensitive fields before emission:** Mask card numbers, API keys,
       and raw PII fields before shipping logs; log opaque IDs and hashes where
       full text isn't needed.
    3. **Ship to append-only WORM storage:** Stream audit events out-of-band to
       a separate write-only log sink (e.g., S3 Object Lock in Compliance mode
       or dedicated SIEM) that the application service cannot `DELETE` or
       `UPDATE`.
    4. **Chain hashes per stream (optional high-assurance):** Include a SHA-256
       `prev_hash` linking each record to detect missing or altered entries.
---

## Beginner

**Audit logging** creates a durable, structured, and tamper-evident record of security-relevant actions in an AI system: who sent a request, which guardrail or policy ran, which RAG documents were retrieved, which tools were invoked, and who approved high-risk actions.

**Analogy:** Commercial airplanes carry a flight data recorder ("black box") sealed against tampering. It doesn't record every casual remark in the cabin, but it captures every critical control input, warning, and instrument reading so investigators can reconstruct exactly what happened.

```mermaid
flowchart LR
  App["AI Service"] --> Scrub["Scrub Secrets + PII"]
  Scrub --> Schema["Structured JSON Audit Event"]
  Schema --> Sink["Append-Only WORM Storage / SIEM"]
  Sink --> Verify["Compliance Review + Incident Forensics"]
```

### What every AI audit trail should capture
- **Actor and tenant:** Verified `user_id`, `tenant_id`, and session/IP metadata.
- **Correlation:** `trace_id` linking the chat turn, RAG retrieval, tool calls, and approvals.
- **Decisions:** Guardrail flags, authorization `allow`/`deny` outcomes, and `approval_id`s.
- **Provenance:** `model_id`, `prompt_version`, and `retrieved_doc_ids` (not just raw text).

## Intermediate

Audit logging in AI pipelines must balance **forensic completeness** with **privacy and storage cost**. Logging every raw 100k-token context window indefinitely is expensive and creates a huge PII liability.

### Trade-offs and failure modes
- **Full prompt text vs. IDs + hashes:** Storing `retrieved_doc_ids` and `prompt_version` (plus redacted user query) gives full traceability at a fraction of the storage and privacy risk of duplicating entire documents in logs.
- **Local disk vs. out-of-band WORM sink:** Logs stored only on the app server can be wiped if the container is compromised or restarted. Stream audit events to an isolated append-only bucket (e.g., S3 Object Lock) or SIEM where the app role only has `PutObject` / `Append`.
- **Log injection:** Plain-text string formatting (`f"user={user_input} action=login"`) allows attackers to inject fake newline log entries; always serialize structured JSON.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Audit log retention | `90–365+` days | Meets SOC 2, HIPAA, or financial compliance windows |
| Storage immutability | WORM / Object Lock | Prevents silent modification or deletion of history |
| Payload truncation | `500–2,000` chars (redacted) | Bounds log volume while preserving forensic context |
| Emit mode | Async buffered queue + DLQ | Keeps audit writes off the critical latency path without silent drops |

### Common mistakes
- **Logging secrets or Bearer tokens:** Always strip `Authorization` headers and secret patterns before serialization.
- **Using the same retention for debug and audit logs:** Debug logs rotate in days; audit trails need months or years of protected retention.
- **Missing `approval_id` links:** Without tying a tool execution back to the exact human approval record, you cannot prove a user authorized an action.

## Worked Example

Below is an unsafe plain-text logger that allows log injection and leaks secrets, contrasted with a structured JSON audit emitter that scrubs secrets and chains record hashes.

```python
# VULNERABLE: plain-text formatting allows log injection and leaks raw args
def log_tool_vulnerable(user_id: str, tool_name: str, args: dict, logger):
    # Newlines in args can forge fake log lines; secrets in args are exposed
    logger.info(f"AUDIT user={user_id} tool={tool_name} args={args}")


# DEFENSIVE: structured JSON, secret scrubbing, and hash chaining
import hashlib, json, re, time

SECRET_RE = re.compile(r"(sk-[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]+)")

def scrub_value(val: object) -> object:
    if isinstance(val, str):
        return SECRET_RE.sub("[REDACTED]", val)[:500]
    if isinstance(val, dict):
        return {k: scrub_value(v) for k, v in val.items()}
    return val

def emit_audit_event(
    *,
    trace_id: str,
    user_id: str,
    tenant_id: str,
    tool_name: str,
    decision: str,
    args: dict,
    prev_hash: str,
    worm_sink,
) -> str:
    payload = {
        "ts_utc": int(time.time()),
        "trace_id": trace_id,
        "user_id": user_id,
        "tenant_id": tenant_id,
        "tool_name": tool_name,
        "decision": decision,
        "args": scrub_value(args),
        "prev_hash": prev_hash,
    }
    serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    event_hash = hashlib.sha256(serialized.encode()).hexdigest()
    worm_sink.append({**payload, "event_hash": event_hash})
    return event_hash
```
