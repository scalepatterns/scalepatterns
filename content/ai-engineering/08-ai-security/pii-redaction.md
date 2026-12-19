---
slug: pii-redaction
number: 289
title: PII Redaction
track: ai-security
summary: >-
  Masking or tokenizing personal data before sending prompts to external LLM
  APIs or logs.
prerequisites:
  - input-guardrails
related:
  - data-leakage
  - data-privacy
  - audit-logging
  - output-validation
quiz:
  beginner:
    - question: >-
        Why should PII be redacted before sending prompts to a third-party LLM
        API?
      options:
        - >-
          To prevent sensitive personal data from leaving your trust boundary or
          appearing in external logs
        - Because LLMs cannot tokenize numbers
        - To disable HTTPS encryption
        - To double the context window size
      answer: 0
      explanation: >-
        Redacting PII before egress ensures names, SSNs, emails, and payment
        numbers are never exposed to external providers, caches, or telemetry
        logs.
    - question: >-
        What is the difference between destructive masking and reversible
        pseudonymization (tokenization)?
      options:
        - Reversible pseudonymization deletes the database
        - >-
          Destructive masking replaces PII with generic tags permanently, while
          reversible pseudonymization maps placeholders back to original values
          locally
        - Destructive masking only works on images
        - There is no difference
      answer: 1
      explanation: >-
        With reversible pseudonymization (e.g., `<EMAIL_1>` stored in a local
        request-scoped map), the LLM can still reference entities coherently and
        your backend can restore them if authorized.
    - question: Where else besides LLM API calls must PII redaction be applied?
      options:
        - Only in CSS stylesheets
        - Only in DNS A records
        - 'In application logs, error trackers, traces, and evaluation datasets'
        - Nowhere else
      answer: 2
      explanation: >-
        Observability tools, crash reports, and eval datasets frequently store
        prompts long-term; redacting before logging prevents secondary PII
        sprawl.
  intermediate:
    - question: >-
        Why do production PII redactors combine regex/checksums with Named
        Entity Recognition (NER) models?
      options:
        - Combining them reduces recall intentionally
        - NER models replace the need for TLS
        - Regex cannot match digits
        - >-
          Regex catches structured patterns (SSNs, credit cards via Luhn check)
          while NER catches unstructured names and addresses
      answer: 3
      explanation: >-
        Structured identifiers follow formats and checksums suited to regex,
        whereas person names, organizations, and street addresses depend on
        surrounding context that NER models detect.
    - question: >-
        What is a common pitfall of naive regex-only PII redaction on credit
        card or phone numbers?
      options:
        - >-
          High false positives on order IDs, timestamps, or version numbers
          unless validated with checksums or context
        - It breaks UTF-8 encoding
        - It deletes all punctuation from JSON keys
        - It makes vector embeddings 10x larger
      answer: 0
      explanation: >-
        A 10- or 16-digit number could be a tracking ID or timestamp; Luhn
        validation and surrounding-word context avoid corrupting benign
        technical data.
    - question: >-
        Why should the mapping table for reversible PII pseudonymization stay
        strictly ephemeral and scoped to the request/session?
      options:
        - Python dictionaries cannot store more than 10 keys
        - >-
          Persisting global mappings creates a centralized high-value PII vault
          and risks cross-user collisions
        - Ephemeral maps run on GPU automatically
        - Global maps disable HTTP keep-alive
      answer: 1
      explanation: >-
        Keeping the placeholder-to-PII map in memory for the single request (or
        encrypted short-lived session state) avoids creating a permanent shadow
        database of sensitive data.
scenario:
  prompt: |
    Your customer-support triage pipeline sends user tickets to an external LLM
    to draft replies, and logs every prompt/response pair to an observability
    platform. Customers often paste their full name, email, phone number, and
    16-digit card numbers into tickets.

    Design a PII redaction workflow that preserves ticket utility for drafting
    replies while ensuring no raw PII reaches the external LLM or logs.
  hints:
    - Think about structured vs. unstructured PII detection.
    - >-
      Consider how the drafted reply can still address the customer without
      leaking PII to the LLM.
  answer: |
    1. **Detect structured + unstructured PII locally:** Run regex with Luhn
       checksums for card numbers, patterns for emails/phones/SSNs, and a local
       NER model for person names before any external API call or log write.
    2. **Reversible pseudonymization for benign fields:** Replace names and
       emails with indexed placeholders (`[PERSON_1]`, `[EMAIL_1]`) using an
       in-memory request-scoped map; irreversibly mask high-risk secrets like
       card numbers (`[REDACTED_CARD]`).
    3. **Restore only at the authorized boundary:** Re-substitute `[PERSON_1]`
       after the LLM responds when returning the draft to the authenticated
       agent UI.
    4. **Redact before logging:** Write only the redacted prompt and redacted
       response to observability traces and eval datasets.
