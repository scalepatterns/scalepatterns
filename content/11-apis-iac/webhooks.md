---
slug: webhooks
number: 101
title: Webhooks
track: apis-iac
summary: >-
  Webhooks push events to subscriber endpoints via HTTP, requiring retries,
  signatures, and idempotency.
prerequisites:
  - retries
  - idempotency
related:
  - exponential-backoff
  - dead-letter-queues
  - api-versioning
quiz:
  beginner:
    - question: How does a webhook differ from polling an API?
      options:
        - >-
          A webhook pushes an HTTP request to your endpoint when an event
          occurs, instead of your client repeatedly asking for updates
        - Polling sends events from server to client automatically
        - Webhooks only work over FTP
        - Webhooks never use JSON
      answer: 0
      explanation: >-
        Webhooks invert the direction of communication: the event producer sends
        an HTTP POST to a subscriber-configured URL as soon as an event happens.
    - question: >-
        Why must a webhook receiver verify the provider's cryptographic
        signature header (e.g., HMAC-SHA256)?
      options:
        - To compress the HTTP payload
        - >-
          To prove the request actually came from the provider and was not
          forged by an attacker
        - To convert the request into a GET
        - To bypass TLS
      answer: 1
      explanation: >-
        Because webhook endpoints are public URLs, anyone can POST fake payloads
        to them; verifying an HMAC signature with a shared secret authenticates
        the sender.
    - question: >-
        What should a webhook receiver do immediately after validating and
        durably enqueuing an incoming event?
      options:
        - Run a 30-second database report before responding
        - Return HTTP 500 so the sender retries later
        - >-
          Return a 2xx HTTP status quickly and process heavy work asynchronously
          in a background worker
        - Close the TCP connection without a status code
      answer: 2
      explanation: >-
        Webhook senders enforce tight timeouts (often 3–10 seconds). Returning
        200/202 quickly after queuing avoids timeouts and unnecessary duplicate
        retries.
  intermediate:
    - question: >-
        Why do webhook receivers need idempotency even when the sender says
        'at-least-once delivery'?
      options:
        - Because JSON keys are unordered
        - Because HTTP POST requests are cached by browsers
        - Because HMAC signatures change on every character
        - >-
          Because at-least-once delivery means network timeouts or retries can
          deliver the same event ID multiple times
      answer: 3
      explanation: >-
        If your server processes the webhook and returns 200, but the response
        drops in transit, the sender will retry—so receivers must deduplicate by
        event ID.
    - question: >-
        How does including a timestamp in the signed webhook payload protect
        against replay attacks?
      options:
        - >-
          The receiver can reject requests whose timestamp is older than a short
          tolerance window (e.g., 5 minutes)
        - It encrypts the URL
        - It forces the sender to use HTTP/3
        - It automatically rotates the shared secret
      answer: 0
      explanation: >-
        An attacker who intercepts a valid signed request could replay it later;
        checking that the signed timestamp is within a few minutes bounds the
        replay window.
    - question: >-
        On the webhook sender side, what happens if one slow customer endpoint
        takes 30 seconds to respond and you deliver webhooks from a single
        shared worker pool?
      options:
        - 'Nothing, HTTP requests are always non-blocking'
        - >-
          Head-of-line blocking: the slow customer ties up workers and delays
          webhooks for all other healthy customers
        - The slow customer receives faster responses
        - DNS automatically blacklists the slow customer
      answer: 1
      explanation: >-
        One misbehaving subscriber can exhaust shared delivery workers; senders
        isolate tenants with per-endpoint timeouts, concurrency caps, and
        circuit breakers.
