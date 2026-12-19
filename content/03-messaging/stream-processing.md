---
slug: stream-processing
number: 387
title: Stream Processing
track: messaging
summary: >-
  Continuous processing of unbounded event streams using partitioned logs,
  tumbling/sliding windows, watermarks for late data, and stateful checkpoints.
prerequisites:
  - message-queues
  - pub-sub
related:
  - message-queues
  - event-driven-architecture
  - dead-letter-queues
quiz:
  beginner:
    - question: >-
        How does stream processing differ from traditional nightly batch
        processing?
      options:
        - >-
          Stream processing evaluates unbounded events continuously within
          milliseconds to seconds instead of waiting for bounded overnight files
        - Stream processing only runs once per month
        - Batch processing does not use storage
        - Stream processing forbids aggregations
      answer: 0
      explanation: >-
        Continuous processing computes live metrics, fraud alerts, and feature
        updates in near real time as events arrive.
    - question: >-
        In partitioned log brokers like Kafka, what is preserved within a single
        partition?
      options:
        - Global ordering across all partitions simultaneously
        - Strict FIFO ordering of events sharing that partition key
        - Automatic SQL schema joins across clouds
        - Zero disk persistence
      answer: 1
      explanation: >-
        Keying by `user_id` or `order_id` ensures all events for that entity
        land in one partition in order while scaling horizontally across
        partitions.
    - question: >-
        What problem do 'watermarks' solve in event-time stream windows?
      options:
        - Encrypting Kafka brokers
        - Deleting consumer groups automatically
        - >-
          Tracking progress of event time so windows know when to emit results
          despite out-of-order or delayed mobile events
        - Compressing JSON keys
      answer: 2
      explanation: >-
        Real-world events arrive late (offline phones, retries); watermarks
        bound how long a window waits for stragglers before closing.
  intermediate:
    - question: >-
        Why is 'event time' preferred over 'processing time' for billing, fraud,
        or metrics windows?
      options:
        - >-
          If a consumer restarts and processes 2 hours of backlog in 1 minute,
          processing-time windows lump 2 hours of events into 1 fake spike
        - Processing time uses UTC while event time does not
        - Event time skips network serialization
        - Processing time requires Flink
      answer: 0
      explanation: >-
        Event time ties aggregations to when the action actually happened,
        keeping metrics accurate across consumer lags and replays.
    - question: >-
        How do stream processors like Apache Flink recover stateful window
        aggregations after a worker crash without losing counts?
      options:
        - Restart all counts at zero silently
        - Store state only in browser cookies
        - Disable windowing during crashes
        - >-
          Periodically checkpoint operator state alongside stream offsets into
          durable object storage
      answer: 3
      explanation: >-
        Aligned/unaligned checkpoints pair stream offsets with state snapshots so
        a restarted worker resumes consistently.
    - question: >-
        What happens when a single hot partition key receives 80% of all stream
        events?
      options:
        - All consumers automatically split that single key
        - Kafka deletes the hot key
        - >-
          One consumer worker bottlenecks on CPU/state while other partitions sit
          idle—requiring key salting + two-stage aggregation
        - Watermarks speed up 10x
      answer: 2
      explanation: >-
        Since one partition maps to at most one consumer in a group, skewed keys
        require two-phase pre-aggregation (e.g., `key#salt` -> global merge).
scenario:
  prompt: >
    Your rideshare app computes "rides requested per city in the last 5 minutes"
    for surge pricing. Drivers frequently pass through tunnels and upload events
    up to 90 seconds late. Last week, a worker crash dropped 4 minutes of
    in-memory counts and mispriced surge across every city.


    Design a fault-tolerant stream-processing pipeline for this metric.
  hints:
    - >-
      Use event-time tumbling/sliding windows with watermarks + allowed lateness
      rather than processing time.
    - >-
      Partition by `city_id` (or salted `city_id` for mega-cities) and persist
      stateful checkpoints.
  answer: >
    1. **Partitioned log + event time:** Publish events with `event_timestamp`
    keyed by `city_id` (with a two-stage salt for top mega-cities to avoid
    hot-partition bottlenecks).

    2. **Windowing + watermarks:** Use a stateful processor (e.g., Flink / Kafka
    Streams) computing 5-minute sliding windows on **event time** with a
    watermark delay of `90–120s` (plus late-event side output for monitoring)
    so tunnel delays count in the true window.

    3. **Checkpointed state + idempotent sink:** Enable durable incremental
    checkpoints (offset + window state) and write surge updates idempotently
    keyed by `(city_id, window_end)` so crash replays never double-count or
    lose state.