---

## Beginner

**PII redaction** is the process of detecting and masking Personally Identifiable Information—such as names, email addresses, phone numbers, Social Security numbers, and payment card details—before prompts are sent to external LLM APIs, stored in caches, or written to logs.

**Analogy:** Before sending a medical case to an outside specialist for a second opinion, a clinic blacks out the patient's name, address, and ID number, replacing them with "Patient A." The specialist still has all the clinical facts needed to help, without ever learning who the patient is.

```mermaid
flowchart LR
  Raw["Raw User Text"] --> Detect["Local PII Detector (Regex + NER)"]
  Detect --> Mask["Replace with Placeholders"]
  Mask --> Log["Write Redacted Trace to Logs"]
  Mask --> LLM["Send Redacted Prompt to LLM"]
  LLM --> Restore["Optional Local Re-hydration"]
  Restore --> User["Return Final Response"]
```

### When to use destructive masking vs. pseudonymization
- **Destructive masking (`[REDACTED_CARD]`):** Use for secrets, SSNs, passwords, and payment numbers that the model never needs to echo back.
- **Reversible pseudonymization (`[PERSON_1]`):** Use when the model needs to track who did what across a ticket or email thread, restoring the real name only inside your trusted backend.

## Intermediate

Production PII redaction balances **recall** (never missing sensitive data) with **utility** (not mangling order IDs, timestamps, or product names that the model needs to answer accurately).

### Trade-offs and failure modes
- **Regex vs. NER latency:** Regex patterns run in under a millisecond, while local NER models (like spaCy or transformer-based Presidio recognizers) add 10–40 ms depending on text length and hardware.
- **False positives on IDs:** Naive digit regexes redacting `10-16` digits can wipe out invoice numbers or Unix timestamps. Pairing regex with Luhn checksums and context keywords ("card," "visa," "ssn") sharply cuts false positives.
- **Residual context leakage:** Even after masking a name, unique combinations of job title, city, and rare events can still identify someone. Redaction reduces risk; pair it with **data privacy** agreements (zero data retention).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| NER confidence threshold | `0.60–0.85` | Controls sensitivity for names/locations vs. false positives |
| Card/SSN checksum check | Enabled | Eliminates false matches on random numeric IDs |
| Placeholder TTL | Request-scoped (`0` persistence) | Prevents building a shadow PII database |
| Log redaction mode | Always destructive | Ensures observability stores never hold raw PII |

### Common mistakes
- **Redacting after calling the LLM:** Redaction must happen *before* the network call to the external model and *before* writing to logs or semantic caches.
- **Using the same static placeholder for every person:** Replacing two different people with `[PERSON]` confuses the model; indexed tokens like `[PERSON_1]` and `[PERSON_2]` preserve meaning.
- **Forgetting retrieved RAG chunks:** Both user queries *and* retrieved documents must be scrubbed if they can contain customer PII.

## Worked Example

Below is a vulnerable logging and LLM-call helper contrasted with a request-scoped pseudonymizer that masks card numbers permanently and pseudonymizes emails reversibly.

```python
# VULNERABLE: sends and logs raw user PII directly
def draft_reply_vulnerable(ticket_text: str, logger, llm) -> str:
    logger.info("prompt=%s", ticket_text)  # PII persisted in logs!
    return llm.generate(ticket_text)


# DEFENSIVE: irreversible masking for secrets/cards + reversible email tokens
import re

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
CARD_RE = re.compile(r"\b(?:\d[ -]*?){13,16}\b")

def redact_for_llm(text: str) -> tuple[str, dict[str, str]]:
    restore_map: dict[str, str] = {}

    # Irreversibly mask payment card numbers
    scrubbed = CARD_RE.sub("[REDACTED_CARD]", text)

    # Reversibly pseudonymize emails for request-scoped restoration
    def _replace_email(match: re.Match) -> str:
        token = f"[EMAIL_{len(restore_map) + 1}]"
        restore_map[token] = match.group(0)
        return token

    scrubbed = EMAIL_RE.sub(_replace_email, scrubbed)
    return scrubbed, restore_map

def draft_reply_secure(ticket_text: str, logger, llm) -> str:
    redacted, restore_map = redact_for_llm(ticket_text)
    logger.info("redacted_prompt=%s", redacted)

    draft = llm.generate(redacted)
    for token, original in restore_map.items():
        draft = draft.replace(token, original)
    return draft
```