scenario:
  prompt: >
    Your SaaS platform delivers payment webhooks to customer endpoints, and
    customers also send webhooks to your `/webhooks/stripe` endpoint.

    Two incidents happen in the same week:

    1. A customer's `/webhooks/stripe` handler processes an order twice because
    Stripe retried after a 6-second timeout while your handler was generating a
    PDF synchronously.

    2. On your outbound webhook sender, one customer's broken endpoint hangs for
    60 seconds per request, causing 20-minute delivery delays for every other
    customer.


    Explain how to fix both the receiver and the outbound sender.
  hints:
    - >-
      On the receiver: signature + timestamp check, idempotency key, and async
      queue.
    - >-
      On the sender: short timeouts, per-tenant concurrency/circuit breakers,
      exponential backoff, and DLQs.
  answer: >
    **1. Fixing your webhook receiver**

    - **Verify signature & timestamp** using constant-time HMAC comparison and
    reject stale timestamps (>5 min).

    - **Enforce idempotency:** Store `event_id` in a unique DB constraint (or
    Redis key) before processing; if already seen, return `200 OK` immediately.

    - **Acknowledge fast, process async:** Persist the verified event to a
    durable queue and return `202 Accepted` within <500 ms; generate PDFs in a
    background worker.


    **2. Fixing your outbound webhook sender**

    - **Enforce short timeouts** (e.g., 5s connect + response) so hung endpoints
    fail fast.

    - **Isolate noisy/broken tenants:** Use per-endpoint concurrency limits,
    separate retry queues, or a circuit breaker that pauses/trips failing
    endpoints without starving healthy ones.

    - **Exponential backoff with jitter + DLQ:** Retry transient 5xx/timeouts
    with backoff, cap attempts (e.g., over 24–72h), and alert/disable
    persistently failing endpoints.
---

## Beginner

**Webhooks** are automated HTTP callbacks: when an event occurs in one system (such as a payment succeeding or a build finishing), the producer sends an HTTP `POST` request with a JSON payload to a URL registered by the subscriber.

**Analogy:** Polling an API is like checking your mailbox every five minutes to see if a letter arrived. A webhook is like getting a text message the instant a package is delivered to your door.

```mermaid
sequenceDiagram
  participant Producer as Event Producer
  participant Queue as Delivery Queue
  participant Receiver as Subscriber Endpoint
  Producer->>Queue: Enqueue event (id, payload)
  Queue->>Receiver: POST /webhook (HMAC signature + timestamp)
  Receiver-->>Queue: 202 Accepted (after quick enqueue)
  Note over Queue,Receiver: If 5xx or timeout, retry with backoff + jitter
```

### Essential webhook receiver habits
- **Verify the signature:** Check the `HMAC-SHA256` signature header using a constant-time comparison so attackers cannot forge events.
- **Respond quickly (`2xx`):** Validate and enqueue the event, then do heavy work in a background worker.
- **Handle duplicates:** Expect at-least-once delivery and deduplicate using the event's unique ID.

## Intermediate

Running webhooks reliably at scale requires defensive engineering on **both sides**—senders must survive thousands of flaky customer endpoints, and receivers must survive retries, out-of-order delivery, and spoofing.

### Trade-offs and failure modes
- **Noisy-neighbor head-of-line blocking (Sender):** If one subscriber's server hangs for 30 seconds, a shared delivery worker pool stalls for everyone. Senders need strict timeouts, per-endpoint rate/concurrency limits, and circuit breakers.
- **Out-of-order events (Receiver):** Retries can deliver `invoice.paid` before `invoice.created`. Receivers should treat webhooks as triggers to fetch or compare monotonic state/timestamps rather than blindly overwriting state.
- **Replay attacks (Receiver):** Without checking a signed timestamp, an attacker who captures one valid webhook request can resend it repeatedly.
- **Secret rotation downtime:** Rotating a webhook signing secret breaks verification unless the receiver supports validating against **both** the current and previous secret during a transition window.

### Tunable knobs

| Side | Knob | Typical range | Purpose |
| --- | --- | --- | --- |
| Sender | Delivery timeout | `3s–10s` | Prevents slow receivers from tying up workers |
| Sender | Retry schedule | `Exponential + jitter` over `24h–72h` | Recovers from subscriber maintenance windows |
| Receiver | Timestamp tolerance | `5 minutes` | Blocks replay attacks while tolerating minor clock skew |
| Receiver | Idempotency retention | `24h–7d+` | Covers the sender's full retry window |

### Common mistakes
- **Doing synchronous heavy work in the webhook handler:** Sending emails, calling third-party APIs, or generating reports inline causes timeouts and duplicate retries.
- **Using `==` instead of constant-time comparison for HMACs:** Standard string equality can leak signature bytes via timing side channels.
- **Not providing a manual replay or DLQ inspection UI:** Customers inevitably have outages longer than your retry window and need a way to replay missed events.
