---
slug: design-notification-system
number: 377
title: Design a Notification System
track: interview-case-studies
summary: >-
  Priority-isolated multi-channel notification pipeline across APNs, FCM, SMS,
  and email with idempotency, rate-limited workers, and dead-letter queues.
prerequisites:
  - message-queues
  - idempotency
related:
  - dead-letter-queues
  - retries
  - exponential-backoff
  - circuit-breakers
verifiedAt: "2026-12-04"
sources:
  - title: "Apache Kafka Documentation"
    org: "Apache Kafka"
    url: "https://kafka.apache.org/documentation/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "AWS Builders' Library: Timeouts, retries, and backoff with jitter"
    org: "AWS"
    url: "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
  - title: "Google SRE Book: Handling Overload"
    org: "Google SRE"
    url: "https://sre.google/sre-book/handling-overload/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why should a notification system separate transactional OTP alerts from
        bulk marketing campaigns into distinct queues?
      options:
        - Email and SMS use the same TCP port
        - >-
          So a 10M-message marketing blast cannot sit in front of and delay
          time-sensitive 2FA OTPs
        - Marketing messages do not require templates
        - Single queues cannot store JSON payloads
      answer: 1
      explanation: >-
        Queue and worker isolation ensures bulk traffic spikes never violate
        the strict few-second latency SLO of security and transactional alerts.
    - question: >-
        What role does an idempotency key (notification_id) play in
        notification workers?
      options:
        - It encrypts the user's phone number
        - >-
          It prevents sending duplicate notifications to the user if a worker
          crashes or retries after a network timeout
        - It bypasses user opt-out preferences
        - It compresses email attachments
      answer: 1
      explanation: >-
        Message queues deliver at-least-once; checking and recording the
        notification_id in Redis/DB before calling the vendor avoids duplicate
        spam.
    - question: >-
        What happens to a notification that repeatedly fails due to a malformed
        device token or permanent 4xx vendor error?
      options:
        - It blocks the entire partition forever
        - It is routed to a Dead-Letter Queue (DLQ) after max retries so healthy messages keep flowing
        - It is broadcast to all users
        - It deletes the Kafka topic
      answer: 1
      explanation: >-
        Moving poison-pill or permanently undeliverable messages to a DLQ
        prevents head-of-line blocking and surfaces invalid tokens for cleanup.
  intermediate:
    - question: >-
        When an external SMS vendor starts returning HTTP 429 or 503, why is
        immediate, unjittered retrying harmful?
      options:
        - >-
          It creates a retry storm that worsens vendor throttling and exhausts
          your own worker pool
        - HTTP 429 cannot be retried in Python or Go
        - Jitter deletes messages from Kafka
        - Vendors automatically upgrade your quota on 503
      answer: 0
      explanation: >-
        Workers should apply exponential backoff with jitter, enforce
        per-provider rate limits, and trip a circuit breaker to fail over to a
        secondary vendor.
    - question: >-
        Why should time-sensitive notifications (such as a 5-minute OTP) carry
        an explicit expires_at timestamp?
      options:
        - So workers can drop stale alerts after a queue backlog instead of confusing users with expired codes
        - So APNs caches the OTP for 30 days
        - To skip user preference checks
        - To avoid using TLS
      answer: 0
      explanation: >-
        Delivering an expired 2FA code 20 minutes late wastes vendor cost and
        degrades UX; workers should discard expired messages before dispatch.
    - question: >-
        How should user notification preferences (opt-outs, quiet hours) be
        enforced in the pipeline?
      options:
        - Only in the mobile app UI after the push arrives
        - >-
          At ingestion and/or right before dispatch against a cached preference
          store, with an override flag only for mandatory security/legal alerts
        - By asking the third-party SMS vendor to track user preferences
        - By dropping all notifications during weekends
      answer: 1
      explanation: >-
        Checking preferences early avoids unnecessary queue/render work, while
        a final check before dispatch catches recent opt-outs.