tradeoff:
  constraint: >-
    Batch jobs react too slowly (minutes to hours) for real-time fraud, surge
    pricing, and alerting, while naive stateless queues cannot aggregate across
    time windows or handle out-of-order late events.
  decision: >-
    Process partitioned event logs continuously using stateful stream
    processors with event-time windows, watermarks, and durable checkpoints.
  tradeoffAccepted: >-
    Significant operational complexity (state backends, checkpoint tuning,
    backfill/replay semantics, hot-partition skew, and late-data trade-offs
    between accuracy and emission latency).
  flipCondition: >-
    When minutes-to-hours freshness is acceptable, scheduled micro-batch SQL or
    warehouse jobs are dramatically simpler to operate and debug.
---

## Beginner

A simple **message queue** handles one message at a time ("send this email"). **Stream processing** continuously computes aggregations, joins, and anomaly detections across an endless flow of events—like counting checkout errors per minute or detecting fraud patterns as transactions happen.

**Analogy:** Batch processing is counting all the cars on a bridge by photographing the parking lot at midnight. Stream processing is standing by the toll booth with a live counter tracking cars per 5-minute window as they drive past.

```mermaid
flowchart LR
  Events["Partitioned Log (Kafka)"] --> Engine["Stream Processor (Event-Time Windows + State)"]
  Engine --> Checkpoint["Durable State Checkpoints"]
  Engine --> Sink["Live Sink (Redis / OLAP / Alerts)"]
  Engine -. "Too Late for Watermark" .-> Late["Late-Event Side Output"]
```

### Three core concepts
1. **Windows:** Slice an infinite stream into finite buckets—**tumbling** (non-overlapping 1-min buckets) or **sliding** (last 5 mins updated every 30s).
2. **Event Time vs. Processing Time:** Always bucket by *when the event happened* (event time), not when your server happened to read it during a backlog.
3. **Watermarks:** Tell the processor how long to wait for delayed/offline devices before closing a window.

## Intermediate

### Stream Processing vs. Micro-Batch vs. Batch

| Mode | Typical Latency | State & Complexity | Best Fit |
| :--- | :--- | :--- | :--- |
| **True Streaming (Flink / Kafka Streams)** | Milliseconds–seconds | High (checkpoints, watermarks, RocksDB state) | Fraud detection, live surge/telemetry, CDC enrichment |
| **Micro-Batch (Spark Structured Streaming)** | Seconds–minutes | Moderate | Near-real-time ETL, dashboard rollups |
| **Scheduled Batch** | Minutes–daily | Low | Billing reports, warehouse aggregations, ML training |

### Handling late data and skew
- **Watermark vs. Latency trade-off:** Waiting 2 minutes for late events improves completeness, at the cost of emitting final window values 2 minutes later. Emit preliminary updates early and refine until `allowedLateness` expires.
- **Hot keys:** If one `city_id` or `tenant_id` floods a single partition, compute partial counts with `key#random_salt` in stage 1 and sum per `key` in stage 2.
- **Backpressure and consumer lag:** When downstream sinks slow down, bounded operator buffers propagate backpressure upstream instead of dropping events or triggering OOM kills; monitor consumer group lag and checkpoint duration closely.
- **Idempotent sinks for exactly-once effect:** Even with checkpointed stream state, sink writes can replay after a crash, so write aggregations via upserts keyed by `(entity_id, window_end)`.