scenario:
  prompt: >
    Your notification platform uses a single shared Kafka topic for all email,
    SMS, and push alerts. On Friday evening, the marketing team schedules a
    15M-email promotional campaign. Immediately, 2FA login OTP SMS delivery
    latency jumps from 2 seconds to 25 minutes, locking users out of the app.


    Explain how to re-architect the queuing, worker isolation, and vendor
    failover layers to guarantee OTP latency under 5 seconds.
  hints:
    - Consider priority lanes (separate topics and consumer groups) and per-channel worker pools.
    - Think about TTL/expiration on stale OTPs and multi-vendor SMS failover.
  answer: >
    1. **Priority & channel isolation:** Split into separate Kafka topics and
    independent consumer worker pools (e.g., `notif.high.sms`,
    `notif.high.push`, `notif.bulk.email`). Bulk email traffic can never fill
    partitions or starve threads serving high-priority OTPs.

    2. **Per-vendor rate limiters & multi-vendor failover:** Cap bulk workers
    below vendor quotas and configure primary/secondary SMS providers behind a
    circuit breaker for `notif.high.sms`.

    3. **TTL enforcement:** Attach `expires_at` to OTP messages so workers drop
    stale alerts rather than worsening backlogs during incidents.
---

## Beginner

A **notification system** delivers timely alerts across multiple channels—mobile push (**APNs**/**FCM**), **SMS**, and **Email**—while respecting user preferences, rate limits, and priority levels.

**Analogy:** Think of a hospital triage desk rather than a single postbox. Emergency ambulance cases (2FA login codes) go straight through a dedicated priority bay, while routine mailed flyers (marketing newsletters) wait in a separate bulk mailroom so they never block emergency care.

```mermaid
flowchart LR
  Callers["Upstream Services"] --> API["Notification API (Go / Java)"]
  API --> Prefs["Preference + Rate-Limit Store (Redis / Postgres)"]
  API -- "Priority: High" --> QHigh["Kafka Topic: notif-high"]
  API -- "Priority: Bulk" --> QBulk["Kafka Topic: notif-bulk"]
  QHigh --> WHigh["High-Priority Workers"]
  QBulk --> WBulk["Bulk Workers (Rate-Limited)"]
  WHigh --> Dedup["Redis Idempotency Check"]
  WHigh --> Vendors["APNs / FCM / Twilio / SES"]
  WHigh -- "poison pill / max retries" --> DLQ["Dead-Letter Queue + Alerting"]
```

### Tech stack and information flow
- **Ingestion API:** Validates the payload, checks user opt-outs/quiet hours and per-user frequency caps in **Redis/Postgres**, attaches a unique `notification_id` and `expires_at`, and returns `202 Accepted`.
- **Priority-Isolated Queues (`Kafka` / `SQS`):** Routes messages into isolated topics by priority and channel (`high-sms`, `high-push`, `bulk-email`) so bulk campaigns never cause head-of-line blocking for OTPs.
- **Channel Workers:** Consume messages, check Redis idempotency (`SETNX notif:<id>`), render templates, and call external providers (**APNs**, **FCM**, **Twilio**, **SES**) with circuit breakers and retries.

### When to use sync vs. async dispatch
- **Async (default):** Always decouple external vendor HTTP calls from caller request paths so slow third-party APIs never stall checkout or login APIs.
- **Sync:** Never call external SMS/email providers synchronously inside a user-facing transaction.

## Intermediate

Notification systems sit at the boundary of unreliable external third-party APIs, requiring strict **isolation**, **idempotency**, and **backpressure**.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Queue topology** | Single shared queue | Isolated queues per priority & channel | Single queues suffer head-of-line blocking; **priority + channel isolation** protects critical OTP SLOs. |
| **Vendor strategy** | Single SMS/Email provider | Multi-provider abstraction + failover | Single vendors are external SPOFs; **multi-provider routing** with health-based circuit breakers survives regional vendor outages. |
| **Retry handling** | Immediate in-worker sleep | Exponential backoff + delayed retry topic + DLQ | Sleeping in consumers stalls partitions; push transient failures to **delayed retry topics** and permanent 4xx errors to a **DLQ**. |

### SRE failure modes and mitigations
- **Vendor `429` / `503` retry storm:** An SMS vendor throttles traffic and naive retries amplify the flood. **Mitigation:** Enforce per-provider token-bucket rate limits in workers, apply exponential backoff with jitter, and fail over to a backup vendor.
- **Invalid/stale device tokens:** Millions of uninstalled app tokens return `410 Unregistered` from APNs/FCM. **Mitigation:** Do not retry permanent `4xx` responses; emit a token-invalidation event to prune the dead token from the device registry.
- **Duplicate delivery on worker crash:** Worker sends SMS, crashes before committing Kafka offset. **Mitigation:** Record `notification_id` in Redis with a TTL (`24h`) right before/after dispatch, accepting that external vendor calls are at-least-once unless the vendor itself supports idempotency keys.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| High-priority (OTP) p99 latency | `< 3–5 s` | Ensures 2FA codes arrive before user timeout |
| OTP `expires_at` TTL | `3–5 min` | Prevents sending confusing expired codes after lag |
| Max transient retries | `3–5` with jitter | Recovers from blips without clogging queues |
| Idempotency key TTL | `24 h` | Covers replay/rebalance windows in Redis |

### Capacity estimation, templates, webhooks & lifecycle
- **Illustrative sizing:** Sending 100M notifications/day (~1,150 avg/sec, ~20k/sec during bulk campaigns) at ~2 KB per event produces ~200 GB/day of audit/delivery logs. High-priority OTP lanes (~500 RPS peak) stay isolated on dedicated partitions and worker pools so bulk blasts never touch their SLO.
- **Template management & localization (i18n):** Store versioned message templates (`template_id, version, locale, channel`) in a Template Service with strict variable schema validation and safe escaping, falling back to `en-US` if a user's locale is missing.
- **Delivery webhooks & sender reputation:** Providers (SES, Twilio, APNs, FCM) report async `delivered`, `bounced`, `unsubscribed`, and `spam_complaint` callbacks via webhooks. Ingest these into a Suppression List / Feedback Service to auto-disable bounced emails/tokens and alert immediately if bounce/complaint rates threaten domain/IP reputation.
- **Aggregation / Digests & multi-region:** Buffer noisy social events (e.g., *"5 people liked your post"*) in a short stateful time window (e.g., Flink/Redis timer) before dispatch. Run active-active ingestion APIs per region with regional SMS/email provider endpoints, and scrub PII (`phone`, `email`, OTP codes) from application logs.

### Common mistakes
- **Retrying `400 Bad Request` or `410 Unregistered`:** Wastes worker capacity and hurts vendor sender reputation.
- **Blocking the API caller on vendor response:** Turns a Twilio slowdown into a login/signup outage.
- **Ignoring quiet hours & frequency caps:** Causes user churn and spam complaints that damage email/SMS deliverability.

## Worked Example

Suppose an illustrative Notification Worker processes high-priority messages with an `expires_at` guard, Redis idempotency check, and DLQ routing for permanent failures:

```ts
interface NotificationMsg {
  notificationId: string;
  userId: string;
  channel: "sms" | "push" | "email";
  expiresAtMs?: number;
  attempt: number;
  payload: Record<string, string>;
}

async function handleNotification(msg: NotificationMsg): Promise<void> {
  if (msg.expiresAtMs && Date.now() > msg.expiresAtMs) {
    metrics.inc("notif_dropped_expired", { channel: msg.channel });
    return;
  }

  // Acquire a short-lived processing lease; only commit 24h dedup after dispatch or permanent failure
  const claimed = await redis.set(`idem:notif:${msg.notificationId}`, "in_flight", {
    NX: true,
    EX: 60,
  });
  if (!claimed) return;

  const result = await providerRouter.send(msg.channel, msg.userId, msg.payload);
  if (result.status === "sent") {
    await redis.set(`idem:notif:${msg.notificationId}`, "sent", { EX: 86400 });
  } else if (result.status === "permanent_error") {
    await redis.set(`idem:notif:${msg.notificationId}`, "dlq", { EX: 86400 });
    await dlqProducer.send(msg);
  } else if (result.status === "transient_error") {
    // Release lease so scheduled retries are not silently dropped
    await redis.del(`idem:notif:${msg.notificationId}`);
    if (msg.attempt >= 5) {
      await dlqProducer.send(msg);
    } else {
      const jitterMs = Math.floor(Math.random() * 500);
      await retryQueue.schedule(msg, { delayMs: Math.pow(2, msg.attempt) * 1000 + jitterMs });
    }
  }
}
```
